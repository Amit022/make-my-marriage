import { LinkTaskDialog } from "../tasks/LinkTaskDialog.js";
import { ExistingGuestDialog } from "./ExistingGuestDialog.js";
import type { TaskOptions, WeddingTask } from "../../../shared/contracts/task.js";
import { TaskDialog } from "../tasks/TasksWorkspace.js";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { eventStreamRequest, type WeddingEvent, type WeddingEventDetails } from "../../../shared/contracts/event.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { AddGuestDialog } from "../guests/AddGuestDialog.js";
import { Icon } from "../../components/Icon.js";
import { LoadingAction, LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { eventDayLabel, eventTimeLabel, eventZoneLabel, localEventTime } from "./event-time.js";

const streamChoices = [
  ["live", "Live"], ["upcoming", "Upcoming"], ["ended", "Ended"], ["none", "No link"], ["unavailable", "Unavailable"],
] as const;
type StreamChoice = (typeof streamChoices)[number][0];

export function EventDetailPage({ event, base, admin, onDelete, onGuestAdded, onStreamSaved }: {
  event: WeddingEventDetails; base: string; admin: boolean;
  onDelete: () => void; onGuestAdded: () => void; onStreamSaved: (event: WeddingEvent) => void;
}) {
  const [guestSearch, setGuestSearch] = useState("");
  const [addingGuest, setAddingGuest] = useState<"existing" | "new" | null>(null);
  const showToast = useWorkspaceToast();
  const day = localEventTime(event.startsAt, event.timeZone).date;
  const endDay = event.endsAt && localEventTime(event.endsAt, event.timeZone).date;
  const time = eventTimeLabel(event.startsAt, event.timeZone);
  const end = event.endsAt && eventTimeLabel(event.endsAt, event.timeZone);
  const zone = new Intl.DateTimeFormat("en", { timeZone: event.timeZone, timeZoneName: "short" })
    .formatToParts(new Date(event.startsAt)).find(({ type }) => type === "timeZoneName")?.value;
  const counts = event.rsvpCounts;
  const invited = Object.values(counts).reduce((total, count) => total + count, 0);
  const guestPath = base.replace(/\/events$/, "/guests");
  const tasksPath = base.replace(/\/events$/, "/tasks");
  const eventQuery = `?eventId=${encodeURIComponent(event.id)}`;
  return (
    <article className="event-details" aria-labelledby="event-heading">
      <Link className="event-detail-back" to={base}><Icon name="arrow_back" /> Back to events</Link>
      <header className="event-detail-heading">
        <div>
          <h1 id="event-heading">{event.name}</h1>
          <ul className="event-detail-meta">
            <li><Icon name="calendar_today" /> {eventDayLabel(day)}</li>
            <li><Icon name="schedule" /> {time}{end && ` – ${end}`}{endDay && endDay !== day && ` (${eventDayLabel(endDay)})`} {zone}</li>
            <li><Icon name="location_on" /> {event.location.name}{event.location.address && ` · ${event.location.address}`}
              {event.location.mapUrl && <a href={event.location.mapUrl} target="_blank" rel="noreferrer">Map</a>}
            </li>
          </ul>
        </div>
        <div className="event-detail-controls">
          <Link to={`${base}/${event.id}/edit`} state={{ fromEventDetails: true }} className="button button-primary">
            <Icon name="edit" /> Edit event
          </Link>
          {admin && <button className="button button-secondary event-delete-action" type="button" onClick={onDelete}>
            <Icon name="delete" /> Delete event
          </button>}
        </div>
      </header>

      <div className="event-detail-notes">
        <section className="event-detail-card"><h2>Event description</h2><p>{event.description || "No description added."}</p></section>
        <section className="event-detail-card event-note-card">
          <header><h2>Guest-facing notes</h2><span>Shown to guests</span></header>
          <p>{event.guestNotes || "No guest-facing notes added."}</p>
        </section>
      </div>

      <section className="event-planning" aria-labelledby="event-plan-title">
        <h2 id="event-plan-title">Plan this event</h2>
        <div className="event-planning-grid">
          <section className="event-detail-card">
            <header>
              <h3>Guests &amp; RSVPs</h3>
              <details className="event-guest-options" onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
              }} onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}>
                <summary className="event-add-guest-icon" aria-label="Add guest" title="Add guest"><Icon name="group" /></summary>
                <div className="event-guest-options-items">
                  <button type="button" onClick={() => setAddingGuest("existing")}><Icon name="group" /> Add from guest list</button>
                  <button type="button" onClick={() => { setGuestSearch(""); setAddingGuest("new"); }}><Icon name="person_add" /> Add new guest</button>
                </div>
              </details>
            </header>
            <strong>{invited} invited</strong>
            <p>{counts.attending} attending · {counts.no_response} awaiting · {counts.not_attending} declined{counts.maybe ? ` · ${counts.maybe} maybe` : ""}</p>
            <Link to={guestPath + eventQuery}>Open By event <Icon name="arrow_forward" /></Link>
          </section>
          <EventTasksCard path={tasksPath} eventId={event.id} />
          {([
            ["Expenses", "account_balance_wallet"],
            ["Day-of schedule", "schedule"],
          ] as const).map(([title, icon]) => (
            <section className="event-detail-card event-planning-unavailable" key={title}>
              <header><h3>{title}</h3><Icon name={icon} /></header>
              <p>Coming later</p>
            </section>
          ))}
        </div>
      </section>
      <StreamSettings key={event.id} event={event} path={`${base}/${event.id}/youtube-live`} onSaved={onStreamSaved} />
      {addingGuest === "existing" && <ExistingGuestDialog guestPath={guestPath} eventPath={`${base}/${event.id}`} eventId={event.id}
        eventName={event.name} onAddNew={(search) => { setGuestSearch(search); setAddingGuest("new"); }} onClose={() => setAddingGuest(null)} onSaved={({ added, removed }) => {
          onGuestAdded();
          setAddingGuest(null);
          showToast({ tone: "success", message: added || removed ? `Guest list updated for ${event.name}.` : "The guest list is already up to date." });
        }} />}
      {addingGuest === "new" && <AddGuestDialog guestPath={guestPath} eventId={event.id} initialEmail={/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestSearch) ? guestSearch : undefined} onClose={() => setAddingGuest(null)}
        onSaved={({ inviteStatus }) => {
          onGuestAdded();
          showToast({
            tone: inviteStatus === "failed" ? "error" : "success",
            message: inviteStatus === "failed" ? "Guest added. Couldn’t send the invitation."
              : inviteStatus === "sent" ? "Guest added. Invitation sent." : "Guest added. Invitation queued for email delivery.",
          });
        }} />}
    </article>
  );
}

