import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { EventList, EventView, WeddingEvent, WeddingEventDetails } from "../../../shared/contracts/event.js";
import type { WeddingSummary } from "../../../shared/contracts/wedding.js";
import { Icon } from "../../components/Icon.js";
import { LoadingAction, LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { EventDetailPage } from "./EventDetailPage.js";
import { eventPhoto } from "./event-photos.js";
import { EventForm } from "./EventForm.js";
import { eventDayLabel, eventTimeLabel, eventZoneLabel, localEventTime } from "./event-time.js";
import "./events.css";
import "./events-design-preview.css";

export type EventPage = { mode: "list" | "new" | "view" | "edit"; id?: string };

export function EventDialog({ title, subtitle, onClose, busy, className = "", children }: {
  title: string; subtitle?: string; onClose: () => void; busy: boolean; className?: string; children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} className={`wedding-dialog event-dialog ${className}`} aria-labelledby="event-dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}>
      <header className="event-dialog-header">
        <div>
          <h2 id="event-dialog-title">{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <button type="button" className="event-dialog-close" aria-label="Close" disabled={busy} onClick={onClose}>
          <Icon name="close" />
        </button>
      </header>
      {children}
    </dialog>
  );
}

function eventRange(event: WeddingEvent, timeZone: string) {
  const start = eventTimeLabel(event.startsAt, timeZone);
  if (!event.endsAt) return start;
  const end = eventTimeLabel(event.endsAt, timeZone);
  const startDay = localEventTime(event.startsAt, timeZone).date;
  const endDay = localEventTime(event.endsAt, timeZone).date;
  return startDay === endDay ? `${start} – ${end}` : `${start} – ${end} (${eventDayLabel(endDay)})`;
}

export function EventsWorkspace({ wedding, page, admin }: { wedding: WeddingSummary; page: EventPage; admin: boolean }) {
  const base = `/weddings/${wedding.id}/events`;
  const navigate = useNavigate();
  const { state, search } = useLocation();
  const shareSchedule = new URLSearchParams(search).get("schedule") === "share";
  const returnToDetails = page.mode === "edit" && state?.fromEventDetails === true;
  const showingDetails = page.mode === "view" || returnToDetails;
  const notify = useWorkspaceToast();
  const [dayFilter, setDayFilter] = useState("");
  const [showItinerary, setShowItinerary] = useState(false);
  const [view, setView] = useState<EventView>("upcoming");
  const [result, setResult] = useState<EventList>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [deleting, setDeleting] = useState<WeddingEvent>();
  const [deleteError, setDeleteError] = useState("");
  const [selected, setSelected] = useState<WeddingEventDetails>();
  const [selectionError, setSelectionError] = useState("");
  const selectedId = page.id;
  const event = selected?.id === selectedId ? selected : undefined;

  useEffect(() => {
    if (showingDetails) return;
    const controller = new AbortController();
    apiRequest<EventList>(`${base}?state=${view}&includeTotal=true&includeRsvps=true`, undefined, controller.signal)
      .then((list) => { if (!controller.signal.aborted) setResult(list); })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setError(authErrorMessage(failure)); });
    return () => controller.abort();
  }, [base, view, revision, showingDetails]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    apiRequest<WeddingEventDetails>(`${base}/${selectedId}`, undefined, controller.signal)
      .then((record) => { if (!controller.signal.aborted) setSelected(record); })
      .catch((failure: unknown) => { if (!controller.signal.aborted) setSelectionError(authErrorMessage(failure)); });
    return () => controller.abort();
  }, [base, selectedId, revision]);

  function refresh() {
    setError("");
    setDayFilter("");
    setResult(undefined);
    setRevision((current) => current + 1);
  }

  function close() {
    if (returnToDetails && selectedId) {
      navigate(`${base}/${selectedId}`, { replace: true });
      return;
    }
    setSelected(undefined);
    setSelectionError("");
    navigate(base, { replace: true });
  }

  function onSaved(saved: WeddingEvent) {
    if (returnToDetails) {
      setSelected((current) => current?.id === saved.id ? { ...current, ...saved } : current);
      notify({ tone: "success", message: "Event updated." });
      close();
      return;
    }
    const nextView = Date.parse(saved.endsAt ?? saved.startsAt) < Date.now() ? "past" : "upcoming";
    setView(nextView);
    refresh();
    notify({ tone: "success", message: page.mode === "edit" ? "Event updated." : "Event created." });
    close();
  }

  async function loadMore() {
    if (!result?.nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await apiRequest<EventList>(`${base}?state=${view}&includeTotal=true&includeRsvps=true&cursor=${encodeURIComponent(result.nextCursor)}`);
      setResult((current) => current === result
        ? { ...page, events: [...new Map([...current.events, ...page.events].map((event) => [event.id, event])).values()] }
        : current);
    } catch (failure) {
      notify({ tone: "error", message: authErrorMessage(failure) });
    } finally {
      setLoadingMore(false);
    }
  }

  async function deleteEvent() {
    if (!deleting || busy) return;
    setBusy(true);
    setDeleteError("");
    try {
      await apiRequest(`${base}/${deleting.id}`, { confirm: true }, undefined, "DELETE");
      notify({ tone: "success", message: "Event deleted." });
      setDeleting(undefined);
      refresh();
      close();
    } catch (failure) {
      setDeleteError(authErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const formDialog = (page.mode === "new" || page.mode === "edit") && (
      <EventDialog key={`${page.mode}-${selectedId ?? ""}`}
        title={page.mode === "edit" ? "Edit event" : "Create event"}
        subtitle="Only the event name, date, start time, and venue are required." busy={busy} onClose={close}>
        {page.mode === "new" || event ? (
          <EventForm apiPath={base} defaultZone={wedding.timeZone} event={event} onCancel={close} onBusy={setBusy} onSaved={onSaved} />
        ) : <EventDetailsLoading error={selectionError} />}
      </EventDialog>
  );
  const deleteDialog = deleting && (
    <EventDialog title="Delete event?" busy={busy} onClose={() => setDeleting(undefined)} className="event-delete-dialog">
      <div className="event-detail-body">
        <p><strong>{deleting.name}</strong> will be removed from the wedding schedule and guest event views.</p>
        {deleteError && <p role="alert" className="wedding-field-error">{deleteError}</p>}
      </div>
      <footer className="event-dialog-actions">
        <button type="button" className="button button-secondary" disabled={busy} onClick={() => setDeleting(undefined)}>Cancel</button>
        <button type="button" className="button button-primary" disabled={busy} onClick={deleteEvent}>
          <LoadingAction pending={busy}>Delete event</LoadingAction>
        </button>
      </footer>
    </EventDialog>
  );

  if (showingDetails) {
    return <>
      {event ? <EventDetailPage key={event.id} event={event} base={base} admin={admin}
        onDelete={() => { setDeleteError(""); setDeleting(event); }}
        onGuestAdded={() => setRevision((value) => value + 1)}
        onStreamSaved={(saved) => setSelected((current) => current?.id === saved.id ? { ...current, ...saved, stream: saved.stream } : current)} />
        : <><Link className="event-detail-back" to={base}><Icon name="arrow_back" /> Back to events</Link>
          <EventDetailsLoading error={selectionError} /></>}
      {formDialog}
      {deleteDialog}
    </>;
  }

  const days = new Map<string, EventList["events"]>();
  for (const event of result?.events ?? []) {
    const { date } = localEventTime(event.startsAt, wedding.timeZone);
    const group = days.get(date) ?? [];
    group.push(event);
    days.set(date, group);
  }

  const dateLabel = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });
  const total = result?.total ?? result?.events.length;
  const shownDays = [...days.keys()];

  function closeItinerary() {
    setShowItinerary(false);
    if (shareSchedule) navigate(base, { replace: true });
  }

  function scheduleText() {
    return [...days].flatMap(([date, rows]) => rows.map((row) =>
      `${eventDayLabel(date)} · ${row.name} · ${eventRange(row, wedding.timeZone)} · ${row.location.name}`)).join("\n");
  }

  return (
    <section className="events-workspace events-design events-live" aria-labelledby="events-heading">
      <header className="events-design-hero">
        <div className="events-design-hero-photo" aria-hidden="true" />
        <div className="events-design-hero-content">
          <div className="events-design-kicker"><span>Wedding celebrations</span>
            {total !== undefined && <span>{total} {total === 1 ? "event" : "events"}{!result?.nextCursor && ` · ${days.size} ${days.size === 1 ? "day" : "days"}`}</span>}
          </div>
          <h1 id="events-heading">Ceremonies <i>&amp;</i> Celebrations</h1>
          <p>Organize the ceremonies, venues, and celebrations for your wedding in {wedding.primaryLocation}.</p>
          <div className="events-design-hero-actions">
            <Link className="button button-secondary" to={`${base}/new`}><Icon name="add" /> Create event</Link>
            <button className="button events-design-itinerary" type="button" onClick={() => setShowItinerary(true)}>
              Preview guest itinerary <Icon name="open_in_new" />
            </button>
          </div>
        </div>
      </header>
      <div className="events-design-toolbar">
        <div className="guest-tabs" role="group" aria-label="Filter events by day">
          <button type="button" aria-pressed={!dayFilter} onClick={() => setDayFilter("")}>All events{total !== undefined && ` (${total})`}</button>
          {shownDays.map((date, index) => <button key={date} type="button" aria-pressed={dayFilter === date}
            onClick={() => setDayFilter(date)}>Day {index + 1} · {dateLabel.format(new Date(date))}</button>)}
        </div>
        <span className="events-zone"><Icon name="schedule" /> {eventZoneLabel(wedding.timeZone)}</span>
      </div>
      <div className="events-live-views">
        <div className="guest-tabs" role="group" aria-label="Event list view">
          {(["upcoming", "past"] as const).map((option) => <button key={option} type="button" aria-pressed={view === option}
            onClick={() => { if (view !== option) { setDayFilter(""); setResult(undefined); setError(""); setView(option); } }}>
            {option === "upcoming" ? "Upcoming" : "Past"}
          </button>)}
        </div>
        {page.mode === "list" && <Link className="event-detail-back" to={`${base}?preview=design`}>Sample events</Link>}
      </div>

      {error ? <div className="events-empty">
        <p role="alert">Couldn’t load events. {error}</p>
        <button className="button button-secondary" type="button" onClick={refresh}>Try again</button>
      </div> : !result ? (
        <LoadingSkeleton label="Loading events">
          <div className="events-loading">
            <SkeletonBlock width="190px" height={18} />
            {[0, 1, 2].map((row) => <SkeletonBlock key={row} height={86} />)}
          </div>
        </LoadingSkeleton>
      ) : days.size === 0 ? (
        <div className="events-empty"><Icon name="event" />
          <h2>{view === "upcoming" ? "No upcoming events" : "No past events"}</h2>
          <p>{view === "upcoming" ? "Add a ceremony, celebration, or any event on your wedding schedule." : "Past events will appear here once they’ve ended."}</p>
          {view === "upcoming" && <Link className="button button-primary" to={`${base}/new`}>Create event</Link>}
        </div>
      ) : (
        <>
          <ul className="events-live-list">
            {[...days].flatMap(([date, rows], index) => dayFilter && date !== dayFilter ? [] : rows.map((row) => {
              const counts = row.rsvpCounts;
              const invited = counts ? Object.values(counts).reduce((sum, count) => sum + count, 0) : 0;
              const attending = counts?.attending ?? 0;
              const photo = eventPhoto(row);
              const [month, day] = dateLabel.format(new Date(date)).split(" ");
              return <li key={row.id} className="events-live-row">
                <div className="events-live-date" data-featured={row.eventType === "ceremony"}><span>{month.toUpperCase()}</span><strong>{day}</strong></div>
                <div className="events-live-thumb" aria-hidden="true"><div className="events-design-photo" data-photo={photo} /></div>
                <div className="events-live-description">
                  <div className="events-live-title"><h2>{row.name}</h2><span className="overview-tag" data-tone="neutral">Day {index + 1}</span></div>
                  <p className="events-design-meta"><span><Icon name="schedule" /> {eventRange(row, wedding.timeZone)}</span><span><Icon name="location_on" /> {row.location.name}</span></p>
                  {row.description && <p className="events-design-description">{row.description}</p>}
                </div>
                <div className="events-live-rsvp">
                  <span>{counts ? `${attending} / ${invited} RSVPs` : "RSVPs unavailable"}</span>
                  <progress className="events-design-progress" data-tone={row.eventType === "ceremony" ? "burgundy" : "green"}
                    aria-label={`${row.name} confirmed RSVPs`} value={attending} max={invited || 1} />
                </div>
                <div className="events-live-actions">
                  <Link className="button button-primary" to={`${base}/${row.id}`}>View details</Link>
                  <Link className="button button-secondary" to={`${base}/${row.id}/edit`}>Edit</Link>
                  <Link className="button button-secondary" aria-label={`Guest list for ${row.name}`}
                    to={`/weddings/${wedding.id}/guests?eventId=${row.id}`}><Icon name="group" /></Link>
                </div>
              </li>;
            }))}
          </ul>
          {result.nextCursor && <button className="button button-secondary" type="button" disabled={loadingMore} onClick={loadMore}>
            <LoadingAction pending={loadingMore}>Load more events</LoadingAction>
          </button>}
        </>
      )}

      {(showItinerary || shareSchedule) && <EventDialog title={shareSchedule ? "Share schedule" : "Preview guest itinerary"}
        subtitle={result?.nextCursor ? "Showing loaded events. Load more to include the remaining events." : "Schedule preview"}
        busy={false} onClose={closeItinerary}>
        <div className="events-design-dialog-body">
          {days.size ? <p className="events-live-schedule">{scheduleText()}</p> : <p>No events to preview.</p>}
        </div>
        <footer className="event-dialog-actions">
          <button type="button" className="button button-secondary" onClick={closeItinerary}>Close</button>
          <button type="button" className="button button-primary" disabled={!days.size} onClick={async () => {
            try {
              await navigator.clipboard.writeText(scheduleText());
              notify({ tone: "success", message: "Schedule copied." });
            } catch { notify({ tone: "error", message: "Couldn’t copy the schedule." }); }
          }}>Copy schedule</button>
        </footer>
      </EventDialog>}
      {formDialog}
      {deleteDialog}
    </section>
  );
}

function EventDetailsLoading({ error }: { error: string }) {
  return <div className="event-detail-body">
    {error ? <p className="wedding-field-error" role="alert">{error}</p> : (
      <LoadingSkeleton label="Loading event">
        <div className="skeleton-stack"><SkeletonBlock width="65%" /><SkeletonBlock width="42%" /></div>
      </LoadingSkeleton>
    )}
  </div>;
}
