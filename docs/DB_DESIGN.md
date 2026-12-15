# Make My Marriage — MongoDB Database Design

**Document type:** Logical and physical database design  
**Status:** Draft for engineering review  
**Version:** 1.0  
**Updated:** 11 December 2026  
**Companion docs:** [PRD](PRD.md) · [System Design](SYSTEM_DESIGN.md) · [API Contract](API_DESIGN.md)

## 1. Design goals

- MongoDB Atlas is the persistent source of truth for app and wedding-planning data.
- Amazon S3 stores photo binaries. MongoDB stores photo metadata and opaque S3 keys only.
- Every wedding-owned document is scoped with `weddingId`.
- Avoid unbounded arrays for guests, RSVPs, tasks, photos, or event invitations.
- Model records around the product's list/query patterns: wedding dashboard, upcoming events, tasks due, per-event RSVPs, payments due, and paginated photo gallery.
- Enforce unique constraints with indexes and application-level validation.
- All schemas below are proposed engineering design; token/link scopes and some fields depend on decisions in the PRD.

## 2. Conventions

- `_id`: BSON ObjectId; serialized as string by API.
- `weddingId`, `userId`, etc.: BSON ObjectId references unless specifically described as a string.
- Dates stored as BSON Date in UTC. The wedding stores an IANA timezone for rendering.
- Money stored as integer `amountMinor` plus ISO currency code, not floating point.
- `createdAt`, `updatedAt`: BSON Date.
- `revision`: integer used for optimistic concurrency on editable records.
- `deletedAt`: optional BSON Date for soft deletion/archive where audit/recovery is required.
- Link/session secrets are never stored in plaintext; store keyed digest/hash and metadata.
- Use strict schema validation in application code and MongoDB collection validators for critical types/enums.

## 3. Entity relationship overview

```mermaid
erDiagram
  USERS ||--o{ MEMBERSHIPS : has
  WEDDINGS ||--o{ MEMBERSHIPS : contains
  WEDDINGS ||--o{ EVENTS : has
  WEDDINGS ||--o{ TASKS : has
  WEDDINGS ||--o{ GUESTS : has
  GUESTS ||--o{ EVENT_INVITATIONS : receives
  EVENTS ||--o{ EVENT_INVITATIONS : targets
  WEDDINGS ||--o{ VENDORS : has
  VENDORS ||--o{ PAYMENTS : receives
  WEDDINGS ||--o{ BUDGET_ITEMS : plans
  WEDDINGS ||--o{ EXPENSES : records
  WEDDINGS ||--o{ SCHEDULE_ITEMS : plans
  WEDDINGS ||--o{ PHOTOS : indexes
  GUEST_ACCESS_GRANTS ||--o{ GUEST_SESSIONS : issues
  UPLOAD_SESSIONS ||--o| PHOTOS : completes
```

## 4. Collections

### 4.1 `users`

Planner identities only. Guests are not user accounts.

```js
{
  _id: ObjectId,
  emailNormalized: String,      // unique, lowercase/normalized
  displayName: String,
  passwordHash: String,         // salted scrypt hash
  sessionVersion: String,       // rotated when the password is reset
  passwordReset: { hash: String, expiresAt: Date }, // optional
  emailVerifiedAt: Date|null,  // null for new accounts; legacy verified accounts may recover by email
  accountKind: "couple"|"organizer", // legacy public accounts are treated as couple accounts
  status: "pending"|"active"|"disabled",
  createdAt: Date,
  updatedAt: Date
}
```

Security: do not return `passwordHash` or verification state details to unrelated users.

Indexes:
- Unique `{ emailNormalized: 1 }`.
- Sparse `{ "passwordReset.hash": 1 }` for reset token lookups.

### 4.2 `sessions`

Opaque planner sessions; avoid in-memory session state.

```js
{
  _id: ObjectId,
  userId: ObjectId,
  tokenHash: String,            // unique, hash of random cookie secret
  createdAt: Date,
  expiresAt: Date,
  revokedAt: Date|null,
  sessionVersion: String       // must match the active account
}
```

Indexes:
- Unique `{ tokenHash: 1 }`.
- TTL `{ expiresAt: 1 }` with `expireAfterSeconds: 0`.

### 4.3 Account tokens and rate limits

