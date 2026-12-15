# Make My Marriage — System Design

**Document type:** Engineering System Design / HLD  
**Status:** Draft for review and implementation planning  
**Version:** 1.0  
**Updated:** 11 December 2026  
**Companion docs:** [PRD](PRD.md) · [API Contract](API_DESIGN.md) · [MongoDB Design](DB_DESIGN.md)

## 1. Purpose and decision status

This document describes the production system boundary, request flows, security model, deployment, storage, failure handling, and operations for the wedding-planning app.

### Approved stack and product constraints

- Modular monolith.
- React frontend.
- Node.js backend.
- Vercel app deployment.
- MongoDB Atlas for application data.
- Amazon S3 for photo files; no photo binaries in MongoDB.
- YouTube Live is external; guest watches on YouTube.
- Guests do not create accounts.
- Manual WhatsApp sharing only.
- Email/password planner authentication with MongoDB-backed opaque sessions.

### Proposals that require confirmation

- Express 5 as Node HTTP framework.
- Scoped household RSVP links and separate gallery access links.
- S3 presigned direct uploads and downloads.
- AWS Lambda triggered by S3 events for thumbnail generation.
- A transactional email provider for password recovery and organizer invites.

## 2. Architecture goals

1. Keep one codebase and a modular domain structure.
2. Make Node API the trusted authorization and validation boundary.
3. Keep planner data private and wedding-scoped.
4. Allow guests account-free RSVP/photo flows with narrowly scoped links.
5. Keep image bytes out of MongoDB and Vercel request bodies.
6. Support a gallery with approximately 5,000 photos.
7. Operate safely for a real wedding with recovery and observability.

## 3. Context diagram

```mermaid
flowchart LR
  Couple[Couple/admin browser] --> Vercel[Vercel app]
  Organizer[Organizer browser] --> Vercel
  Guest[Guest browser, no account] --> Vercel
  Vercel --> Atlas[(MongoDB Atlas)]
  Vercel -->|create scoped signed URL| Guest
  Guest -->|upload/read image bytes| S3[(Private S3 bucket)]
  S3 -->|object event, proposed| Worker[AWS Lambda media worker]
  Worker --> S3
  Worker --> Atlas
  Guest -->|Watch on YouTube| YouTube[YouTube Live]
  Couple -->|manual share| WhatsApp[WhatsApp]
  Organizer -->|manual share| WhatsApp
```

## 4. Components and responsibilities

| Component | Responsibilities | Must not do |
|---|---|---|
| React planner UI | Dashboard, forms, role-aware navigation, user actions | Enforce permissions alone or contain database/S3 secrets |
| React guest UI | Invitation, RSVP, stream link, photo gallery | Expose planner-only fields or allow guest deletion |
| Node API on Vercel | Planner auth, wedding authorization, validation, domain actions, guest link exchange, S3 signing | Store persistent state in process memory or accept unrestricted guest requests |
| MongoDB Atlas | Persistent wedding/user/planning/photo metadata | Store photo binary data |
| Amazon S3 | Private originals and derivatives | Publicly list/read/write all wedding photos |
| Optional Lambda media worker | Validate uploaded file, strip EXIF, generate derivatives, update processing state | Handle wedding business authorization independently of API grants |
| YouTube | Stream hosting and playback | Be treated as an internal app dependency |
| WhatsApp | User-initiated link/message sharing | Be called as an automated sending API in MVP |

## 5. Vercel deployment model

Deploy React static assets and the Node API from one repository/project. Route `/api/v1/*` to the backend function and planner/guest page routes to the React application. Prefer one origin for UI and API to simplify secure cookies.

Vercel runs an Express application as a function, not as an always-running Node process. The design therefore:

- Keeps API handlers stateless across invocations.
- Stores sessions in MongoDB, not process memory.
- Stores photos in S3, not local disk.
- Avoids WebSocket/persistent-connection requirements in MVP.
- Uses S3 presigned links so image bytes do not pass through the function.
- Sets the Vercel function region near MongoDB Atlas.

If the product later needs realtime collaboration, persistent sockets, or long-running jobs, revisit the app-hosting model.

## 6. Planner authentication and account flows

