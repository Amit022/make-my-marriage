import { useState } from "react";
import { Icon } from "../../components/Icon.js";
import { EventDialog } from "./EventsWorkspace.js";
import "./events-design-preview.css";

const sampleEvents = [
  {
    name: "Mehendi", day: 1, date: "Nov 14", photo: "mehendi", attending: 142, invited: 160,
    attire: "Festive Brights", tone: "neutral", time: "2:00 PM – 5:30 PM", venue: "Lakeview Lawn",
    description: "Afternoon henna artistry, marigold canopy lounges, folk acoustic set, and chilled saffron thandai by the water.",
  },
  {
    name: "Sangeet Night", day: 1, date: "Nov 14", photo: "sangeet", attending: 168, invited: 200,
    attire: "Royal Glam", tone: "rose", time: "7:30 PM – 11:45 PM", venue: "Darbar Hall",
    description: "Choreographed family performances, live Sufi-fusion ensemble, and late-night courtyard dancing under warm fairy lights.",
  },
  {
    name: "Wedding Ceremony", day: 2, date: "Nov 15", photo: "ceremony", attending: 184, invited: 220,
    attire: "Ivory & Gold", tone: "rose", time: "11:00 AM – 2:30 PM", venue: "Courtyard Pavilion",
    description: "Baraat welcome at the palace gates, varmala exchange, and sacred pheras beneath the rose-draped sandstone mandap.",
  },
  {
    name: "Grand Reception", day: 3, date: "Nov 16", photo: "reception", attending: 176, invited: 220,
    attire: "Black Tie", tone: "neutral", time: "7:00 PM – 11:00 PM", venue: "Royal Courtyard",
    description: "Candlelit five-course seated dinner, champagne toasts, string quartet, and lakeside fireworks finale.",
  },
] as const;

type PreviewEvent = (typeof sampleEvents)[number];
type PreviewDialog = { kind: "itinerary" } | { kind: "details" | "guests"; event: PreviewEvent };

function EventMetadata({ event }: { event: PreviewEvent }) {
  return <p className="events-design-meta">
    <span><Icon name="schedule" /> {event.time}</span>
    <span aria-hidden="true">·</span>
    <span><Icon name="location_on" /> {event.venue}</span>
  </p>;
}

export default function EventsDesignPreview() {
  const [day, setDay] = useState(0);
  const [dialog, setDialog] = useState<PreviewDialog>();
  const visibleEvents = day ? sampleEvents.filter((event) => event.day === day) : sampleEvents;

  return <section className="events-design" aria-labelledby="events-design-title">
    <header className="events-design-hero">
      <div className="events-design-hero-photo" aria-hidden="true" />
      <div className="events-design-hero-content">
        <div className="events-design-kicker"><span>Wedding celebrations</span><span>4 events · 3 days</span></div>
        <h1 id="events-design-title">Ceremonies <i>&amp;</i> Celebrations</h1>
        <p>Four curated moments across Udaipur—from sunlit lakeside Mehendi to the royal courtyard pheras and candlelit gala.</p>
        <div className="events-design-hero-actions">
          <button type="button" className="button button-secondary" disabled title="Available in Live events"><Icon name="add" /> Create event</button>
          <button type="button" className="button events-design-itinerary" onClick={() => setDialog({ kind: "itinerary" })}>
            Preview guest itinerary <Icon name="open_in_new" />
          </button>
        </div>
      </div>
    </header>

    <div className="events-design-toolbar">
      <div className="guest-tabs" role="group" aria-label="Filter celebrations by day">
        {["All events (4)", "Day 1 · Nov 14", "Day 2 · Nov 15", "Day 3 · Nov 16"].map((label, index) =>
          <button key={label} type="button" aria-pressed={day === index} onClick={() => setDay(index)}>{label}</button>)}
      </div>
      <span className="events-zone"><Icon name="schedule" /> India Standard Time (IST)</span>
    </div>

    <ul className="events-live-list">
      {visibleEvents.map((event) => <li className="events-live-row" key={event.name}>
        <div className="events-live-date" data-featured={event.photo === "ceremony"}><span>NOV</span><strong>{event.date.slice(4)}</strong></div>
        <div className="events-live-thumb" aria-hidden="true"><div className="events-design-photo" data-photo={event.photo} /></div>
        <div className="events-live-description">
          <div className="events-live-title"><h2>{event.name}</h2>
            <span className="overview-tag" data-tone={event.tone}>{event.attire}</span>
            <span className="overview-tag" data-tone="neutral">Day {event.day}</span>
            <span className="overview-tag" data-tone="green">Upcoming</span>
          </div>
          <EventMetadata event={event} />
          <p className="events-design-description">{event.description}</p>
        </div>
        <div className="events-live-rsvp">
          <span>{event.attending} / {event.invited} RSVPs</span>
          <progress aria-label={`${event.name} guest confirmation`} value={event.attending} max={event.invited}
            className="events-design-progress" data-tone={event.photo === "ceremony" ? "burgundy" : "green"} />
        </div>
        <div className="events-live-actions">
          <button type="button" className="button button-primary" onClick={() => setDialog({ kind: "details", event })}>View details</button>
          <button type="button" className="button button-secondary" disabled title="Available in Live events">Edit</button>
          <button type="button" className="button button-secondary" aria-label={`Guest list for ${event.name}`}
            onClick={() => setDialog({ kind: "guests", event })}><Icon name="group" /></button>
        </div>
      </li>)}
    </ul>
    {dialog && <EventDialog title={dialog.kind === "itinerary" ? "Guest itinerary" : dialog.kind === "guests" ? `${dialog.event.name} guest list` : dialog.event.name}
      subtitle="Sample event data" busy={false} onClose={() => setDialog(undefined)}>
      <div className="events-design-dialog-body">
        {dialog.kind === "itinerary" ? <ul>{sampleEvents.map((event) => <li key={event.name}>
          <strong>{event.date} · {event.name}</strong><EventMetadata event={event} />
        </li>)}</ul> : dialog.kind === "guests" ? <p>{dialog.event.attending} of {dialog.event.invited} guests confirmed for {dialog.event.name}.</p>
          : <><EventMetadata event={dialog.event} /><p>{dialog.event.description}</p><p>Dress code · {dialog.event.attire}</p></>}
      </div>
    </EventDialog>}
  </section>;
}