Password-reset tokens for previously verified accounts are embedded as hashes with expiration timestamps on the user document. A successful reset removes the token in the same atomic update that changes the account. Reset also rotates the session version so concurrent logins using the old password cannot create a usable session.

The `passwordResetJobs` collection stores the normalized address and timestamps for each accepted recovery request. Its `availableAt` index supports worker claims and its `expiresAt` TTL removes abandoned jobs. The worker generates a reset token only for active, previously verified accounts. The queue contains no reset tokens.

The `authRateWindows` collection stores fixed-window counters keyed by action, hashed account or client identifier, and time window. Its TTL index on `expiresAt` prunes expired counters.

### 4.4 `weddings`

```js
{
  _id: ObjectId,
  displayName: String,
  brideName: String,
  groomName: String,
  weddingDate: String,           // YYYY-MM-DD calendar date
  description: String,
  timeZone: String,             // IANA identifier
  currency: String,             // ISO 4217, selected per wedding
  primaryLocation: String,
  settings: {
    guestPageStatus: "draft"|"published",
    guestScheduleVisibility: "hidden"|"selected"|"full",
    locale: String|null
  },
  createdBy: ObjectId,
  createdAt: Date,
  updatedAt: Date,
  revision: Number,
  archivedAt: Date|null
}
```

The initial implementation stores the onboarding fields, creator, and timestamps. Settings, revisions, and archiving are planned. A unique `{ createdBy: 1 }` index limits each creator to one workspace. The initial membership and wedding are written in one transaction.

### 4.5 `memberships`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  userId: ObjectId,
  role: "admin"|"organizer",
  status: "active"|"revoked",
  invitedBy: ObjectId|null,
  joinedAt: Date|null,
  createdAt: Date,
  updatedAt: Date,
  revokedAt: Date|null
}
```

Constraints/indexes:
- Unique `{ weddingId: 1, userId: 1 }`.
- `{ userId: 1, status: 1 }` for workspace listing.
- For MVP, only couple accounts receive `admin`; organizers cannot self-promote.

### 4.6 `organizerInvites`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  emailNormalized: String,
  role: "organizer",
  tokenHash: String,
  status: "pending"|"accepted"|"revoked"|"expired",
  createdBy: ObjectId,
  createdAt: Date,
  expiresAt: Date,
  acceptedBy: ObjectId|null,
  acceptedAt: Date|null,
  revokedAt: Date|null
}
```

Indexes: unique `{ tokenHash: 1 }`; `{ weddingId: 1, status: 1, createdAt: -1 }`; TTL on expired records only if audit retention permits.

### 4.7 `events`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  name: String,
  eventType: String,            // suggestion key or "custom"
  startsAt: Date,
  endsAt: Date|null,
  timeZone: String,
  location: { name: String|null, address: String|null, mapUrl: String|null },
  description: String|null,
  guestNotes: String|null,
  guestVisible: Boolean,
  stream: {
    youtubeUrl: String|null,
    visibility: "hidden"|"visible",
    state: "upcoming"|"live"|"ended"|"unknown"
  },
  createdBy: ObjectId,
  updatedBy: ObjectId,
  createdAt: Date,
  updatedAt: Date,
  revision: Number,
  deletedAt: Date|null
}
```

Indexes: `{ weddingId: 1, deletedAt: 1, startsAt: 1 }`; validate YouTube URL host/format before saving. Only admin can set `deletedAt`.

### 4.8 `tasks`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  title: String,
  description: String|null,
  assigneeId: ObjectId|null,    // planner user, optionally organizer
  dueAt: Date|null,
  status: "todo"|"in_progress"|"done",
  eventId: ObjectId|null,
  createdBy: ObjectId,
  updatedBy: ObjectId,
  createdAt: Date,
  updatedAt: Date,
  completedAt: Date|null,
  revision: Number,
  archivedAt: Date|null
}
```

Indexes: `{ weddingId: 1, archivedAt: 1, status: 1, dueAt: 1 }`; `{ weddingId: 1, assigneeId: 1, status: 1, dueAt: 1 }`.

### 4.9 `guestGroups` and `households`

`guestGroups` supports custom labels/family sides:
```js
{ _id, weddingId, name, kind: "family_side"|"custom", createdBy, createdAt, updatedAt, archivedAt }
```

