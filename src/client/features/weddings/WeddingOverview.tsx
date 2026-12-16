import { PhotoGallery } from "../gallery/PhotoGallery.js";
import { DashboardBrand } from "./DashboardBrand.js";
import { ComingSoon, comingSoonPages, isComingSoonPage, type ComingSoonPage } from "./ComingSoon.js";
import { PlannerInviteDialog } from "./PartnerInvite.js";
import { EventForm } from "../events/EventForm.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { taskLabels, taskToday, type TaskOptions, type WeddingTask } from "../../../shared/contracts/task.js";
import { TaskDialog, TasksWorkspace } from "../tasks/TasksWorkspace.js";
import { lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { EventDialog, EventsWorkspace, type EventPage } from "../events/EventsWorkspace.js";
import { eventTimeLabel, localEventTime } from "../events/event-time.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { CompactListSkeleton, WorkspaceContentSkeleton } from "./WorkspaceSkeletons.js";
import type { EventList, WeddingEventDetails } from "../../../shared/contracts/event.js";
import { WeddingInvitationCard } from "../guests/WeddingInvitation.js";
import type { GuestDirectorySummary } from "../../../shared/contracts/guest.js";
import { GuestWorkspace, type GuestPage } from "../guests/GuestWorkspace.js";
import { RoleBadge } from "../../components/RoleBadge.js";
import { Icon } from "../../components/Icon.js";
import type { WeddingMembership, WeddingSummary } from "../../../shared/contracts/wedding.js";
import { formatWeddingDate } from "./WeddingOnboarding.js";
import "./wedding-overview.css";
import "./schedule.css";
import "../budget/budget.css";

const ScheduleWorkspace = lazy(() => import("./ScheduleWorkspace.js"));
const OrganizersWorkspace = lazy(() => import("./OrganizersWorkspace.js"));
const BudgetWorkspace = lazy(() => import("../budget/BudgetWorkspace.js"));
const EventsDesignPreview = lazy(() => import("../events/EventsDesignPreview.js"));

const navigation = [
  ["Plan & coordinate", [
    ["dashboard", "Overview", "wedding-overview"],
    ["event", "Events", "events"],
    ["task_alt", "Tasks", "tasks"],
    ["schedule", "Day-of Schedule", "schedule"],
  ]],
  ["Details & logistics", comingSoonPages.filter(({ id }) => id !== "wedding-page").map(({ icon, title, id }) => [icon, title, id] as const)],
  ["Guests & invitations", [
    ["group", "Guests & RSVPs", "guests"],
    ["web", "Wedding Page", "wedding-page"],
    ["photo_library", "Photo Gallery", "gallery"],
  ]],
  ["Finances & team", [
    ["account_balance_wallet", "Budget & Vendors", "budget"],
    ["group_add", "Organizers", "organizers"],
  ]],
] as const;

const actions = [
  ["event", "Create event"], ["add_task", "Add task"], ["person_add", "Add guest"],
  ["receipt_long", "Add expense"], ["group_add", "Invite organizer"],
];

const sampleEvents = [
  { name: "Mehendi", day: 14, time: "2:00 PM", place: "Lakeview Lawn", label: "142 / 160", tone: "green", invited: 160, confirmed: 142 },
  { name: "Sangeet", day: 14, time: "7:30 PM", place: "Darbar Hall", label: "168 / 200", tone: "neutral", invited: 200, confirmed: 168 },
  { name: "Wedding Ceremony", day: 15, time: "11:00 AM", place: "Courtyard Pavilion", label: "Live ready", tone: "rose", invited: 220, confirmed: 184 },
];
const sampleTasks = [
  { title: "Confirm DJ sound check", owner: "Arjun", due: 10, status: "In progress", overdue: true },
  { title: "Finalize seating plan", owner: "Ananya", due: 12, status: "To do" },
  { title: "Share the wedding itinerary", owner: "Meera", due: 11, status: "Done" },
];
const sampleNavBadges: Record<string, string> = {
  Events: "4", Tasks: "3 open", "Day-of Schedule": "6 cues",
  "Guests & RSVPs": "184/220", "Budget & Vendors": "58%", Organizers: "Admin",
};

function weddingCountdown(weddingDate: string, timeZone: string) {
  const fields = new Intl.DateTimeFormat("en", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const [year, month, day] = ["year", "month", "day"].map((type) => fields.find((part) => part.type === type)?.value);
  const days = (Date.parse(weddingDate) - Date.parse(`${year}-${month}-${day}`)) / 86_400_000;
  if (days === 0) return "Wedding day";
  if (days > 0) return `${days} ${days === 1 ? "day" : "days"} to go`;
  return undefined;
}

function PreviewAction({ children, className, icon }: { children: ReactNode; className?: string; icon?: string }) {
  return <button type="button" disabled className={className ?? "overview-text-action"}>
    {icon && <Icon name={icon} />}{children}
  </button>;
}

function Panel({ id, title, subtitle, action, actionPath, summary, footerAction, onFooterAction, children }: {
  id: string; title: string; subtitle: string; action: string; actionPath?: string; summary: string; footerAction: string; onFooterAction?: () => void; children: ReactNode;
}) {
  return (
    <section className="overview-panel" id={id} aria-labelledby={`${id}-title`}>
      <header>
        <div className="overview-panel-heading">
          <h2 id={`${id}-title`}>{title}</h2>
          {actionPath ? <Link className="overview-text-action" to={actionPath}>{action}</Link> : <PreviewAction>{action}</PreviewAction>}
        </div>
        <p>{subtitle}</p>
      </header>
      <div className="overview-panel-body">{children}</div>
      <footer className="overview-panel-footer"><span>{summary}</span>{onFooterAction ? <button type="button" className="overview-text-action" onClick={onFooterAction}>{footerAction}</button> : <PreviewAction>{footerAction}</PreviewAction>}</footer>
    </section>
  );
}

export function WeddingOverview({ wedding, settings, displayName, guestPage, eventPage, taskPage, budgetPage, organizersPage, schedulePage, galleryPage, comingSoonPage, role }: {
  wedding: WeddingSummary; settings: ReactNode; displayName: string; guestPage?: GuestPage; eventPage?: EventPage; taskPage?: boolean; budgetPage?: boolean; organizersPage?: boolean; schedulePage?: boolean; galleryPage?: boolean; comingSoonPage?: ComingSoonPage; role: WeddingMembership["role"];
}) {
  const [partnerStatus, setPartnerStatus] = useState(wedding.partnerStatus);
  const [inviteKind, setInviteKind] = useState<"partner" | "organizer" | null>(null);
  const { hash, pathname, search, state } = useLocation();
  const [openMenuPath, setOpenMenuPath] = useState<string>();
  const mobileMenuOpen = openMenuPath === pathname;
  const sidebarId = useId();
  const main = useRef<HTMLElement>(null);
  const [eventTitleSlot, setEventTitleSlot] = useState<HTMLDivElement | null>(null);
  const [eventActionsSlot, setEventActionsSlot] = useState<HTMLDivElement | null>(null);
  const [sampleDashboard, setSample] = useState(() => new URLSearchParams(search).get("preview") === "sample");
  const [dialog, setDialog] = useState<"event" | "task" | "guest-preview" | null>(null);
  const [eventBusy, setEventBusy] = useState(false);
  const [eventRevision, setEventRevision] = useState(0);
  const [taskRevision, setTaskRevision] = useState(0);
  const [taskOptions, setTaskOptions] = useState<TaskOptions>();
  const showToast = useWorkspaceToast();
  useEffect(() => {
    const target = hash ? document.getElementById(hash.slice(1)) : undefined;
    if (target && main.current?.contains(target)) {
      target.scrollIntoView({ block: "start", behavior: "instant" });
    } else {
      main.current?.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [pathname, hash]);
  const workspacePath = `/weddings/${encodeURIComponent(wedding.id)}`;
  const budgetPath = `${workspacePath}/budget`;
  const guestsPath = `${workspacePath}/guests`;
  const tasksPath = `${workspacePath}/tasks`;
  const eventsPath = `${workspacePath}/events`;
  const galleryGuestPreview = galleryPage && new URLSearchParams(search).get("preview") === "guest";
  const overview = !guestPage && !eventPage && !taskPage && !budgetPage && !organizersPage && !schedulePage && !galleryPage && !comingSoonPage;
  const eventDetailLayout = eventPage?.mode === "view" || (eventPage?.mode === "edit" && state?.fromEventDetails === true);
  const eventListPage = Boolean(eventPage && !eventDetailLayout);
  const modern = overview || eventListPage || eventDetailLayout || taskPage || guestPage || budgetPage || organizersPage || schedulePage || galleryPage || comingSoonPage;
  const eventDesign = eventPage?.mode === "list" && new URLSearchParams(search).get("preview") === "design";
  const sample = eventDesign || (overview && sampleDashboard);
  const [eventList, setEventList] = useState<EventList>();
  const [eventLoadFailed, setEventLoadFailed] = useState(false);
  const [rsvpEvents, setRsvpEvents] = useState<WeddingEventDetails[]>();
  const [rsvpFailed, setRsvpFailed] = useState(false);
  const [guestSummary, setGuestSummary] = useState<GuestDirectorySummary>();
  const [taskCount, setTaskCount] = useState<number>();
  const [overdueCount, setOverdueCount] = useState<number>();
  useEffect(() => {
    if (!overview && !taskPage && !guestPage && !budgetPage && !organizersPage) return;
    const controller = new AbortController();
    setEventLoadFailed(false);
    setRsvpFailed(false);
    apiRequest<EventList>(`${eventsPath}?state=upcoming&limit=3&includeTotal=true`, undefined, controller.signal)
      .then(async (list) => {
        if (controller.signal.aborted) return;
        setEventList(list);
        try {
          const details = await Promise.all(list.events.map(({ id }) =>
            apiRequest<WeddingEventDetails>(`${eventsPath}/${id}`, undefined, controller.signal)));
          if (!controller.signal.aborted) setRsvpEvents(details);
        } catch {
          if (!controller.signal.aborted) setRsvpFailed(true);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRsvpFailed(true);
          setEventLoadFailed(true);
        }
      });
    return () => controller.abort();
  }, [overview, taskPage, guestPage, budgetPage, organizersPage, eventsPath, eventRevision]);
  useEffect(() => {
    if (!overview) return;
    const controller = new AbortController();
    apiRequest<{ total: number }>(`${tasksPath}?due=overdue`, undefined, controller.signal)
      .then(({ total }) => { if (!controller.signal.aborted) setOverdueCount(total); })
      .catch(() => { if (!controller.signal.aborted) setOverdueCount(undefined); });
    return () => controller.abort();
  }, [overview, tasksPath, taskRevision]);

  useEffect(() => {
    if (!overview) return;
    const controller = new AbortController();
    apiRequest<TaskOptions>(`${tasksPath}/options`, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setTaskOptions(data); })
      .catch(() => { if (!controller.signal.aborted) setTaskOptions(undefined); });
    return () => controller.abort();
  }, [overview, tasksPath, eventRevision]);

  useEffect(() => {
    if ((!overview && !organizersPage) || role !== "admin" || partnerStatus === "joined") return;
    const controller = new AbortController();
    function refreshPartner() {
      void apiRequest<{ wedding: WeddingSummary }>(`${workspacePath}/dashboard`, undefined, controller.signal)
        .then(({ wedding }) => {
          if (!controller.signal.aborted && wedding.partnerStatus === "joined") {
            setInviteKind((current) => current === "partner" ? null : current);
            setPartnerStatus("joined");
          }
        }).catch(() => { /* Keep the current status until the next refresh. */ });
    }
    window.addEventListener("focus", refreshPartner);
    return () => {
      controller.abort();
      window.removeEventListener("focus", refreshPartner);
    };
  }, [overview, organizersPage, schedulePage, galleryPage, comingSoonPage, role, partnerStatus, workspacePath]);

  const openEvent = () => setDialog("event");
  const openTask = () => setDialog("task");
  const closeDialog = () => setDialog(null);
  const countdown = sample ? "42 days to go" : weddingCountdown(wedding.weddingDate, wedding.timeZone);
  const couple = sample ? "Ananya & Rohan" : [wedding.brideName, wedding.groomName]
    .map((name) => name.trim().split(/\s+/, 1)[0])
    .filter(Boolean)
    .join(" & ");

  const eventCount = sample ? 4 : eventList?.total ?? eventList?.events.length;
  const rsvpRows = sample ? sampleEvents : rsvpEvents?.map(({ id, name, rsvpCounts }) => ({
    id, name, confirmed: rsvpCounts.attending,
    invited: Object.values(rsvpCounts).reduce((total, count) => total + count, 0),
    awaiting: rsvpCounts.no_response,
  }));
  const attending = sample ? 184 : rsvpEvents?.reduce((total, event) => total + event.rsvpCounts.attending, 0);
  const awaiting = sample ? 36 : rsvpEvents?.reduce((total, event) => total + event.rsvpCounts.no_response, 0);
  const invites = sample ? 220 : rsvpRows?.reduce((total, event) => total + event.invited, 0);
  const canInvitePartner = role === "admin" && partnerStatus !== "joined";
  const partnerAction = partnerStatus === "pending" ? "Manage partner invite" : "Invite partner";
  const eventBadge = (event: EventList["events"][number]) => rsvpRows?.find((row) => "id" in row && row.id === event.id);
  const readiness = sample ? 74 : eventCount !== undefined && invites !== undefined
    ? Math.round((1 + Number(eventCount > 0) + Number(invites > 0)) / 3 * 100)
    : undefined;
  const readinessLabel = "Readiness based on saved wedding details, an upcoming event, and guests assigned to upcoming events.";
  const guestActions = <>
    {organizersPage || comingSoonPage === "wedding-page" ? <button className="button button-primary" type="button" onClick={() => setDialog("guest-preview")}>Preview page</button> : <>
    <Link className="button button-primary" to={sample ? guestsPath : `${guestsPath}/new`}>{sample ? "Share link" : "Add guest"}</Link>
    {sample ? <PreviewAction className="button button-secondary">Preview</PreviewAction> : <Link className="button button-secondary" to={guestsPath}>Guest list</Link>}
    </>}
  </>;

  return (
    <div className={`overview-layout ${modern ? "overview-layout-modern" : "overview-layout-guests"}${taskPage ? " overview-layout-tasks" : ""}${organizersPage ? " overview-layout-organizers" : ""}${schedulePage ? " overview-layout-schedule" : ""}`}>
      <header className="overview-topbar" data-workspace-header={eventListPage ? "events" : eventDetailLayout ? "event" : "standard"}>
        <button type="button" className="overview-menu-toggle" aria-label="Workspace menu" aria-expanded={mobileMenuOpen}
          aria-controls={sidebarId} onClick={() => setOpenMenuPath(mobileMenuOpen ? undefined : pathname)}>
          <Icon name={mobileMenuOpen ? "close" : "menu"} />
        </button>
        {eventDetailLayout ? <div className="overview-topbar-details" ref={setEventTitleSlot} /> : <div className="overview-topbar-details">
          <strong>{couple}</strong>
          <span>{sample ? "Nov 14–16, 2027 · Udaipur" : <><time dateTime={wedding.weddingDate}>{formatWeddingDate(wedding.weddingDate)}</time> · {wedding.primaryLocation}</>}</span>
        </div>}
        <div className="overview-topbar-actions">
          <div className="overview-admin-identity">
            <RoleBadge role={role} />
            <span className="overview-admin-name">{eventDesign ? "Ananya" : displayName}</span>
          </div>
          {!sample && settings}
          {eventDetailLayout && <div className="event-detail-topbar-actions" ref={setEventActionsSlot} />}
          {eventDesign && <>
            <button type="button" className="button button-secondary overview-create" disabled title="Design preview"><Icon name="share" /> Share schedule</button>
            <button type="button" className="button button-primary overview-create" disabled title="Available in Live events"><Icon name="add" /> Create event</button>
          </>}
          {eventListPage && !eventDesign && <>
            <Link className="button button-secondary overview-create" to={`${eventsPath}?schedule=share`}><Icon name="share" /> Share schedule</Link>
            <Link className="button button-primary overview-create" to={`${eventsPath}/new`}><Icon name="add" /> Create event</Link>
          </>}
          {overview && <button type="button" className="button button-primary overview-create" onClick={openEvent}><Icon name="add" /> Create event</button>}
        </div>
      </header>

      <aside id={sidebarId} className="overview-sidebar" data-menu-open={mobileMenuOpen}>
        <div className="overview-sidebar-heading"><Link to="/" className="dashboard-brand" aria-label="Make My Marriage home"><DashboardBrand /></Link></div>
        {modern && <section className="overview-wedding-card" aria-label="Wedding summary">
          <div><strong>{couple}</strong>{countdown && <span className="overview-tag" data-tone="rose">{countdown.replace(/ days? to go$/, "d left")}</span>}</div>
          <p>{sample ? "14–16 Nov 2027 · Udaipur" : `${formatWeddingDate(wedding.weddingDate)} · ${wedding.primaryLocation}`}</p>
          {readiness !== undefined && <div className="overview-readiness" title={sample ? undefined : readinessLabel}>
            <div><span>Readiness</span><strong>{readiness}%</strong></div>
            <progress aria-label={sample ? "Sample wedding readiness" : readinessLabel} value={readiness} max={100} />
          </div>}
        </section>}
        <nav aria-label="Wedding dashboard sections" className="overview-navigation overview-navigation-grouped" onKeyDown={(event) => {
          if (event.key === "Escape" && mobileMenuOpen) {
            setOpenMenuPath(undefined);
            event.currentTarget.closest(".overview-layout")?.querySelector<HTMLButtonElement>(".overview-menu-toggle")?.focus();
          }
        }}>
          {navigation.map(([group, items]) => <div className="overview-nav-group" key={group}>
            <span className="overview-nav-label">{group}</span>
            {items.map(([icon, label, id]) => {
              if ((id === "budget" || label === "Organizers") && role !== "admin") return null;
              const active = galleryPage ? id === "gallery" : comingSoonPage ? id === comingSoonPage : schedulePage ? id === "schedule" : organizersPage ? id === "organizers" : budgetPage ? id === "budget" : taskPage ? id === "tasks" : eventPage ? id === "events" : guestPage ? id === "guests" : id === "wedding-overview";
              const badge = sample ? sampleNavBadges[label] : id === "events" ? eventCount : id === "tasks" && taskCount !== undefined ? `${taskCount} open`
                : id === "guests" && guestSummary ? `${guestSummary.confirmed}/${guestSummary.invited}`
                : id === "guests" && invites ? `${attending}/${invites}` : label === "Organizers" ? "Admin" : undefined;
              const content = <><Icon name={icon} /> {label}{badge !== undefined && <small data-section={id || label}>{badge}</small>}</>;
              const href = isComingSoonPage(id) ? `${workspacePath}/${id}` : id === "guests" ? guestsPath : id === "events" ? eventsPath : id === "tasks" ? tasksPath
                : id === "gallery" ? `${workspacePath}/gallery` : id === "schedule" ? `${workspacePath}/schedule` : id === "budget" ? budgetPath : id === "organizers" ? `${workspacePath}/organizers` : role === "admin" && id === "wedding-overview" ? workspacePath : undefined;
              return href ? <Link key={label} to={href} data-section={id} onClick={() => setOpenMenuPath(undefined)} aria-current={active ? "page" : undefined}
                className={active ? "overview-nav-current" : undefined}>{content}</Link>
                : <span key={label} className="overview-nav-soon">{content}</span>;
            })}
          </div>)}
        </nav>
        <div className="overview-guest-card">
          <div>
            <h2>Guest Wedding Page</h2>
            <span className="overview-guest-dot" aria-hidden="true" />
            <p>Guests RSVP &amp; view event details {sample ? "without an account." : "through their invitation link."}</p>
            <div className="overview-guest-actions">{galleryPage ? <Link className="button button-primary" to={`${workspacePath}/gallery${galleryGuestPreview ? "" : "?preview=guest"}`}>{galleryGuestPreview ? "Back to planner gallery" : "Preview guest gallery"}</Link> : guestActions}</div>
          </div>
        </div>
      </aside>

      <main ref={main} className="overview-main" id="wedding-overview" tabIndex={0} aria-label="Wedding workspace content">
        {galleryPage ? (
          <PhotoGallery key={galleryGuestPreview ? "sample" : wedding.id} scope={galleryGuestPreview ? undefined : wedding.id} weddingName={wedding.displayName} uploader={displayName} timeZone={wedding.timeZone}
            guest={galleryGuestPreview} canRemove={role === "admin" && !galleryGuestPreview} />
        ) : comingSoonPage ? <ComingSoon page={comingSoonPage} /> : schedulePage ? <Suspense fallback={<WorkspaceContentSkeleton view="schedule" />}>
          <ScheduleWorkspace key={wedding.id} wedding={wedding} />
        </Suspense> : organizersPage ? <Suspense fallback={<WorkspaceContentSkeleton view="organizers" />}>
          <OrganizersWorkspace key={wedding.id} weddingId={wedding.id} timeZone={wedding.timeZone} brideName={wedding.brideName} groomName={wedding.groomName}
            partnerPending={partnerStatus === "pending"} onInvitePartner={() => setInviteKind("partner")} />
        </Suspense> : budgetPage ? <Suspense fallback={<WorkspaceContentSkeleton view={new URLSearchParams(search).has("vendor") ? "vendor" : "budget"} />}>
          <BudgetWorkspace key={wedding.id} wedding={wedding} />
        </Suspense> : taskPage ? <TasksWorkspace key={wedding.id} wedding={wedding} onOpenCount={setTaskCount} /> : eventDesign ? <>
          <Suspense fallback={<WorkspaceContentSkeleton view="events" />}>
            <EventsDesignPreview />
          </Suspense>
          <footer className="events-design-mode"><span>Design preview · Sample events</span><Link className="overview-text-action" to={eventsPath}>Live events</Link></footer>
        </> : eventPage ? <EventsWorkspace wedding={wedding} page={eventPage} admin={role === "admin"} titleSlot={eventTitleSlot} actionsSlot={eventActionsSlot} /> : guestPage ? <GuestWorkspace key={wedding.id} weddingId={wedding.id} page={guestPage} admin={role === "admin"} onSummary={setGuestSummary} onPreviewInvite={() => setDialog("guest-preview")} /> : <>
          <header className="overview-heading overview-hero">
            <div>
              <div className="overview-kicker">
                <span>Wedding command center</span>
                {countdown && <span className="overview-countdown">{countdown}</span>}
              </div>
              <h1>Welcome back, {couple}</h1>
              <p>{sample ? "Your Udaipur celebration is 74% ready. 184 guests have confirmed, and 3 tasks need attention this week."
                : eventCount !== undefined && attending !== undefined && taskCount !== undefined
                  ? `Your ${wedding.primaryLocation} celebration has ${eventCount} upcoming events. ${attending} event RSVPs are confirmed, and ${taskCount} tasks are open.`
                  : `See what’s coming up for your ${wedding.primaryLocation} celebration.`}</p>
              <div className="overview-hero-actions">
                {canInvitePartner && <button type="button" className="button button-secondary"
                  aria-haspopup="dialog" onClick={() => setInviteKind("partner")}><Icon name="group_add" /> {partnerAction}</button>}
                <button type="button" className="button overview-hero-secondary" aria-haspopup="dialog"
                  onClick={() => setDialog("guest-preview")}>Preview guest page <Icon name="open_in_new" /></button>
              </div>
            </div>
          </header>

          <div className="overview-quick-actions" aria-label="Planning actions">
            {actions.map(([icon, label]) => {
              if (label === "Invite organizer") return role === "admin"
                ? <button key={label} type="button" className="overview-action-pill" aria-haspopup="dialog"
                  onClick={() => setInviteKind("organizer")}><Icon name={icon} /> {label}</button> : null;
              if (label === "Add guest") return <Link key={label} className="overview-action-pill" to={`${guestsPath}/new`}><Icon name={icon} /> {label}</Link>;
              const onClick = label === "Add task" ? openTask : label === "Create event" ? openEvent : undefined;
              return onClick
                ? <button key={label} type="button" className="overview-action-pill" aria-haspopup="dialog" onClick={onClick}><Icon name={icon} /> {label}</button>
                : <PreviewAction key={label} className="overview-action-pill" icon={icon}>{label}</PreviewAction>;
            })}
            <Link to={guestsPath} className="overview-action-pill overview-quick-invite"><Icon name="share" /> {sample ? "Share invitation" : "Guest invitations"}</Link>
          </div>

          <div className="overview-stats">
            <OverviewStat label="Events scheduled" icon="event" value={eventCount === undefined ? "—" : `${eventCount} ${eventCount === 1 ? "event" : "events"}`}
              detail={sample ? "Across 3 days · Nov 14–16" : "Upcoming schedule"} tone="rose" />
            <OverviewStat label={sample ? "Confirmed guests" : "Confirmed RSVPs"} icon="group" value={invites ? `${attending} / ${invites}` : "—"}
              detail={sample ? "36 awaiting reply" : awaiting === undefined ? "Next three events" : `${awaiting} awaiting reply · Next three events`} tone="green" />
            <OverviewStat label="Open tasks" icon="task_alt" value={sample ? "3 open" : taskCount === undefined ? "—" : `${taskCount} open`}
              detail={sample ? "1 overdue · Confirm DJ sound check" : overdueCount === undefined ? "Tasks due next" : `${overdueCount} overdue`} tone="red" />
            <OverviewStat label="Budget paid" icon="account_balance_wallet" value={sample ? "₹14,20,000" : "—"}
              detail={sample ? "58% of ₹24,50,000 agreed" : "Vendor payments"} tone="neutral" />
          </div>


          <div className="overview-panels">
            {sample ? <Panel id="events" title="Upcoming events" subtitle="Chronological schedule for your weekend"
              action="See all events" actionPath={eventsPath} summary="4 events scheduled across 3 days" footerAction="+ Add event" onFooterAction={openEvent}>
              <ul className="overview-rows">{sampleEvents.map((event) => <li className="overview-event-row" key={event.name}>
                <div className="overview-event-link">
                  <span className="overview-date"><small>NOV</small><strong>{event.day}</strong></span>
                  <div><h3>{event.name}</h3><p>{event.time} · {event.place}</p></div>
                  <span className="overview-tag" data-tone={event.tone}>{event.label}</span>
                </div>
              </li>)}</ul>
            </Panel> : <UpcomingEvents wedding={wedding} path={eventsPath} result={eventList} failed={eventLoadFailed} eventBadge={eventBadge} onAdd={openEvent} />}

            <Panel id="guests" title="Guest RSVPs by event"
              subtitle={sample ? "184 confirmed · 36 awaiting reply" : "Replies for the next three upcoming events"}
              action="Guest list" actionPath={guestsPath} summary="Guests reply via their invitation link" footerAction="Send reminder">
              {rsvpFailed && !sample ? <p>Couldn’t load event RSVPs.</p>
                : !rsvpRows ? <CompactListSkeleton label="Loading event RSVPs" />
                : rsvpRows.length ? <ul className="overview-rsvps">{rsvpRows.map((event) => (
                  <li key={"id" in event ? event.id : event.name}>
                    <div><h3>{"id" in event ? <Link to={`${guestsPath}?eventId=${event.id}`}>{event.name}</Link> : event.name}</h3>
                      <span>{event.confirmed} / {event.invited}</span></div>
                    <progress className="overview-rsvp-progress" aria-label={`${event.name} confirmed RSVPs`} value={event.confirmed} max={event.invited || 1} />
                  </li>
                ))}</ul> : <p>Responses will appear when guests RSVP to an event.</p>}
            </Panel>

            {sample ? <Panel id="tasks" title="Tasks due next" subtitle="Check off items or assign to an organizer"
              action="See all tasks" actionPath={tasksPath} summary="3 open · 1 done" footerAction="+ Add task" onFooterAction={openTask}>
              <ul className="overview-rows overview-task-rows">{sampleTasks.map((task) => <li key={task.title}>
                <input type="checkbox" className="overview-check" checked={task.status === "Done"} disabled aria-label={task.title} />
                <div><h3>{task.status === "Done" ? <s>{task.title}</s> : task.title}</h3><p>{task.owner} · Due {task.due} Nov 2027</p></div>
                <div className="overview-task-tags">
                  {task.overdue && <span className="overview-tag" data-tone="red">Overdue</span>}
                  <span className="overview-tag" data-tone={task.status === "Done" ? "green" : task.overdue ? "rose" : "neutral"}>{task.status}</span>
                </div>
              </li>)}</ul>
            </Panel> : <UpcomingTasks path={tasksPath} timeZone={wedding.timeZone} options={taskOptions} revision={taskRevision}
              onCount={setTaskCount} onChange={() => setTaskRevision((revision) => revision + 1)} onAdd={openTask} />}

            <Panel id="budget" title="Budget snapshot" subtitle="Agreed vendor costs and payments" action="Budget & vendors" actionPath={budgetPath}
              summary={sample ? "58% of agreed budget paid" : `Wedding currency: ${wedding.currency}`} footerAction="+ Add expense">
              {sample ? (
                <>
                  <dl className="overview-budget">
                    <div><dt>Agreed</dt><dd>₹24,50,000</dd></div>
                    <div><dt>Paid</dt><dd>₹14,20,000</dd></div>
                    <div><dt>Remaining</dt><dd>₹10,30,000</dd></div>
                  </dl>
                  <div className="overview-payment">
                    <div><p>Next payment due · Oct 12</p><h3>Royal Courtyard Catering</h3></div><span>₹1,85,000</span>
                  </div>
                </>
              ) : <p>Vendor costs and payments will appear here.</p>}
            </Panel>
          </div>
        </>}
        {overview && <footer className="overview-preview-footer">
          <span>Dashboard data</span>
          <div>
            <button type="button" aria-pressed={sample} onClick={() => setSample(true)}>Sample dashboard</button>
            <button type="button" aria-pressed={!sample} onClick={() => setSample(false)}>Live workspace</button>
          </div>
        </footer>}
      </main>
          {(overview || organizersPage) && inviteKind && <PlannerInviteDialog weddingId={wedding.id} kind={inviteKind}
            pending={inviteKind === "partner" && partnerStatus === "pending"}
            onPendingChange={inviteKind === "partner" ? () => setPartnerStatus("pending") : undefined}
            onClose={() => setInviteKind(null)} />}
      {(overview || guestPage || organizersPage) && dialog === "guest-preview" && <EventDialog title="Preview guest page"
        subtitle="This is how your wedding invitation looks to a guest." busy={false} onClose={closeDialog}>
        <div className="overview-invitation-preview">
          <WeddingInvitationCard invitation={wedding} guestName="Guest">
            <h2 id="invitation-response-heading">Will you be joining us?</h2>
            <div className="invitation-choices">
              <PreviewAction className="button button-primary">Accept</PreviewAction>
              <PreviewAction className="button button-secondary">Maybe</PreviewAction>
              <PreviewAction className="button button-secondary">Reject</PreviewAction>
            </div>
            <p className="invitation-response-note">You can change your response using this invitation link.</p>
          </WeddingInvitationCard>
        </div>
      </EventDialog>}
      {overview && dialog === "event" && <EventDialog title="Create event"
        subtitle="Only the event name, date, start time, and venue are required." busy={eventBusy} onClose={closeDialog}>
        <EventForm apiPath={eventsPath} defaultZone={wedding.timeZone} onCancel={closeDialog} onBusy={setEventBusy} onSaved={() => {
          closeDialog();
          setEventRevision((value) => value + 1);
          showToast({ tone: "success", message: "Event created." });
        }} />
      </EventDialog>}
      {overview && dialog === "task" && <TaskDialog path={tasksPath} eventId="" options={taskOptions} onClose={closeDialog} onSaved={() => {
        closeDialog();
        setTaskRevision((value) => value + 1);
        showToast({ tone: "success", message: "Task added." });
      }} />}


    </div>
  );
}

function previewCount(shown: number, total: number, singular: string, plural: string) {
  const count = `${total} ${total === 1 ? singular : plural}`;
  return shown < total ? `Showing ${shown} of ${count}` : count;
}

function OverviewStat({ label, value, detail, icon, tone }: { label: string; value: string; detail: string; icon: string; tone: string }) {
  return <article className="overview-stat">
    <div><span>{label}</span><span className="overview-tag" data-tone={tone}><Icon name={icon} /></span></div>
    <strong>{value}</strong><p>{detail}</p>
  </article>;
}

function UpcomingEvents({ wedding, path, result, failed, eventBadge, onAdd }: {
  wedding: WeddingSummary; path: string; result?: EventList; failed: boolean;
  eventBadge: (event: EventList["events"][number]) => { confirmed: number; invited: number } | undefined; onAdd: () => void;
}) {
  const events = result?.events;

  return (
    <Panel id="events" title="Upcoming events" subtitle="Chronological schedule for your weekend"
      action="See all events" actionPath={path} summary={result ? previewCount(result.events.length, result.total ?? result.events.length, "upcoming event", "upcoming events") : ""}
      footerAction="+ Add event" onFooterAction={onAdd}>
      {failed ? <p>Couldn’t load upcoming events.</p> : !events ? (
        <CompactListSkeleton label="Loading upcoming events" />
      ) : events.length ? (
        <ul className="overview-rows">{events.map((event) => {
          const { date } = localEventTime(event.startsAt, wedding.timeZone);
          const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(new Date(date));
          const badge = eventBadge(event);
          return <li key={event.id} className="overview-event-row">
            <Link to={`${path}/${event.id}`} className="overview-event-link" aria-label={`View event: ${event.name}`}>
              <span className="overview-date"><small>{month.toUpperCase()}</small><strong>{Number(date.slice(-2))}</strong></span>
              <div><h3>{event.name}</h3>
                <p>{eventTimeLabel(event.startsAt, wedding.timeZone)} · {event.location.name}</p></div>
              {badge && badge.invited > 0 && <span className="overview-tag" data-tone="green">{badge.confirmed} / {badge.invited}</span>}
            </Link>
          </li>;
        })}</ul>
      ) : <p>No upcoming events yet.</p>}
    </Panel>
  );
}

function UpcomingTasks({ path, timeZone, options, revision, onCount, onChange, onAdd }: {
  path: string; timeZone: string; options?: TaskOptions; revision: number; onCount: (count: number) => void; onChange: () => void; onAdd: () => void;
}) {
  const [result, setResult] = useState<{ tasks: WeddingTask[]; total: number }>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [completing, setCompleting] = useState(false);
  const showToast = useWorkspaceToast();
  const today = taskToday(timeZone);

  async function completeTask(task: WeddingTask) {
    setCompleting(true);
    try {
      await apiRequest(`${path}/${task.id}`, { expectedRevision: task.revision, status: "done" }, undefined, "PATCH");
      setResult((current) => current?.tasks.some(({ id }) => id === task.id) ? {
        tasks: current.tasks.filter(({ id }) => id !== task.id),
        total: current.total - 1,
      } : current);
      onChange();
      showToast({ tone: "success", message: "Task marked done." });
    } catch (error) {
      showToast({ tone: "error", message: authErrorMessage(error) });
    } finally {
      setRetry((value) => value + 1);
      setCompleting(false);
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<{ tasks: WeddingTask[]; total: number }>(`${path}/due-next`, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) { setResult(data); setFailed(false); onCount(data.total); } })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [path, revision, retry, onCount]);

  return <Panel id="tasks" title="Tasks due next" subtitle="Check off upcoming tasks as you complete them"
    action="See all tasks" actionPath={path} summary={result ? previewCount(result.tasks.length, result.total, "open task", "open tasks") : ""}
    footerAction="+ Add task" onFooterAction={onAdd}>
    {failed ? <p>Couldn’t load tasks. <button type="button" className="overview-text-action"
      onClick={() => { setFailed(false); setRetry((value) => value + 1); }}>Retry</button></p>
      : !result ? <CompactListSkeleton label="Loading tasks due next" />
      : result.tasks.length ? <ul className="overview-rows overview-task-rows">{result.tasks.map((task) => {
        const overdue = task.dueDate && task.dueDate < today;
        const owner = options?.owners.find(({ id }) => id === task.assigneeId)?.name;
        const event = options?.events.find(({ id }) => id === task.eventId)?.name;
        const due = task.dueDate && new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(task.dueDate));
        return <li key={task.id}>
          <input type="checkbox" className="overview-check" checked={false} disabled={completing}
            aria-label={`Mark ${task.title} done`} onChange={() => void completeTask(task)} />
          <div><h3>{task.title}</h3><p>{[owner ?? (task.assigneeId ? "Assigned" : "Unassigned"), due && `Due ${due}`, event].filter(Boolean).join(" · ")}</p></div>
          <div className="overview-task-tags">
            {overdue && <span className="overview-tag" data-tone="red">Overdue</span>}
            <span className="overview-tag" data-tone={task.status === "in_progress" ? "rose" : "neutral"}>{taskLabels[task.status]}</span>
          </div>
        </li>;
      })}</ul> : <p>No open tasks yet.</p>}
  </Panel>;
}
