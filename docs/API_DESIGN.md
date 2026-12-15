# Make My Marriage — API Contract

**Document type:** REST API design  
**Status:** Draft for engineering review  
**Version:** 1.0  
**Updated:** 11 December 2026  
**Companion docs:** [PRD](PRD.md) · [System Design](SYSTEM_DESIGN.md) · [MongoDB Design](DB_DESIGN.md)

## 1. API conventions

- Base path: `/api/v1`.
- Transport: HTTPS, JSON request/response except direct browser-to-S3 file transfer.
- Authentication: planner routes use secure HttpOnly session cookie; guest routes use an exchanged scoped guest-session cookie. Planner email/password authentication is approved and implemented. The guest auth design remains proposed.
- Identifiers: MongoDB ObjectIds are serialized as 24-character strings.
- Dates/times: ISO 8601 UTC timestamps; wedding timezone is used for display and event interpretation.
- Money: integer `amountMinor` plus ISO 4217 `currency`.
- Lists: cursor pagination for large collections; default `limit=25`, max `limit=100` (proposed).
- Every planner route includes `weddingId` in the path and checks membership server-side.
- Mutations validate allowlisted fields and return the saved record or a stable error object.
- Never expose MongoDB credentials, S3 credentials, token hashes, internal notes to guests, or raw signed URL values in logs.

### 1.1 Standard error response

```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "You do not have permission to perform this action.",
    "requestId": "req_01J...",
    "details": []
  }
}
```

Suggested codes: `VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`, `TOKEN_EXPIRED`, `TOKEN_REVOKED`, `UPLOAD_INVALID`, `UPLOAD_EXPIRED`, `DEPENDENCY_UNAVAILABLE`, `INTERNAL_ERROR`.

Use 400 for malformed input, 401 for missing/invalid auth, 403 for role/scope denial, 404 for missing or out-of-scope resource (avoid leaking existence), 409 for state/version conflicts, 413 for size limit, 429 for rate limit, and 5xx for service failures.

### 1.2 Pagination

Request: `?limit=25&cursor=<opaque>`  
Response:

```json
{
  "items": [],
  "page": { "nextCursor": null, "hasMore": false }
}
```

Use stable sort keys and opaque cursors. Photo lists sort newest-first by `(createdAt, _id)` unless product later chooses another order.

### 1.3 Common fields and updates

- Responses include `id`, `createdAt`, `updatedAt`, and `revision` where concurrent edits matter.
- Updates may include `expectedRevision`; return `409 CONFLICT` if the record changed since it was read.
- Unknown request fields are rejected or ignored consistently; do not mass-assign database documents.

## 2. Authentication endpoints

Planner authentication uses email/password and MongoDB-backed opaque sessions. Password fields require a non-empty value. Signup activates the account immediately. SMTP recovery is available only for accounts whose email was previously verified.

### `POST /auth/register`

Public, rate-limited. Creates an active couple account and starts a session without email verification. Organizer registration is reserved for the future invitation flow.

Request:

```json
{ "email": "person@example.com", "password": "...", "displayName": "Name" }
```

Response `201` sets the session cookie and returns the same session shape as login.

Returns `409` if an active or disabled account already uses the address. A pending account from the previous verification flow can complete registration with fresh credentials.

### `POST /auth/login`

Request `{ "email": "person@example.com", "password": "..." }`. On success set `Secure; HttpOnly; SameSite=Lax` cookie and return `{ "user": {...}, "memberships": [...] }`. The response also includes `canCreateWedding` for account eligibility. Memberships contain `weddingId` and `role` for active memberships. Use generic credential errors.

### `POST /auth/logout`

Revoke current session, clear cookie. Response `204`.

### `GET /auth/me`

Returns current user summary and memberships. `401` if no valid session.

### `PATCH /auth/me`

Authenticated planner. Accepts `{ "displayName": "Name" }` and returns the updated user summary.

### `POST /auth/password/forgot`

Request `{ "email": "person@example.com" }`; respond `202` with a generic message after queueing the request when recovery is configured. The worker sends a reset token only if the account is active and its email was previously verified. If SMTP configuration is missing, the API returns `503` regardless of account status.