Planner authentication uses email and password with MongoDB-backed sessions. Signup activates accounts without verifying email. SMTP is only needed to recover a previously verified account.

### 6.1 Couple registration and login

```mermaid
sequenceDiagram
  actor Couple
  participant UI as React
  participant API as Node API
  participant DB as MongoDB Atlas
  Couple->>UI: Submit email and password
  UI->>API: POST /auth/register
  API->>API: Validate + hash password
  API->>DB: Create active account
  API-->>UI: Confirm account creation
  Couple->>UI: Submit login
  UI->>API: POST /auth/login
  API->>DB: Verify password and create session record
  API-->>UI: Set Secure, HttpOnly, SameSite cookie
  UI->>API: GET /auth/me
  API-->>UI: User and wedding membership summary
```

### 6.2 Session rules

- Use a cryptographically random opaque session secret in a `Secure`, `HttpOnly`, `SameSite=Lax` cookie.
- Store only the hash of the secret in a MongoDB `sessions` record; include `userId`, created/expiry/revocation timestamps.
- Validate the session and current membership on protected requests.
- Revoke on logout, password reset, account disable, and policy-required membership removal.
- Use CSRF protection and strict origin checks on cookie-authenticated mutations.
- Rate-limit login, register, and reset endpoints.
- Never return credential/session secrets to React.

### 6.3 Organizer invitation and acceptance

1. Couple/admin creates an invitation bound to wedding, organizer role, and intended email.
2. API stores a token hash, expiry, creator, and pending status.
3. App returns a shareable one-time URL. Couple may manually share the link; email delivery can be added when provider is selected.
4. Invitee opens URL, signs in or registers, verifies the intended email, and accepts.
5. API atomically creates organizer membership and consumes invite.
6. Couple/admin can revoke invite or remove membership.

Organizers cannot invite/remove organizers, promote themselves, or grant admin permissions.

## 7. Guest access and authorization

### 7.1 Proposed account-free access

Use high-entropy, wedding-scoped link tokens with explicit capabilities. Recommended grants:

- RSVP grant scoped to one guest/household and its invited events.
- Gallery grant scoped to gallery read/upload only.
- Public wedding-page projection containing only guest-safe fields.

Exchange link token for a short-lived guest session cookie and redirect to a clean URL. Store token hashes; support expiry and revocation. The precise link model remains a product decision.

### 7.2 Authorization sequence

```mermaid
flowchart TD
  Request[Incoming API request] --> Actor{Planner session or guest grant?}
  Actor -->|Planner| Session[Validate session]
  Actor -->|Guest| GuestGrant[Validate grant + scope]
  Session --> Wedding[Resolve wedding membership]
  GuestGrant --> Scope[Resolve guest scope]
  Wedding --> Role[Check role capability]
  Scope --> AllowedGuest{Action within grant?}
  Role --> Input[Validate fields and state transition]
  AllowedGuest -->|Yes| Input
  AllowedGuest -->|No| Deny[403 forbidden]
  Role -->|No| Deny
  Input --> Query[Query/write scoped by weddingId]
  Query --> Audit[Audit sensitive action]
  Audit --> Response[Return minimum required fields]
```

### 7.3 Role rules

| Capability | Couple/admin | Organizer | Guest |
|---|---:|---:|---:|
| Manage organizer roster | Yes | No | No |
| Create/edit events | Yes | Yes | No |
| Delete events | Yes | No | No |
| Manage tasks, guests, RSVPs, and schedule | Yes | Yes | No |
| View and manage budget, vendors, and payments | Yes | No | No |
| Configure invitation and YouTube link | Yes | Yes | No |
| RSVP | On behalf of guest | On behalf of guest | Own token scope only |
| View/upload gallery | Yes | Yes | With gallery grant |
| Delete photos | Yes | No by default | No |

Every mutation is authorized server-side. Every planning query is scoped to membership and `weddingId`. Guest-facing endpoints return projections, not raw documents.

## 8. Core user and data flows

### 8.1 Workspace setup

