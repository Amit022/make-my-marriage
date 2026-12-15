import { PhotoGallery } from "../gallery/PhotoGallery.js";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { guestInviteDecisions, rsvpLinkRequest, type GuestInviteDecision, type GuestInviteView, type GuestRsvpPage, type GuestResponseStatus } from "../../../shared/contracts/guest.js";
import { apiRequest, authErrorMessage, authRequest } from "../auth/auth-api.js";
import { RoleBadge } from "../../components/RoleBadge.js";
import { FormSkeleton, LoadingAction } from "../../components/LoadingSkeleton.js";
import { AuthLayout } from "../auth/AuthLayout.js";
import { WeddingInvitation, WeddingInvitationSkeleton } from "./WeddingInvitation.js";
import "./guests.css";

const labels: Record<GuestResponseStatus, string> = {
  no_response: "Awaiting reply", attending: "Attending", not_attending: "Declined", maybe: "Tentative",
};
const decisionLabels: Record<GuestInviteDecision, string> = { accepted: "Accept", maybe: "Maybe", rejected: "Reject" };
const responseConfirmations: Record<GuestInviteDecision, string> = {
  accepted: "You’ve accepted",
  maybe: "You replied Maybe",
  rejected: "You’ve declined",
};

export function GuestRsvp() {
  const { hash, pathname } = useLocation();
  const token = hash.startsWith("#invite=") ? hash.slice(8) : hash.slice(1);
  return <GuestRsvpScreen key={token} token={token} pathname={pathname} />;
}

