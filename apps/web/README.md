# Web application (`apps/web`)

React, Vite, and TypeScript frontend for Project 1433 (CodeFlux).

**Current status:** Initial starter page checking the backend health endpoint. Authentication, workspace UI, Monaco Editor, Yjs collaboration, presence, snapshots, and code execution are not yet implemented.

## Prerequisites

- Node.js 20+ (tested on Node.js 24.14.1)
- npm 10+ (installed from the repository root via npm workspaces)

## Environment variables

Copy `.env.example` to `.env` if you need a custom API URL (never commit `.env`):

```powershell
Copy-Item apps/web/.env.example apps/web/.env
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | *(empty)* | Backend base URL. Leave empty in dev to use the Vite `/api` proxy (`http://localhost:4000`). |

## Running locally

From the repository root:

```powershell
npm run dev:web
```

The dev server starts at `http://localhost:5173`.
