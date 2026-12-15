import { useState } from "react";
import { Icon } from "../../components/Icon.js";
import { EventDialog } from "../events/EventsWorkspace.js";

const views = [
  { label: "Overview", icon: "dashboard", badge: "" },
  { label: "Events", icon: "event", badge: "4" },
  { label: "Day-of Schedule", icon: "schedule", badge: "8" },
  { label: "Guests & RSVPs", icon: "group", badge: "184" },
  { label: "Budget & Vendors", icon: "account_balance_wallet", badge: "58%" },
] as const;

const celebrations = [
  ["Mehendi", "14 Nov · 2:00 PM", new URL("./preview-mehendi.jpg", import.meta.url).href],
  ["Sangeet Night", "14 Nov · 7:30 PM", new URL("./preview-sangeet.jpg", import.meta.url).href],
  ["Ceremony", "15 Nov · 4:30 PM", new URL("./preview-ceremony.jpg", import.meta.url).href],
] as const;

const taskRows = [
  ["Confirm stage lighting cues", "Meera"],
  ["Finalize baraat arrival time", "Arjun"],
  ["Send shuttle list to hotel", "Rohan"],
] as const;

const sampleRows = {
  "Day-of Schedule": [["Vendor arrival", "10:00 AM"], ["Mehendi begins", "2:00 PM"], ["Doors & welcome drinks", "7:15 PM"], ["Family performances", "8:00 PM"]],
  "Guests & RSVPs": [["Meera Nair", "Confirmed"], ["Vikram Kapoor", "Confirmed"], ["Priya Deshmukh", "Awaiting RSVP"]],
  "Budget & Vendors": [["Royal Courtyard Catering", "Partially paid"], ["Rhythm Craft Udaipur", "Payment due"], ["Darbar Heritage Palace", "Paid"]],
} as const;

type PreviewView = (typeof views)[number]["label"];

function PreviewCelebrations() {
  return <section className="landing-preview-card">
    <header><h3>Upcoming celebrations</h3><span>4 events</span></header>
    <div className="landing-preview-events">
      {celebrations.map(([name, time, photo]) => <article key={name}>
        <img src={photo} alt="" width={470} height={220} />
        <div><h4>{name}</h4><p>{time}</p></div>
      </article>)}
    </div>
  </section>;
}

function PreviewWorkspace({ view, setView, onExpand }: { view: PreviewView; setView: (view: PreviewView) => void; onExpand?: () => void }) {
  return <div className="landing-preview-workspace">
    <aside>
      <p className="landing-preview-wordmark">Make My Marriage</p>
      <div className="landing-preview-wedding">
        <div><strong>Ananya &amp; Rohan</strong><span className="landing-preview-pill">42d left</span></div>
        <p>14–16 Nov 2027 · Udaipur</p>
        <div><span>Readiness</span><strong>74%</strong></div>
        <progress value={74} max={100} aria-label="Sample wedding readiness" />
      </div>
      <nav aria-label="Sample workspace views">
        {views.map(({ label, icon, badge }) => <button key={label} type="button" aria-pressed={view === label} onClick={() => setView(label)}>
          <Icon name={icon} /><span>{label}</span>{badge && <small>{badge}</small>}
        </button>)}
      </nav>
      <p className="landing-preview-sidebar-foot"><span>Couple Admin</span><span>Synced</span></p>
    </aside>
    <div className="landing-preview-main">
      <header className="landing-preview-topbar">
        <div><strong>Ananya &amp; Rohan</strong><span>14–16 Nov 2027 · Udaipur</span></div>
        <div><span className="landing-preview-pill">Couple Admin</span><span>Ananya</span></div>
      </header>
      <div className="landing-preview-body">
        <header className="landing-preview-title">
          <div><h2>{view === "Overview" ? "Welcome back, Ananya" : view}</h2>
            <p>{view === "Overview" ? "Here’s what needs attention across your 4 celebrations." : "Sample wedding workspace"}</p></div>
          {onExpand && <button type="button" className="button button-secondary" onClick={onExpand}>Open full view <Icon name="open_in_full" /></button>}
        </header>
        {view === "Overview" && <>
          <div className="landing-preview-stats">
            {([["Confirmed RSVPs", "184/220"], ["Open tasks", "3"], ["Budget paid", "58%"], ["Schedule cues", "8"]] as const).map(([label, value]) =>
              <article key={label}><span>{label}</span><strong>{value}</strong></article>)}
          </div>
          <div className="landing-preview-overview">
            <PreviewCelebrations />
            <section className="landing-preview-card">
              <header><h3>Due this week</h3><span className="landing-preview-pill">1 overdue</span></header>
              <ul className="landing-preview-list">{taskRows.map(([title, owner]) => <li key={title}><span>{title}</span><span>{owner}</span></li>)}</ul>
            </section>
          </div>
        </>}
        {view === "Events" && <PreviewCelebrations />}
        {view !== "Overview" && view !== "Events" && <section className="landing-preview-card">
          <ul className="landing-preview-list">{sampleRows[view].map(([title, status]) => <li key={title}><span>{title}</span><span>{status}</span></li>)}</ul>
        </section>}
      </div>
    </div>
  </div>;
}

export function PlannerPreview() {
  const [view, setView] = useState<PreviewView>("Overview");
  const [expanded, setExpanded] = useState(false);

  return <section id="workspace" className="landing-preview" aria-label="Interactive wedding workspace preview">
    <div className="landing-preview-browser" aria-hidden="true">
      <div className="landing-browser-dots"><span /><span /><span /></div>
      <span className="landing-browser-address"><Icon name="lock" /> makemymarriage.app/ananya-rohan/overview</span>
      <span className="landing-preview-pill">Interactive preview</span>
    </div>
    <PreviewWorkspace view={view} setView={setView} onExpand={() => setExpanded(true)} />
    {expanded && <EventDialog title="Wedding workspace preview" subtitle="Explore Ananya & Rohan’s sample wedding." busy={false} onClose={() => setExpanded(false)}>
      <div className="landing-preview-expanded"><PreviewWorkspace view={view} setView={setView} /></div>
    </EventDialog>}
  </section>;
}