1. Couple registration starts a session. Returning couple members sign in.
2. Users with an active membership open their workspace. Eligible couple accounts without a membership enter the bride and groom names, wedding title, date, place, time zone, currency, and optional description.
3. `POST /weddings` creates the workspace and the creator’s admin membership in one transaction.
4. The private Overview dashboard shows the wedding details and countdown alongside live upcoming events, task totals, and event RSVPs. A labeled sample preview illustrates RSVP and budget figures. The client renders the examples without storing them. Its endpoint checks active admin membership for the requested wedding. Organizer dashboard access and event creation are separate features.

### 8.2 Event create/update/delete

- Create/edit: Admin and organizer can create or update scoped event fields.
- Delete: Admin only, with confirmation in UI and server check. Use soft delete and audit record as proposed; hard retention/restore policy needs confirmation.
- Event updates become visible on guest page projections where that event is guest-facing.

### 8.3 Guest setup and RSVP

1. Planning user creates a guest and event invitations.
2. API creates RSVP grant scoped to guest/household and event invitations (proposed).
3. Couple/organizer shares invitation link manually on WhatsApp.
4. Guest exchanges grant, sees only guest-safe event info and RSVP form.
5. Guest submits responses; API upserts one response per invited guest/event.
6. Planner dashboard updates RSVP totals and non-responder list.

### 8.4 Photo upload and view

```mermaid
sequenceDiagram
  actor Guest
  participant UI as React guest page
  participant API as Node API function
  participant DB as MongoDB Atlas
  participant S3 as Private S3 bucket
  participant Worker as Thumbnail worker (proposed)
  Guest->>UI: Select images
  UI->>API: Create upload session (grant, content type, size)
  API->>API: Validate grant, limits, rate and quota
  API->>DB: Save pending upload session + random object key
  API-->>UI: Return short-lived single-object signed upload URL
  UI->>S3: Upload bytes directly
  UI->>API: Complete upload session
  API->>S3: Verify object exists and actual size/type
  API->>DB: Create photo metadata, status=processing
  S3-->>Worker: Object-created event
  Worker->>S3: Validate, strip EXIF, create thumbnail/display images
  Worker->>DB: Mark photo ready and save derivative keys
  Guest->>UI: Browse gallery
  UI->>API: GET paginated photos
  API->>DB: Query photo metadata by weddingId + cursor
  API-->>UI: Return metadata + short-lived read URLs
```

- S3 bucket is private and blocks public access.
- MongoDB stores object keys/metadata only.
- The guest browser uploads directly to S3; no binary upload through Vercel function.
- New approved uploads become visible without admin moderation.
- Admin deletion hides metadata immediately and deletes originals/derivatives. Retry failed object deletions and audit them.
- Lambda thumbnailing is proposed, not approved. At 5,000 photos, paginated metadata, thumbnails, and lazy loading are required.

### 8.5 Invitation and WhatsApp

- Planner edits invitation page and external video URL.
- App prepares a copyable URL and message text / WhatsApp share target.
- User manually sends the message. No automated WhatsApp send API in MVP.

### 8.6 YouTube Live

- Planner saves YouTube Live URL against event and sets guest availability.
- Planners copy and share the YouTube URL directly with invited guests. The link opens YouTube without routing guests through the planning workspace.
- Unavailable stream must not break event information, RSVP, or gallery.

### 8.7 Budget/vendor/payment

- A Couple Admin creates budget item, vendor, expense, and payment records.
- Dashboard summarizes estimates/actuals, paid/outstanding amounts, and upcoming due dates.
- No payment processing or card/bank details.

### 8.8 Day-of schedule

- Planning users add/edit/reorder schedule rows with start/end, event/activity, location, contact, and notes.
- Mobile agenda view is required. Guest visibility is an open product decision.

## 9. Data ownership overview

Full schema and indexes are in [MongoDB Design](DB_DESIGN.md). All wedding-owned records carry `weddingId`.

Primary collections: `users`, `sessions`, `weddings`, `memberships`, `organizerInvites`, `events`, `tasks`, `guestGroups`, `households`, `guests`, `eventInvitations` (including RSVP state), `guestAccessGrants`, `guestSessions`, `authRateWindows`, `vendors`, `budgetItems`, `expenses`, `payments`, `scheduleItems`, `weddingPages`, `uploadSessions`, `photos`, and `auditEvents`.

