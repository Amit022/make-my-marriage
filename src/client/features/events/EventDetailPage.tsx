import { CompactListSkeleton } from "../weddings/WorkspaceSkeletons.js";
import { LinkTaskDialog } from "../tasks/LinkTaskDialog.js";
import { ExistingGuestDialog } from "./ExistingGuestDialog.js";
import { taskLabels, taskToday, type TaskList, type TaskOptions, type WeddingTask } from "../../../shared/contracts/task.js";
import { TaskDialog } from "../tasks/TasksWorkspace.js";
import { useEffect, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { EventCues } from "./EventCues.js";
import { EventDialog } from "./EventsWorkspace.js";
import { eventPhoto } from "./event-photos.js";
import { Link } from "react-router-dom";
import { eventStreamRequest, type WeddingEvent, type WeddingEventDetails } from "../../../shared/contracts/event.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { AddGuestDialog } from "../guests/AddGuestDialog.js";
import { Icon } from "../../components/Icon.js";
import { LoadingAction } from "../../components/LoadingSkeleton.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { eventDayLabel, eventTimeLabel, eventZoneLabel, localEventTime } from "./event-time.js";

const streamChoices = [
  ["live", "Live"], ["upcoming", "Upcoming"], ["ended", "Ended"], ["none", "No link"], ["unavailable", "Unavailable"],
] as const;
type StreamChoice = (typeof streamChoices)[number][0];

export function EventDetailPage({ event, base, admin, titleSlot, actionsSlot, onDelete, onGuestAdded, onStreamSaved }: {
  event: WeddingEventDetails; base: string; admin: boolean; titleSlot: HTMLElement | null; actionsSlot: HTMLElement | null;
  onDelete: () => void; onGuestAdded: () => void; onStreamSaved: (event: WeddingEvent) => void;
}) {
  const [previewNotes, setPreviewNotes] = useState(false);
  const [openTasks, setOpenTasks] = useState<number>();
  const [cueCount, setCueCount] = useState<number>();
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
  const breadcrumb = <><Link className="button button-secondary event-detail-back-link" to={base} aria-label="Back to events"><Icon name="arrow_back" /> <span>Events</span></Link>
    <span aria-hidden="true">/</span><strong>{event.name}</strong></>;
  const controls = <>
    {admin && <button className="button button-secondary event-delete-action" type="button" onClick={onDelete} aria-label="Delete">
      <Icon name="delete" /> <span>Delete</span>
    </button>}
    <Link to={`${base}/${event.id}/edit`} state={{ fromEventDetails: true }} className="button button-primary">
      <Icon name="edit" /> Edit event
    </Link>
  </>;
  const dateLabel = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(day));
  const timeRange = `${time}${end ? ` – ${end}` : ""}${endDay && endDay !== day ? ` (${eventDayLabel(endDay)})` : ""} ${zone ?? ""}`.trim();

  async function copySchedule() {
    try {
      await navigator.clipboard.writeText([event.name, eventDayLabel(day), timeRange, event.location.name, event.guestNotes].filter(Boolean).join("\n"));
      showToast({ tone: "success", message: "Event schedule copied." });
    } catch {
      showToast({ tone: "error", message: "Couldn’t copy the event schedule." });
    }
  }

  return (
    <article className="event-details event-details-modern" aria-labelledby="event-heading">
      {titleSlot ? createPortal(breadcrumb, titleSlot) : <div className="overview-topbar-details">{breadcrumb}</div>}
      {actionsSlot ? createPortal(controls, actionsSlot) : <div className="event-detail-topbar-actions">{controls}</div>}
      <header className="events-design-hero event-details-hero">
        <div className="event-details-hero-photo" aria-hidden="true"><div className="events-design-photo" data-photo={eventPhoto(event)} /></div>
        <div className="events-design-hero-content">
          <div className="events-design-kicker"><span>{dateLabel}</span><span>{counts.attending} / {invited} confirmed</span></div>
          <h1 id="event-heading">{event.name}</h1>
          <ul className="event-detail-meta">
            <li><Icon name="calendar_today" /> {eventDayLabel(day)}</li>
            <li><Icon name="schedule" /> {timeRange}</li>
            <li><Icon name="location_on" /> {event.location.name}{event.location.address && ` · ${event.location.address}`}
              {event.location.mapUrl && <a href={event.location.mapUrl} target="_blank" rel="noreferrer">Map</a>}</li>
          </ul>
          <div className="events-design-hero-actions">
            <Link className="button button-secondary" to={guestPath + eventQuery}><Icon name="group" /> View guest list</Link>
            <button type="button" className="button events-design-itinerary" onClick={() => void copySchedule()}><Icon name="share" /> Share with guests</button>
          </div>
        </div>
      </header>

      <div className="overview-stats event-details-stats">
        <section className="overview-stat">
          <div><span>Guests &amp; RSVPs</span>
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
          </div>
          <strong>{counts.attending} / {invited}</strong>
          <p>{counts.no_response} awaiting · {counts.not_attending} declined{counts.maybe ? ` · ${counts.maybe} maybe` : ""}</p>
        </section>
        <EventStat label="Event tasks" icon="task_alt" value={openTasks === undefined ? "—" : `${openTasks} open`} detail="Checklist linked to this event" tone="red" />
        <EventStat label="Event budget" icon="account_balance_wallet" value="—" detail="Budget tracking coming later" tone="neutral" />
        <EventStat label="Run of show" icon="schedule" value={cueCount === undefined ? "—" : `${cueCount} ${cueCount === 1 ? "cue" : "cues"}`} detail={`Key cues for ${event.location.name}`} tone="rose" />
      </div>

      <div className="event-detail-notes">
        <section className="event-detail-card">
          <header><h2>About this celebration</h2><span className="overview-tag" data-tone="neutral">Planner notes</span></header>
          <p>{event.description || "No description added."}</p>
        </section>
        <section className="event-detail-card event-note-card">
          <header><h2>Guest-facing notes</h2><span className="overview-tag" data-tone="green">Shown on invite</span></header>
          <p>{event.guestNotes || "No guest-facing notes added."}</p>
          <footer className="event-details-card-footer">
            <button type="button" className="overview-text-action" onClick={() => setPreviewNotes(true)}>Preview invite</button>
          </footer>
        </section>
      </div>

      <div className="event-detail-notes event-details-planning">
        <EventCues event={event} path={`${base}/${event.id}/cues`} zone={zone ?? event.timeZone} onCount={setCueCount} />
        <EventTasksCard path={tasksPath} eventId={event.id} eventName={event.name} timeZone={event.timeZone} onCount={setOpenTasks} />
      </div>
      {previewNotes && <EventDialog title={event.name} subtitle="Guest-facing event details" busy={false} onClose={() => setPreviewNotes(false)}>
        <div className="event-detail-body"><p>{eventDayLabel(day)} · {timeRange}</p><p>{event.location.name}</p>
          <p>{event.guestNotes || "No guest-facing notes added."}</p></div>
      </EventDialog>}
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

function EventStat({ label, icon, value, detail, tone }: { label: string; icon: string; value: string; detail: string; tone: string }) {
  return <section className="overview-stat">
    <div><span>{label}</span><span className="overview-tag" data-tone={tone}><Icon name={icon} /></span></div>
    <strong>{value}</strong><p>{detail}</p>
  </section>;
}

function EventTasksCard({ path, eventId, eventName, timeZone, onCount }: {
  path: string; eventId: string; eventName: string; timeZone: string; onCount: (count: number) => void;
}) {
  const [linking, setLinking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [revision, setRevision] = useState(0);
  const [summary, setSummary] = useState<{ tasks: WeddingTask[]; total: number }>();
  const [failed, setFailed] = useState(false);
  const [done, setDone] = useState<TaskList>();
  const [busyTask, setBusyTask] = useState("");
  const today = taskToday(timeZone);
  const [options, setOptions] = useState<TaskOptions>();
  const showToast = useWorkspaceToast();
  const eventQuery = `?eventId=${encodeURIComponent(eventId)}`;

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      apiRequest<{ tasks: WeddingTask[]; total: number }>(`${path}/due-next${eventQuery}`, undefined, controller.signal),
      apiRequest<TaskList>(`${path}${eventQuery}&status=done`, undefined, controller.signal),
    ]).then(([data, completed]) => {
      if (!controller.signal.aborted) { setSummary(data); setDone(completed); onCount(data.total); setFailed(false); }
    })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [path, eventQuery, revision, onCount]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<TaskOptions>(`${path}/options`, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setOptions(data); })
      .catch(() => {
        if (!controller.signal.aborted) showToast({ tone: "error", message: "Couldn’t load owner and event options." });
      });
    return () => controller.abort();
  }, [path, showToast]);

  async function toggle(task: WeddingTask) {
    if (busyTask) return;
    setBusyTask(task.id);
    try {
      await apiRequest(`${path}/${task.id}`, { expectedRevision: task.revision, status: task.status === "done" ? "todo" : "done" }, undefined, "PATCH");
    } catch (error) {
      showToast({ tone: "error", message: authErrorMessage(error) });
    } finally {
      setBusyTask("");
      setRevision((value) => value + 1);
    }
  }

  const tasks = [...(summary?.tasks.slice(0, 3) ?? []), ...(done?.tasks.slice(0, 1) ?? [])];
  return <section className="event-detail-card">
    <header><h2>{eventName} tasks</h2><Link className="overview-text-action" to={path + eventQuery}>See all</Link></header>
    <p>Checklist linked to this event</p>
    {failed ? <p>Couldn’t load tasks. <button type="button" className="event-detail-back"
      onClick={() => setRevision((value) => value + 1)}>Retry</button></p>
      : !summary ? <CompactListSkeleton label="Loading event tasks" />
      : tasks.length ? <ul className="overview-rows overview-task-rows event-details-task-rows">{tasks.map((task) => {
        const overdue = task.status !== "done" && task.dueDate && task.dueDate < today;
        const owner = options?.owners.find(({ id }) => id === task.assigneeId)?.name;
        const dueDate = task.dueDate && new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(task.dueDate));
        return <li key={task.id}>
          <input type="checkbox" className="overview-check" checked={task.status === "done"} disabled={Boolean(busyTask)}
            aria-label={`${task.status === "done" ? "Reopen" : "Complete"} ${task.title}`} onChange={() => void toggle(task)} />
          <div><h3>{task.status === "done" ? <s>{task.title}</s> : task.title}</h3>
            <p>{[owner ?? (task.assigneeId ? "Assigned" : "Unassigned"), dueDate && `Due ${dueDate}`].filter(Boolean).join(" · ")}</p></div>
          <span className="overview-tag" data-tone={overdue ? "red" : task.status === "done" ? "green" : "neutral"}>{overdue ? "Overdue" : taskLabels[task.status]}</span>
        </li>;
      })}</ul> : <p className="event-details-empty">Add a task to plan this event.</p>}
    <footer className="event-details-card-footer">
      <span>{summary && done ? `${summary.total} open · ${done.total} done` : ""}</span>
      <details className="event-guest-options event-task-footer-menu" onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
      }} onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.currentTarget.open = false;
          event.currentTarget.querySelector("summary")?.focus();
        }
      }}>
        <summary className="overview-text-action">+ Add task</summary>
        <div className="event-guest-options-items">
          <button type="button" onClick={() => setLinking(true)}><Icon name="link" /> Link existing task</button>
          <button type="button" onClick={() => setAdding(true)}><Icon name="add" /> Add new task</button>
        </div>
      </details>
    </footer>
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
