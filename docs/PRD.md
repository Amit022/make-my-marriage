# Make My Marriage — Product Requirements Document

**Document type:** Product Requirements Document (PRD)  
**Status:** Engineering handoff draft  
**Version:** 3.0  
**Updated:** 11 December 2026  
**Product:** Responsive web application for planning and sharing one wedding

## 1. Product summary

Make My Marriage is a real wedding-planning product for a couple and the people they invite to organize the wedding with them. It gives the couple and organizers one shared planning workspace, and gives guests a simple wedding page for the digital invitation, event details, RSVP, YouTube Live link, and shared photos.

The couple and organizers use signed-in accounts. New email invitations use an account with the invited email. Previously issued links remain account-free. The product is intended for real wedding planning and wedding-day use, not a demo.

## 2. Problem and product goal

Multi-event weddings require coordination across dates, tasks, vendors, payments, family members, guests, and event-specific RSVPs. This information often lives in separate spreadsheets and conversations. The app should provide one current source of truth and make delegation clear.

### Product goals

- Let the couple start a wedding workspace quickly, even if they are not ready to add events.
- Let both members of the couple and invited organizers plan in one shared workspace.
- Help users see upcoming events, incomplete work, outstanding RSVPs, and payment due dates.
- Let guests open invitations and complete guest actions without a product account.
- Let guests upload photos and see other guests’ uploads.
- Work reliably on phones because guests will open links shared through WhatsApp.

## 3. Users and roles

### Couple / wedding admins

The couple creates the wedding workspace and has admin access. Couple admins can manage organizers, delete events, and delete photos. The product must treat both members of the couple equally. The first Couple Admin can create or revoke an email-bound partner invitation from Overview. The single-use link expires after seven days and grants the invited account Couple Admin access to the same wedding.

### Organizer

An organizer is displayed as **Manager** in the UI and is invited by a couple admin. Organizers can contribute to planning, create and edit events, and manage planning modules. They cannot delete events or photos and cannot manage organizer membership.

### Guest

A guest opens a wedding or invitation link. Guests receiving a new email invitation sign in or create a guest account before accepting it. Their available actions are limited to the guest page, their RSVP scope, and the photo gallery.

## 4. Permissions

| Action | Couple/admin | Organizer | Guest |
|---|---:|---:|---:|
| Create wedding workspace | Yes | No | No |
| Invite/remove organizers | Yes | No | No |
| Create/edit events | Yes | Yes | No |
| Delete events | Yes | No | No |
| Create, assign, edit, complete tasks | Yes | Yes | No |
| Manage guest list and event invitations | Yes | Yes | No |
| Remove guests | Yes | No | No |
| Record an RSVP received offline | Yes | Yes | No |
| Submit/update own scoped RSVP | On behalf of guest | On behalf of guest | Yes, without account |
| View and manage budgets, expenses, vendors, and payments | Yes | No | No |
| Edit invitation page/video link | Yes | Yes | No |
| Add/update YouTube Live link | Yes | Yes | No |
| Manage day-of schedule | Yes | Yes | No |
| View/upload gallery photos | Yes | Yes | Yes, with guest access link |
| Delete gallery photos | Yes | No | No |

All permissions must be enforced by the server, not only by hiding controls in the interface.

## 5. Scope

### In scope for the first release

1. Account creation and sign-in for the couple and organizers.
2. Wedding workspace setup, with optional event creation during onboarding.
3. Suggested and fully customizable events.
4. Organizer invitations and role-aware planning access.
5. Tasks with owner, due date, and completion state.
6. Guest list, guest grouping, event invitations, and per-event RSVP tracking.
7. Manual WhatsApp sharing for invitations and reminders.
8. Budget, expense, vendor, agreed-cost, payment, and payment-due tracking.
9. Day-of timeline with times, places, and contacts.
10. Guest-facing digital invitation page with an externally hosted invitation-video link.
11. YouTube Live link that opens YouTube for the guest.
12. Guest photo upload and shared gallery, designed for approximately 5,000 photos.
13. Admin-only event and photo deletion.
14. Production-grade persistence, access control, backup, recovery, and mobile experience.

### Explicitly out of scope

- Guest travel, accommodation, room assignments, or pickup coordination.
- Automatic WhatsApp delivery, WhatsApp Business integration, or delivery receipts.
- Building a live-stream service; the stream is hosted on YouTube.
- Building an invitation video editor or video-hosting service.
- Vendor marketplace, vendor booking, contracts, or payment processing.
- Native mobile apps.

## 6. Product information architecture

### Planner workspace navigation

- Overview
- Events
- Tasks
- Guests
- Budget & Vendors
- Day-of Schedule
- Wedding Page
- Organizers (admins only)

### Overview dashboard

The initial Overview opens after onboarding and is available to couple admins. It shows saved wedding details and a countdown. The dashboard opens with live planning data. A labeled sample preview shows example RSVP and budget figures. Sample figures are display only. Organizer dashboard permissions are pending. The full dashboard will include:

