# Make My Marriage

Responsive wedding-planning application scaffold. The application is a TypeScript modular monolith with a React client and an Express API, deployed together as one Vercel project. MongoDB Atlas is the application database; Cloudflare R2 is the planned private object store for wedding photos.

## Project documentation

- Product scope, permissions, user journeys, and acceptance criteria. [Product requirements](docs/PRD.md)
- Architecture, deployment, system flows, and implementation sequence. [System design](docs/SYSTEM_DESIGN.md)
- MongoDB collections, indexes, and consistency rules. [Database design](docs/DB_DESIGN.md)
- Proposed routes, payloads, authorization, and errors. [API contract](docs/API_DESIGN.md)
- Repository conventions and scaffold status. [Agent instructions](AGENTS.md)

## Local development

1. Use Node.js 26 and npm.
2. Install the dependencies with `npm install`.
3. Copy `.env.example` to `.env` and set `MONGODB_URI` to a development MongoDB Atlas connection string. The health route checks process liveness and does not connect to MongoDB.
4. Set `APP_BASE_URL` to the exact browser origin. Signup and sign-in work without SMTP. For password recovery on previously verified accounts, configure `SMTP_HOST`, `SMTP_PORT`, and `AUTH_EMAIL_FROM`. Set `SMTP_USER` and `SMTP_PASSWORD` for an authenticated relay. For a local SMTP test mailbox, use its loopback host and port (often `127.0.0.1:1025`) with credentials blank.
5. Run `npm run dev` to start Vite and the local Express server.

Vite proxies `/api` to the local API server. The browser therefore uses the same origin for the web app and API during development.

Open **Start planning** to create a couple account and begin onboarding. Fill in the wedding details to open the private workspace. Returning users sign in to the same workspace and can sign out through the account menu. Signup does not verify email. Registration and workspace creation use MongoDB transactions and require a replica set, such as Atlas. For password recovery, run `npm run auth:reset-worker` in a separate terminal with the same database and SMTP settings. Only previously verified accounts receive reset links.

### Guest invitation email

On Vercel, configure `RESEND_API_KEY`, `AUTH_EMAIL_FROM`, and `GUEST_INVITE_SECRET` (a random 32-byte secret encoded in hex). Existing Vercel configurations using `SMTP_HOST=smtp.resend.com` and `SMTP_USER=resend` can also use the Resend API key already stored in `SMTP_PASSWORD`. **Save & send invite** saves the guest and submits the invitation to Resend. Use **Retry invite** on an existing row for a failed or previously queued invitation. Personal RSVP links expire after 90 days. Events are optional. Resend’s `onboarding@resend.dev` sender can send real test messages only to the email on the Resend account. For other recipients, verify a sending domain and set `AUTH_EMAIL_FROM` to an address on that domain.

For local SMTP testing, configure SMTP and the invitation secret. `npm run dev` starts the invitation worker and reloads it when `.env` changes. Deployments using a different SMTP relay can run `npm run guests:invite-worker` with the same database, `APP_BASE_URL`, and invitation secret as the API.

## Scripts

- `npm run dev` — run the Vite client, local Express API, and guest invitation worker.
- `npm run dev:web` — run Vite only.
- `npm run dev:api` — run the local Express API only.
- `npm run auth:reset-worker` — deliver queued password-reset emails.
- `npm run guests:invite-worker` — deliver queued guest invitation emails.
- `npm run build` — build the client into `public/` for Vercel's static asset serving.
- `npm run typecheck` — type-check the client and server TypeScript.

## Tests

Run `npm test` for the unit, React component, and Express API tests. API workflow tests start a disposable MongoDB replica set and bind Express to an ephemeral localhost port. The first run downloads a MongoDB binary for the host platform. The suite uses test data and mocks external storage calls. No hosted MongoDB, R2 bucket, SMTP account, or production credentials are required.

- `npm run test:watch` runs affected tests while editing.
- `npm run test:coverage` generates a per-file HTML report at `coverage/index.html` and checks an 80% global line-coverage minimum.
- `npm run typecheck` includes the test files.

## Vercel layout

Connect the repository root as one Vercel project. Vercel detects the Express entry point at `src/index.ts`; the build writes the React app and its assets to `public/`. Vercel serves those static files and routes dynamic requests to the Express Function. Express handles `/api/v1/*` and returns the client entry page for other browser page routes. API responses are marked `no-store`.

The Function is request-based and keeps no authoritative state in process memory. MongoDB stores planner accounts, sessions, authentication rate limits, and queued password-reset requests. Run `npm run auth:reset-worker` as a separate persistent Node.js process with the repository dependencies installed and the same database, SMTP settings, and HTTPS `APP_BASE_URL` as the API. Set the same database and SMTP variables in Vercel with an HTTPS `APP_BASE_URL` for the deployed browser origin.

## Private R2 gallery setup

Create a private **Standard** bucket in Cloudflare R2 and issue an **Object Read & Write** credential scoped to that bucket. Set `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, and `R2_SECRET_ACCESS_KEY` in local `.env`. Use server-side environment variables for each deployed environment and separate buckets and credentials for UAT and production.

Run `npm run gallery:check-r2` to verify that the credentials can list the selected bucket. The check leaves objects untouched. The endpoint currently uses Cloudflare’s default jurisdiction.

The shared gallery requires the four R2 settings in Vercel Production. For direct photo uploads, add this CORS policy to the private bucket under **Settings → CORS Policy**, merging with any existing entries. Use the actual browser origin if the deployment uses a different domain.

```json
[
  {
    "AllowedOrigins": ["https://make-my-marriage-nine-phi.vercel.app", "http://127.0.0.1:5173"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

The gallery reserves capacity in MongoDB before issuing a signed upload URL. The 9 GB shared limit and 1 GB per-wedding limit count pending uploads and reserve room for derived images. Use a dedicated bucket for gallery storage so app-managed usage reflects what the bucket holds. The storage cap is separate from Cloudflare request billing.

## Source layout

- `src/client/` — React application, page features, components, and browser helpers.
- `src/server/modules/` — business capabilities; each module owns its routes, services, validation, and persistence interface.
- `src/server/infrastructure/` — external adapters such as MongoDB and Cloudflare R2.
- `src/shared/contracts/` — client-safe API request and response contracts.

Keep role and wedding authorization in server modules. Event creation, organizer invitations, and guest workflows are future work.
