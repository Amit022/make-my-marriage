import { PlannerInviteDialog } from "./PartnerInvite.js";
import { EventForm } from "../events/EventForm.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { taskLabels, taskToday, type TaskOptions, type WeddingTask } from "../../../shared/contracts/task.js";
import { TaskDialog, TasksWorkspace } from "../tasks/TasksWorkspace.js";
import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { EventDialog, EventsWorkspace, type EventPage } from "../events/EventsWorkspace.js";
import { eventTimeLabel, localEventTime } from "../events/event-time.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import type { EventList } from "../../../shared/contracts/event.js";
import { GuestWorkspace, type GuestPage } from "../guests/GuestWorkspace.js";
import { RoleBadge } from "../../components/RoleBadge.js";
import { Icon } from "../../components/Icon.js";
import type { WeddingMembership, WeddingSummary } from "../../../shared/contracts/wedding.js";
import { formatWeddingDate } from "./WeddingOnboarding.js";
import "./wedding-overview.css";

const navigation = [
  ["dashboard", "Overview", "wedding-overview"],
  ["event", "Events", "events"],
  ["task_alt", "Tasks", "tasks"],
  ["group", "Guests", "guests"],
  ["account_balance_wallet", "Budget & Vendors", "budget"],
  ["schedule", "Day-of Schedule", ""],
  ["web", "Wedding Page", ""],
  ["group_add", "Organizers", ""],
];

const actions = [
  ["event", "Create event"], ["add_task", "Add task"], ["person_add", "Add guest"],
  ["receipt_long", "Add expense"], ["group_add", "Invite organizer"],
];

const attention = [
  { label: "Overdue task", date: "2 days late", title: "Confirm sound check with DJ", body: "Assigned to Arjun · Sangeet Evening", action: "Mark complete", tone: "red" },
  { label: "Pending RSVPs", date: "36 guests", title: "36 guests haven’t replied yet", body: "Mostly out-of-town family for Wedding Ceremony", action: "Share reminder", tone: "neutral" },
  { label: "Payment due", date: "Due Oct 12", title: "Royal Courtyard Catering", body: "₹1,85,000 second installment due", action: "Review vendor", tone: "rose" },
];

const events = [
  { name: "Mehendi Courtyard", date: 14, time: "2:00 PM", place: "Lakeview Lawn", label: "142 / 160", tone: "green", invited: 160, confirmed: 142 },
  { name: "Sangeet Evening", date: 14, time: "7:30 PM", place: "Darbar Hall", label: "168 / 200", tone: "neutral", invited: 200, confirmed: 168 },
  { name: "Wedding Ceremony", date: 15, time: "11:00 AM", place: "Courtyard Pavilion", label: "Live ready", tone: "rose", invited: 220, confirmed: 184 },
];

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

