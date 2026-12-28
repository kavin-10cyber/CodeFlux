# Project 1433 — CodeFlux

Real-time collaborative code editor with distributed synchronization.

**Current status:** The user reported multi-file support, snapshots and live presence work on the team project. Code execution is implemented but requires a configured Judge0 service and live verification; see [code execution setup](docs/code-execution.md). Isolated database permission tests remain unrun in this environment.



## Repository guide

- `apps/web/` — React, Vite, and TypeScript browser application.
- `apps/server/` — Node.js, Express, and TypeScript API and Yjs WebSocket service.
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

Create local environment files only if they do not already exist (never commit real `.env` files):

```powershell
if (!(Test-Path apps/server/.env)) { Copy-Item apps/server/.env.example apps/server/.env }
if (!(Test-Path apps/web/.env)) { Copy-Item apps/web/.env.example apps/web/.env }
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
| `npm run test:persistence` | Test save failure, retry, disconnect flush and restart recovery with mock storage |
| `npm run test:snapshots` | Test snapshot access, restore conflicts, safety copies and failure behavior with mock storage |
| `npm run test:execution` | Test execution permissions, limits and Judge0 integration with mocked services |
| `npm run test:system` | Build the server and run all automated system tests sequentially |
| `npm run test:collaboration` | Test workspace authorization, room isolation and Yjs synchronization with mocked Supabase |
| `npm run test:auth` | Test server-side authentication against a mock Supabase endpoint |
| `npm run test:workspaces` | Test workspace API behavior against mocked identity and database services |
| `npm run test:browser` | Test two Chromium browser contexts; requires installed Chrome/Edge or `CODEFLUX_BROWSER_PATH` |

## Workspace collaboration and saving

Complete [workspace setup](docs/workspace-setup.md), [document persistence setup](docs/persistence-setup.md), and [multi-file setup](docs/multi-file-setup.md), including the new database migration and server-only secret. Start with `npm run dev`, sign in, and open a workspace. Members can edit together. Wait for **Saved** before leaving; if saving fails, copy your code and keep the page open. A crash, failed save or prolonged outage can lose unsaved edits.

For deployment use HTTPS/WSS, configure the exact frontend `CORS_ORIGIN`, and omit WebSocket query strings from proxy logs. Tickets and room state currently require a single server process; multiple replicas are not supported. Never expose passwords, service-role or secret keys, tickets or `.env` contents.

See [apps/web/README.md](apps/web/README.md) and [apps/server/README.md](apps/server/README.md) for app-specific details.
