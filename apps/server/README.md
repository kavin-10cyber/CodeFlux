# Application server (`apps/server`)

Node.js, Express, and TypeScript backend for Project 1433 (CodeFlux).

**Current status:** Initial health-check server only. Authentication, workspace membership, Yjs WebSocket synchronization, persistence, and Judge0 execution are not yet implemented.

## Prerequisites

- Node.js 20+ (tested on Node.js 24.14.1)
- npm 10+ (installed from the repository root via npm workspaces)

## Environment variables

Copy `.env.example` to `.env` if you want local overrides (never commit `.env`):

```powershell
Copy-Item apps/server/.env.example apps/server/.env
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP server port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `NODE_ENV` | `development` | Runtime environment |

## Running locally

From the repository root:

```powershell
npm run dev:server
```

Or build and run the compiled JavaScript:

```powershell
npm run build --workspace=apps/server
npm run start --workspace=apps/server
```

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Returns `{ status: "ok", service: "codeflux-server", timestamp }` |