export function WeddingOverview({ wedding, settings, displayName, guestPage, eventPage, taskPage, role }: {
  wedding: WeddingSummary; settings: ReactNode; displayName: string; guestPage?: GuestPage; eventPage?: EventPage; taskPage?: boolean; role: WeddingMembership["role"];
}) {
  const [partnerStatus, setPartnerStatus] = useState(wedding.partnerStatus);
  const [inviteKind, setInviteKind] = useState<"partner" | "organizer" | null>(null);
  const [sample, setSample] = useState(true);
  const [dialog, setDialog] = useState<"event" | "task" | null>(null);
  const [eventBusy, setEventBusy] = useState(false);
  const [eventRevision, setEventRevision] = useState(0);
  const [taskRevision, setTaskRevision] = useState(0);
  const [taskOptions, setTaskOptions] = useState<TaskOptions>();
  const showToast = useWorkspaceToast();
  const { hash } = useLocation();
  useEffect(() => {
    if (!guestPage && !eventPage && !taskPage && hash) document.getElementById(hash.slice(1))?.scrollIntoView();
  }, [guestPage, eventPage, taskPage, hash]);
  const workspacePath = `/weddings/${encodeURIComponent(wedding.id)}`;
  const guestsPath = `${workspacePath}/guests`;
  const tasksPath = `${workspacePath}/tasks`;
  const eventsPath = `${workspacePath}/events`;
  const overview = !guestPage && !eventPage && !taskPage;
  useEffect(() => {
    if (!overview) return;
    const controller = new AbortController();
    apiRequest<TaskOptions>(`${tasksPath}/options`, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setTaskOptions(data); })
      .catch(() => { if (!controller.signal.aborted) setTaskOptions(undefined); });
    return () => controller.abort();
  }, [overview, tasksPath, eventRevision]);

  useEffect(() => {
    if (!overview || role !== "admin" || partnerStatus === "joined") return;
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
  }, [overview, role, partnerStatus, workspacePath]);

  const openEvent = () => setDialog("event");
  const openTask = () => setDialog("task");
  const closeDialog = () => setDialog(null);
  const countdown = weddingCountdown(wedding.weddingDate, wedding.timeZone);
  const couple = `${wedding.brideName} & ${wedding.groomName}`;

  return (
    <div className={guestPage || eventPage || taskPage ? "overview-layout overview-layout-guests" : "overview-layout"}>
      <aside className="overview-sidebar">
        <div className="overview-sidebar-heading">
          <Link to="/">Make My Marriage</Link>
          <p>{wedding.displayName}</p>
        </div>
        <nav aria-label="Wedding dashboard sections" className="overview-navigation">
          {navigation.map(([icon, label, id], index) => {
            const active = taskPage ? id === "tasks" : eventPage ? id === "events" : guestPage ? id === "guests" : index === 0;
            const content = <><Icon name={icon} /> {label}</>;
            if (role === "organizer" && id !== "events" && id !== "guests" && id !== "tasks") return <span key={label} className="overview-nav-soon">{content}</span>;
            if (id === "guests" || id === "events" || id === "tasks" || index === 0) {
              const path = id === "guests" ? guestsPath : id === "events" ? eventsPath : id === "tasks" ? tasksPath : workspacePath;
              return <Link key={label} to={path}
                aria-current={active ? "page" : undefined} className={active ? "overview-nav-current" : undefined}>{content}</Link>;
            }
            return id
              ? <Link key={label} to={`${workspacePath}#${id}`} onClick={(event) => {
                if (!guestPage && !eventPage && !taskPage && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                  document.getElementById(id)?.scrollIntoView();
                }
              }}>{content}</Link>
              : <span key={label} className="overview-nav-soon">{content}{label === "Organizers" && <small>Admin</small>}</span>;
          })}
        </nav>
        <div className="overview-guest-card">
          <div>
            <h2>Guest Wedding Page</h2>
            <span className="overview-guest-dot" aria-hidden="true" />
            <p>Guests RSVP &amp; view photos without an account.</p>
            <PreviewAction>Share invitation link →</PreviewAction>
          </div>
        </div>
      </aside>

      <header className="overview-topbar">
        <div className="overview-topbar-details">
          <strong>{couple}</strong>
          <span><time dateTime={wedding.weddingDate}>{formatWeddingDate(wedding.weddingDate)}</time> · {wedding.primaryLocation}</span>
        </div>
        <div className="overview-topbar-actions">
          <div className="overview-admin-identity">
            <span className="overview-admin-name">{displayName}</span>
            <RoleBadge role={role} />
          </div>
          {settings}
          {!guestPage && !eventPage && !taskPage && <button type="button" className="button button-primary overview-create" onClick={openEvent}><Icon name="add" /> Create event</button>}
        </div>
      </header>

      <main className="overview-main" id="wedding-overview">
        {taskPage ? <TasksWorkspace key={wedding.id} wedding={wedding} /> : eventPage ? <EventsWorkspace wedding={wedding} page={eventPage} admin={role === "admin"} /> : guestPage ? <GuestWorkspace weddingId={wedding.id} page={guestPage} admin={role === "admin"} /> : <>
          <header className="overview-heading">
            <div>
              <div className="overview-kicker">
                <span>Wedding overview</span>
                {(sample || countdown) && <span className="overview-countdown">{[sample && "Sample data", countdown].filter(Boolean).join(" · ")}</span>}
              </div>
              <h1>Welcome back, {couple}</h1>
              <p>Here is what is coming up for your {wedding.primaryLocation} celebration and what needs your attention next.</p>
            </div>
            {role === "admin" && (partnerStatus === "joined"
              ? <span className="overview-action-pill"><Icon name="check" /> Partner joined</span>
              : <button type="button" className="button button-primary overview-share" aria-haspopup="dialog"
                onClick={() => setInviteKind("partner")}><Icon name="group_add" /> {partnerStatus === "pending" ? "Manage partner invite" : "Invite partner"}</button>)}
          </header>

          {inviteKind && <PlannerInviteDialog weddingId={wedding.id} kind={inviteKind}
            pending={inviteKind === "partner" && partnerStatus === "pending"}
            onPendingChange={inviteKind === "partner" ? () => setPartnerStatus("pending") : undefined}
            onClose={() => setInviteKind(null)} />}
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
          </div>

          <section className="overview-attention" aria-labelledby="attention-title">
            <header>
              <h2 id="attention-title"><Icon name="notifications_active" /> Needs attention</h2>
              <span>{sample ? "3 items" : "0 items"}</span>
            </header>
            {sample ? (
              <div className="overview-attention-grid">
                {attention.map((item) => (
                  <article key={item.title}>
                    <div className="overview-attention-label"><span className="overview-tag" data-tone={item.tone}>{item.label}</span><small>{item.date}</small></div>
                    <h3>{item.title}</h3>
                    <p>{item.body}</p>
                    <PreviewAction>{item.action}</PreviewAction>
                  </article>
                ))}
              </div>
            ) : <p>Upcoming deadlines and reminders will appear here as you plan your wedding.</p>}
          </section>

          <div className="overview-panels">
            <UpcomingEvents wedding={wedding} path={eventsPath} revision={eventRevision} onAdd={openEvent} />

            <Panel id="guests" title="Guest RSVPs by event" subtitle={sample ? "184 confirmed · 36 awaiting reply" : "No guest responses yet"}
              action="Guest list" actionPath={guestsPath} summary="Guests reply via their invitation link" footerAction="Send reminder">
              {sample ? <ul className="overview-rsvps">{events.map((event) => (
                <li key={event.name}>
                  <div><h3>{event.name}</h3><span>{event.confirmed} / {event.invited}</span></div>
                  <div className="overview-rsvp-bar" role="progressbar" aria-label={`${event.name} sample RSVPs`}
                    aria-valuemin={0} aria-valuemax={event.invited} aria-valuenow={event.confirmed}>
                    <span style={{ width: `${event.confirmed / event.invited * 100}%` }} />
                  </div>
                </li>
              ))}</ul> : <p>Responses will appear when guests RSVP to an event.</p>}
            </Panel>

            <UpcomingTasks path={tasksPath} timeZone={wedding.timeZone} options={taskOptions} revision={taskRevision} onAdd={openTask} />

            <Panel id="budget" title="Budget snapshot" subtitle="Agreed vendor costs and payments" action="Budget & vendors"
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
      </main>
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

      {!guestPage && !eventPage && !taskPage && <footer className="overview-preview-footer">
        <span>Workspace view preview</span>
        <div>
          <button type="button" aria-pressed={sample} onClick={() => setSample(true)}>Active workspace</button>
          <button type="button" aria-pressed={!sample} onClick={() => setSample(false)}>New empty workspace</button>
        </div>
      </footer>}
    </div>
  );
}

