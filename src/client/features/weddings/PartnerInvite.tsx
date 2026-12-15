import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../../components/Icon.js";
import "./organizers.css";
import { apiRequest, AuthApiError, authErrorMessage } from "../auth/auth-api.js";

export function PlannerInviteDialog({ weddingId, kind, pending = false, initialEmail = "", preview = false, onPendingChange, onClose }: {
  weddingId: string; kind: "partner" | "organizer"; pending?: boolean; initialEmail?: string; preview?: boolean; onPendingChange?: (pending: boolean) => void; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [recipient, setRecipient] = useState("");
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
    if (preview && !partner) {
      setRecipient(String(email).trim().toLowerCase());
      setUrl("https://makemymarriage.example/join-organizer#preview");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { token } = await apiRequest<{ token: string }>(path, { email, ...(!partner && pending && { replace: true }) });
      onPendingChange?.(true);
      setRecipient(String(email).trim().toLowerCase());
      setUrl(new URL(`/join-${kind}#${kind}=${token}`, location.origin).href);
    } catch (failure) { setError(authErrorMessage(failure)); }
    finally { setBusy(false); }
  }

  if (!partner) return <dialog ref={dialog} className="wedding-dialog organizer-dialog"
    aria-labelledby="organizer-invite-title" onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
    <header className="organizer-dialog-header">
      {url && <span className="overview-tag" data-tone="green"><Icon name="check_circle" /> Invitation created</span>}
      <h2 id="organizer-invite-title">Invite an organizer</h2>
      <p>{url ? <>Share this private link with <strong>{recipient}</strong> manually.</> : "Your organizer will join this wedding as a Manager."}</p>
      <button type="button" className="event-dialog-close" aria-label="Close" disabled={busy} onClick={onClose}><Icon name="close" /></button>
    </header>
    {url ? <div className="organizer-dialog-body">
      <label htmlFor="organizer-invite-link">Private invitation link</label>
      <div className="organizer-link-row">
        <input id="organizer-invite-link" readOnly value={url} onFocus={(event) => event.currentTarget.select()} />
        <button type="button" className="button button-primary" aria-label="Copy link" title="Copy link" disabled={preview} onClick={async () => {
          try { await navigator.clipboard.writeText(url); setCopied(true); setError(""); }
          catch { setError("Select and copy the link from the field."); }
        }}><Icon name="content_copy" /></button>
      </div>
      <p className="organizer-copy-status" role="status">{copied && <><Icon name="check" /> Link copied.</>}</p>
      <p className="organizer-link-note">{preview ? "Sample link for design preview." : "Valid for 7 days and can be used once by the invited email."}</p>
      {error && <p className="wedding-field-error" role="alert">{error}</p>}
    </div> : <form className="organizer-dialog-body" onSubmit={generate}>
      <label>Organizer’s email <span aria-hidden="true">*</span><input name="email" type="email" required autoFocus maxLength={254}
        defaultValue={initialEmail} readOnly={pending} placeholder="organizer@example.com" /></label>
      <p className="organizer-invite-note"><Icon name="info" /> {pending
        ? "The previous link will stop working. The new link is valid for 7 days and can be used once by the invited email."
        : "This private link is valid for 7 days and can be used once by the invited email."}</p>
      {error && <p className="wedding-field-error" role="alert">{error}</p>}
      <footer className="organizer-dialog-actions">
        <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button button-primary" disabled={busy}>{pending ? "Replace invitation link" : "Create invitation link"}</button>
      </footer>
    </form>}
  </dialog>;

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
      <label>{partner ? "Partner’s email" : "Organizer’s email"}<input name="email" type="email" defaultValue={initialEmail} maxLength={254} required autoFocus placeholder={`${kind}@example.com`} /></label>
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
