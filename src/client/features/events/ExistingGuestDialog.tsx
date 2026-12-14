import { useEffect, useRef, useState, type FormEvent } from "react";
import type { GuestList, GuestSummary } from "../../../shared/contracts/guest.js";
import { Icon } from "../../components/Icon.js";
import { apiRequest, authErrorMessage } from "../auth/auth-api.js";

export function ExistingGuestDialog({ guestPath, eventPath, eventId, eventName, onClose, onSaved, onAddNew }: {
  guestPath: string; eventPath: string; eventId: string; eventName: string; onClose: () => void; onSaved: (added: number) => void; onAddNew: (search: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [search, setSearch] = useState("");
  const [availableOnly, setAvailableOnly] = useState(true);
  const [result, setResult] = useState<{ query: string; page: GuestList }>();
  const [selected, setSelected] = useState<string[]>([]);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const query = new URLSearchParams({ search: search.trim(), ...(availableOnly && { availableForEvent: eventId }) }).toString();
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
    setSelected((current) => current.includes(guest.id) ? current.filter((id) => id !== guest.id) : [...current, guest.id]);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !selected.length) return;
    setSaving(true);
    setSaveError("");
    try {
      const { added } = await apiRequest<{ added: number }>(`${eventPath}/guests`, { guestIds: selected });
      onSaved(added);
    } catch (error) { setSaveError(authErrorMessage(error)); setSaving(false); }
  }

  return <dialog ref={dialog} className="wedding-dialog event-dialog event-guest-picker" aria-labelledby="existing-guest-title"
    onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}>
    <header className="event-dialog-header">
      <div><h2 id="existing-guest-title">Add from guest list</h2><p>Select guests to add to <strong>{eventName}</strong>.</p></div>
      <button type="button" className="event-dialog-close" aria-label="Close" disabled={saving} onClick={onClose}><Icon name="close" /></button>
    </header>
    <form className="event-form" onSubmit={save}>
      <div className="event-form-fields">
        <label>Search guests<input type="search" value={search} maxLength={254} autoFocus
          placeholder="Search by name, email, or phone…" onChange={(event) => { setLoadError(""); setSearch(event.target.value); }} /></label>
        <div className="guest-tabs event-guest-picker-filters" role="group" aria-label="Show guests">
          <button type="button" aria-pressed={availableOnly} onClick={() => { setLoadError(""); setAvailableOnly(true); }}>Available to add</button>
          <button type="button" aria-pressed={!availableOnly} onClick={() => { setLoadError(""); setAvailableOnly(false); }}>All guests</button>
        </div>
        {loadError && <p role="alert">{loadError} <button type="button" onClick={() => { setLoadError(""); setAttempt((value) => value + 1); }}>Retry</button></p>}
        {!page && !loadError && <p role="status">Loading guests…</p>}
        {page && !page.guests.length && <div className="event-guest-picker-empty">
          <p>{availableOnly ? "No available guests match. Check All guests to see who’s already added." : "No guests found in this wedding."}</p>
          {availableOnly
            ? <button type="button" className="button button-secondary" onClick={() => setAvailableOnly(false)}>Check all guests</button>
            : <button type="button" className="button button-secondary" onClick={() => onAddNew(search.trim())}>Add new guest</button>}
        </div>}
        {page && page.guests.length > 0 && <div className="event-guest-picker-list">{page.guests.map((guest) => {
          const already = guest.eventIds.includes(eventId);
          return <label key={guest.id} className="event-guest-picker-row">
            <input type="checkbox" checked={already || selected.includes(guest.id)}
              disabled={already || saving || (selected.length >= 100 && !selected.includes(guest.id))} onChange={() => toggle(guest)} />
            <span><strong>{guest.displayName}</strong><small>{guest.email}</small></span>
            {already && <span className="event-guest-picker-added">Already added</span>}
          </label>;
        })}</div>}
        {page?.nextCursor && <button type="button" className="button button-secondary" disabled={loadingMore} onClick={() => void loadMore(page.nextCursor!)}>Load more</button>}
        {saveError && <p className="wedding-field-error" role="alert">{saveError}</p>}
        <p className="event-guest-picker-note">Guests can see this event through their existing invitation link.</p>
      </div>
      <footer className="event-dialog-actions">
        <span className="event-guest-picker-count" role="status">{selected.length} selected</span>
        <button type="button" className="button button-secondary" disabled={saving} onClick={onClose}>Cancel</button>
        <button type="submit" className="button button-primary" disabled={!selected.length || saving}>Add to event</button>
      </footer>
    </form>
  </dialog>;
}