function EventTasksCard({ path, eventId }: { path: string; eventId: string }) {
  const [linking, setLinking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [revision, setRevision] = useState(0);
  const [summary, setSummary] = useState<{ tasks: WeddingTask[]; total: number }>();
  const [failed, setFailed] = useState(false);
  const [options, setOptions] = useState<TaskOptions>();
  const showToast = useWorkspaceToast();
  const eventQuery = `?eventId=${encodeURIComponent(eventId)}`;

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{ tasks: WeddingTask[]; total: number }>(`${path}/due-next${eventQuery}`, undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) { setSummary(data); setFailed(false); }
      })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [path, eventQuery, revision]);

  useEffect(() => {
    if (!adding) return;
    const controller = new AbortController();
    apiRequest<TaskOptions>(`${path}/options`, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setOptions(data); })
      .catch(() => {
        if (!controller.signal.aborted) showToast({ tone: "error", message: "Couldn’t load owner and event options." });
      });
    return () => controller.abort();
  }, [adding, path, showToast]);

  return <section className="event-detail-card">
    <header>
      <h3>Tasks</h3>
      <details className="event-guest-options" onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }} onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }}>
        <summary className="event-add-guest-icon event-add-task-icon" aria-label="Add task" title="Add task"><Icon name="add" /></summary>
        <div className="event-guest-options-items">
          <button type="button" aria-haspopup="dialog" onClick={() => setLinking(true)}><Icon name="link" /> Link existing task</button>
          <button type="button" aria-haspopup="dialog" onClick={() => setAdding(true)}><Icon name="add" /> Add new task</button>
        </div>
      </details>
    </header>
    {failed ? <p>Couldn’t load tasks. <button type="button" className="event-detail-back"
      onClick={() => setRevision((value) => value + 1)}>Retry</button></p>
      : summary ? <>
        <strong>{summary.total} open {summary.total === 1 ? "task" : "tasks"}</strong>
        <p>{summary.tasks.length ? summary.tasks.slice(0, 3).map(({ title }) => title).join(", ") : "Add a task to plan this event."}</p>
      </> : <LoadingSkeleton label="Loading event tasks"><SkeletonBlock width="65%" /></LoadingSkeleton>}
    <Link to={path + eventQuery}>View tasks <Icon name="arrow_forward" /></Link>
    {linking && <LinkTaskDialog path={path} eventId={eventId} onClose={() => setLinking(false)} onSaved={() => {
      setLinking(false);
      setRevision((value) => value + 1);
      showToast({ tone: "success", message: "Task linked to event." });
    }} />}
    {adding && <TaskDialog path={path} eventId={eventId} options={options} onClose={() => setAdding(false)} onSaved={() => {
      setAdding(false);
      setRevision((value) => value + 1);
      showToast({ tone: "success", message: "Task added." });
    }} />}
  </section>;
}