function previewCount(shown: number, total: number, singular: string, plural: string) {
  const count = `${total} ${total === 1 ? singular : plural}`;
  return shown < total ? `Showing ${shown} of ${count}` : count;
}

function UpcomingEvents({ wedding, path, revision, onAdd }: { wedding: WeddingSummary; path: string; revision: number; onAdd: () => void }) {
  const [result, setResult] = useState<EventList>();
  const events = result?.events;
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<EventList>(`${path}?state=upcoming&limit=3&includeTotal=true`, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) { setResult(data); setFailed(false); } })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [path, revision]);

  return (
    <Panel id="events" title="Upcoming events" subtitle="Chronological schedule for your weekend"
      action="See all events" actionPath={path} summary={result ? previewCount(result.events.length, result.total ?? result.events.length, "upcoming event", "upcoming events") : ""}
      footerAction="+ Add event" onFooterAction={onAdd}>
      {failed ? <p>Couldn’t load upcoming events.</p> : !events ? (
        <LoadingSkeleton label="Loading upcoming events"><SkeletonBlock width="65%" /></LoadingSkeleton>
      ) : events.length ? (
        <ul className="overview-rows">{events.map((event) => {
          const { date } = localEventTime(event.startsAt, wedding.timeZone);
          const month = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" }).format(new Date(date));
          return <li key={event.id} className="overview-event-row">
            <Link to={`${path}/${event.id}`} className="overview-event-link" aria-label={`View event: ${event.name}`}>
              <span className="overview-date"><small>{month.toUpperCase()}</small><strong>{Number(date.slice(-2))}</strong></span>
              <div><h3>{event.name}</h3>
                <p>{eventTimeLabel(event.startsAt, wedding.timeZone)} · {event.location.name}</p></div>
            </Link>
          </li>;
        })}</ul>
      ) : <p>No upcoming events yet.</p>}
    </Panel>
  );
}