function GuestRsvpScreen({ token, pathname }: { token: string; pathname: string }) {
  const [showPhotos, setShowPhotos] = useState(false);
  const navigate = useNavigate();
  const [view, setView] = useState<GuestInviteView>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [editingResponse, setEditingResponse] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  const valid = rsvpLinkRequest.safeParse({ token }).success;
  const next = view && "next" in view ? view : undefined;
  const page = view && "events" in view ? view : undefined;

  useEffect(() => {
    if (showDetails) detailsHeading.current?.focus();
  }, [showDetails]);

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

  async function submitInvitationAction(action: () => Promise<unknown>) {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await action();
      setEditingResponse(false);
      setShowDetails(false);
      reload();
      navigate(`/rsvp#${token}`, { replace: true });
    } catch (error) {
      setError(authErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  function continueInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!next || next.next === "accept") return;
    const password = new FormData(event.currentTarget).get("password");
    void submitInvitationAction(() => next.next === "sign-in"
      ? authRequest("/login", { email: next.email, password })
      : apiRequest<void>("/guest/rsvp/register", { token, password }));
  }

  function invitationChoices(current?: GuestInviteDecision, className = "guest-rsvp-actions") {
    return (
      <div className={className} role="group" aria-label="Invitation response" aria-busy={saving}>
        {guestInviteDecisions.map((decision) => (
          <button key={decision} type="button" disabled={saving} aria-pressed={current === decision}
            className={`button ${decision === "accepted" ? "button-primary" : "button-secondary"}`}
            onClick={() => void submitInvitationAction(() => apiRequest<void>("/guest/rsvp/respond", { token, decision }))}>
            {decisionLabels[decision]}
          </button>
        ))}
      </div>
    );
  }

  if (next && next.next !== "accept" && pathname !== `/${next.next}`) {
    return <Navigate to={`/${next.next}#invite=${token}`} replace />;
  }
  if ((page || next?.next === "accept") && pathname !== "/rsvp") {
    return <Navigate to={`/rsvp#${token}`} replace />;
  }
  if (pathname === "/rsvp" && valid && !view && !error) return <WeddingInvitationSkeleton />;

  const gallery = page && showPhotos && (
    <div className="guest-photo-gallery"><PhotoGallery scope="guest" token={token} weddingName={page.weddingName} uploader={page.guestName}
      timeZone={page.events[0]?.timeZone ?? "Asia/Kolkata"} guest weddingEvents={page.events} /></div>
  );
  const photosButton = page && <button className="button button-secondary" type="button" aria-expanded={showPhotos}
    onClick={() => setShowPhotos((open) => !open)}>{showPhotos ? "Hide photos" : "Photos"}</button>;

  const invitation = next?.next === "accept" ? next.invitation : page?.invitation;
  if (invitation && view) {
    const decision = page ? "accepted" : next?.decision;
    const choosing = !decision || editingResponse;
    const details = page && showDetails && (
      <section className="invitation-event-details" aria-labelledby="invitation-details-heading">
        <h2 id="invitation-details-heading" ref={detailsHeading} tabIndex={-1}>Wedding details</h2>
        {page.events.length ? page.events.map((event) => <EventReply key={event.id} event={event} token={token} />)
          : <p>Your event details will appear here once they’re available.</p>}
      </section>
    );
    return (
      <WeddingInvitation invitation={invitation} guestName={view.guestName} details={showPhotos ? gallery : details}>
        <h2 id="invitation-response-heading">
          {choosing ? "Will you be joining us?" : responseConfirmations[decision]}
        </h2>
        {error && <p role="alert" className="auth-error">{error}</p>}
        {choosing ? invitationChoices(decision, "invitation-choices") : (
          <>
            {decision === "rejected" && <p className="invitation-confirmation">Thank you for letting us know.</p>}
            <div className="invitation-confirmation-actions">
              {page && <button className="button button-primary" type="button" aria-expanded={showDetails}
                onClick={() => setShowDetails((open) => !open)}>
                {showDetails ? "Hide wedding details" : "View wedding details"}
              </button>}
              <button className="button button-secondary" type="button" onClick={() => {
                setShowDetails(false);
                setEditingResponse(true);
              }}>Change response</button>
            </div>
          </>
        )}
        {photosButton}
        <p className="invitation-response-note">You can change your response using this invitation link.</p>
      </WeddingInvitation>
    );
  }

  const title = next?.next === "sign-in" ? "Sign in to respond to your invitation"
    : next?.next === "sign-up" ? "Create an account to respond to your invitation"
    : next?.next === "accept" ? "Respond to your invitation"
    : page?.weddingName ?? "Wedding invitation";

  return (
    <AuthLayout title={title}>
      {!valid && <p role="alert">This invitation link is incomplete.</p>}
      {valid && !view && !error && <FormSkeleton label="Opening your invitation" />}
      {error && <p role="alert" className="auth-error">{error}</p>}
      {error && !view && <button className="button button-secondary" type="button" onClick={reload}>Try again</button>}
      {next?.next === "accept" && (
        <div>
          <p>Hello {next.guestName}. How would you like to respond?</p>
          {next.decision && <p role="status">Response saved. You can change it below.</p>}
          {invitationChoices(next.decision)}
        </div>
      )}
      {next && next.next !== "accept" && (
        <form className="auth-form" onSubmit={continueInvitation}>
          <label>Email address<input name="email" type="email" autoComplete="username" value={next.email} readOnly /></label>
          <label>Password<input name="password" type="password" required
            autoComplete={next.next === "sign-up" ? "new-password" : "current-password"} /></label>
          <button className="button button-primary" type="submit" disabled={saving} aria-busy={saving}>
            <LoadingAction pending={saving}>{next.next === "sign-up" ? "Create account" : "Sign in"}</LoadingAction>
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
        {photosButton}
        {gallery}
        {page.canChangeInvitationResponse && (
          <details className="guest-rsvp-card">
            <summary>Change invitation response</summary>
            {invitationChoices("accepted")}
          </details>
        )}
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
      <p>{date}{event.endsAt && ` – ${new Intl.DateTimeFormat("en", {
        dateStyle: "medium", timeStyle: "short", timeZone: event.timeZone,
      }).format(new Date(event.endsAt))}`}{event.location && ` · ${event.location}`}</p>
      {event.guestNotes && <p>{event.guestNotes}</p>}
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
