import { useEffect, useState, type FormEvent } from "react";
import { eventCueInput, eventCueTags, type EventCue } from "../../../shared/contracts/event-cue.js";
import type { WeddingEvent } from "../../../shared/contracts/event.js";
import { FormSelect } from "../../components/FormSelect.js";
import { Icon } from "../../components/Icon.js";
import { LoadingAction, LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { EventDialog } from "./EventsWorkspace.js";
import { eventDayLabel, eventInstant, eventTimeLabel, localEventTime } from "./event-time.js";

export function EventCues({ event, path, zone, onCount }: {
  event: WeddingEvent; path: string; zone: string; onCount: (count: number) => void;
}) {
  const [cues, setCues] = useState<EventCue[]>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<EventCue | "new" | null>(null);
  const showToast = useWorkspaceToast();
  const eventDate = localEventTime(event.startsAt, event.timeZone).date;

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{ cues: EventCue[] }>(path, undefined, controller.signal)
      .then(({ cues }) => {
        if (!controller.signal.aborted) { setCues(cues); onCount(cues.length); }
      })
      .catch((error) => { if (!controller.signal.aborted) setError(authErrorMessage(error)); });
    return () => controller.abort();
  }, [path, attempt, onCount]);

  return <section className="event-detail-card event-cue-card">
    <header className="event-cue-header">
      <h2>Run of show</h2>
      {cues && <span className="overview-tag" data-tone="rose">{cues.length} {cues.length === 1 ? "cue" : "cues"}</span>}
    </header>
    <p>Key cues for {event.location.name}</p>
    {error ? <p role="alert">{error} <button type="button" className="overview-text-action" onClick={() => {
      setError("");
      setAttempt((value) => value + 1);
    }}>Retry</button></p> : !cues ? <LoadingSkeleton label="Loading cues"><SkeletonBlock width="70%" /></LoadingSkeleton>
      : cues.length ? <ul className="event-cue-rows">{cues.map((cue) => {
        const cueDate = localEventTime(cue.startsAt, event.timeZone).date;
        const tag = cue.tag && eventCueTags[cue.tag];
        return <li key={cue.id}>
          <button type="button" className="event-cue-row" aria-label={`Edit ${cue.title}`} onClick={() => setEditing(cue)}>
            <time dateTime={cue.startsAt}>{eventTimeLabel(cue.startsAt, event.timeZone)}
              {cueDate !== eventDate && <small>{eventDayLabel(cueDate)}</small>}</time>
            <span className="event-cue-copy"><strong>{cue.title}</strong>{cue.notes && <span>{cue.notes}</span>}</span>
            {tag && <span className="overview-tag" data-tone={tag.tone}>{tag.label}</span>}
          </button>
        </li>;
      })}</ul> : <p className="event-details-empty">Add a cue to start planning the order of events.</p>}
    <footer className="event-details-card-footer"><span>All times in {zone}</span>
      <button type="button" className="overview-text-action" aria-haspopup="dialog" onClick={() => setEditing("new")}>+ Add cue</button>
    </footer>
    {editing && <CueDialog event={event} path={path} zone={zone} cue={editing === "new" ? undefined : editing}
      onClose={() => setEditing(null)} onSaved={() => {
        setEditing(null);
        setError("");
        setAttempt((value) => value + 1);
        showToast({ tone: "success", message: editing === "new" ? "Cue added." : "Cue updated." });
      }} />}
  </section>;
}

export function CueDialog({ event, path, zone, cue, scheduleScope, onClose, onSaved }: {
  event: Pick<WeddingEvent, "name" | "startsAt" | "timeZone">; path: string; zone: string; cue?: EventCue; scheduleScope?: string; onClose: () => void; onSaved: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const defaults = localEventTime(cue?.startsAt ?? event.startsAt, event.timeZone);

  async function save(submit: FormEvent<HTMLFormElement>) {
    submit.preventDefault();
    if (pending) return;
    const fields = new FormData(submit.currentTarget);
    const startsAt = eventInstant(String(fields.get("date")), String(fields.get("time")), event.timeZone);
    if (!startsAt) { setError("Choose a valid date and time in the event’s time zone."); return; }
    const result = eventCueInput.safeParse({ title: fields.get("title"), notes: fields.get("notes"), location: fields.get("location"), contact: fields.get("contact"), tag: fields.get("tag") || null, startsAt });
    if (!result.success) { setError(result.error.issues[0].message); return; }
    setPending(true);
    setError("");
    try {
      if (cue) await apiRequest(`${path}/${cue.id}`, { ...result.data, expectedRevision: cue.revision }, undefined, "PATCH");
      else await apiRequest(path, result.data);
      onSaved();
    } catch (error) {
      setError(authErrorMessage(error));
      setPending(false);
    }
  }

  return <EventDialog title={cue ? "Edit cue" : "Add cue"} subtitle={scheduleScope ? undefined : `Plan a moment in ${event.name}.`}
    busy={pending} onClose={onClose} className={`event-cue-dialog task-dialog${scheduleScope ? " schedule-cue-dialog" : ""}`}>
    {scheduleScope && <div className="schedule-dialog-context">
      <span className="overview-tag" data-tone="rose"><Icon name="location_on" /> Scope: {scheduleScope}</span>
      <span><Icon name="schedule" /> {zone}</span>
    </div>}
    <form onSubmit={save}>
      <fieldset className="task-form-fields" disabled={pending}>
        <label>Cue title <span aria-hidden="true">*</span>
          <input name="title" required maxLength={160} autoFocus defaultValue={cue?.title} placeholder="e.g. Doors & welcome drinks" />
        </label>
        <div className="task-form-row">
          <label>Date <span aria-hidden="true">*</span><input type="date" name="date" required defaultValue={defaults.date} /></label>
          <label>Time <span aria-hidden="true">*</span><input type="time" name="time" required defaultValue={defaults.time} /></label>
        </div>
        {!scheduleScope && <p className="event-cue-timezone"><Icon name="schedule" /> {zone}</p>}
        <div className="task-form-row">
          <label>Location<input name="location" maxLength={160} defaultValue={cue?.location} /></label>
          <label>Contact person<input name="contact" maxLength={160} defaultValue={cue?.contact} /></label>
        </div>
        <div className={scheduleScope ? "schedule-notes-row" : undefined}><label><span className="task-label">Notes <small>Optional</small></span>
          <textarea name="notes" maxLength={1000} defaultValue={cue?.notes} placeholder="e.g. Courtyard bar opens · String quartet" />
        </label>
        <label><span className="task-label">Tag <small>Optional</small></span>
          <FormSelect name="tag" defaultValue={cue?.tag ?? ""}>
            <option value="">No tag</option>
            {Object.entries(eventCueTags).map(([id, tag]) => <option key={id} value={id}>{tag.label}</option>)}
          </FormSelect>
        </label>
        </div>
        {error && <p role="alert" className="wedding-field-error">{error}</p>}
      </fieldset>
      <footer className="event-dialog-actions">
        <button type="button" className="button button-secondary" onClick={onClose} disabled={pending}>Cancel</button>
        <button type="submit" className="button button-primary" disabled={pending}><LoadingAction pending={pending}>{cue ? "Save changes" : "Add cue"}</LoadingAction></button>
      </footer>
    </form>
  </EventDialog>;
}
