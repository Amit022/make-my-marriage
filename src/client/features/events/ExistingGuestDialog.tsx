import { useEffect, useRef, useState, type FormEvent } from "react";
import type { GuestList, GuestSummary } from "../../../shared/contracts/guest.js";
import { Icon } from "../../components/Icon.js";
import { apiRequest, AuthApiError, authErrorMessage } from "../auth/auth-api.js";

export function ExistingGuestDialog({ guestPath, eventPath, eventId, eventName, onClose, onSaved, onAddNew }: {
  guestPath: string; eventPath: string; eventId: string; eventName: string; onClose: () => void; onSaved: (result: { added: number; removed: number }) => void; onAddNew: (search: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<{ query: string; page: GuestList }>();
  const [changes, setChanges] = useState<Record<string, { add: boolean; name: string; replied: boolean }>>({});
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const additions = Object.keys(changes).filter((id) => changes[id].add);
  const removals = Object.keys(changes).filter((id) => !changes[id].add);
  const replied = removals.filter((id) => changes[id].replied).map((id) => changes[id].name);
  const count = additions.length + removals.length;
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const query = new URLSearchParams({ search: search.trim() }).toString();
  const page = result?.query === query ? result.page : undefined;
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      apiRequest<GuestList>(`${guestPath}?${query}`, undefined, controller.signal)
        .then((page) => { if (!controller.signal.aborted) { setResult({ query, page }); setLoadError(""); } })
        .catch((error) => { if (!controller.signal.aborted) setLoadError(authErrorMessage(error)); });
    }, 180);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, guestPath, attempt]);

  async function loadMore(cursor: string) {
    setLoadingMore(true);
    setLoadError("");
    try {
      const next = await apiRequest<GuestList>(`${guestPath}?${query}&cursor=${encodeURIComponent(cursor)}`);
      setResult((old) => old?.query === query ? { query, page: { ...next,
        guests: [...old.page.guests, ...next.guests] } } : old);
    } catch (error) { setLoadError(authErrorMessage(error)); }
    finally { setLoadingMore(false); }
  }

  function toggle(guest: GuestSummary) {
    const already = guest.eventIds.includes(eventId);
    const reply = guest.replies?.find((entry) => entry.eventId === eventId)?.response;
    setConfirmingRemoval(false);
    setChanges((current) => {
      if (current[guest.id]) {
        const next = { ...current };
        delete next[guest.id];
        return next;
      }
      return { ...current, [guest.id]: { add: !already, name: guest.displayName, replied: Boolean(reply && reply !== "no_response") } };
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !count) return;
    if (replied.length && !confirmingRemoval) { setConfirmingRemoval(true); return; }
    setSaving(true);
    setSaveError("");
    try {
      const result = await apiRequest<{ added: number; removed: number }>(`${eventPath}/guests`, {
        guestIds: additions, removeGuestIds: removals, confirmRespondedRemoval: confirmingRemoval,
      });
      onSaved(result);
    } catch (error) {
      if (error instanceof AuthApiError && error.status === 409 && removals.length) setConfirmingRemoval(true);
      else setSaveError(authErrorMessage(error));
      setSaving(false);
    }
  }

  return <dialog ref={dialog} className="wedding-dialog event-dialog event-guest-picker" aria-labelledby="existing-guest-title"
    onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}>
    <header className="event-dialog-header">
      <div><h2 id="existing-guest-title">Add from guest list</h2><p>Select guests to invite to <strong>{eventName}</strong>.</p></div>
      <button type="button" className="event-dialog-close" aria-label="Close" disabled={saving} onClick={onClose}><Icon name="close" /></button>
    </header>
    <form className="event-form" onSubmit={save}>
      <div className="event-form-fields">
        <label>Search guests<input type="search" value={search} maxLength={254} autoFocus
          placeholder="Search by name, email, or phone…" onChange={(event) => { setLoadError(""); setSearch(event.target.value); }} /></label>
        {loadError && <p role="alert">{loadError} <button type="button" onClick={() => { setLoadError(""); setAttempt((value) => value + 1); }}>Retry</button></p>}
        {!page && !loadError && <p role="status">Loading guests…</p>}
        {page && !page.guests.length && <div className="event-guest-picker-empty">
          <p>No guests found in this wedding.</p>
          <button type="button" className="button button-secondary" onClick={() => onAddNew(search.trim())}>Add new guest</button>
        </div>}
        {page && page.guests.length > 0 && <div className="event-guest-picker-list">{page.guests.map((guest) => {
          const already = guest.eventIds.includes(eventId);
          const disabled = saving || (count >= 100 && !changes[guest.id]);
          const identity = <span><strong>{guest.displayName}</strong><small>{guest.email}</small></span>;
          if (already) return <div key={guest.id} className="event-guest-picker-row">
            {identity}
            <span className="event-guest-picker-added">{changes[guest.id] ? "Removal pending" : "Already added"}</span>
            <button type="button" className="button button-secondary event-guest-picker-remove"
              aria-label={changes[guest.id] ? `Undo removal of ${guest.displayName}` : `Remove ${guest.displayName} from event`}
              disabled={disabled} onClick={() => toggle(guest)}>{changes[guest.id] ? "Undo" : "Remove"}</button>
          </div>;
          return <label key={guest.id} className="event-guest-picker-row">
            <input type="checkbox" checked={changes[guest.id]?.add ?? false}
              disabled={disabled} onChange={() => toggle(guest)} />
            {identity}
          </label>;
        })}</div>}
        {page?.nextCursor && <button type="button" className="button button-secondary" disabled={loadingMore} onClick={() => void loadMore(page.nextCursor!)}>Load more</button>}
        {confirmingRemoval && <p className="event-guest-picker-empty" role="alert">
          {replied.length ? `${replied.join(", ")} already replied.` : "One or more selected guests already replied."} Confirm to remove them from this event.
        </p>}
        {saveError && <p className="wedding-field-error" role="alert">{saveError}</p>}
        <p className="event-guest-picker-note">Guests can see this event through their existing invitation link.</p>
      </div>
      <footer className="event-dialog-actions">
        <span className="event-guest-picker-count" role="status">{count ? `${additions.length} to add · ${removals.length} to remove` : "No changes"}</span>
        <button type="button" className="button button-secondary" disabled={saving} onClick={onClose}>Cancel</button>
        <button type="submit" className="button button-primary" disabled={!count || saving}>{confirmingRemoval ? "Confirm removal" : "Save changes"}</button>
      </footer>
    </form>
  </dialog>;
}
