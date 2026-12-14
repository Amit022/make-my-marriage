import { useEffect, useState, type FormEvent } from "react";
import { taskLabels, type TaskList, type WeddingTask } from "../../../shared/contracts/task.js";
import { LoadingAction } from "../../components/LoadingSkeleton.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";
import { EventDialog } from "../events/EventsWorkspace.js";

export function LinkTaskDialog({ path, eventId, onClose, onSaved }: {
  path: string;
  eventId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<{ url: string; page: TaskList }>();
  const [selected, setSelected] = useState<WeddingTask>();
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const url = `${path}?${new URLSearchParams({ eventId: "wedding-wide", search: search.trim() })}`;
  const page = result?.url === url ? result.page : undefined;

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      apiRequest<TaskList>(url, undefined, controller.signal)
        .then((page) => { if (!controller.signal.aborted) setResult({ url, page }); })
        .catch((error) => { if (!controller.signal.aborted) setLoadError(authErrorMessage(error)); });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [url, attempt]);

  async function loadMore(cursor: string) {
    setLoadingMore(true);
    setLoadError("");
    try {
      const next = await apiRequest<TaskList>(`${url}&cursor=${encodeURIComponent(cursor)}`);
      setResult((current) => current?.url === url
        ? { url, page: { ...next, tasks: [...current.page.tasks, ...next.tasks] } }
        : current);
    } catch (error) {
      setLoadError(authErrorMessage(error));
    } finally {
      setLoadingMore(false);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy) return;
    setBusy(true);
    setSaveError("");
    try {
      await apiRequest(`${path}/${selected.id}`, { eventId, expectedRevision: selected.revision }, undefined, "PATCH");
      onSaved();
    } catch (error) {
      setSaveError(authErrorMessage(error));
      setBusy(false);
    }
  }

  return <EventDialog title="Link existing task" subtitle="Choose a wedding-wide task to move under this event."
    onClose={onClose} busy={busy} className="task-dialog">
    <form onSubmit={save}>
      <fieldset className="task-form-fields" disabled={busy}>
        <label>Search tasks<input type="search" autoFocus maxLength={160} placeholder="Search by task title"
          value={search} onChange={(event) => {
            setSearch(event.target.value);
            setSelected(undefined);
            setLoadError("");
            setSaveError("");
          }} /></label>
        {loadError && <p role="alert">{loadError} <button type="button" className="event-detail-back" onClick={() => {
          setLoadError("");
          setSelected(undefined);
          setResult(undefined);
          setAttempt((value) => value + 1);
        }}>Reload tasks</button></p>}
        {!page && !loadError && <p role="status">Loading tasks…</p>}
        {page?.tasks.length === 0 && <p>No wedding-wide tasks found.</p>}
        {!!page?.tasks.length && <div className="task-link-list">{page.tasks.map((task) =>
          <label key={task.id}><input type="radio" name="existing-task" checked={selected?.id === task.id} onChange={() => {
            setSelected(task);
            setSaveError("");
          }} />
            <span>{task.title}</span><small>{taskLabels[task.status]}</small>
          </label>
        )}</div>}
        {page?.nextCursor && <button type="button" className="button button-secondary" disabled={loadingMore}
          onClick={() => { if (page.nextCursor) void loadMore(page.nextCursor); }}>Load more</button>}
        {saveError && <p role="alert" className="wedding-field-error">{saveError}</p>}
      </fieldset>
      <footer className="event-dialog-actions">
        <button type="button" className="button button-secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button type="submit" className="button button-primary" disabled={!selected || !page || busy}>
          <LoadingAction pending={busy}>Link task</LoadingAction>
        </button>
      </footer>
    </form>
  </EventDialog>;
}
