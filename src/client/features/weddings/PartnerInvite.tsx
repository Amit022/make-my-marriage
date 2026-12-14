import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../../components/Icon.js";
import { apiRequest, AuthApiError, authErrorMessage } from "../auth/auth-api.js";

export function PlannerInviteDialog({ weddingId, kind, pending = false, onPendingChange, onClose }: {
  weddingId: string; kind: "partner" | "organizer"; pending?: boolean; onPendingChange?: (pending: boolean) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = `/weddings/${weddingId}/${kind}-invite`;
  const partner = kind === "partner";
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const email = new FormData(event.currentTarget).get("email");
    setBusy(true);
    setError("");
    try {
      const { token } = await apiRequest<{ token: string }>(path, { email });
      onPendingChange?.(true);
      setUrl(new URL(`/join-${kind}#${kind}=${token}`, location.origin).href);
    } catch (failure) { setError(authErrorMessage(failure)); }
    finally { setBusy(false); }
  }

  return <dialog ref={dialog} className="wedding-dialog overview-profile-dialog partner-invite-dialog"
    aria-labelledby="partner-invite-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <button type="button" className="event-dialog-close partner-invite-close" aria-label="Close" disabled={busy} onClick={onClose}><Icon name="close" /></button>
    <span className="sign-out-dialog-icon"><Icon name="group_add" /></span>
    <h2 id="partner-invite-title">{partner ? "Invite your partner" : "Invite an organizer"}</h2>
    <p>{partner ? "Your partner" : "Your organizer"} will join this wedding as a <strong>{partner ? "Couple Admin" : "Manager"}</strong>.</p>
    {url ? <div className="partner-invite-result">
      <label htmlFor="partner-invite-link">Private invitation link</label>
      <div className="partner-invite-link-row">
        <input id="partner-invite-link" readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
        <button className="button button-secondary" type="button" aria-label="Copy link" title="Copy link" onClick={async () => {
          try { await navigator.clipboard.writeText(url); setCopied(true); setError(""); }
          catch { setError("Select and copy the link from the field."); }
        }}><Icon name={copied ? "check" : "content_copy"} /></button>
      </div>
      <p role="status">{copied ? "Link copied." : "Valid for 7 days and usable once by the invited email."}</p>
    </div> : <form onSubmit={generate}>
      <label>{partner ? "Partner’s email" : "Organizer’s email"}<input name="email" type="email" maxLength={254} required autoFocus placeholder={`${kind}@example.com`} /></label>
      <p>{partner ? "Share the link with your partner after creating it. A new link replaces any previous one." : "Copy and share the private link. Creating another link for the same email replaces the previous one."}</p>
      <div className="overview-profile-dialog-actions">
        <button className="button button-secondary" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="button button-primary" type="submit" disabled={busy}>{pending ? "Replace invitation link" : "Create invitation link"}</button>
      </div>
    </form>}
    {error && <p className="wedding-field-error" role="alert">{error}</p>}
  </dialog>;
}

export function JoinPlanner({ kind }: { kind: "partner" | "organizer" }) {
  const { hash } = useLocation();
  const navigate = useNavigate();
  const invitation = /^#(partner|organizer)=([\w-]{43})$/.exec(hash);
  const token = invitation?.[1] === kind ? invitation?.[2] : undefined;
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function accept() {
    setBusy(true);
    setError("");
    try {
      const { weddingId } = await apiRequest<{ weddingId: string }>(`/weddings/${kind}-invite/accept`, { token });
      navigate(`/weddings/${weddingId}${kind === "organizer" ? "/events" : ""}`, { replace: true });
    } catch (failure) {
      if (failure instanceof AuthApiError && failure.status === 401) navigate(`/sign-in${hash}`, { replace: true });
      else setError(authErrorMessage(failure));
    } finally { setBusy(false); }
  }
  return <main className="wedding-status partner-join">
    <Icon name="group_add" /><h1>{kind === "partner" ? "Join your partner’s wedding" : "Join the wedding planning team"}</h1>
    {token ? <>
      <p>Sign in with the invited email to join as a {kind === "partner" ? "Couple Admin" : "Manager"}.</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" className="button button-primary" disabled={busy} onClick={() => void accept()}>Accept invitation</button>
      <Link to={`/sign-in${hash}`}>Sign in with another account</Link>
      <Link to={`/sign-up${hash}`}>Create an account</Link>
    </> : <p>This invitation link is incomplete.</p>}
  </main>;
}
