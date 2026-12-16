import { useCallback, useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  type GuestDirectorySummary, type GuestEvent, type GuestList, type GuestOptions, type GuestResponseStatus, type GuestSummary, type InviteDeliveryStatus,
} from "../../../shared/contracts/guest.js";
import { useWorkspaceToast } from "../../components/WorkspaceToasts.js";
import { Icon } from "../../components/Icon.js";
import { LoadingAction, LoadingSkeleton, SkeletonBlock } from "../../components/LoadingSkeleton.js";
import { apiRequest, AuthApiError, authErrorMessage } from "../auth/auth-api.js";
import { previewEvents, previewGuests } from "./guest-preview.js";
import { AddGuestDialog } from "./AddGuestDialog.js";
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

export function GuestWorkspace({ weddingId, page, admin, onPreviewInvite, onSummary }: {
  weddingId: string; page: GuestPage; admin: boolean; onPreviewInvite: () => void;
  onSummary: (summary: GuestDirectorySummary) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate();
  const signIn = useEffectEvent(() => navigate("/sign-in", { replace: true }));
  const showToast = useWorkspaceToast();
  const [params] = useSearchParams();
  const eventId = params.get("eventId") ?? undefined;
  const guestPath = `/weddings/${encodeURIComponent(weddingId)}/guests`;
  const [summary, setSummary] = useState<GuestDirectorySummary>();
  const [summaryFailed, setSummaryFailed] = useState(false);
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

  useEffect(() => {
    const controller = new AbortController();
    setSummaryFailed(false);
    apiRequest<GuestDirectorySummary>(`${guestPath}/summary`, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) { setSummary(data); onSummary(data); } })
      .catch(() => { if (!controller.signal.aborted) setSummaryFailed(true); });
    return () => controller.abort();
  }, [guestPath, listRevision, onSummary]);

  return (
    <section className="guest-workspace" aria-labelledby="guest-title">
      <header className="guest-workspace-heading">
        <div>
          <div className="guest-directory-kicker"><span>Guest directory</span>{summary && <span> · {summary.confirmed} of {summary.invited} confirmed</span>}</div>
          <h1 ref={heading} tabIndex={-1} id="guest-title">Guests <i>&amp;</i> Invitations</h1>
          <p>Manage households, track RSVPs, and assign guests across your wedding celebrations.</p>
        </div>
        <div className="guest-directory-actions">
          <button type="button" className="button button-secondary" onClick={onPreviewInvite}><Icon name="mail" /> Preview invite</button>
          <Link className="button button-primary guest-add" to={`${guestPath}/new${eventId ? `?eventId=${encodeURIComponent(eventId)}` : ""}`}><Icon name="person_add" /> Add guest</Link>
        </div>
      </header>
      {summary ? <GuestSummaryCard summary={summary} /> : summaryFailed ? <div className="guest-card guest-directory-summary">
        <p>Couldn’t load the invitation summary. <button className="overview-text-action" type="button" onClick={() => setListRevision((value) => value + 1)}>Retry</button></p>
      </div> : <LoadingSkeleton className="guest-card guest-directory-summary" label="Loading invitation summary">
        <dl>
          {["Total invited", "Confirmed", "Awaiting RSVP", "Declined"].map((label) => <div key={label}>
            <dt>{label}</dt><dd><SkeletonBlock width="55%" height={23} /></dd>
          </div>)}
        </dl>
        <div className="guest-directory-progress"><SkeletonBlock height={8} /></div>
      </LoadingSkeleton>}
      <GuestDirectory admin={admin} guestPath={guestPath} options={options} optionsFailed={optionsFailed} retryOptions={retryOptions} revision={listRevision} onRetryInvite={retryInvite} onRemoved={(guest) => {
        setListRevision((count) => count + 1);
        showToast({ tone: "success", message: `${guest.displayName} was removed.` });
      }} />
      {page === "new" && <AddGuestDialog eventId={eventId} guestPath={guestPath} options={options}
        onClose={() => navigate(eventId ? `${guestPath}?eventId=${encodeURIComponent(eventId)}` : guestPath, { replace: true })} onSaved={(guest) => {
        setListRevision((count) => count + 1);
        showInviteResult(guest.inviteStatus, guest);
      }} />}
    </section>
  );
}

