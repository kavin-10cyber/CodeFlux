# Application server (`apps/server`)

Node.js, Express, and TypeScript backend for Project 1433 (CodeFlux).

**Current status:** The health-check server includes a development-only, unauthenticated Yjs WebSocket prototype bound to localhost. Authentication, workspace membership, persistence and Judge0 execution are not yet implemented.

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

This development command enables one in-memory room at `/collaboration/sample`, restricted to the Vite origin `http://localhost:5173`. The origin check is not authentication. Never expose it to other machines or use private code. Data remains in server memory after the last connection closes and is discarded on restart. The regular `start` command does not enable this prototype, and it is disabled when `NODE_ENV=production` even if the development flag is supplied. The server binds to `127.0.0.1`.

Isolated browser tests can set `DEV_COLLAB_ORIGIN` to a different HTTP `localhost` or `127.0.0.1` origin. This changes the single accepted origin for that development process and is not authentication.

Or build and run the compiled JavaScript:

```powershell
npm run build --workspace=apps/server
npm run start --workspace=apps/server
```

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Returns `{ status: "ok", service: "codeflux-server", timestamp }` |
| WebSocket | `/collaboration/sample` | Development-only, unauthenticated, in-memory shared document |