### `POST /auth/password/reset`

Request `{ "token": "...", "newPassword": "..." }`; consume token, update hash, and invalidate all existing sessions.

## 3. Wedding workspace and memberships

### `POST /weddings`

Authenticated couple account with no active wedding membership. Creates the wedding and its initial admin membership in one transaction. Returns `409` if the account already has a workspace.

Request:
```json
{
  "brideName": "Aanya Sharma",
  "groomName": "Rohan Mehta",
  "displayName": "Aanya & Rohan’s Wedding",
  "weddingDate": "2027-02-18",
  "timeZone": "Asia/Kolkata",
  "primaryLocation": "Jaipur",
  "description": "Optional wedding description",
  "currency": "INR"
}
```
Response `201`: wedding summary with `id`. Event creation is optional. The wedding date is a date-only value in the selected time zone.

### `GET /weddings/:weddingId`

Member only. Returns planner-visible wedding summary.

### `PATCH /weddings/:weddingId`

Wedding admin only. Accepts the same wedding-detail fields as creation and returns the updated wedding summary.

### `GET /weddings/:weddingId/members`

Couple Admin only. Returns active team members and unexpired pending organizer invitations. The roster contains no secret tokens or token hashes. Onboarding sends `creatorSide` alongside `wedding` and `firstEvent` so the roster can match the creator to the correct partner name.

### `POST /weddings/:weddingId/organizer-invite`

Couple Admin only. Creates an email-bound seven-day organizer invitation and returns the one-time token for manual sharing. Request `{ "email": "organizer@example.com" }`. A pending invitation returns a conflict unless the request explicitly includes `"replace": true`. Active team members cannot be invited again.

### `POST /weddings/organizer-invite/accept`

The signed-in email must match the invitation. Request `{ "token": "..." }`. Activates organizer membership and consumes the invitation. Response `{ "weddingId": "..." }`.

### `DELETE /weddings/:weddingId/organizer-invites/:inviteId`

Admin only. Revokes pending invite. `204`.

### `DELETE /weddings/:weddingId/members/:userId`

Admin only. Removes organizer membership and invalidates future access. `204`.

## 4. Events

### `GET /weddings/:weddingId/events`

Member read. Query `state=upcoming|past|all`, optional `from`, `to`, `limit`, `cursor`. Returns `{ events, nextCursor }` in chronological order. Pass `includeTotal=true` to include the total matching events across all pages. Pass `includeRsvps=true` to include RSVP counts for each returned event. An event is past when its end time, or start time if no end is set, has passed.

### `POST /weddings/:weddingId/events`

Admin/organizer. Request:
```json
{
  "name": "Mehendi",
  "eventType": "custom",
  "startsAt": "2027-02-16T10:30:00Z",
  "endsAt": null,
  "timeZone": "Asia/Kolkata",
  "location": { "name": "Garden", "address": "...", "mapUrl": null },
  "description": "",
  "guestNotes": ""
}
```
Response `201` with saved event.

### `GET /weddings/:weddingId/events/:eventId`

Member only, wedding-scoped. Returns the event details, any saved livestream settings, and counts of active guest invitations by RSVP response.

### `PATCH /weddings/:weddingId/events/:eventId`

Admin/organizer. Accepts the event form fields and optional `expectedRevision`. Returns `409` when another edit changed the event after the form opened.

### `DELETE /weddings/:weddingId/events/:eventId`

Admin only. Requires `{ "confirm": true }` after the confirmation dialog. Soft-deletes the event and records an audit entry in the same transaction. Organizer receives `403 FORBIDDEN`.

## 5. Tasks

Couple admins and active organizers can read, create, and change tasks within their wedding.

