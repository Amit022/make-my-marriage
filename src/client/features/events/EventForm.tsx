import { useState, type FormEvent } from "react";
import { eventDetailsRequest, eventSuggestions, type EventDetails, type WeddingEvent } from "../../../shared/contracts/event.js";
import { weddingTimeZones } from "../../../shared/contracts/wedding.js";
import { FormSelect } from "../../components/FormSelect.js";
import { LoadingAction } from "../../components/LoadingSkeleton.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { eventInstant, eventZoneLabel, localEventTime } from "./event-time.js";
import "./events.css";

export function EventForm({ apiPath, defaultZone, event, onboardingDate, onBack, onCancel, onSaved, onBusy, finishingSetup, onCreate }: {
  onCreate?: (event: EventDetails) => Promise<void>;
  apiPath?: string; defaultZone: string; event?: WeddingEvent; onboardingDate?: string;
  onBack?: () => void; onCancel: () => void | Promise<void>; onSaved: (saved: WeddingEvent) => void | Promise<void>; finishingSetup?: boolean; onBusy?: (busy: boolean) => void;
}) {
  const start = event && localEventTime(event.startsAt, event.timeZone);
  const end = event?.endsAt && localEventTime(event.endsAt, event.timeZone);
  const initialAddress = event?.location.address ?? event?.location.mapUrl ?? "";
  const [name, setName] = useState(event?.name ?? "");
  const [eventType, setEventType] = useState<EventDetails["eventType"]>(event?.eventType ?? "custom");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [savedOnboardingEvent, setSavedOnboardingEvent] = useState<WeddingEvent>();
  const busy = saving || Boolean(finishingSetup);

  async function cancel() {
    try { await onCancel(); }
    catch (failure) { setError(authErrorMessage(failure)); }
  }

  async function submit(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    if (busy) return;
    if (savedOnboardingEvent) {
      setError("");
      try { await onSaved(savedOnboardingEvent); }
      catch (failure) { setError(authErrorMessage(failure)); }
      return;
    }
    const values = new FormData(submission.currentTarget);
    const field = (name: string) => String(values.get(name) ?? "").trim();
    const timeZone = onboardingDate ? defaultZone : field("timeZone");
    const date = field("date");
    const endTime = field("endTime");
    const startTime = field("startTime");
    const startsAt = event && start && event.timeZone === timeZone && start.date === date && start.time === startTime
      ? event.startsAt : eventInstant(date, startTime, timeZone);
    // Preserve an older multi-day event's end date when editing its time.
    const endDate = end && start && end.date !== start.date && date === start.date ? end.date : date;
    const endsAt = !endTime ? null : event && end && event.timeZone === timeZone && end.date === endDate && end.time === endTime
      ? event.endsAt : eventInstant(endDate, endTime, timeZone);
    if (!startsAt || (endTime && !endsAt)) {
      setError("Choose a valid date and time in the event’s time zone.");
      return;
    }
    const addressOrMap = field("addressOrMap");
    const isMap = /^[a-z][a-z\d+.-]*:\/\//i.test(addressOrMap);
    const location = event && initialAddress === addressOrMap
      ? { ...event.location, name: field("venue") }
      : { name: field("venue"), address: isMap ? null : addressOrMap || null, mapUrl: isMap ? addressOrMap : null };
    const result = eventDetailsRequest.safeParse({
      name, eventType, startsAt, endsAt, timeZone, location,
      description: field("description"), guestNotes: field("guestNotes"),
    });
    if (!result.success) {
      const issue = result.error.issues[0];
      setError(issue?.path.includes("mapUrl") ? "Enter a valid HTTP or HTTPS map link." : issue?.message ?? "Check the event details.");
      return;
    }
    setError("");
    setSaving(true);
    onBusy?.(true);
    try {
      if (onCreate) {
        await onCreate(result.data);
        return;
      }
      if (!apiPath) throw new Error("Missing event endpoint.");
      const saved = event
        ? await apiRequest<WeddingEvent>(`${apiPath}/${event.id}`, { ...result.data, expectedRevision: event.revision }, undefined, "PATCH")
        : await apiRequest<WeddingEvent>(apiPath, result.data);
      if (onboardingDate) setSavedOnboardingEvent(saved);
      await onSaved(saved);
    } catch (failure) {
      setError(authErrorMessage(failure));
    } finally {
      setSaving(false);
      onBusy?.(false);
    }
  }

  return (
    <form className="event-form" onSubmit={submit}>
      {onboardingDate && <header className="onboarding-card-heading">
        <button type="button" className="button button-secondary onboarding-skip" disabled={busy} onClick={() => void cancel()}>Skip for now</button>
        <p className="wedding-onboarding-step-label">Step 2 of 2 · Optional</p>
        <h2 id="onboarding-event-title">Create your first event</h2>
        <p>Add one celebration to start your schedule, or skip and set up events later.</p>
      </header>}
      <div className="event-form-fields">
        {!event && <fieldset className="event-suggestions">
          <legend>{onboardingDate ? "Quick suggestions" : "Quick suggestions (editable)"}</legend>
          <div>
            {eventSuggestions.map((suggestion) => <button key={suggestion.type} type="button" disabled={busy}
              aria-pressed={eventType === suggestion.type} onClick={() => {
                setEventType(suggestion.type);
                setName(suggestion.name);
              }}>{suggestion.name}</button>)}
            {!onboardingDate && <button type="button" className="event-custom-suggestion" disabled={busy} onClick={() => {
              setEventType("custom");
              setName("");
            }}>Start from scratch</button>}
          </div>
        </fieldset>}
        <label>
          <span>Event name <b aria-hidden="true">*</b>{!onboardingDate && <small className="event-guest-label">Shown to guests</small>}</span>
          <input name="name" value={name} onChange={(change) => setName(change.target.value)} autoFocus required maxLength={120} placeholder="e.g. Sangeet" />
        </label>
        <div className="event-form-row event-date-row">
          <label><span>Date <b aria-hidden="true">*</b></span><input name="date" type="date" required defaultValue={start?.date ?? onboardingDate} /></label>
          <label><span>Start time <b aria-hidden="true">*</b></span><input name="startTime" type="time" required defaultValue={start?.time} /></label>
          {!onboardingDate && <label><span>End time <small>Optional</small></span><input name="endTime" type="time" defaultValue={end ? end.time : ""} /></label>}
        </div>
        {!onboardingDate && <label>
          <span>Event time zone {!event && <small>Defaults to wedding time zone</small>}</span>
          <FormSelect name="timeZone" required defaultValue={event?.timeZone ?? defaultZone}>
            {weddingTimeZones.map((zone) => <option value={zone} key={zone}>{eventZoneLabel(zone)}</option>)}
          </FormSelect>
        </label>}
        <div className={onboardingDate ? undefined : "event-form-row"}>
          <label>
            <span>{onboardingDate ? "Venue" : "Venue or location name"} <b aria-hidden="true">*</b>{!onboardingDate && <small className="event-guest-label">Shown to guests</small>}</span>
            <input name="venue" required maxLength={160} defaultValue={event?.location.name} placeholder="e.g. Darbar Hall" />
          </label>
          {!onboardingDate && <label>
            <span>Address or map link <small>Optional</small></span>
            <input name="addressOrMap" maxLength={2048} defaultValue={initialAddress} placeholder="Enter an address or paste a map link" />
          </label>}
        </div>
        {!onboardingDate && <>
          <label>
            <span>Description <small>Optional</small></span>
            <textarea name="description" maxLength={2000} defaultValue={event?.description} placeholder="Evening music, family performances, and dinner…" />
          </label>
          <label>
            <span>Guest-facing notes <small className="event-guest-label">Shown to guests</small></span>
            <input name="guestNotes" maxLength={1000} defaultValue={event?.guestNotes} placeholder="e.g. Festive attire · Please arrive 15 minutes early" />
          </label>
        </>}
        {error && <p className="wedding-field-error" role="alert">{error}</p>}
      </div>
      <footer className="event-dialog-actions">
        {onboardingDate && onBack && <div className="onboarding-back-row">
          <button className="button button-secondary" type="button" onClick={onBack} disabled={busy}>← Back</button>
        </div>}
        <button className="button button-secondary" type="button" onClick={() => void cancel()} disabled={busy}>{onboardingDate ? "Skip & create workspace" : "Cancel"}</button>
        <button className="button button-primary" type="submit" disabled={busy} aria-busy={busy}>
          <LoadingAction pending={busy}>{event ? "Save changes" : onboardingDate ? savedOnboardingEvent ? "Continue to Overview" : "Create workspace ✓" : "Create event"}</LoadingAction>
        </button>
      </footer>
    </form>
  );
}
