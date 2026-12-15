import { GallerySkeleton } from "../gallery/PhotoGallery.js";
import { LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { GuestTableSkeleton } from "../guests/GuestTableSkeleton.js";
import "./workspace-skeletons.css";

export type WorkspaceView = "overview" | "events" | "event" | "tasks" | "guests" | "budget" | "vendor" | "organizers" | "schedule" | "coming-soon" | "gallery";

const labels: Record<WorkspaceView, string> = {
  overview: "wedding overview", events: "events", event: "event details", tasks: "tasks", guests: "guest directory",
  budget: "budget and vendors", vendor: "vendor details", organizers: "wedding team", schedule: "day-of schedule",
  "coming-soon": "workspace page", gallery: "photo gallery",
};

export function SkeletonLines({ widths = ["72%", "90%", "56%"] }: { widths?: string[] }) {
  return <div className="workspace-shimmer-lines">{widths.map((width, index) => <SkeletonBlock key={index} width={width} />)}</div>;
}

export function CompactListSkeleton({ label }: { label: string }) {
  return <LoadingSkeleton label={label}>
    <div className="workspace-shimmer-compact-list">
      {[0, 1, 2].map((row) => <div key={row}><SkeletonBlock width="36px" height={38} /><SkeletonLines widths={["64%", "43%"]} /></div>)}
    </div>
  </LoadingSkeleton>;
}

function StatsSkeleton({ budget = false }: { budget?: boolean }) {
  return <div className={budget ? "budget-stats workspace-shimmer-grid" : "overview-stats"}>
    {[0, 1, 2, 3].map((item) => <div key={item} className={budget ? "budget-card budget-stat workspace-shimmer-surface" : "overview-stat"}>
      <SkeletonBlock width="60%" height={12} />
      <SkeletonBlock width="50%" height={26} />
      <SkeletonBlock width="72%" height={12} />
    </div>)}
  </div>;
}

export function EventRowsSkeleton({ label = "Loading events" }: { label?: string }) {
  return <LoadingSkeleton label={label}>
    <ul className="events-live-list">
      {[0, 1, 2].map((row) => <li key={row} className="events-live-row">
        <div className="events-live-date"><SkeletonLines widths={["60%", "75%"]} /></div>
        <div className="events-live-thumb"><SkeletonBlock height={74} /></div>
        <div className="events-live-description"><SkeletonLines /></div>
        <div className="events-live-rsvp"><SkeletonLines widths={["95%", "100%"]} /></div>
        <SkeletonBlock width="min(100%, 148px)" height={34} />
      </li>)}
    </ul>
  </LoadingSkeleton>;
}

export function TaskTableSkeleton() {
  const widths = ["72%", "65%", "70%", "64%", "68%", "18px"];
  return <LoadingSkeleton className="task-table-wrap" label="Loading tasks">
    <table className="task-table">
      <thead><tr>{widths.map((width, col) => <th key={col}><SkeletonBlock width={width} height={12} /></th>)}</tr></thead>
      <tbody>{[0, 1, 2, 3, 4].map((row) => <tr key={row}>
        {widths.map((width, col) => <td key={col}><SkeletonBlock width={width} height={col === 4 ? 22 : 15} /></td>)}
      </tr>)}</tbody>
    </table>
  </LoadingSkeleton>;
}

export function ScheduleRowsSkeleton() {
  return <LoadingSkeleton className="schedule-card workspace-shimmer-surface" label="Loading schedule cues">
    <ul className="schedule-cues workspace-shimmer-cues">
      {[0, 1, 2, 3].map((row) => <li key={row}>
        <SkeletonBlock width="70%" height={12} /><SkeletonLines widths={["45%", "67%"]} /><SkeletonBlock width="20px" height={20} />
      </li>)}
    </ul>
  </LoadingSkeleton>;
}

export function OrganizerRowsSkeleton() {
  return <LoadingSkeleton className="organizers-section" label="Loading wedding team">
    <header><SkeletonBlock width="120px" height={20} /><SkeletonBlock width="100px" height={12} /></header>
    <ul className="organizers-card organizers-list workspace-shimmer-surface">
      {[0, 1, 2].map((row) => <li key={row}>
        <SkeletonBlock width="42px" height={42} /><div className="organizers-person"><SkeletonLines widths={["42%", "65%"]} /></div>
        <SkeletonBlock width="78px" height={22} />
      </li>)}
    </ul>
  </LoadingSkeleton>;
}

export function WorkspaceContentSkeleton({ view }: { view: WorkspaceView }) {
  if (view === "gallery") return <GallerySkeleton />;
  const overview = view === "overview";
  const event = view === "event";
  const events = view === "events";
  return <LoadingSkeleton label={`Loading ${labels[view]}`}>
    <div className="workspace-shimmer-content">
      {overview || event || events ? <div className={overview ? "overview-heading overview-hero" : `events-design-hero${event ? " event-details-hero" : ""}`}>
        <div className="workspace-shimmer-hero">
          <SkeletonBlock width="200px" height={24} /><SkeletonBlock width="90%" height={36} />
          <SkeletonLines widths={["95%", "68%"]} />
          <div className="workspace-shimmer-inline"><SkeletonBlock width="145px" height={38} /><SkeletonBlock width="164px" height={38} /></div>
        </div>
      </div> : <div className="workspace-shimmer-heading">
        <div className="workspace-shimmer-lines"><SkeletonBlock width="min(340px, 70vw)" height={36} /><SkeletonBlock width="min(430px, 74vw)" /></div>
        {view !== "coming-soon" && <SkeletonBlock width="115px" height={38} />}
      </div>}
      {overview || event ? <>
        {overview && <div className="overview-quick-actions">{[0, 1, 2, 3, 4].map((item) => <SkeletonBlock key={item} width="110px" height={34} />)}</div>}
        <StatsSkeleton />
        <div className="overview-panels">
          {[0, 1, 2, 3].map((item) => <div className="overview-panel" key={item}>
            <SkeletonBlock width="52%" height={23} />
            <CompactListSkeleton label="" />
          </div>)}
        </div>
      </> : events ? <><SkeletonBlock width="min(380px, 100%)" height={40} /><EventRowsSkeleton label="" /></>
        : view === "tasks" ? <><SkeletonBlock width="min(350px, 100%)" height={42} /><TaskTableSkeleton /></>
        : view === "guests" ? <><StatsSkeleton /><SkeletonBlock width="220px" height={42} /><SkeletonBlock height={70} /><GuestTableSkeleton byEvent={false} /></>
        : view === "schedule" ? <><SkeletonBlock width="min(250px, 100%)" height={34} /><SkeletonBlock width="180px" height={20} /><ScheduleRowsSkeleton /></>
        : view === "organizers" ? <><SkeletonBlock height={46} /><OrganizerRowsSkeleton /></>
        : view === "coming-soon" ? <div className="overview-coming-soon-body workspace-shimmer-placeholder"><div className="overview-coming-soon-card"><SkeletonLines /></div></div>
        : <>
          {view === "budget" && <StatsSkeleton budget />}
          <div className="budget-overview-grid workspace-shimmer-pair">
            {[0, 1].map((card) => <div key={card} className="budget-card workspace-shimmer-surface workspace-shimmer-budget-card"><SkeletonLines /></div>)}
          </div>
          <div className="budget-card workspace-shimmer-surface"><CompactListSkeleton label="" /></div>
        </>}
    </div>
  </LoadingSkeleton>;
}