`households` supports joint invitations if the product approves household-specific RSVP links:
```js
{ _id, weddingId, name, guestIds: [ObjectId], groupId: ObjectId|null, createdAt, updatedAt, archivedAt }
```

Keep household `guestIds` bounded; if large groups are possible, use a separate membership collection.

Indexes: `{ weddingId: 1, name: 1 }` for groups; `{ weddingId: 1, groupId: 1 }` for households.

### 4.10 `guests`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  householdId: ObjectId|null,
  groupId: ObjectId|null,
  displayName: String,
  email: String|null,
  phone: String|null,
  internalNotes: String|null,
  createdBy: ObjectId,
  updatedBy: ObjectId,
  createdAt: Date,
  updatedAt: Date,
  archivedAt: Date|null
}
```

New guest records reserve the normalized email with a unique partial index for active records, scoped to the wedding. A compatibility lookup also checks older records. The initial guest list uses `{ weddingId: 1, archivedAt: 1, _id: -1 }` for cursor pagination. New records store the required family side in `groupName` and an optional `householdName`. Existing group labels and missing family sides remain readable. Adding a guest and their selected event invitations is transactional. Private notes from earlier records are retained in storage and excluded from the directory response. Planned indexes: `{ weddingId: 1, archivedAt: 1, displayName: 1 }`; `{ weddingId: 1, groupId: 1, displayName: 1 }`; normalized contact indexes only if needed. Guest contact details and notes are planner-private.

### 4.11 `eventInvitations`

One invitation relationship per guest/event; this is the authoritative source of who is invited and RSVP response state. There is no separate RSVP collection in this design.

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  guestId: ObjectId,
  eventId: ObjectId,
  invitationStatus: "invited"|"removed",
  response: "no_response"|"attending"|"not_attending"|"maybe",
  responseSource: "guest_link"|"planner_offline"|"planner_edit",
  partySize: Number|null,
  responseNotes: String|null,
  respondedAt: Date|null,
  createdBy: ObjectId,
  updatedBy: ObjectId|null,
  createdAt: Date,
  updatedAt: Date,
  revision: Number,
  archivedAt: Date|null
}
```

Indexes:
- Unique `{ weddingId: 1, guestId: 1, eventId: 1 }`.
- `{ weddingId: 1, eventId: 1, invitationStatus: 1, response: 1 }` for RSVP counts/non-responders.
- `{ weddingId: 1, guestId: 1 }`.

Whether `maybe`, party size, and response notes are enabled is a product decision. If one household responds collectively, response must still be represented clearly for each invited person or as a household response model; do not mix both silently.

### 4.12 `vendors`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  name: String,
  category: String,
  contactName: String|null,
  email: String|null,
  phone: String|null,
  agreedAmountMinor: Number|null,
  currency: String,
  notes: String|null,
  createdBy: ObjectId,
  updatedBy: ObjectId,
  createdAt: Date,
  updatedAt: Date,
  revision: Number,
  archivedAt: Date|null
}
```

Indexes: `{ weddingId: 1, archivedAt: 1, category: 1, name: 1 }`.

The Budget & Vendors workspace stores the related event ID, installments, and recorded payments on the vendor. Appends use a revision check so concurrent writes cannot exceed the agreed balance. The target is stored in `weddingBudgetTargets`, keyed by wedding ID.

### 4.13 `budgetItems`

Planned estimates and budget categories.

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  title: String,
  category: String,
  estimatedAmountMinor: Number,
  currency: String,
  vendorId: ObjectId|null,
  eventId: ObjectId|null,
  notes: String|null,
  createdBy: ObjectId,
  updatedBy: ObjectId,
  createdAt: Date,
  updatedAt: Date,
  revision: Number,
  archivedAt: Date|null
}
```

Indexes: `{ weddingId: 1, archivedAt: 1, category: 1 }`; `{ weddingId: 1, eventId: 1 }`.