function UpcomingTasks({ path, timeZone, options, revision, onAdd }: {
  path: string; timeZone: string; options?: TaskOptions; revision: number; onAdd: () => void;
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
      .then((data) => { if (!controller.signal.aborted) { setResult(data); setFailed(false); } })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [path, revision, retry]);

  return <Panel id="tasks" title="Tasks due next" subtitle="Open tasks in due-date order"
    action="See all tasks" actionPath={path} summary={result ? previewCount(result.tasks.length, result.total, "open task", "open tasks") : ""}
    footerAction="+ Add task" onFooterAction={onAdd}>
    {failed ? <p>Couldn’t load tasks. <button type="button" className="overview-text-action"
      onClick={() => { setFailed(false); setRetry((value) => value + 1); }}>Retry</button></p>
      : !result ? <LoadingSkeleton label="Loading tasks due next"><SkeletonBlock width="65%" /></LoadingSkeleton>
      : result.tasks.length ? <ul className="overview-rows overview-task-rows">{result.tasks.map((task) => {
        const overdue = task.dueDate && task.dueDate < today;
        const owner = options?.owners.find(({ id }) => id === task.assigneeId)?.name;
        const event = options?.events.find(({ id }) => id === task.eventId)?.name;
        const due = task.dueDate && new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(task.dueDate));
        return <li key={task.id}>
          <input type="checkbox" className="overview-check" checked={false} disabled={completing}
            aria-label={`Mark ${task.title} done`} onChange={() => void completeTask(task)} />
          <div><h3>{task.title}</h3><p>{[owner ?? (task.assigneeId ? "Assigned" : "Unassigned"), event].filter(Boolean).join(" · ")}</p></div>
          <span className="overview-tag" data-tone={overdue ? "red" : "neutral"}>
            {due ? `${overdue ? "Overdue · " : "Due "}${due}` : taskLabels[task.status]}
          </span>
        </li>;
      })}</ul> : <p>No open tasks yet.</p>}
  </Panel>;
}
