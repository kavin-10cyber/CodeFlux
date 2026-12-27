# Project 1433 — CodeFlux

Real-time collaborative code editor with distributed synchronization.

**Current status:** The sample workspace has a Monaco editor and an unauthenticated, in-memory WebSocket collaboration prototype for local development. Two-client browser and protocol tests pass. There is no persistence or access control; do not use private code. Authentication, real workspaces, snapshots, and execution are not yet implemented.

## Repository guide

- `apps/web/` — React, Vite, and TypeScript browser application.
- `apps/server/` — Node.js, Express, and TypeScript API server (planned: Yjs WebSocket service).
- `packages/shared/` — reserved for shared types and validation, when needed.
- `docs/` — project proposal, architecture, ADRs, plans and living records.
- `tests/` — cross-component and end-to-end test scenarios.
- `.github/` — team collaboration templates.

Start with the [documentation index](docs/README.md), [project proposal](docs/proposal.md), [architecture](docs/system-architecture.md), [architecture decisions](docs/architecture-decisions.md), and [project plan](docs/project-plan.md).

For cloning, branch, pull request and review instructions, see the [team GitHub workflow](docs/team-workflow.md).

## Prerequisites

- Node.js 20+ (tested on Node.js 24.14.1)
- npm 10+ (tested on npm 11.11.0)

## Setup

Install all workspace dependencies from the repository root:

```powershell
npm install
```

Optional local environment overrides (never commit real `.env` files):

```powershell
Copy-Item apps/server/.env.example apps/server/.env
Copy-Item apps/web/.env.example apps/web/.env
```

## Running locally

Start both backend (`http://localhost:4000`) and frontend (`http://localhost:5173`) together:

```powershell
npm run dev
```

Or run them individually:

- `npm run dev:server` — Express API (`GET /api/health`)
- `npm run dev:web` — Vite dev server (proxies `/api` to `http://localhost:4000`)

## Useful scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Run server and web client concurrently |
| `npm run typecheck` | Run TypeScript type checks for both apps |
| `npm run lint` | Run ESLint across `apps/` |
| `npm run format:check` | Check Prettier formatting |
| `npm run format` | Apply Prettier formatting |
| `npm run build` | Build both `apps/server` and `apps/web` |
| `npm run test:collaboration` | Test two Yjs clients against the local prototype server |
| `npm run test:browser` | Test two Chromium browser contexts; requires installed Chrome/Edge or `CODEFLUX_BROWSER_PATH` |

## Local collaboration prototype

Run `npm run dev`, open `http://localhost:5173` in two browser windows on the same computer, and open the sample workspace in each. Both should show **Synced to local server**; type in either editor to check synchronization. The file begins empty. The server runs only on `127.0.0.1`; this prototype is not for teammates on other machines or deployment.

There is no authentication, authorization, or persistence. All local users access one shared file, which remains in server memory after users disconnect and is lost when the server restarts. Changes made offline may be lost if the page is closed or refreshed. The WebSocket endpoint is enabled only by the development server command and is disabled by the normal production start command. The Vite proxy currently requires frontend port 5173 and server port 4000.

See [apps/web/README.md](apps/web/README.md) and [apps/server/README.md](apps/server/README.md) for app-specific details.