function GuestSummaryCard({ summary }: { summary: GuestDirectorySummary }) {
  const percent = (count: number) => summary.invited ? count / summary.invited * 100 : 0;
  const confirmed = Math.round(percent(summary.confirmed));
  const awaiting = Math.round(percent(summary.awaiting));
  return <section className="guest-card guest-directory-summary" aria-label="Wedding invitation responses">
    <dl>
      <div><dt>Total invited</dt><dd><strong>{summary.invited}</strong> across {summary.households} {summary.households === 1 ? "household" : "households"}</dd></div>
      <div><dt>Confirmed</dt><dd><strong>{summary.confirmed}</strong> <span className="overview-tag" data-tone="green">{confirmed}%</span></dd></div>
      <div><dt>Awaiting RSVP</dt><dd><strong>{summary.awaiting}</strong>{summary.maybe > 0 && ` · ${summary.maybe} maybe`}</dd></div>
      <div><dt>Declined</dt><dd><strong>{summary.declined}</strong></dd></div>
    </dl>
    <div className="guest-directory-progress">
      <div className="guest-directory-track" aria-hidden="true">
        <span style={{ width: `${percent(summary.confirmed)}%` }} />
        <span style={{ width: `${percent(summary.awaiting)}%` }} />
      </div>
      <span>{confirmed}% confirmed · {awaiting}% pending</span>
    </div>
  </section>;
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
      <table role="table" className="guest-table" aria-label={byEvent ? "Guests invited to selected event" : "All wedding guests"}>
        <thead role="rowgroup"><tr role="row">
          <th role="columnheader" scope="col">Guest</th>
          {byEvent ? <><th role="columnheader" scope="col">Group or household</th><th role="columnheader" scope="col">RSVP status</th></> : (
            <><th role="columnheader" scope="col">Family side / group</th><th role="columnheader" scope="col">Household</th><th role="columnheader" scope="col">Invited events</th><th role="columnheader" scope="col">Invitation status</th></>
          )}
          <th role="columnheader" scope="col" className="guest-row-action">Actions</th>
        </tr></thead>
        <tbody role="rowgroup">
          {result.guests.map((guest) => {
            const invitationStatus = guest.inviteDecision ?? (guest.inviteAccepted ? "accepted" : guest.inviteStatus);
            return (
              <tr role="row" key={guest.id}>
                <th role="rowheader" scope="row" aria-labelledby={`guest-name-${guest.id}`}>
                  <span id={`guest-name-${guest.id}`}>{guest.displayName}</span>
                  {!byEvent && (guest.email || guest.phone) && <span className="guest-contact">{[guest.email, guest.phone].filter(Boolean).join(" · ")}</span>}
                </th>
                {byEvent ? <>
                  <td role="cell">{[guest.groupName, guest.householdName].filter(Boolean).join(" · ") || "—"}</td>
                  <td role="cell">{guest.response && <span className="guest-chip" data-status={guest.response}>
                    <Icon name={responseIcons[guest.response]} /> {responseLabels[guest.response]}
                  </span>}</td>
                </> : <>
                  <td role="cell">{guest.groupName ?? "—"}</td>
                  <td role="cell">{guest.householdName ?? "—"}</td>
                  <td role="cell"><div className="guest-chip-list">
                    {guest.eventIds.length > 0 ? events.filter((event) => guest.eventIds.includes(event.id)).map((event) => (
                      <span className="guest-chip" key={event.id}>{event.name}</span>
                    )) : "—"}
                  </div></td>
                  <td role="cell">{invitationStatus ? <span className="guest-chip" data-status={invitationStatus}>{invitationLabels[invitationStatus]}</span> : "—"}</td>
                </>}
                <td role="cell" className="guest-row-action">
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
