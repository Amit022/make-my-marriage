import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { OrganizerRoster, PendingOrganizerInvite, PlanningMember } from "../../../shared/contracts/organizer.js";
import { FormSelect } from "../../components/FormSelect.js";
import { Icon } from "../../components/Icon.js";
import { LoadingAction, LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { EventDialog } from "../events/EventsWorkspace.js";
import { PlannerInviteDialog } from "./PartnerInvite.js";
import "./organizers.css";

type Confirmation = { kind: "member"; person: PlanningMember } | { kind: "invite"; invite: PendingOrganizerInvite };

const sampleRoster: OrganizerRoster = {
  creatorId: "ananya", creatorSide: "bride",
  members: [
    { id: "ananya", name: "Ananya Sharma", email: "ananya@example.com", role: "admin", joinedAt: "2026-11-01T00:00:00Z" },
    { id: "rohan", name: "Rohan Mehta", email: "rohan@example.com", role: "admin", joinedAt: "2026-11-01T00:00:00Z" },
    { id: "meera", name: "Meera Kapoor", email: "meera@example.com", role: "organizer", joinedAt: "2026-11-05T00:00:00Z" },
    { id: "arjun", name: "Arjun Shah", email: "arjun@example.com", role: "organizer", joinedAt: "2026-11-06T00:00:00Z" },
  ],
  invitations: [
    { id: "priya", email: "priya.deshmukh@example.com", expiresAt: "2026-12-22T12:00:00Z" },
    { id: "kabir", email: "kabir.nair@example.com", expiresAt: "2026-12-21T12:00:00Z" },
  ],
};

export default function OrganizersWorkspace({ weddingId, timeZone, brideName, groomName, partnerPending, onInvitePartner }: {
  weddingId: string; timeZone: string; brideName: string; groomName: string; partnerPending: boolean; onInvitePartner: () => void;
}) {
  const path = `/weddings/${weddingId}`;
  const [params] = useSearchParams();
  const preview = params.get("preview");
  const isPreview = preview === "populated" || preview === "first-use";
  const workspacePath = `${path}/organizers`;
  const [liveRoster, setRoster] = useState<OrganizerRoster>();
  const roster = preview === "populated" ? sampleRoster : preview === "first-use"
    ? { ...sampleRoster, members: sampleRoster.members.filter(({ role }) => role === "admin"), invitations: [] }
    : liveRoster;
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [inviteEmail, setInviteEmail] = useState<string>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const notify = useWorkspaceToast();
  const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone });
  const [savingSide, setSavingSide] = useState(false);
  const admins = roster?.members.filter(({ role }) => role === "admin") ?? [];
  const creator = admins.find(({ id }) => id === roster?.creatorId);
  const names = isPreview ? { bride: "Ananya Sharma", groom: "Rohan Mehta" } : { bride: brideName, groom: groomName };
  const creatorSide = roster?.creatorSide;
  const otherSide = creatorSide === "bride" ? "groom" : "bride";
  async function assignSide(creatorSide: string) {
    if (!creatorSide || isPreview || savingSide) return;
    setSavingSide(true);
    try {
      const saved = await apiRequest<{ creatorSide: "bride" | "groom" }>(`${path}/members/couple-side`, { creatorSide }, undefined, "PATCH");
      setRoster((current) => current && { ...current, creatorSide: saved.creatorSide });
    } catch (failure) {
      notify({ tone: "error", message: authErrorMessage(failure) });
    } finally { setSavingSide(false); }
  }
  const managerCount = roster?.members.filter(({ role }) => role === "organizer").length;

  useEffect(() => {
    if (isPreview) return;
    const controller = new AbortController();
    setError("");
    apiRequest<OrganizerRoster>(`${path}/members`, undefined, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setRoster(value); })
      .catch((failure) => { if (!controller.signal.aborted) setError(authErrorMessage(failure)); });
    return () => controller.abort();
  }, [path, attempt, isPreview]);

  function confirm(action: Confirmation) {
    setActionError("");
    setConfirmation(action);
  }
  async function remove() {
    if (!confirmation || busy || isPreview) return;
    const isMember = confirmation.kind === "member";
    const id = isMember ? confirmation.person.id : confirmation.invite.id;
    setBusy(true);
    setActionError("");
    try {
      await apiRequest(`${path}/${isMember ? "members" : "organizer-invites"}/${id}`, undefined, undefined, "DELETE");
      setRoster((current) => current && {
        ...current,
        members: current.members.filter((entry) => !isMember || entry.id !== id),
        invitations: current.invitations.filter((entry) => isMember || entry.id !== id),
      });
      setConfirmation(undefined);
      setAttempt((value) => value + 1);
      notify({ tone: "success", message: isMember ? "Organizer access removed." : "Invitation revoked." });
    } catch (failure) {
      setActionError(authErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return <section className="organizers-workspace" aria-labelledby="organizers-title">
    <header className="organizers-heading">
      <div><h1 id="organizers-title">Organizers</h1>
        <p>Manage who can help plan your wedding.</p></div>
      <button type="button" className="button button-primary" onClick={() => setInviteEmail("")}>
        <Icon name="group_add" /> Invite organizer
      </button>
    </header>
    <p className="organizers-access-note"><Icon name="admin_panel_settings" />
      Managers can help plan events, tasks, and guests. Budget &amp; Vendors and team management remain private to Couple Admins.
    </p>
    {error && !isPreview ? <section className="organizers-card"><p role="alert">{error}</p>
      <button type="button" className="button button-secondary" onClick={() => setAttempt((value) => value + 1)}>Retry</button>
    </section> : !roster ? <LoadingSkeleton className="organizers-card" label="Loading wedding team"><SkeletonBlock width="100%" height={130} /></LoadingSkeleton>
      : <>
        <section className="organizers-section" aria-labelledby="organizers-team">
          <header><h2 id="organizers-team">Wedding team</h2>
            <span>{roster.members.length} active {roster.members.length === 1 ? "member" : "members"}</span></header>
          <ul className="organizers-card organizers-list">
            {roster.members.map((person) => {
              const side = person.role === "admin" && creator && creatorSide
                ? person.id === creator.id ? creatorSide : otherSide : undefined;
              const name = side ? names[side] : person.role === "admin" ? `${names.bride} & ${names.groom}` : person.name;
              return <li key={person.id}>
              <span className="organizers-avatar" data-role={person.role} aria-hidden="true">{name.trim().split(/\s+/).slice(0, 2).map((name) => name[0]).join("").toUpperCase()}</span>
              <div className="organizers-person"><strong>{name}</strong><small>{side ? `${side === "bride" ? "Bride" : "Groom"} · ` : ""}{person.email}</small></div>
              <span className="overview-tag" data-tone={person.role === "admin" ? "rose" : "neutral"}>{person.role === "admin" ? "Couple Admin" : "Manager"}</span>
              {person.role === "organizer" && <button type="button" className="button button-secondary organizers-remove"
                onClick={() => confirm({ kind: "member", person })}>Remove access</button>}
            </li>;
            })}
            {creator && !isPreview && <li>
              <label className="organizers-person"><strong>Identify the workspace creator</strong>
                <small>Choose which partner uses {creator.email}.</small></label>
              <FormSelect aria-label="Workspace creator’s role" value={creatorSide ?? ""} disabled={savingSide} onChange={(event) => void assignSide(event.target.value)}>
                <option value="" disabled>Select Bride or Groom</option>
                <option value="bride">Bride · {names.bride}</option><option value="groom">Groom · {names.groom}</option>
              </FormSelect>
            </li>}
            {admins.length === 1 && <li>
              <div className="organizers-person"><strong>{creatorSide ? names[otherSide] : "Your partner"}</strong>
                <small>{creatorSide ? `${otherSide === "bride" ? "Bride" : "Groom"} · ` : ""}{!isPreview && partnerPending ? "Invitation pending" : "Hasn’t joined yet"}</small></div>
              <button type="button" className="button button-secondary" disabled={isPreview} onClick={onInvitePartner}>
                <Icon name="link" /> {partnerPending && !isPreview ? "Manage partner invite" : "Invite partner"}
              </button>
            </li>}
            {managerCount === 0 && <li className="organizers-empty">No organizers yet.</li>}
          </ul>
        </section>
        <section className="organizers-section" aria-labelledby="organizers-pending">
          <header className="organizers-pending-heading"><h2 id="organizers-pending">Pending invitations</h2>
            <span className="overview-tag" data-tone="rose">{roster.invitations.length}</span></header>
          {roster.invitations.length ? <ul className="organizers-card organizers-list">{roster.invitations.map((invite) => <li key={invite.id}>
            <div className="organizers-person"><strong>{invite.email}</strong><small>Invited as Manager · Expires {date.format(new Date(invite.expiresAt))}</small></div>
            <button type="button" className="button button-secondary" onClick={() => setInviteEmail(invite.email)}>Replace link</button>
            <button type="button" className="button button-secondary organizers-remove" onClick={() => confirm({ kind: "invite", invite })}>Revoke</button>
          </li>)}</ul> : <p className="organizers-card organizers-empty">No pending invitations.</p>}
        </section>
      </>}
    <footer className="organizers-preview-footer">
      <span>{isPreview ? "Preview state · Sample data" : "Preview state"}</span>
      <div>
        {isPreview && <Link className="button button-secondary" to={workspacePath}>Live workspace</Link>}
        <Link className={`button ${preview === "populated" ? "button-primary" : "button-secondary"}`} to={`${workspacePath}?preview=populated`}>Populated</Link>
        <Link className={`button ${preview === "first-use" ? "button-primary" : "button-secondary"}`} to={`${workspacePath}?preview=first-use`}>First-use state</Link>
      </div>
    </footer>
    {inviteEmail !== undefined && <PlannerInviteDialog weddingId={weddingId} kind="organizer" initialEmail={inviteEmail} preview={isPreview}
      pending={Boolean(inviteEmail)} onPendingChange={() => setAttempt((value) => value + 1)} onClose={() => setInviteEmail(undefined)} />}
    {confirmation && <EventDialog title={confirmation.kind === "member" ? "Remove organizer access?" : "Revoke invitation?"}
      icon={confirmation.kind === "member" ? "person_remove" : "link_off"} className="organizer-dialog organizer-confirmation"
      busy={busy} onClose={() => setConfirmation(undefined)}>
      <div className="event-detail-body">
        <p>{confirmation.kind === "member"
          ? <><strong>{confirmation.person.name}</strong> will immediately lose access to this wedding workspace and will no longer be able to view or edit events, tasks, or guests.</>
          : <>The current invitation link for <strong>{confirmation.invite.email}</strong> will stop working immediately. You can create a new invitation later if needed.</>}</p>
        {actionError && <p className="wedding-field-error" role="alert">{actionError}</p>}
      </div>
      <footer className="event-dialog-actions">
        <button type="button" className="button button-secondary" disabled={busy} onClick={() => setConfirmation(undefined)}>Cancel</button>
        <button type="button" className="button button-primary organizer-destructive" disabled={busy || isPreview} onClick={() => void remove()}>
          <LoadingAction pending={busy}>{confirmation.kind === "member" ? "Remove access" : "Revoke invitation"}</LoadingAction>
        </button>
      </footer>
    </EventDialog>}
  </section>;
}