- Wedding name/date and countdown.
- Next upcoming event.
- Tasks due soon, overdue tasks, and completed-task count/list access.
- RSVP progress by event and a path to non-responders.
- Budget snapshot and upcoming vendor payment dates.
- Quick actions: Create event, Add task, Add guest, Add expense, Share invitation, and Invite organizer for admins.
- Helpful empty states when onboarding is incomplete.

## 7. Core functional requirements

### 7.1 Account and wedding setup

- A couple member can create an account with email and password and create a wedding workspace. Account creation does not require email verification.
- After signup, the new couple member starts a session and opens onboarding. The bride’s name, groom’s name, wedding title, wedding date, event place, time zone, and currency are required. Description is optional. An organizer or guest cannot create a workspace.
- New weddings default to INR. The couple can select a different currency during setup.
- **Next: Create event** validates wedding details and opens the optional first-event card. The split photo and preview stay visible. **Back** returns to the entered details. The final actions create the workspace with or without a first event and then open Overview.
- After setup, the dashboard offers a persistent **Create event** action.
- Setup progress can be resumed later.

### 7.2 Events

Each event includes name, date, start time, optional end time, location, optional description, and optional guest-facing notes.

- Couple/admins and organizers can create and edit events.
- Only admins can delete events; show a confirmation before deletion.
- Events can be created from onboarding, dashboard, and Events page.
- Events are listed chronologically with day filters, upcoming/past badges, event photos, and RSVP counts. Create event offers editable ceremony suggestions. Custom events use a generic wedding photo when their title does not match a suggestion.
- Events can be associated with guest invitations, tasks, expenses, schedule entries, and a YouTube Live link.

### 7.3 Tasks

- Authorized planning users can create tasks with title, optional description, owner, due date, and optional event association.
- Authorized planning users can edit and mark tasks complete.
- Suggested states: To do, In progress, Done. Overdue is derived when an incomplete task has a past due date.
- Provide filters for status, owner, and due date.

### 7.4 Guests and event-specific RSVPs

The guest directory lets couple admins list and add guests while keeping the shared sidebar visible. It supports search, group and household labels, assignment to existing events, and per-event RSVP filters. New guests require a name and an email address unique within that wedding. Couple admins can email one private RSVP link per guest for all of their assigned events. Adding a guest in the workspace also queues the invitation email. Couple admins can remove guests, which archives their event invitations and revokes the RSVP link. The By event view shows RSVPs for the selected event. Organizer access and group management are planned.

- New guests require one family side, either Bride’s side or Groom’s side. Household remains optional. Existing group labels remain visible in the directory.
- Planning users choose which events each guest is invited to.
- Track RSVP separately for every invited event.
- Proposed response states: No response, Attending, Not attending. Additional fields remain open.
- Planning users can record a response received outside the app.
- Planning users can filter by event, group, and response state, including no response.
- Identify non-responders and provide a WhatsApp share action or copyable reminder. The user sends the message manually.

### 7.5 Digital invitation and WhatsApp sharing

- The wedding page includes invitation text, couple display names, event information, and an externally hosted invitation-video link.
- Planning users can preview the guest-facing page.
- Provide a copy-link and WhatsApp share action with editable/copyable message text.
- The app does not automatically send messages.
- The invitation video and YouTube live stream are separate fields and actions.

### 7.6 Budget, expenses, vendors, and payments

- Couple Admins can record budget line items/estimates and actual expenses by category, amount, date, optional event, and notes.
- Vendor records include name, service/category, contact details, agreed total, and notes.
- Payment records include amount, due date, status, and paid date.
- Show estimated/agreed, paid, and remaining amounts clearly.
- Store one wedding currency; support it consistently across all totals.
- The app tracks payments but does not process them.

### 7.7 Day-of schedule

- Planning users can add/edit/reorder chronological schedule entries.
- Each entry includes time, activity/event, location, contact person, and optional notes.
- Make the schedule easy to consult on mobile.
- Guest visibility is not assumed; it remains configurable/decision pending.

### 7.8 YouTube Live

- Authorized planning users can save a YouTube Live URL against a wedding event and choose whether it is visible to guests.
- Planners can open or copy the YouTube URL and share it directly with invited guests. Guest RSVP pages do not display the stream.
- Show a clear state when no link is set, the stream is upcoming/live/ended, or the link is unavailable.
- No video is hosted or embedded by the app in the MVP.

### 7.9 Photo gallery

The planner sidebar and accepted invitation include a gallery preview before cloud storage is connected. The preview uses sample photos and temporary uploads scoped to the current gallery view. It does not share or retain those uploads. Production storage integration and the agreed R2 Standard free-tier guardrails are a follow-up. The older S3 architecture below describes the original storage proposal.

- Guests can upload and view photos without creating accounts.
- Newly uploaded photos become visible without admin approval.
- Only couple/admin accounts can delete photos.
- Upload progress, success, recoverable error, and retry states are required.
- Store image binaries in Amazon S3; MongoDB stores metadata and object keys only.
- Design gallery browsing for about 5,000 photos using pagination, lazy loading, and image derivatives/thumbnails.

