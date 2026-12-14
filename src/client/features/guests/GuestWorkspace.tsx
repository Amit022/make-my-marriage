import { useCallback, useEffect, useEffectEvent, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  createGuestRequest, guestFamilySides, type GuestEvent, type GuestList, type GuestOptions, type GuestResponseStatus, type GuestSummary, type InviteDeliveryStatus,
} from "../../../shared/contracts/guest.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { Icon } from "../../components/Icon.js";
import { FormSelect } from "../../components/FormSelect.js";
import { LoadingAction, LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { apiRequest, AuthApiError, authErrorMessage } from "../auth/auth-api.js";
import { previewEvents, previewGuests } from "./guest-preview.js";
import { GuestTableSkeleton } from "./GuestTableSkeleton.js";
import "./guests.css";

export type GuestPage = "list" | "new";
type GuestView = "all" | "event";
type Preview = "live" | "populated" | "no-results" | "empty";
const emptyCounts = { no_response: 0, attending: 0, not_attending: 0, maybe: 0 };
const responseLabels: Record<GuestResponseStatus, string> = {
  no_response: "Awaiting reply", attending: "Attending", not_attending: "Declined", maybe: "Tentative",
};
const responseIcons: Record<GuestResponseStatus, string> = {
  no_response: "schedule", attending: "check_circle", not_attending: "cancel", maybe: "help",
};
const invitationLabels = {
  accepted: "Accepted", maybe: "Maybe", rejected: "Rejected", sent: "Sent", queued: "Queued", failed: "Send failed",
};
const previewOptions: GuestOptions = {
  events: previewEvents,
  groups: [...new Set(previewGuests.flatMap((guest) => guest.groupName ?? []))],
  households: [...new Set(previewGuests.flatMap((guest) => guest.householdName ?? []))],
};

function eventDate(event: GuestEvent) {
  const date = new Date(event.startsAt);
  const day = new Intl.DateTimeFormat("en", {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: event.timeZone,
  }).format(date);
  const time = new Intl.DateTimeFormat("en", {
    hour: "numeric", minute: "2-digit", timeZone: event.timeZone,
  }).format(date);
  return `${day} · ${time}`;
}

export function GuestWorkspace({ weddingId, page, admin }: { weddingId: string; page: GuestPage; admin: boolean }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate();
  const signIn = useEffectEvent(() => navigate("/sign-in", { replace: true }));
  const showToast = useWorkspaceToast();
  const [params] = useSearchParams();
  const eventId = params.get("eventId") ?? undefined;
  const guestPath = `/weddings/${encodeURIComponent(weddingId)}/guests`;
  const [options, setOptions] = useState<GuestOptions>();
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [optionsAttempt, setOptionsAttempt] = useState(0);
  const [listRevision, setListRevision] = useState(0);
  const retryOptions = useCallback(() => {
    setOptionsFailed(false);
    setOptionsAttempt((count) => count + 1);
  }, []);

  function showInviteResult(status: InviteDeliveryStatus | undefined, guest?: GuestSummary) {
    const saved = guest ? "Guest saved. " : "";
    showToast({
      tone: status === "failed" ? "error" : "success",
      message: saved + (status === "sent" ? "Invitation sent."
        : status === "failed" ? "Couldn’t send the invitation." : "Invitation queued for email delivery."),
      retry: status === "failed" && guest ? () => void retryInvite(guest) : undefined,
    });
  }

  async function retryInvite(guest: GuestSummary) {
    try {
      const { status } = await apiRequest<{ status: InviteDeliveryStatus }>(`${guestPath}/${guest.id}/send-invite`, {});
      setListRevision((count) => count + 1);
      showInviteResult(status);
    } catch (error) {
      showToast({ tone: "error", message: authErrorMessage(error) });
    }
  }

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [weddingId]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest<GuestOptions>(`${guestPath}/options`, undefined, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setOptions(data);
        setOptionsFailed(false);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AuthApiError && error.status === 401) {
          signIn();
          return;
        }
        setOptionsFailed(true);
        showToast({ tone: "error", message: error instanceof AuthApiError ? error.message : "Couldn’t load guest filters.", retry: retryOptions });
      });
    return () => controller.abort();
  }, [guestPath, optionsAttempt, listRevision, showToast, retryOptions]);

  return (
    <section className="guest-workspace" aria-labelledby="guest-title">
      <header className="guest-workspace-heading">
        <div>
          <h1 ref={heading} tabIndex={-1} id="guest-title">Guests</h1>
          <p>Manage your guest list and see who’s invited to each event.</p>
        </div>
        <Link className="button button-primary guest-add" to={`${guestPath}/new${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ""}`}><Icon name="add" /> Add guest</Link>
      </header>
      <GuestDirectory admin={admin} guestPath={guestPath} options={options} optionsFailed={optionsFailed} retryOptions={retryOptions} revision={listRevision} onRetryInvite={retryInvite} onRemoved={(guest) => {
        setListRevision((count) => count + 1);
        showToast({ tone: "success", message: `${guest.displayName} was removed.` });
      }} />
      {page === "new" && <AddGuest eventId={eventId} guestPath={guestPath} options={options} onSaved={(guest) => {
        setListRevision((count) => count + 1);
        showInviteResult(guest.inviteStatus, guest);
      }} />}
    </section>
  );
}