- `GET /weddings/:weddingId/tasks` returns up to 50 rows with `total`, `overdue`, `hasTasks`, and `nextCursor`. Filters are `status`, `assigneeId` (including `unassigned`), `eventId`, and `due` (`overdue`, `week`, or `none`). Use `eventId=wedding-wide` to find unlinked tasks and `search` to match task titles. Pass `cursor` to load the next page.
- `GET /weddings/:weddingId/tasks/due-next` returns the total open count and up to four open tasks for Overview. Earlier deadlines come first, followed by undated tasks if there is room. Pass `eventId` to limit both the count and preview to one event.
- `GET /weddings/:weddingId/tasks/summary` returns wedding-wide task totals, completed and overdue counts, and the earliest overdue task.
- `GET /weddings/:weddingId/tasks/options` returns active planner owners and events from the same wedding.
- `POST /weddings/:weddingId/tasks` accepts `title`, `description`, nullable `assigneeId`, nullable `eventId`, nullable `dueDate` (YYYY-MM-DD), and `status` (`todo`, `in_progress`, or `done`).
- `PATCH /weddings/:weddingId/tasks/:taskId` accepts changed task fields and `expectedRevision`. Concurrent edits return 409. Completing and reopening a task also updates its completion timestamp.
- Due dates are calendar dates evaluated against today in the wedding time zone. Overdue is derived for incomplete tasks. Referenced owners and events must belong to the wedding.

## 6. Guests, event invitations, and RSVP

### `GET /weddings/:weddingId/guest-groups`

Member read; returns custom groups/family-side labels.

### `POST /weddings/:weddingId/guest-groups`

Admin/organizer. Request `{ "name": "Bride's family", "kind": "custom" }`.

### `GET /weddings/:weddingId/guests`

Wedding admin or organizer. Returns up to 50 active guests, newest first, as `{ "guests": [...], "total": number, "nextCursor": string | null }`. Supports `cursor`, `search` (name, email, or phone), `group`, and `household`. Supplying `eventId` limits the results to that active event’s invitees and adds `rsvpCounts` for the event. The optional `status` narrows the displayed invitees without changing the event totals.

### `GET /weddings/:weddingId/guests/summary`

Planner read. Returns totals for active wedding invitations, named households, and invitation-level responses.

### `GET /weddings/:weddingId/guests/options`

Wedding admin or organizer. Returns active events with date, time zone, and venue, plus the directory’s group and household labels.

### `POST /weddings/:weddingId/guests`

Wedding admin or organizer. Request:
```json
{
  "displayName": "Guest name",
  "email": "guest@example.com",
  "phone": null,
  "groupName": "Bride’s side",
  "householdName": null,
  "eventIds": [],
  "sendInvite": false
}
```
A display name, valid email address, and family side (`groupName` equal to `Bride’s side` or `Groom’s side`) are required for new guests. An active guest email must be unique within its wedding. Duplicate creates return `409 CONFLICT`. Planners cannot add or send an invitation to their own account email as a guest. Response `201` returns the planner guest summary: `id`, `displayName`, `email`, `phone`, `groupName`, `householdName`, and `eventIds`. Event assignment is restricted to active events in the same wedding. The Add guest UI sends `sendInvite: true` and includes the selected event when opened from Event Details or a specific event’s guest list. The API creates the guest, assignments, and queued email atomically. Clients may omit `sendInvite` to create a guest without email delivery.

### `PATCH /weddings/:weddingId/guests/:guestId`

Admin/organizer. Updates contact/group/internal notes. Guest-facing API never returns `internalNotes`.

### `DELETE /weddings/:weddingId/guests/:guestId`

Wedding admin. Archives the guest and their event invitations, revokes their email RSVP link, and stops pending email delivery. Returns `204` for an archived guest in the same wedding. Existing RSVP records are preserved for history.

### `PUT /weddings/:weddingId/guests/:guestId/event-invitations/:eventId`

Admin/organizer. Create/update invitation state. Request `{ "invitationStatus": "invited" }`.

### `DELETE /weddings/:weddingId/guests/:guestId/event-invitations/:eventId`

Admin/organizer. Remove invitation; retain RSVP/audit behavior according to retention policy.

### `POST /weddings/:weddingId/guests/:guestId/send-invite`

Wedding admin or organizer. Sends or queues email for an existing guest with an email address. An event assignment is optional. Returns `200` with status `sent` or `failed` after a direct delivery attempt, or `202` with status `queued`. The create response also includes `inviteStatus` when email was requested. Guest list rows include delivery status and per-event replies. Retry queued or failed delivery on the same guest row.