### 7.10 Organizer management

- Either Couple Admin can open **Invite organizer** on Overview and create a private link bound to the organizer’s email. The link is single-use and expires after seven days. Accepting it grants the **Manager** role in the existing wedding. Managers cannot invite organizers.
- The Couple Admin-only Organizers page lists active team members and unexpired invitations. Either Couple Admin can replace or revoke a pending organizer link and remove an organizer’s access.
- Organizers can help manage the planning modules but cannot manage organizer membership or perform admin-only deletions.
- Permission-aware controls should be apparent in the UI.

## 8. Primary user journeys

### Journey A — Couple setup

1. Create account and wedding workspace.
2. Enter wedding basics.
3. Add suggested/custom events or skip events.
4. Land on the Overview dashboard with useful next steps and a Create event action.

### Journey B — Organizer joins

1. Couple/admin creates an organizer invitation.
2. Invitation is shared using the chosen channel.
3. Invitee creates/signs into a planner account and accepts the wedding-specific invite.
4. Organizer lands in the shared workspace with organizer permissions.
5. Couple/admin can remove access later.

### Journey C — Create/manage an event

1. Couple or organizer selects Create event.
2. Add name, date/time, location, and optional details.
3. Save and see the event in the chronological list and dashboard.
4. Couple or organizer can edit; only admin can delete.

### Journey D — Plan tasks and costs

1. Planning user creates/assigns a task and due date.
2. Assignee updates status/marks complete.
3. Planning user records budget items, vendors, expenses, and payments.
4. Dashboard surfaces tasks and payments requiring attention.

### Journey E — Invite guests and collect RSVPs

1. Planning user adds/organizes guests and assigns events.
2. Couple/organizer shares the invitation link via WhatsApp.
3. Guest opens the page without an account, views event information, and responds to invited events.
4. Planning workspace updates RSVP status.
5. Planning user shares reminders manually with non-responders.

### Journey F — Wedding day and photos

1. Planning user sets the YouTube Live URL and day-of schedule.
2. Organizers consult the timeline and contacts.
3. Guest opens the wedding page and watches on YouTube when available.
4. Guest uploads/views photos in the shared gallery.
5. Admin can remove a photo; other roles cannot.

## 9. Acceptance criteria

- Couple can complete setup without creating any events.
- Couple and organizer can create/edit events; organizer cannot delete; admin can delete with confirmation.
- Organizers can manage tasks, guests/RSVP records, invitation settings, stream link, and day-of schedule.
- Couple/admin can invite/revoke organizers.
- Tasks support ownership, due dates, and completion.
- Guest list assigns invitees to individual events and shows RSVP status per event.
- Guests can RSVP without an account.
- Invitation page supports external invitation video link and manual WhatsApp sharing.
- Guest-facing stream action opens YouTube; rest of wedding page remains usable if stream is unavailable.
- Guests can upload and browse photos without accounts; uploads appear without approval; admin alone deletes.
- Dashboard surfaces next event, tasks, RSVP progress, and payment due dates.
- Data persists across devices/sessions; production backup and restore have been demonstrated.
- Travel/accommodation is not required for MVP acceptance.

## 10. Production and quality requirements

- Persistent server-side storage; no browser-only data source.
- Workspace isolation between weddings.
- Server-side role checks on all protected operations.
- Secure, revocable planner sessions and scoped guest-link access.
- Private S3 bucket; short-lived, object-specific upload/download authorization.
- File validation, upload size/count controls, rate limits, and admin removal.
- Mobile-first guest experience; accessible labels, focus states, contrast, and clear errors.
- Loading, empty, saved, failure, retry, and deletion-confirmation states.
- Use layout-matched skeletons during page data loads, with reduced-motion support. Keep entered values visible during form submissions.
- Backups for MongoDB and version/recovery policy for S3.
- Monitoring, error reporting, rollback, and incident contact/process for wedding-day use.
- Export core wedding planning data.

## 11. Open decisions for review

These decisions are intentionally not treated as approved:

1. Guest access: one shared wedding link versus personal/household RSVP links.
2. Gallery privacy: anyone with a private link, passcode, or separate gallery access token.
3. Planner sign-in: email and password confirmed.
4. Organizer invite delivery: manual link sharing or transactional email provider.
5. RSVP fields: yes/no only, maybe, party size, meal choice, or notes.
6. Invitation video source: external link is the current design assumption; confirm versus direct upload.
7. Reminder tracking: whether to record reminders shared or only generate copy/share text.
8. Guest schedule visibility.
9. Wedding currency, time zone, date format, and languages.
10. Photo file types/size limits, total quota, retention, and thumbnail processing implementation.
11. Whether to let organizers be explicitly promoted to photo-admin; default is admin-only.
12. Vercel function deployment implications: stateless Express function, no persistent server process.

## 12. Deferred roadmap

Guest travel and accommodation, including arrival/departure, rooms, hotels, and pickups, is deferred to a later MVP.
