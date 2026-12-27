# Web application (`apps/web`)

React, Vite, and TypeScript frontend for Project 1433 (CodeFlux).

**Current status:** The sample workspace has a Monaco editor connected to a development-only local WebSocket room. Two-browser editing and navigation have been tested locally. There is no authentication or persistence. Presence UI, real workspaces, snapshots and execution are not yet implemented.

## Editor implementation

`src/useCollaboration.ts` loads and creates a page-session Yjs document and development-only WebSocket provider when the workspace is first opened, including cleanup. `src/CodeEditor.tsx` binds the document's shared text to a Monaco model and destroys the binding and model when the workspace closes. No client seeds sample text, avoiding duplicate initialization across clients. The file starts empty. The provider remains connected during subsequent navigation; no content is durable. A Vite alias resolves the legacy Monaco import used by `y-monaco` against Monaco 0.58's package exports. Two-browser editing and StrictMode navigation have been tested locally; network interruptions are tested at protocol level. Language selection affects only the local editor's highlighting. Monaco and its workers are bundled locally.

The editor imports only the supported language definitions (C, C++, Java, JavaScript, Python and TypeScript). It loads when the user shows intent to open the sample workspace or opens it, so the welcome page does not download it. C support is syntax highlighting only; code execution is not yet available. The interface uses system fonts to avoid blocking on an external font request.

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

The dev server starts at `http://localhost:5173` and requires that port. Start the backend with `npm run dev:server` as well, or run `npm run dev` from the root. The proxy targets backend port 4000. See the root README for the two-window test and safety limits.