function GuestDirectory({ admin, guestPath, options, optionsFailed, retryOptions, revision, onRemoved, onRetryInvite }: {
  admin: boolean; guestPath: string; options?: GuestOptions; optionsFailed: boolean; retryOptions: () => void; revision: number; onRemoved: (guest: GuestSummary) => void;
  onRetryInvite: (guest: GuestSummary) => Promise<void>;
}) {
  const [params, setParams] = useSearchParams();
  const linkedEvent = params.get("eventId");
  const [view, setView] = useState<GuestView>(linkedEvent ? "event" : "all");
  const [preview, setPreview] = useState<Preview>("live");
  const [search, setSearch] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [group, setGroup] = useState("");
  const [household, setHousehold] = useState("");
  const [eventId, setEventId] = useState(linkedEvent ?? "");
  const [status, setStatus] = useState<GuestResponseStatus>();
  const [guestToRemove, setGuestToRemove] = useState<GuestSummary>();
  const [removedPreviewGuests, setRemovedPreviewGuests] = useState<string[]>([]);
  const showToast = useWorkspaceToast();
  const isPreview = preview !== "live";
  const lists = isPreview ? previewOptions : options;
  const event = lists?.events.find((event) => event.id === eventId)
    ?? lists?.events.find((event) => isPreview && event.id === "sangeet")
    ?? lists?.events[0];

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  function selectEvent(id?: string) {
    if (!isPreview) setParams(id ? { eventId: id } : {}, { replace: true });
  }

  function switchPreview(mode: Preview) {
    setPreview(mode);
    setSearch("");
    setSearchQuery("");
    setGroup("");
    setHousehold("");
    setEventId("");
    setStatus(undefined);
  }

  const query = new URLSearchParams();
  if (view === "event" && event) {
    query.set("eventId", event.id);
    if (status) query.set("status", status);
  }
  if (view === "all") {
    if (searchQuery) query.set("search", searchQuery);
    if (group) query.set("group", group);
    if (household) query.set("household", household);
  }

  const filters = view === "all" && (
    <div className="guest-card guest-filters">
      <label className="guest-search">
        <Icon name="search" />
        <input aria-label="Search guests" type="search" maxLength={254} placeholder="Search by name, email, or phone…"
          value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      <select aria-label="Filter by group" value={group} onChange={(event) => setGroup(event.target.value)}>
        <option value="">All groups</option>
        {lists?.groups.map((name) => <option key={name}>{name}</option>)}
      </select>
      <select aria-label="Filter by household" value={household} onChange={(event) => setHousehold(event.target.value)}>
        <option value="">All households</option>
        {lists?.households.map((name) => <option key={name}>{name}</option>)}
      </select>
    </div>
  );

  function renderResults(result: GuestList | undefined, loading: boolean, loadMore?: () => void) {
    return (
      <>
        <div className="guest-list-toolbar">
          <div className="guest-tabs" role="group" aria-label="Guest list view">
            <button type="button" aria-pressed={view === "all"} onClick={() => { setView("all"); selectEvent(); }}>All guests</button>
            <button type="button" aria-pressed={view === "event"} onClick={() => { setView("event"); selectEvent(event?.id); }}>By event</button>
          </div>
          {view === "all" && result && <span role="status">Showing {result.guests.length} of {result.total} guests</span>}
          {isPreview && <span className="guest-preview-label">Sample data</span>}
        </div>
        {filters}
        {view === "event" && event && <EventFilters event={event} options={lists?.events ?? []} counts={result?.rsvpCounts}
          status={status} onEvent={(id) => { setEventId(id); selectEvent(id); setStatus(undefined); }} onStatus={setStatus} />}
        {view === "event" && !event && (lists || optionsFailed ? (
          <div className="guest-card guest-empty">
            <span className="guest-empty-icon"><Icon name="event" /></span>
            {lists ? <>
              <h2>No events to show yet</h2>
              <p>Once events are available, you can see the guests and responses for each one here.</p>
            </> : <button className="button button-secondary" type="button" onClick={retryOptions}>Reload wedding events</button>}
          </div>
        ) : <LoadingSkeleton label="Loading wedding events" className="guest-card guest-event-card">
          <div className="skeleton-stack">
            <SkeletonBlock width="min(100%, 250px)" height={44} />
            <div className="guest-event-counts">
              {[0, 1, 2, 3].map((count) => <SkeletonBlock key={count} height={44} />)}
            </div>
          </div>
        </LoadingSkeleton>)}
        {loading && !result && <GuestTableSkeleton byEvent={view === "event"} />}
        {result && <GuestTable result={result} events={lists?.events ?? []} eventId={view === "event" && !isPreview ? event?.id : undefined} byEvent={view === "event"} guestPath={guestPath} onRemove={admin ? setGuestToRemove : undefined} onRetryInvite={isPreview ? undefined : onRetryInvite} />}
        {loadMore && <button className="button button-secondary guest-load-more" type="button" disabled={loading} aria-busy={loading} onClick={loadMore}>
          <LoadingAction pending={loading}>Load more guests</LoadingAction>
        </button>}
      </>
    );
  }

  const hasQuery = view === "all" || Boolean(event);
  return (
    <>
      {isPreview ? renderResults(hasQuery ? sampleResults(preview, view === "event" ? event?.id : undefined,
        searchQuery, group, household, status, removedPreviewGuests) : undefined, false)
        : hasQuery ? <LiveResults key={revision} guestPath={guestPath} query={query.toString()} render={renderResults} />
        : renderResults(undefined, false)}
      {guestToRemove && <RemoveGuestDialog guest={guestToRemove} guestPath={isPreview ? undefined : guestPath}
        onCancel={() => setGuestToRemove(undefined)} onRemoved={() => {
          setGuestToRemove(undefined);
          if (isPreview) {
            setRemovedPreviewGuests((current) => [...current, guestToRemove.id]);
            showToast({ tone: "success", message: `${guestToRemove.displayName} was removed from the preview.` });
          } else {
            onRemoved(guestToRemove);
          }
        }} />}
      <footer className="guest-preview-footer">
        <span>View state preview</span>
        <div role="group" aria-label="Guest list preview">
          {([["live", "Live list"], ["populated", "Populated"], ["no-results", "No results"], ["empty", "Empty list"]] as const)
            .map(([value, label]) => <button key={value} type="button" aria-pressed={preview === value} onClick={() => switchPreview(value)}>{label}</button>)}
        </div>
      </footer>
    </>
  );
}