### 4.14 `expenses`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  title: String,
  category: String,
  amountMinor: Number,
  currency: String,
  spentAt: Date|null,
  vendorId: ObjectId|null,
  eventId: ObjectId|null,
  budgetItemId: ObjectId|null,
  notes: String|null,
  createdBy: ObjectId,
  updatedBy: ObjectId,
  createdAt: Date,
  updatedAt: Date,
  revision: Number,
  archivedAt: Date|null
}
```

Indexes: `{ weddingId: 1, archivedAt: 1, spentAt: -1 }`; `{ weddingId: 1, vendorId: 1 }`.

### 4.15 `payments`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  vendorId: ObjectId|null,
  expenseId: ObjectId|null,
  budgetItemId: ObjectId|null,
  amountMinor: Number,
  currency: String,
  dueAt: Date|null,
  status: "due"|"paid"|"cancelled",
  paidAt: Date|null,
  notes: String|null,
  createdBy: ObjectId,
  updatedBy: ObjectId,
  createdAt: Date,
  updatedAt: Date,
  revision: Number,
  archivedAt: Date|null
}
```

Indexes: `{ weddingId: 1, archivedAt: 1, status: 1, dueAt: 1 }`; `{ weddingId: 1, vendorId: 1, dueAt: 1 }`.

Do not store card, bank, or payment credentials.

### 4.16 `scheduleItems`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  eventId: ObjectId|null,
  title: String,
  startsAt: Date,
  endsAt: Date|null,
  timeZone: String,
  location: { name: String|null, address: String|null },
  contactName: String|null,
  contactPhone: String|null,
  notes: String|null,
  sortOrder: Number,
  guestVisible: Boolean,
  createdBy: ObjectId,
  updatedBy: ObjectId,
  createdAt: Date,
  updatedAt: Date,
  revision: Number,
  archivedAt: Date|null
}
```

Indexes: `{ weddingId: 1, archivedAt: 1, startsAt: 1, sortOrder: 1 }`; `{ weddingId: 1, eventId: 1 }`.

### 4.17 `weddingPages`

One guest-page configuration per wedding.

```js
{
  _id: ObjectId,
  weddingId: ObjectId,           // unique
  slug: String,                  // unique if public route uses slug
  status: "draft"|"published",
  greeting: String|null,
  invitationVideoUrl: String|null,
  visibleEventIds: [ObjectId],
  galleryEnabled: Boolean,
  liveStreamEventIds: [ObjectId],
  shareMessageTemplate: String|null,
  updatedBy: ObjectId,
  createdAt: Date,
  updatedAt: Date,
  revision: Number
}
```

Indexes: unique `{ weddingId: 1 }`; unique `{ slug: 1 }` if used. Keep guest-facing projections separate from raw planning docs.

### 4.18 `guestAccessGrants` and `guestSessions`

Email RSVP invitations use `guestEmailInvites`, unique per wedding and guest. Each record stores delivery status, worker availability time, token hash, and expiry. New grants require the matching account and store the latest invitation decision and its timestamp. Older records with an acceptance and no decision are treated as accepted. The server derives the link token with a server-held secret. RSVP updates are written to the matching `eventInvitations` record.

The shared grant and session model below is proposed for additional guest-link workflows.

```js
// guestAccessGrants
{
  _id: ObjectId,
  weddingId: ObjectId,
  tokenHash: String,
  scope: ["page:read", "rsvp:read", "rsvp:write", "gallery:read", "gallery:upload"],
  guestIds: [ObjectId],
  eventIds: [ObjectId],
  status: "active"|"revoked"|"expired",
  createdBy: ObjectId|null,
  createdAt: Date,
  expiresAt: Date|null,
  revokedAt: Date|null,
  lastUsedAt: Date|null
}
```

```js
// guestSessions
{
  _id: ObjectId,
  grantId: ObjectId,
  weddingId: ObjectId,
  sessionHash: String,
  createdAt: Date,
  expiresAt: Date,
  revokedAt: Date|null,
  lastUsedAt: Date|null
}
```

Indexes: unique token/session hashes; TTL on expiry; `{ weddingId: 1, status: 1 }`; `{ grantId: 1, revokedAt: 1 }`.

Do not store raw bearer tokens. A guest grant must never include planner, budget, organizer, or delete scopes.

### 4.19 `uploadSessions`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  grantId: ObjectId|null,
  plannerUserId: ObjectId|null,
  objectKey: String,
  declaredContentType: String,
  declaredSizeBytes: Number,
  status: "created"|"uploaded"|"verified"|"processing"|"failed"|"expired",
  createdAt: Date,
  expiresAt: Date,
  completedAt: Date|null,
  failureCode: String|null
}
```