### Email invitation acceptance and RSVP

Guest list rows include `inviteDecision` when the invited account has responded. Older acceptances continue to appear through `inviteAccepted`. These fields are distinct from per-event RSVP responses.

After authentication with the invited email, the account-based invitation response includes an `invitation` projection with the couple’s names, wedding date, and location. Event details are available only after acceptance. The unauthenticated sign-up and sign-in responses do not include the wedding projection.

`POST /guest/rsvp/read` accepts `{ "token": "..." }` and directs newly issued links to signup or sign-in for the invited email. `POST /guest/rsvp/register` accepts the invitation token and a password to create a guest account. `POST /guest/rsvp/respond` accepts `{ "token": "...", "decision": "accepted" }` from the matching signed-in account. The choices are `accepted`, `maybe`, and `rejected`. Guests can reopen the link and change their response. The existing `POST /guest/rsvp/accept` also records acceptance. Accepted invitations return the guest name, wedding title, and assigned event details. Pre-existing links retain account-free access until expiry. `POST /guest/rsvp/reply` takes a token, event ID, and either `attending` or `not_attending`. Event replies require an accepted invitation for account-based links and affect only that guest’s active event invitation.

### `POST /weddings/:weddingId/guests/:guestId/rsvp-links`

Admin/organizer. Creates a scoped RSVP grant for the guest (or household; choice pending). Returns raw URL only once. Store only token hash.

### `GET /weddings/:weddingId/rsvps`

Member read. Aggregates `eventInvitations` (the authoritative RSVP records). Filters by event, response, group, and non-response. Returns RSVP status and guest summary.

### `PATCH /weddings/:weddingId/guests/:guestId/event-invitations/:eventId/rsvp`

Admin/organizer records an offline response. Request `{ "response": "attending", "partySize": null, "notes": "", "source": "offline" }`.

### Guest RSVP routes

`GET /guest/rsvps` returns only the grant-scoped guest/household and invited events.  
`PUT /guest/rsvps/:eventId` creates/updates one RSVP. Request `{ "response": "attending", "partySize": null, "notes": "" }`.

Responses: `attending`, `not_attending`; `maybe` and party-size fields remain product decisions. Upsert uniqueness is `(weddingId, guestId, eventId)`.

## 7. Budget, vendors, expenses, and payments

### Budget workspace

The Couple Admin-only workspace uses `GET /weddings/:weddingId/budget` to read the target, vendors, installments, payments, and available events. Use `PUT /weddings/:weddingId/budget/target` to set the wedding cap. Vendor creates and edits use `POST /weddings/:weddingId/vendors` and `PATCH /weddings/:weddingId/vendors/:vendorId`. Use `POST /weddings/:weddingId/vendors/:vendorId/installments` to schedule an installment and `POST /weddings/:weddingId/vendors/:vendorId/payments` to record an external payment with a retry-safe request ID. Amounts are integer minor units in the wedding currency.

### Proposed additional vendor endpoints

- `GET /weddings/:weddingId/vendors` — Couple Admin read; filters/search/pagination.
- `POST /weddings/:weddingId/vendors` — Couple Admin; name, category, contact, agreed amount/currency, notes.
- `GET /weddings/:weddingId/vendors/:vendorId` — Couple Admin read.
- `PATCH /weddings/:weddingId/vendors/:vendorId` — Couple Admin.
- `DELETE /weddings/:weddingId/vendors/:vendorId` — Couple Admin archive; preserve payments.

### Budget items and expenses

- `GET /weddings/:weddingId/budget-items` — Couple Admin read; filters category/event/vendor.
- `POST /weddings/:weddingId/budget-items` — Couple Admin; title, category, estimate, event/vendor, notes.
- `PATCH /weddings/:weddingId/budget-items/:itemId` — Couple Admin.
- `GET /weddings/:weddingId/expenses` — Couple Admin read.
- `POST /weddings/:weddingId/expenses` — Couple Admin; amount, date, category, vendor/event links, notes.
- `PATCH /weddings/:weddingId/expenses/:expenseId` — Couple Admin.
- Delete/archive endpoints are Couple Admin and must preserve audit/financial history.