function StreamSettings({ event, path, onSaved }: {
  event: WeddingEvent; path: string; onSaved: (event: WeddingEvent) => void;
}) {
  const [youtubeUrl, setUrl] = useState(event.stream?.youtubeUrl ?? "");
  const [visible, setVisible] = useState(event.stream?.visibility === "visible");
  const [state, setState] = useState<StreamChoice>(event.stream?.state ?? "none");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const parsed = eventStreamRequest.safeParse({ youtubeUrl: youtubeUrl.trim(), visibility: visible ? "visible" : "hidden", state });
  const changed = state !== (event.stream?.state ?? "none")
    || (state !== "none" && (youtubeUrl.trim() !== (event.stream?.youtubeUrl ?? "") || visible !== (event.stream?.visibility === "visible")));
  const watchUrl = parsed.success ? parsed.data.youtubeUrl : undefined;

  async function copyLink(url: string) {
    setError("");
    setMessage("");
    try {
      await navigator.clipboard.writeText(url);
      setMessage("YouTube link copied.");
    } catch {
      setError("Couldn’t copy the link. Select and copy the URL from the field.");
    }
  }

  async function save(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    if (saving || !changed) return;
    setError("");
    setMessage("");
    if (state !== "none" && !parsed.success) {
      setError("Enter a valid HTTPS YouTube livestream link.");
      return;
    }
    setSaving(true);
    try {
      const updated = state === "none"
        ? await apiRequest<WeddingEvent>(path, undefined, undefined, "DELETE")
        : await apiRequest<WeddingEvent>(path, parsed.data, undefined, "PUT");
      onSaved(updated);
      setMessage(state === "none" ? "Livestream link removed." : "Livestream settings saved.");
    } catch (failure) {
      setError(authErrorMessage(failure));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="event-detail-card event-stream" aria-labelledby="event-stream-title" onSubmit={save}>
      <header>
        <div>
          <h2 id="event-stream-title">YouTube Live stream (optional)</h2>
          <p>Share a livestream link for invited guests who cannot attend in person.</p>
        </div>
        <div className="event-stream-states" role="group" aria-label="Livestream status">
          {streamChoices.map(([value, label]) => <button key={value} type="button" aria-pressed={state === value}
            disabled={saving} onClick={() => {
              setState(value);
              setError("");
              setMessage("");
              if (value === "none") { setUrl(""); setVisible(false); }
            }}>{label}</button>)}
        </div>
      </header>
      <div className="event-stream-grid">
        <div className="event-stream-fields">
          <label htmlFor="event-youtube-url">YouTube Live URL</label>
          <div className="event-stream-url">
          <input id="event-youtube-url" type="url" value={youtubeUrl} placeholder="https://www.youtube.com/live/…"
            disabled={saving} onChange={(change) => {
              setUrl(change.target.value);
              setMessage("");
              if (state === "none" && change.target.value) setState("upcoming");
            }} />
          <button className="button button-secondary" type="button" disabled={!watchUrl || saving}
            aria-label="Copy YouTube link" title="Copy YouTube link" onClick={() => watchUrl && void copyLink(watchUrl)}>
            <Icon name="content_copy" />
          </button>
          </div>
          <label className="event-stream-visibility">
            <input type="checkbox" checked={visible} disabled={state === "none" || saving} onChange={(change) => {
              setVisible(change.target.checked);
              setMessage("");
            }} />
            Share only with guests invited to {event.name}
          </label>
          {changed && <button className="button button-primary" type="submit" disabled={saving} aria-busy={saving}>
            <LoadingAction pending={saving}>Save livestream</LoadingAction>
          </button>}
          {error && <p className="wedding-field-error" role="alert">{error}</p>}
          {message && <p role="status">{message}</p>}
        </div>

        <aside className="event-stream-preview" aria-label="Livestream sharing">
          <p>Livestream sharing</p>
          <div>
            <h3>{event.name}</h3>
            <p>{visible ? "Share the copied YouTube link only with guests invited to this event." : "Keep the stream link private until you’re ready to share it."}</p>
            {watchUrl && <a className="button button-primary" href={watchUrl} target="_blank" rel="noreferrer">
              <Icon name="play_circle" /> Watch on YouTube
            </a>}
          </div>
        </aside>
      </div>
    </form>
  );
}