Indexes: unique `{ objectKey: 1 }`; TTL `{ expiresAt: 1 }`; `{ weddingId: 1, status: 1, createdAt: 1 }`.

### 4.20 `photos`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  uploadSessionId: ObjectId,
  originalObjectKey: String,
  thumbnailObjectKey: String|null,
  displayObjectKey: String|null,
  contentType: String,
  sizeBytes: Number,
  checksum: String|null,
  width: Number|null,
  height: Number|null,
  status: "processing"|"ready"|"processing_failed"|"deleting"|"deleted",
  uploadedByGuestGrantId: ObjectId|null,
  uploadedByPlannerUserId: ObjectId|null,
  createdAt: Date,
  readyAt: Date|null,
  deletedAt: Date|null,
  deletedByUserId: ObjectId|null,
  deletionError: String|null
}
```

Indexes: `{ weddingId: 1, status: 1, createdAt: -1, _id: -1 }`; `{ uploadSessionId: 1 }`; `{ weddingId: 1, deletedAt: 1 }`.

Store object keys, not permanent public S3 URLs. Generate short-lived read URLs only after access validation. Admin deletion removes original/derivative keys and updates status; retry transient failures.

### 4.21 `auditEvents`

```js
{
  _id: ObjectId,
  weddingId: ObjectId,
  actorType: "planner"|"guest"|"system",
  actorUserId: ObjectId|null,
  actorGrantId: ObjectId|null,
  action: String,
  targetType: String,
  targetId: ObjectId|null,
  requestId: String|null,
  createdAt: Date,
  safeMetadata: Object
}
```

Audit events include organizer invite/revoke, event deletion, photo deletion, guest link revoke, and sensitive settings changes. Do not store passwords, raw tokens, signed URLs, or unnecessary PII in audit metadata. Retention policy is open.

## 5. Relationship and consistency rules

- `weddingId` is required on every wedding-owned collection.
- Validate that referenced event/vendor/guest IDs belong to the same wedding before writes.
- Membership role is authoritative; never trust a role field supplied by React.
- Organizer removal invalidates membership-dependent access on the next request.
- Event invitation is unique per guest/event; RSVP response is stored with that invitation relation to avoid duplicate RSVP documents.
- Vendor payment totals are computed from payment records, not manually duplicated as a mutable total.
- Dashboard totals should be aggregated from budget/expense/payment/event invitation data; cache only if measured need exists.
- MongoDB transactions may be used for multi-document operations within MongoDB (e.g., accept organizer invite + create membership). S3 operations cannot participate in MongoDB transactions; use state transitions and reconciliation.

## 6. MongoDB validation and update practices

- Add collection validators for required fields, BSON types, enums, and nonnegative amounts/sizes.
- Apply application validation for cross-document wedding ownership, timezone/currency validity, and state transitions.
- Use `revision`/expectedRevision for conflicting edits; return API 409 rather than silently overwriting.
- Use soft deletion/archive for records with financial/audit references. Define retention and cascade policy before launch.
- Avoid storing large event lists, RSVP lists, or photos in embedded arrays.
- Keep text search/index design simple initially; add specialized search only if required by guest list size.

## 7. Index rollout

Create indexes through versioned migrations/deployment scripts, not ad-hoc production console edits. Review `explain()` for dashboard, RSVP, event, payment, and gallery queries using realistic wedding-size data. Use unique constraints before accepting production writes.

## 8. Backup, restore, and data lifecycle

- Atlas backup tier and restore point need selection before production data is entered.
- S3 versioning is recommended for originals; lifecycle/retention must be chosen with the couple.
- Reconciliation job should identify photo records missing objects and orphan S3 keys after partial failures.
- Export core wedding data using a documented export format.
- Define delete/export behavior for wedding workspace, planner accounts, guests, links, photos, and financial records.

## 9. Open schema decisions

1. RSVP per guest versus household-level response, and party-size/meal fields.
2. Whether `households` are required or grouping alone suffices.
3. Guest access grant scopes, expiry, and gallery link design.
4. User auth provider versus local password hash fields.
5. Event hard-delete versus admin soft-delete/restore window.
6. Whether photo originals are retained alongside derivatives.
7. Upload file types, maximum size/count/quota, checksum behavior.
8. Currency and exact money minor-unit rules for selected currencies.
9. Schedule guest visibility.
10. Retention duration for audit and account data.