### Payments

- `GET /weddings/:weddingId/payments` — Couple Admin read; filters `status`, `dueBefore`, `vendorId`.
- `POST /weddings/:weddingId/payments` — Couple Admin; vendorId/expenseId, amountMinor, currency, dueAt, status.
- `PATCH /weddings/:weddingId/payments/:paymentId` — Couple Admin; update dueAt/status/paidAt/amount.
- `DELETE /weddings/:weddingId/payments/:paymentId` — archive with audit; do not process money.

All budget, vendor, expense, and payment routes require active Couple Admin membership in the requested wedding.

## 8. Day-of schedule

The planner timeline uses `GET /weddings/:weddingId/schedule` to list active events and their cues alongside wedding-wide cues in chronological order. `POST /weddings/:weddingId/schedule` and `PATCH /weddings/:weddingId/schedule/:cueId` manage wedding-wide cues. Event-linked cues use the existing event cue routes. Both forms accept optional location and contact fields.

- `GET /weddings/:weddingId/schedule-items?date=YYYY-MM-DD` — member read, chronological.
- `POST /weddings/:weddingId/schedule-items` — admin/organizer; title, start/end, eventId, location, contact, notes, sortOrder.
- `PATCH /weddings/:weddingId/schedule-items/:itemId` — admin/organizer.
- `DELETE /weddings/:weddingId/schedule-items/:itemId` — admin/organizer archive.
- `POST /weddings/:weddingId/schedule-items/reorder` — admin/organizer; ordered list of IDs and expected revision.

- `GET /weddings/:weddingId/events/:eventId/cues` lists internal cues for that event in time order.
- `POST /weddings/:weddingId/events/:eventId/cues` creates a cue with title, UTC start time, optional notes, and an optional cue tag. `PATCH /weddings/:weddingId/events/:eventId/cues/:cueId` updates the same fields with `expectedRevision`. Both require Couple Admin or Organizer access.

Guest-facing schedule projection is disabled until visibility is decided.

## 9. Wedding page, invitation, and YouTube Live

### Wedding page editor

- `GET /weddings/:weddingId/wedding-page` — member read.
- `PATCH /weddings/:weddingId/wedding-page` — admin/organizer; greeting, external invitationVideoUrl, guest page status, guest-facing event selection, share text.
- `GET /guest/page` — guest-session projection only; excludes planner fields.

### Event stream

- `PUT /weddings/:weddingId/events/:eventId/youtube-live` — admin/organizer; `{ "youtubeUrl": "https://www.youtube.com/...", "visibility": "hidden|visible", "state": "upcoming|live|ended|unavailable" }`.
- `DELETE /weddings/:weddingId/events/:eventId/youtube-live` — admin/organizer.
- Stream status and intended visibility are planner settings. Planners share the YouTube URL directly. Guest RSVP responses omit livestream settings and URLs.

### Manual share links

No API sends WhatsApp messages. App builds or returns invitation URL and editable share text; user initiates `navigator.share`, WhatsApp link, or clipboard action. Reminder tracking is not in first-release API unless approved.

## 10. Guest-link creation and management

### `POST /weddings/:weddingId/guest-access-links`

Admin/organizer. Creates a wedding-page or gallery link with an allowlisted scope. Request example:

```json
{ "purpose": "wedding_page", "scopes": ["page:read", "gallery:read", "gallery:upload"], "expiresAt": null }
```

The API stores only a token hash and returns the raw URL once. Do not permit callers to add planner, budget, guest-list, event-delete, or photo-delete scopes. A gallery-only link may use `purpose: "gallery"` and narrower scopes.

### `GET /weddings/:weddingId/guest-access-links`

Admin only. Lists link metadata/status but never returns raw tokens or signed URLs.

### `DELETE /weddings/:weddingId/guest-access-links/:grantId`

Admin only. Revokes the grant and its active guest sessions. `204`.

## 11. Guest-link exchange and guest sessions

