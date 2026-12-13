# Make My Marriage

## Start here

Make My Marriage is a responsive wedding planner. The couple and invited organizers share a private workspace for events, tasks, guest lists, per-event RSVPs, budgets, vendor payments, and the day-of schedule. New email invitations require guests to sign in with the invited email before accepting and accessing scoped RSVPs. Previously issued links remain account-free until expiry. Event creation is optional during onboarding. WhatsApp sharing is manual, and the app tracks vendor payments.

Read the relevant project documents before implementing a feature. They contain draft proposals and open decisions alongside product requirements.

- Product scope, roles, and acceptance criteria. [Product requirements](docs/PRD.md)
- Architecture, deployment, system flows, and proposed implementation order. [System design](docs/SYSTEM_DESIGN.md)
- Collections, indexes, ownership, and consistency rules. [Database design](docs/DB_DESIGN.md)
- Proposed endpoints, request and response contracts, and error conventions. [API contract](docs/API_DESIGN.md)
- Local setup and commands. [README](README.md)

## Current scaffold

- A TypeScript modular monolith on Node.js 26. Vite builds the React client into the generated `public/` directory. `src/index.ts` exports the Express app for Vercel, and `src/server/local.ts` runs it locally. Keep the client and `/api/v1` on one origin. The Vite proxy targets the API on port `3001` by default.
- `src/client/` contains the welcome screen and its CSS. The PRD defines the current responsive and accessibility requirements. A standalone UI design system has yet to be added to the repository.
- `src/server/modules/` holds domain code and routes. `GET /api/v1/health` checks process liveness. Planner account and session routes are under `/api/v1/auth`. Workspace creation and member-scoped reads are under `/api/v1/weddings`. The MongoDB client in `src/server/infrastructure/` connects lazily when called. `src/shared/contracts/` holds browser-safe contracts, including the Zod health schema.
- Planner accounts use email/password and MongoDB-backed sessions. Signup activates the account immediately without verifying email. Couple signup opens wedding onboarding, and the workspace dashboard reads persisted wedding details. Couple admins can list and add guests in the private workspace. Event creation, organizer invitations, guest-facing workflows, and S3 integration are future work.

## Implementation guidelines

- Work on the requested feature. Use the system design's implementation sequence for dependencies. Resolve decisions that directly affect the feature before implementing them, and update the relevant docs when those decisions are agreed.
- Use supplied mockups as the visual reference for layout, spacing, typography, and controls. Compare the rendered page with the reference before delivering UI changes.
- Enforce membership, role, and `weddingId` on the server for wedding-scoped planner requests. Validate that referenced records belong to the same wedding. Couple admins manage organizers and can delete events and photos. Organizers can create and edit events and manage planning modules. Guest access is scoped to allowed actions and returns explicit guest-safe fields.
- Keep one authoritative RSVP on each guest/event invitation. Use UTC timestamps with an IANA timezone for display, and integer minor units with a wedding currency for money.
- Keep authoritative state in MongoDB Atlas and photo binaries in private Amazon S3. Keep Vercel handlers stateless and use direct browser-to-S3 transfers when implementing the gallery. Keep credentials, raw tokens, signed URLs, and private guest data out of logs.
- Keep local settings in `.env` using `.env.example` as a template. Use `npm run dev` for local development, `npm run typecheck` for TypeScript changes, and `npm run build` to check production bundling. Keep generated `public/` output out of version control.
