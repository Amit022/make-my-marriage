# Make My Marriage

Responsive wedding-planning application scaffold. The application is a TypeScript modular monolith with a React client and an Express API, deployed together as one Vercel project. MongoDB Atlas is the application database; Amazon S3 is reserved for photo files.

## Local development

1. Use Node.js 26 and npm.
2. Install the dependencies with `npm install`.
3. Copy `.env.example` to `.env` and set `MONGODB_URI` to a development MongoDB Atlas connection string. The scaffold's health route does not connect to the database yet.
4. Run `npm run dev` to start Vite and the local Express server.

Vite proxies `/api` to the local API server. The browser therefore uses the same origin for the web app and API during development. No identity provider is selected or configured in this scaffold.

## Scripts

- `npm run dev` — run the Vite client and local Express API.
- `npm run dev:web` — run Vite only.
- `npm run dev:api` — run the local Express API only.
- `npm run build` — build the client into `public/` for Vercel's static asset serving.
- `npm run typecheck` — type-check the client and server TypeScript.

## Vercel layout

Connect the repository root as one Vercel project. Vercel detects the Express entry point at `src/index.ts`; the build writes the React app and its assets to `public/`. Vercel serves those static files and routes dynamic requests to the Express Function. Express handles `/api/v1/*` and returns the client entry page for other browser page routes. API responses are marked `no-store`.

The Function is request-based and keeps no authoritative state in process memory. MongoDB will own persistent application state and sessions. Photo bytes will upload directly from the browser to S3 after the API grants a short-lived, object-specific URL; they must not pass through the Function.

## Source layout

- `src/client/` — React application, page features, components, and browser helpers.
- `src/server/modules/` — business capabilities; each module owns its routes, services, validation, and persistence interface.
- `src/server/infrastructure/` — external adapters such as MongoDB, S3, identity, and email.
- `src/shared/contracts/` — client-safe API request and response contracts.

Keep role and wedding authorization in server modules. Identity-provider configuration and product workflows are intentionally not implemented yet.
