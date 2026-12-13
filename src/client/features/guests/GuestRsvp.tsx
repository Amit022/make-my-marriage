import { useEffect, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { rsvpLinkRequest, type GuestInviteView, type GuestRsvpPage, type GuestResponseStatus } from "../../../shared/contracts/guest.js";
import { apiRequest, authErrorMessage, authRequest } from "../auth/auth-api.js";
import { RoleBadge } from "../../components/RoleBadge.js";
import { AuthLayout } from "../auth/AuthLayout.js";
import "./guests.css";

const labels: Record<GuestResponseStatus, string> = {
  no_response: "Awaiting reply", attending: "Attending", not_attending: "Declined", maybe: "Tentative",
};

export function GuestRsvp() {
  const { hash, pathname } = useLocation();
  const token = hash.startsWith("#invite=") ? hash.slice(8) : hash.slice(1);
  return <GuestRsvpScreen key={token} token={token} pathname={pathname} />;
}

function GuestRsvpScreen({ token, pathname }: { token: string; pathname: string }) {
  const navigate = useNavigate();
  const [view, setView] = useState<GuestInviteView>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const valid = rsvpLinkRequest.safeParse({ token }).success;
  const next = view && "next" in view ? view : undefined;
  const page = view && "events" in view ? view : undefined;

  function reload() {
    setError("");
    setView(undefined);
    setAttempt((count) => count + 1);
  }

  useEffect(() => {
    if (!valid) return;
    const controller = new AbortController();
    apiRequest<GuestInviteView>("/guest/rsvp/read", { token }, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setView(data); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setError(authErrorMessage(error));
      });
    return () => controller.abort();
  }, [token, valid, attempt]);

  async function continueInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !next) return;
    const password = new FormData(event.currentTarget).get("password");

    setSaving(true);
    setError("");
    try {
      if (next.next === "sign-in") await authRequest("/login", { email: next.email, password });
      if (next.next === "sign-up") await apiRequest<void>("/guest/rsvp/register", { token, password });
      if (next.next === "accept") await apiRequest<void>("/guest/rsvp/accept", { token });
      reload();
      navigate(`/rsvp#${token}`, { replace: true });
    } catch (error) {
      setError(authErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  if (next && next.next !== "accept" && pathname !== `/${next.next}`) {
    return <Navigate to={`/${next.next}#invite=${token}`} replace />;
  }
  if ((page || next?.next === "accept") && pathname !== "/rsvp") {
    return <Navigate to={`/rsvp#${token}`} replace />;
  }

  const title = next?.next === "sign-in" ? "Sign in to accept your invitation"
    : next?.next === "sign-up" ? "Create an account to accept your invitation"
    : next?.next === "accept" ? "Accept your invitation"
    : page?.weddingName ?? "Wedding invitation";

  return (
    <AuthLayout title={title}>
      {!valid && <p role="alert">This invitation link is incomplete.</p>}
      {valid && !view && !error && <p role="status">Opening your invitation…</p>}
      {error && <p role="alert" className="auth-error">{error}</p>}
      {error && !view && <button className="button button-secondary" type="button" onClick={reload}>Try again</button>}
      {next && (
        <form className="auth-form" onSubmit={continueInvitation}>
          {next.next === "accept" ? <p>Hello {next.guestName}. Accept the invitation to see your wedding details.</p> : <>
            <label>Email address<input name="email" type="email" autoComplete="username" value={next.email} readOnly /></label>
            <label>Password<input name="password" type="password" required
              autoComplete={next.next === "sign-up" ? "new-password" : "current-password"} /></label>
          </>}
          <button className="button button-primary" type="submit" disabled={saving}>
            {saving ? "Please wait…" : next.next === "accept" ? "Accept invitation"
              : next.next === "sign-up" ? "Create account" : "Sign in"}
          </button>
          {error && <button className="button button-secondary" type="button" onClick={reload}>Reload invitation</button>}
        </form>
      )}
      {page && <>
        <p className="guest-rsvp-identity"><span>Hello {page.guestName}</span> <RoleBadge role="guest" /></p>
        {page.events.length === 0
          ? <p>Your event details will appear here once they’re available. Keep this link to RSVP later.</p>
          : <p>Please reply to each event below.</p>}
        {page.events.map((event) => <EventReply key={event.id} event={event} token={token} />)}
      </>}
    </AuthLayout>
  );
}

function EventReply({ event, token }: { event: GuestRsvpPage["events"][number]; token: string }) {
  const [response, setResponse] = useState(event.response);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const date = new Intl.DateTimeFormat("en", {
    dateStyle: "medium", timeStyle: "short", timeZone: event.timeZone,
  }).format(new Date(event.startsAt));

  async function reply(choice: "attending" | "not_attending") {
    if (saving) return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const result = await apiRequest<{ response: GuestResponseStatus }>("/guest/rsvp/reply", { token, eventId: event.id, response: choice });
      setResponse(result.response);
      setSaved(true);
    } catch (error) {
      setError(authErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="guest-rsvp-card">
      <h2>{event.name}</h2>
      <p>{date}{event.location && ` · ${event.location}`}</p>
      <p role="status">{saved ? "Reply saved · " : ""}{labels[response]}</p>
      <div className="guest-rsvp-actions">
        <button type="button" className="button button-primary" disabled={saving} aria-pressed={response === "attending"}
          onClick={() => reply("attending")}>Attending</button>
        <button type="button" className="button button-secondary" disabled={saving} aria-pressed={response === "not_attending"}
          onClick={() => reply("not_attending")}>Decline</button>
      </div>
      {error && <p role="alert" className="wedding-field-error">{error}</p>}
    </section>
  );
}