### `POST /guest/access/exchange`

Public but rate-limited. Request `{ "token": "raw-link-token" }`. Validate token hash, expiry, revocation, scope; create guest session; set secure HttpOnly cookie; return scope and redirect guidance. Do not return the raw token or unrelated data.

### `POST /guest/access/logout`

Revoke guest session and clear cookie. `204`.

Guest links are proposed as scoped grants and the shared-link vs household-specific model remains open. Tokens must never authorize planner routes, guest list export, financial data, event/photo deletion, or organizer management.

## 12. Photo gallery and S3

### `GET /guest/gallery/photos`

Gallery grant required. Query `limit`, `cursor`. Returns only ready/non-deleted photo metadata and temporary read URLs for thumbnail/display variants.

### `POST /guest/gallery/upload-sessions`

Gallery grant required, rate-limited. Request `{ "fileName": "photo.jpg", "contentType": "image/jpeg", "sizeBytes": 1234567 }`. Validate limits/quota and create a pending upload session. Return `{ "uploadSessionId": "...", "objectKey": "opaque", "uploadUrl": "short-lived-signed-url", "requiredHeaders": {...}, "expiresAt": "..." }`.

### `POST /guest/gallery/upload-sessions/:uploadSessionId/complete`

Matching guest session only. API verifies object exists and actual type/size, then writes photo metadata with `processing` status. Idempotent completion.

### `DELETE /weddings/:weddingId/photos/:photoId`

Admin only. Hide photo, audit, remove S3 original and derivatives; return `202` if asynchronous deletion/retry is pending, otherwise `204`.

### Media worker callback

Internal authenticated endpoint or controlled worker credential updates photo derivatives/status. Never expose this route to browser/guest access.

## 13. Dashboard summary endpoint

### `GET /weddings/:weddingId/dashboard`

The initial endpoint requires an active admin membership for the requested wedding and returns `{ "wedding": WeddingSummary }`. Organizer dashboard permissions are pending.

The following bounded summary is planned as the underlying planning modules become available:

```json
{
  "wedding": { "id": "...", "displayName": "...", "weddingDate": "2027-02-18", "timeZone": "Asia/Kolkata" },
  "nextEvent": { "id": "...", "name": "...", "startsAt": "...", "location": "..." },
  "taskSummary": { "overdue": 2, "dueSoon": 4, "completedRecently": 3, "items": [] },
  "rsvpSummary": [{ "eventId": "...", "eventName": "...", "invited": 100, "attending": 72, "notAttending": 8, "noResponse": 20 }],
  "budgetSummary": { "currency": "INR", "estimatedMinor": 0, "paidMinor": 0, "remainingMinor": 0, "paymentsDueSoon": [] },
  "availableActions": ["create_event", "add_task", "add_guest", "share_invitation"]
}
```

The API derives action availability from the current role. Amounts are sample structure only; do not return guest/private fields unnecessarily.

## 14. Audit, idempotency, and security

- Audit event/photo deletion, organizer invite/revoke, role change, guest-link revoke, and significant financial edits.
- `weddingId` in every planner resource path; server verifies membership for each request.
- Validate body, query, URL IDs, enums, lengths, and state transitions.
- Apply CSRF protection to cookie-authenticated write routes; same-site cookies and origin validation.
- Rate limit auth, guest token exchange, RSVP, and upload-session endpoints.
- Use idempotency key for upload completion and operations likely to be retried.
- Never log password, raw token, cookie, signed URL, or full private guest records.
- All guest endpoints return explicit DTO projections.

## 15. Open API decisions

1. Email/password versus managed auth provider.
2. Invitation link per guest/household or shared link; guest lookup flow.
3. Gallery access grant and expiration/revocation policy.
4. RSVP extra fields and whether guest can revise response.
5. Exact guest link exchange/session durations.
6. Photo types, file-size limits, quota, and derivative sizes.
7. Upload processor/Lambda callback design.
8. Any future expansion of the Couple Admin-only budget visibility policy.
9. Event and guest soft-delete/cascade/retention policy.
10. Locale, currency, and timezone validation rules.
