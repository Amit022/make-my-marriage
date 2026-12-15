import { useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { taskInput, taskLabels, taskStatus, taskToday, type TaskInput, type TaskList, type TaskOptions, type TaskSummary, type WeddingTask } from "../../../shared/contracts/task.js";
import type { WeddingSummary } from "../../../shared/contracts/wedding.js";
import { FormSelect } from "../../components/FormSelect.js";
import { Icon } from "../../components/Icon.js";
import { LoadingAction, LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { EventDialog } from "../events/EventsWorkspace.js";
import "./tasks.css";

const dateLabel = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" });

export function TasksWorkspace({ wedding, onOpenCount }: { wedding: WeddingSummary; onOpenCount: (count: number) => void }) {
  const [params, setParams] = useSearchParams();
  const eventId = params.get("eventId") ?? "";
  const [status, setStatus] = useState<TaskInput["status"] | "">("");
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState("");
  const [summary, setSummary] = useState<TaskSummary>();
  const [editor, setEditor] = useState<WeddingTask | "new" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [listing, setListing] = useState<{ key: string; data: TaskList }>();
  const [failed, setFailed] = useState("");
  const [options, setOptions] = useState<TaskOptions>();
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [busy, setBusy] = useState("");
  const showToast = useWorkspaceToast();
  const path = `/weddings/${wedding.id}/tasks`;
  const query = new URLSearchParams();
  if (status) query.set("status", status);
  if (owner) query.set("assigneeId", owner);
  if (due) query.set("due", due);
  if (eventId) query.set("eventId", eventId);
  const listUrl = `${path}?${query}`;
  const key = `${listUrl}:${attempt}`;
  const result = listing?.key === key ? listing.data : undefined;
  const today = taskToday(wedding.timeZone);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<TaskOptions>(`${path}/options`, undefined, controller.signal).then((data) => {
      if (!controller.signal.aborted) { setOptions(data); setOptionsFailed(false); }
    }).catch(() => { if (!controller.signal.aborted) setOptionsFailed(true); });
    return () => controller.abort();
  }, [path, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<TaskList>(listUrl, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setListing({ key, data }); })
      .catch(() => { if (!controller.signal.aborted) setFailed(key); });
    return () => controller.abort();
  }, [key, listUrl]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<TaskSummary>(`${path}/summary`, undefined, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) { setSummary(data); onOpenCount(data.total - data.done); }
      })
      .catch(() => { if (!controller.signal.aborted) setSummary(undefined); });
    return () => controller.abort();
  }, [path, attempt, onOpenCount]);

  async function loadMore(cursor: string) {
    setBusy("more");
    try {
      const next = await apiRequest<TaskList>(`${listUrl}${query.size ? "&" : ""}cursor=${cursor}`);
      setListing((current) => current?.key === key ? { key, data: { ...next, tasks: [...current.data.tasks, ...next.tasks] } } : current);
    } catch (error) {
      showToast({ tone: "error", message: authErrorMessage(error) });
    } finally { setBusy(""); }
  }

  async function toggle(task: WeddingTask) {
    setBusy(task.id);
    try {
      await apiRequest(`${path}/${task.id}`, { expectedRevision: task.revision, status: task.status === "done" ? "todo" : "done" }, undefined, "PATCH");
      setAttempt((n) => n + 1);
    } catch (error) {
      showToast({ tone: "error", message: authErrorMessage(error) });
    } finally { setBusy(""); }
  }

  function openNew() { setEditor("new"); }
  const editing = editor ?? (params.get("new") === "1" ? "new" : null);
  function closeEditor() {
    setEditor(null);
    if (params.has("new")) setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("new");
      return next;
    }, { replace: true });
  }

  const overdueTask = summary?.nextOverdue;
  const overdueOwner = overdueTask?.assigneeId && options?.owners.find(({ id }) => id === overdueTask.assigneeId)?.name;
  const progress = summary?.total ? Math.round(summary.done / summary.total * 100) : 0;
  return <section className="events-workspace tasks-workspace" aria-labelledby="tasks-title">
    <header className="tasks-board-header">
      <div className="tasks-board-intro">
        <div className="tasks-board-kicker"><span>Planning board</span>
          {summary && <span> · {summary.total} {summary.total === 1 ? "task" : "tasks"} · {progress}% complete</span>}
        </div>
        <h1 id="tasks-title">Tasks <i>&amp;</i> Milestones</h1>
        <p>Move items across stages as your organizers and vendors check them off.</p>
      </div>
      <div className="tasks-filters">
        <FormSelect aria-label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)}>
          <option value="">Owner: All planners</option><option value="unassigned">Unassigned</option>
          {options?.owners.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
        </FormSelect>
        <FormSelect aria-label="Event" value={eventId} onChange={(e) => setParams(e.target.value ? { eventId: e.target.value } : {}, { replace: true })}>
          <option value="">Event: All events</option>
          {eventId && !options?.events.some((event) => event.id === eventId) && <option value={eventId}>Selected event</option>}
          {options?.events.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
        </FormSelect>
        <button type="button" className="button button-primary" onClick={openNew}><Icon name="add" /> New task</button>
      </div>
    </header>
    {summary && overdueTask && <aside className="tasks-overdue-banner" aria-label="Overdue tasks">
      <span className="tasks-overdue-icon"><Icon name="warning" /></span>
      <p><strong>{summary.overdue} overdue {summary.overdue === 1 ? "task" : "tasks"}:</strong>{" "}
        {[overdueTask.title, overdueOwner, overdueTask.dueDate && `Due ${dateLabel.format(new Date(overdueTask.dueDate))}`].filter(Boolean).join(" · ")}</p>
      <button type="button" className="button button-secondary" onClick={() => setEditor(overdueTask)}>Review task</button>
    </aside>}
    <div className="tasks-toolbar">
      <div className="guest-tabs" role="group" aria-label="Task status">
        <button type="button" aria-pressed={!status} onClick={() => setStatus("")}>All tasks</button>
        {taskStatus.options.map((value) => <button key={value} type="button" aria-pressed={status === value} onClick={() => setStatus(value)}>{taskLabels[value]}</button>)}
      </div>
      <div className="tasks-toolbar-end">
        {query.size > 0 && <button type="button" className="task-clear" onClick={() => { setStatus(""); setOwner(""); setDue(""); setParams({}); }}>Clear filters</button>}
        {optionsFailed && <button type="button" className="task-clear" onClick={() => setAttempt((n) => n + 1)}>Retry filters</button>}
        {result && <details className="tasks-date-filter">
          <summary aria-label="Task totals and due date filter">{result.total} {result.total === 1 ? "task" : "tasks"} · {result.overdue} overdue</summary>
          <FormSelect aria-label="Due date" value={due} onChange={(e) => setDue(e.target.value)}>
            <option value="">Due date: Any time</option><option value="overdue">Overdue</option><option value="week">Next 7 days</option><option value="none">No due date</option>
          </FormSelect>
        </details>}
      </div>
    </div>
    {failed === key ? <div className="task-empty"><h2>Couldn’t load tasks</h2><button className="button button-secondary" onClick={() => setAttempt((n) => n + 1)}>Retry</button></div>
      : !result ? <LoadingSkeleton className="task-table-wrap" label="Loading tasks"><div className="tasks-skeleton">
        {[0, 1, 2, 3, 4].map((row) => <div key={row}><SkeletonBlock width="45%" height={16} /><SkeletonBlock width="28%" height={16} /></div>)}
      </div></LoadingSkeleton>
      : !result.tasks.length ? <div className="task-empty"><Icon name="task_alt" /><h2>{result.hasTasks ? "No tasks match these filters" : "No tasks yet"}</h2>
        <p>{result.hasTasks ? "Try changing your filters." : "Add a task to start planning your wedding."}</p>
        {!result.hasTasks && <button className="button button-primary" onClick={openNew}>Add task</button>}
      </div> : <div className="task-table-wrap" tabIndex={0} role="region" aria-label="Wedding tasks">
        <table className="task-table">
          <thead><tr><th>Task</th><th>Owner</th><th>Due date</th><th>Event</th><th>Status</th><th><span className="task-visually-hidden">Edit</span></th></tr></thead>
          <tbody>{result.tasks.map((task) => <tr key={task.id}>
            <th scope="row"><div className="task-title-cell">
              <input type="checkbox" aria-label={`${task.status === "done" ? "Reopen" : "Complete"} ${task.title}`}
                checked={task.status === "done"} disabled={Boolean(busy)} onChange={() => void toggle(task)} />
              <button type="button" data-done={task.status === "done"} onClick={() => setEditor(task)}>{task.title}</button>
            </div></th>
            <td data-label="Owner">{task.assigneeId ? options?.owners.find(({ id }) => id === task.assigneeId)?.name ?? "Unavailable owner" : "Unassigned"}</td>
            <td data-label="Due date">{task.dueDate ? <time dateTime={task.dueDate}>{dateLabel.format(new Date(task.dueDate))}</time> : "No due date"}
              {task.dueDate && task.dueDate < today && task.status !== "done" && <span className="task-badge task-overdue">Overdue</span>}</td>
            <td data-label="Event">{task.eventId ? options?.events.find(({ id }) => id === task.eventId)?.name ?? "Unavailable event" : "Wedding-wide"}</td>
            <td data-label="Status"><span className="task-badge" data-status={task.status}>{taskLabels[task.status]}</span></td>
            <td><button type="button" className="task-edit" aria-label={`Edit ${task.title}`} onClick={() => setEditor(task)}><Icon name="edit" /></button></td>
          </tr>)}</tbody>
        </table>
        {result.nextCursor && <button type="button" className="button button-secondary task-more" disabled={Boolean(busy)}
          onClick={() => { if (result.nextCursor) void loadMore(result.nextCursor); }}>Load more</button>}
      </div>}
    {editing && <TaskDialog path={path} task={editing === "new" ? undefined : editing} eventId={eventId} options={options}
      onClose={closeEditor} onSaved={() => {
        closeEditor(); setAttempt((n) => n + 1);
        showToast({ tone: "success", message: editing === "new" ? "Task added." : "Task updated." });
      }} />}
  </section>;
}

export function TaskDialog({ path, task, eventId, options, onClose, onSaved }: {
  path: string; task?: WeddingTask; eventId: string; options?: TaskOptions; onClose: () => void; onSaved: () => void;
}) {
  const [noDue, setNoDue] = useState(Boolean(task && !task.dueDate));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const data = new FormData(event.currentTarget);
    const input = taskInput.safeParse({
      title: data.get("title"), description: data.get("description"),
      assigneeId: data.get("owner") || null, eventId: data.get("event") || null,
      dueDate: data.get("due") || null, status: data.get("status"),
    });
    if (!input.success) { setError("Check the title and task details."); return; }
    setSaving(true);
    setError("");
    try {
      if (task) await apiRequest(`${path}/${task.id}`, { ...input.data, expectedRevision: task.revision }, undefined, "PATCH");
      else await apiRequest(path, input.data);
      onSaved();
    } catch (failure) { setError(authErrorMessage(failure)); setSaving(false); }
  }

  const selectedEvent = task ? task.eventId ?? "" : eventId;
  return <EventDialog title={task ? "Edit task" : "Add task"} subtitle="Assign work to a planner and optionally link it to an event."
    busy={saving} onClose={onClose} className="task-dialog">
    <form onSubmit={save}>
      <fieldset className="task-form-fields" disabled={saving}>
        <label>Task title <span aria-hidden="true">*</span><input name="title" required maxLength={160} autoFocus defaultValue={task?.title} placeholder="e.g., Confirm DJ sound check" /></label>
        <label><span className="task-label">Description <small>Optional</small></span><textarea name="description" maxLength={4000} defaultValue={task?.description} placeholder="Add notes, vendor contact details, or checklist items…" /></label>
        <div className="task-form-row">
          <label>Owner<FormSelect name="owner" defaultValue={task?.assigneeId ?? ""}>
            <option value="">Unassigned</option>
            {task?.assigneeId && !options?.owners.some(({ id }) => id === task.assigneeId) && <option value={task.assigneeId}>Current owner</option>}
            {options?.owners.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </FormSelect></label>
          <label><span className="task-label">Related event <small>Optional</small></span><FormSelect name="event" defaultValue={selectedEvent}>
            <option value="">Wedding-wide</option>
            {selectedEvent && !options?.events.some(({ id }) => id === selectedEvent) && <option value={selectedEvent}>Selected event</option>}
            {options?.events.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </FormSelect></label>
        </div>
        <div className="task-form-row">
          <div className="task-date-field">
            <div className="task-label"><label htmlFor="task-due-date">Due date</label>
              <label className="task-no-due"><input type="checkbox" checked={noDue} onChange={(e) => setNoDue(e.target.checked)} /> No due date</label></div>
            <input id="task-due-date" type="date" name="due" disabled={noDue} defaultValue={task?.dueDate ?? ""} />
          </div>
          <label>Status<FormSelect name="status" defaultValue={task?.status ?? "todo"}>
            {taskStatus.options.map((value) => <option key={value} value={value}>{taskLabels[value]}</option>)}
          </FormSelect></label>
        </div>
        {error && <p role="alert" className="wedding-field-error">{error}</p>}
      </fieldset>
      <footer className="event-dialog-actions">
        <button type="button" className="button button-secondary" disabled={saving} onClick={onClose}>Cancel</button>
        <button type="submit" className="button button-primary" disabled={saving} aria-busy={saving}><LoadingAction pending={saving}>{task ? "Save changes" : "Add task"}</LoadingAction></button>
      </footer>
    </form>
  </EventDialog>;
}
