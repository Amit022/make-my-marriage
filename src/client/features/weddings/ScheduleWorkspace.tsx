import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { eventCueTags, type ScheduleCue } from "../../../shared/contracts/event-cue.js";
import type { WeddingSummary } from "../../../shared/contracts/wedding.js";
import { FormSelect } from "../../components/FormSelect.js";
import { Icon } from "../../components/Icon.js";
import { SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { ScheduleRowsSkeleton } from "./WorkspaceSkeletons.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { CueDialog } from "../events/EventCues.js";
import { eventDayLabel, eventInstant, eventTimeLabel, eventZoneLabel, localEventTime } from "../events/event-time.js";

type ScheduleData = {
  cues: ScheduleCue[];
  events: { id: string; name: string; startsAt: string; timeZone: string }[];
};

export default function ScheduleWorkspace({ wedding }: { wedding: WeddingSummary }) {
  const base = `/weddings/${wedding.id}`;
  const [data, setData] = useState<ScheduleData>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [day, setDay] = useState("");
  const [eventId, setEventId] = useState("");
  const [editor, setEditor] = useState<ScheduleCue | "new">();
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<ScheduleData>(`${base}/schedule`, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) { setData(data); setError(""); } })
      .catch((error) => { if (!controller.signal.aborted) setError(authErrorMessage(error)); });
    return () => controller.abort();
  }, [base, revision]);

  const dateOf = (instant: string) => localEventTime(instant, wedding.timeZone).date;
  const dates = [...new Set([wedding.weddingDate, ...(data?.events.map(({ startsAt }) => dateOf(startsAt)) ?? []),
    ...(data?.cues.map(({ startsAt }) => dateOf(startsAt)) ?? [])])].sort();
  const selectedDay = dates.includes(day) ? day : dates[0];
  const cues = data?.cues.filter((cue) => dateOf(cue.startsAt) === selectedDay) ?? [];
  const editing = editor === "new" ? undefined : editor;
  const linked = editing ? editing.eventId : eventId;
  const event = data?.events.find(({ id }) => id === linked);
  const zone = event?.timeZone ?? wedding.timeZone;
  const defaults = {
    name: event?.name ?? wedding.displayName,
    startsAt: eventInstant(selectedDay, "09:00", zone) ?? `${selectedDay}T09:00:00Z`,
    timeZone: zone,
  };

  return <section className="schedule-workspace" aria-labelledby="schedule-heading">
    <header className="schedule-heading"><div><h1 id="schedule-heading">Day-of Schedule</h1>
      <p>See what’s happening across your wedding and keep the planning team in sync.</p></div>
      {data && <div className="schedule-toolbar">
        <FormSelect aria-label="Event for new cue" value={eventId} onChange={(event) => setEventId(event.target.value)}>
          <option value="">Wedding-wide</option>
          {data.events.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </FormSelect>
        {cues.length > 0 && <button type="button" className="button button-primary" onClick={() => setEditor("new")}><Icon name="add" /> Add cue</button>}
      </div>}
    </header>
    {error ? <section className="schedule-card"><p role="alert">{error}</p>
      <button type="button" className="button button-secondary" onClick={() => setRevision((value) => value + 1)}>Retry</button></section>
      : !data ? <><div className="schedule-day-bar"><div className="workspace-shimmer-inline"><SkeletonBlock width="76px" height={34} /><SkeletonBlock width="76px" height={34} /></div></div><SkeletonBlock width="180px" height={20} /><ScheduleRowsSkeleton /></>
        : <>
          <div className="schedule-toolbar schedule-day-bar">
            <div className="schedule-days" role="group" aria-label="Schedule date">
              {dates.map((date) => <button className="button button-secondary" type="button" key={date} aria-pressed={selectedDay === date} onClick={() => setDay(date)}>
                {new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(date))}
              </button>)}
            </div>
            <span><Icon name="schedule" /> {eventZoneLabel(wedding.timeZone)}</span>
          </div>
          <header className="schedule-date-heading"><h2>{eventDayLabel(selectedDay)}</h2><span>{cues.length} {cues.length === 1 ? "cue" : "cues"}</span></header>
          <section className="schedule-card">
            {cues.length ? <ul className="schedule-cues">{cues.map((cue) => {
              const tag = cue.tag && eventCueTags[cue.tag];
              return <li key={cue.id}>
                <time dateTime={cue.startsAt}>{eventTimeLabel(cue.startsAt, wedding.timeZone)}</time>
                <div className="schedule-cue-copy">
                  <div className="schedule-cue-title"><h3>{cue.title}</h3>
                    <span className="overview-tag" data-tone="neutral">{cue.eventId
                      ? <Link to={`${base}/events/${cue.eventId}`}>{cue.eventName}</Link> : "Wedding-wide"}</span>
                    {tag && <span className="overview-tag" data-tone={cue.tag === "highlight" ? "rose" : "neutral"}>{tag.label}</span>}
                  </div>
                  {cue.notes && <p>{cue.notes}</p>}
                  {(cue.location || cue.contact) && <p className="schedule-cue-meta">
                    {cue.location && <span><Icon name="location_on" /> {cue.location}</span>}
                    {cue.contact && <span><Icon name="person" /> {cue.contact}</span>}
                  </p>}
                </div>
                <button type="button" className="button button-secondary" aria-label={`Edit ${cue.title}`} onClick={() => setEditor(cue)}><Icon name="edit" /></button>
              </li>;
            })}</ul> : <div className="schedule-empty">
              <span className="schedule-empty-icon"><Icon name="schedule" /></span>
              <h3>No cues scheduled for this day</h3>
              <p>Add vendor arrivals, check-out timings, or farewell brunch cues for {eventDayLabel(selectedDay)}.</p>
              <button type="button" className="button button-primary" onClick={() => setEditor("new")}><Icon name="add" /> Add cue</button>
            </div>}
          </section>
        </>}
    {editor && <CueDialog event={defaults} path={linked ? `${base}/events/${linked}/cues` : `${base}/schedule`}
      zone={eventZoneLabel(zone)} scheduleScope={event?.name ?? "Wedding-wide"} cue={editing} onClose={() => setEditor(undefined)} onSaved={() => {
        setEditor(undefined);
        setRevision((value) => value + 1);
      }} />}
  </section>;
}