function sampleResults(
  mode: Exclude<Preview, "live">, eventId: string | undefined, search: string,
  group: string, household: string, status: GuestResponseStatus | undefined, removedGuests: string[],
): GuestList {
  const source = mode === "empty" ? [] : previewGuests.filter((guest) => !removedGuests.includes(guest.id));
  const entries = eventId ? source.filter((guest) => guest.eventIds.includes(eventId)) : source;
  const counts = { ...emptyCounts };
  const guests = entries.flatMap((guest) => {
    const { replies, ...summary } = guest;
    const response = eventId ? replies[eventId] ?? "no_response" : undefined;
    if (response) counts[response]++;
    if (mode === "no-results") return [];
    const sampleGuest: GuestSummary = { ...summary, response };
    if (eventId) return status && response !== status ? [] : [sampleGuest];
    const matches = [guest.displayName, guest.email, guest.phone].some((value) => value?.toLowerCase().includes(search.toLowerCase()));
    return matches && (!group || group === guest.groupName) && (!household || household === guest.householdName) ? [sampleGuest] : [];
  });
  return { guests, nextCursor: null, total: entries.length, rsvpCounts: counts };
}

function LiveResults({ guestPath, query, render }: {
  guestPath: string; query: string;
  render: (result: GuestList | undefined, loading: boolean, loadMore?: () => void) => ReactNode;
}) {
  const navigate = useNavigate();
  const signIn = useEffectEvent(() => navigate("/sign-in", { replace: true }));
  const showToast = useWorkspaceToast();
  const [response, setResponse] = useState<{ query: string; page: GuestList }>();
  const [paging, setPaging] = useState<{ query: string; cursor: string }>();
  if (paging && paging.query !== query) setPaging(undefined);
  const [loading, setLoading] = useState(true);
  const [failedQuery, setFailedQuery] = useState<string>();
  const cursor = paging?.query === query ? paging.cursor : undefined;
  const result = response?.query === query ? response.page : undefined;
  const failed = failedQuery === query;
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => {
    setFailedQuery(undefined);
    setLoading(true);
    setAttempt((count) => count + 1);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams(query);
    if (cursor) params.set("cursor", cursor);
    apiRequest<GuestList>(`${guestPath}?${params}`, undefined, controller.signal)
      .then((page) => {
        if (controller.signal.aborted) return;
        setResponse((current) => ({
          query,
          page: { ...page, guests: cursor && current?.query === query
            ? [...new Map([...current.page.guests, ...page.guests].map((guest) => [guest.id, guest])).values()]
            : page.guests },
        }));
        setFailedQuery(undefined);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof AuthApiError && error.status === 401) {
          signIn();
          return;
        }
        setFailedQuery(query);
        showToast({ tone: "error", message: error instanceof AuthApiError ? error.message : "Couldn’t load the guest list.", retry });
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [guestPath, query, cursor, attempt, showToast, retry]);

  return (
    <>
      {render(result, loading || (!result && !failed), result?.nextCursor && !failed ? () => {
        setLoading(true);
        if (result.nextCursor) setPaging({ query, cursor: result.nextCursor });
      } : undefined)}
      {failed && <button className="button button-secondary guest-load-more" type="button" onClick={retry}>
        Retry guest list
      </button>}
    </>
  );
}

function EventFilters({ event, options, counts, status, onEvent, onStatus }: {
  event: GuestEvent; options: GuestEvent[]; counts?: GuestList["rsvpCounts"]; status?: GuestResponseStatus;
  onEvent: (id: string) => void; onStatus: (status?: GuestResponseStatus) => void;
}) {
  const values = counts ?? emptyCounts;
  const totals = [
    ["Invited", Object.values(values).reduce((sum, count) => sum + count, 0), "all"],
    ["Attending", values.attending, "attending"], ["Declined", values.not_attending, "not_attending"],
    ["Awaiting reply", values.no_response, "no_response"],
  ] as const;
  const filters = [undefined, "no_response", "attending", "not_attending"] as (GuestResponseStatus | undefined)[];
  if (values.maybe || status === "maybe") filters.push("maybe");
  return (
    <>
      <div className="guest-card guest-event-card">
        <div className="guest-event-header">
          <label>Event <select aria-label="Event" value={event.id} onChange={(event) => onEvent(event.target.value)}>
            {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          <div className="guest-event-meta">
            <span><Icon name="calendar_today" /> {eventDate(event)}</span>
            {event.location && <span><Icon name="location_on" /> {event.location}</span>}
          </div>
        </div>
        <dl className="guest-event-counts">
          {totals.map(([label, count, tone]) => <div key={label} data-status={tone}><dt>{label}</dt><dd>{counts ? count : <SkeletonBlock width="22px" height={14} />}</dd></div>)}
        </dl>
      </div>
      <div className="guest-status-toolbar">
        <div role="group" aria-label="Filter RSVP status">
          {filters.map((filter) => <button key={filter ?? "all"} type="button" aria-pressed={status === filter}
            onClick={() => onStatus(filter)}>{filter ? responseLabels[filter] : "All invited"}</button>)}
        </div>
        <span>Responses for <strong>{event.name}</strong></span>
      </div>
    </>
  );
}

function GuestTable({ result, events, eventId, byEvent, guestPath, onRemove, onRetryInvite }: {
  result: GuestList; events: GuestEvent[]; eventId?: string; byEvent: boolean; guestPath: string; onRemove?: (guest: GuestSummary) => void;
  onRetryInvite?: (guest: GuestSummary) => Promise<void>;
}) {
  const [retrying, setRetrying] = useState<string>();
  if (!result.guests.length) {
    const hasRecords = result.total > 0;
    return <div className="guest-card guest-empty">
      <span className="guest-empty-icon"><Icon name={hasRecords ? "search_off" : "group"} /></span>
      <h2>{hasRecords ? "No guests match these filters" : byEvent ? "No guests invited to this event" : "Add your first guest"}</h2>
      <p>{hasRecords ? "Try adjusting your filters." : "Start with a name and email address. You can assign events later."}</p>
      {!hasRecords && <Link className="button button-primary guest-add" to={`${guestPath}/new${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ""}`}><Icon name="add" /> Add guest</Link>}
    </div>;
  }

  return (
    <div className="guest-card guest-table-wrap" role="region" aria-label="Guest list table" tabIndex={0}>
      <table className="guest-table" aria-label={byEvent ? "Guests invited to selected event" : "All wedding guests"}>
        <thead><tr>
          <th scope="col">Guest</th>
          {byEvent ? <><th scope="col">Group or household</th><th scope="col">RSVP status</th></> : (
            <><th scope="col">Family side / group</th><th scope="col">Household</th><th scope="col">Invited events</th><th scope="col">Invitation status</th></>
          )}
          <th scope="col" className="guest-row-action">Actions</th>
        </tr></thead>
        <tbody>
          {result.guests.map((guest) => {
            const invitationStatus = guest.inviteDecision ?? (guest.inviteAccepted ? "accepted" : guest.inviteStatus);
            return (
              <tr key={guest.id}>
                <th scope="row" aria-labelledby={`guest-name-${guest.id}`}>
                  <span id={`guest-name-${guest.id}`}>{guest.displayName}</span>
                  {!byEvent && (guest.email || guest.phone) && <span className="guest-contact">{[guest.email, guest.phone].filter(Boolean).join(" · ")}</span>}
                </th>
                {byEvent ? <>
                  <td>{[guest.groupName, guest.householdName].filter(Boolean).join(" · ") || "—"}</td>
                  <td>{guest.response && <span className="guest-chip" data-status={guest.response}>
                    <Icon name={responseIcons[guest.response]} /> {responseLabels[guest.response]}
                  </span>}</td>
                </> : <>
                  <td>{guest.groupName ?? "—"}</td>
                  <td>{guest.householdName ?? "—"}</td>
                  <td><div className="guest-chip-list">
                    {guest.eventIds.length > 0 ? events.filter((event) => guest.eventIds.includes(event.id)).map((event) => (
                      <span className="guest-chip" key={event.id}>{event.name}</span>
                    )) : "—"}
                  </div></td>
                  <td>{invitationStatus ? <span className="guest-chip" data-status={invitationStatus}>{invitationLabels[invitationStatus]}</span> : "—"}</td>
                </>}
                <td className="guest-row-action">
                  {onRetryInvite && (guest.inviteStatus === "failed" || guest.inviteStatus === "queued") && (
                    <button type="button" className="guest-remove-button" disabled={retrying !== undefined}
                      aria-label={`Retry invitation for ${guest.displayName}`} onClick={async () => {
                        setRetrying(guest.id);
                        try { await onRetryInvite(guest); } finally { setRetrying(undefined); }
                      }}>{retrying === guest.id ? "Sending…" : "Retry invite"}</button>
                  )}
                  {onRemove && <button type="button" className="guest-remove-button" aria-label={`Remove ${guest.displayName}`}
                    onClick={() => onRemove(guest)}><Icon name="person_remove" /> Remove</button>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RemoveGuestDialog({ guest, guestPath, onCancel, onRemoved }: {
  guest: GuestSummary; guestPath?: string; onCancel: () => void; onRemoved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const navigate = useNavigate();
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function dismiss() {
    dialog.current?.close();
    onCancel();
  }

  async function remove() {
    if (removing) return;
    setRemoving(true);
    setError("");
    try {
      if (guestPath) await apiRequest<void>(`${guestPath}/${encodeURIComponent(guest.id)}`, undefined, undefined, "DELETE");
      dialog.current?.close();
      onRemoved();
    } catch (error) {
      if (error instanceof AuthApiError && error.status === 401) {
        navigate("/sign-in", { replace: true });
        return;
      }
      setError(authErrorMessage(error));
      setRemoving(false);
    }
  }

  return (
    <dialog className="wedding-dialog guest-remove-dialog" ref={dialog} aria-labelledby="remove-guest-title"
      onCancel={(event) => { event.preventDefault(); if (!removing) dismiss(); }}>
      <h2 id="remove-guest-title">Remove guest?</h2>
      <p>Remove <strong>{guest.displayName}</strong> {guestPath
        ? "from the wedding guest list and all event lists. Their RSVP link will stop working."
        : "from the guest list and all event lists in this preview."}</p>
      {error && <p role="alert" className="wedding-field-error">{error}</p>}
      <div className="guest-form-actions">
        <button className="button button-secondary" type="button" onClick={dismiss} disabled={removing} autoFocus>Cancel</button>
        <button className="button button-primary" type="button" onClick={remove} disabled={removing}>
          {removing ? "Removing…" : "Remove guest"}
        </button>
      </div>
    </dialog>
  );
}

function AddGuest({ eventId, guestPath, options, onSaved }: { eventId?: string; guestPath: string; options?: GuestOptions; onSaved: (guest: GuestSummary) => void }) {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submission = useRef<AbortController>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    dialog.current?.showModal();
    return () => submission.current?.abort();
  }, []);

  function close() {
    dialog.current?.close();
    navigate(eventId ? `${guestPath}?eventId=${encodeURIComponent(eventId)}` : guestPath, { replace: true });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? "").trim();
    const input = createGuestRequest.safeParse({
      displayName: value("displayName"), email: value("email"), phone: value("phone") || null,
      groupName: value("groupName"), householdName: value("householdName") || null,
      eventIds: eventId ? [eventId] : [], sendInvite: true,
    });
    if (!input.success) {
      const field = input.error.issues[0]?.path[0];
      setError(field === "phone" ? "Enter a phone number with 7 to 15 digits." : field === "email"
        ? "Enter a valid email address." : field === "groupName"
          ? "Choose Bride’s side or Groom’s side." : "Check the guest details and try again.");
      if (typeof field === "string") event.currentTarget.querySelector<HTMLElement>(`[name="${field}"]`)?.focus();
      return;
    }
    const controller = new AbortController();
    submission.current = controller;
    setSaving(true);
    setError("");
    try {
      const guest = await apiRequest<GuestSummary>(guestPath, input.data, controller.signal);
      if (!controller.signal.aborted) {
        onSaved(guest);
        close();
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof AuthApiError && error.status === 401) {
        navigate("/sign-in", { replace: true });
        return;
      }
      setError(authErrorMessage(error));
      setSaving(false);
    }
  }

  return (
    <dialog className="wedding-dialog guest-dialog" ref={dialog} aria-labelledby="add-guest-title" onCancel={(event) => {
      event.preventDefault();
      if (!saving) close();
    }}>
      <header className="guest-dialog-header">
        <h2 id="add-guest-title">Add guest</h2>
        <p>Add the guest’s name and email to send a personal invitation.</p>
      </header>
      <form className="guest-form" onSubmit={save} aria-label="Add a wedding guest">
        <div className="guest-form-fields">
          <label><span>Full name <span className="guest-required" aria-hidden="true">*</span></span>
            <input name="displayName" required maxLength={120} placeholder="e.g. Meera Nair" autoFocus />
          </label>
          <div className="guest-form-row">
            <label><span>Email <span className="guest-required" aria-hidden="true">*</span></span><input name="email" type="email" required maxLength={254} placeholder="meera@example.com" /></label>
            <label><span>Phone <small>Optional</small></span><input name="phone" type="tel" maxLength={32} placeholder="+91 98201 44510" /></label>
          </div>
          <div className="guest-form-row">
            <label><span>Family side <span className="guest-required" aria-hidden="true">*</span></span>
              <FormSelect className="guest-family-side-control" name="groupName" required defaultValue="">
                <option value="" disabled>Select a side</option>
                {guestFamilySides.map((side) => <option key={side} value={side}>{side}</option>)}
              </FormSelect>
            </label>
            <label><span>Household <small>Optional</small></span>
              <input name="householdName" list="guest-households" maxLength={80} placeholder="e.g. Nair Family" />
            </label>
            <datalist id="guest-households">{options?.households.map((name) => <option key={name} value={name} />)}</datalist>
          </div>
          {error && <p className="wedding-field-error" role="alert">{error}</p>}
        </div>
        <div className="guest-form-actions">
          <p><Icon name="info" /> {eventId ? "This guest will be invited to the selected event." : "You can assign events later."}</p>
          <button className="button button-secondary" type="button" disabled={saving} onClick={close}>Cancel</button>
          <button className="button button-primary" type="submit" disabled={saving} aria-busy={saving}>
            <LoadingAction pending={saving}>Save &amp; send invite</LoadingAction>
          </button>
        </div>
      </form>
    </dialog>
  );
}