## 10. Security and privacy

- Private planner data is never exposed through guest API paths.
- Use HTTPS, server-held secrets, secure cookies, CSRF defenses, input validation, and rate limits.
- Hash planner sessions, guest link tokens, reset tokens, and invitation tokens before storing.
- Guest tokens are scoped, revocable, expire according to policy, and never grant delete/admin capabilities.
- Use object-specific short-lived S3 upload/read grants. Never expose IAM credentials or public bucket listing.
- Enforce file size/type/count/quota; verify actual uploaded bytes and file signature.
- Sanitize uploaded image derivatives and strip EXIF GPS metadata.
- Audit organizer changes, event/photo deletion, access revocation, and relevant administrative actions.
- Do not log passwords, token values, signed URLs, or guest contact details.

## 11. Reliability and deployment operations

### Environments

Separate local/development, preview/staging, and production Vercel config, MongoDB database/credentials, and S3 buckets. Preview deployments must not have production delete privileges or real guest data.

### Backups/recovery

- Configure Atlas backups and document restore steps.
- Define S3 versioning and lifecycle/retention for originals and derivatives.
- Reconcile photo metadata and S3 objects after failures/restores.
- Test a restore before invitations are distributed.
- Provide a practical export of core wedding planning data.

### Monitoring

Track API latency/errors, login failures, authorization denials (without secrets), database errors, S3 upload/delete failures, thumbnail job lag, and deployment status. Have a support contact and rollback/recovery plan for wedding-day use.

### Degradation

- MongoDB outage: fail writes explicitly; never report unsaved changes as saved.
- S3 outage: planning/RSVP remain usable; gallery shows retryable issue.
- YouTube outage: other wedding page areas remain usable.
- Thumbnail failure: retain original, retry processing, show a safe processing/error state.

## 12. Five-thousand-photo behavior

- Use cursor pagination; never return all photos in one response.
- Start with a bounded page size (implementation to choose, e.g. 40 items).
- Load thumbnail/display derivatives first; load original only when requested.
- Generate derivatives asynchronously, not in one web request.
- Upload and download directly between browser and S3 using scoped URLs.
- Monitor per-wedding object count and bytes; configure limits before launch.
- Re-evaluate CDN/storage egress only after expected image sizes and view volume are known; S3 remains selected for initial storage.

## 13. Implementation sequence

1. Confirm open architecture decisions: guest-link access, authentication method, Vercel function model, email provider, gallery privacy, file limits, thumbnail worker, locale/region.
2. Create repository, environments, Vercel routing, Atlas connectivity, S3 private buckets, secrets, health checks, logging.
3. Implement planner auth/session, workspace membership, permission middleware, and organizer invitations.
4. Implement events, tasks, guests/event invitations/RSVP, budget/vendor/payment, and day-of schedule.
5. Implement invitation page, manual WhatsApp share, guest token exchange, RSVP experience.
6. Implement direct S3 upload, gallery metadata/pagination, derivatives, and admin deletion.
7. Implement YouTube URL settings and guest Watch on YouTube.
8. Complete authorization, mobile, upload, backup/restore, monitoring, and rollback release checks.

## 14. Open decisions before implementation

1. Shared versus guest/household-specific RSVP links.
2. Separate gallery token or same private wedding-page link; passcode or link-only access.
3. Planner auth: email and password confirmed.
4. SMTP relay selection per deployed environment and organizer invite delivery.
5. Vercel function deployment model accepted versus a persistent Node server requirement.
6. AWS Lambda thumbnail worker approval.
7. Guest photo file types, per-file size, wedding quota, retention, and original-resolution policy.
8. Guest schedule visibility.
9. RSVP response fields.
10. Currency/time zone/language.
11. Region of wedding/primary guest population for Vercel, Atlas, S3.

## 15. References

- [Vercel: Express on Vercel](https://vercel.com/docs/frameworks/backend/express)
- [MongoDB Atlas deployment environments](https://www.mongodb.com/docs/deployment/)
- [MongoDB data modeling relationships](https://www.mongodb.com/docs/manual/applications/data-models-relationships/)
- [Amazon S3 presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)
