# Project 1433 — CodeFlux

Real-time collaborative code editor with distributed synchronization.

**Current status:** The sample workspace has a single-user Monaco scratch editor bound to a local Yjs document; browser verification is pending. Edits stay in memory while the page is open and are lost on refresh or close. Authentication, real workspaces, network collaboration, persistence, snapshots, and code execution are not yet implemented.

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

See [apps/web/README.md](apps/web/README.md) and [apps/server/README.md](apps/server/README.md) for app-specific details.
