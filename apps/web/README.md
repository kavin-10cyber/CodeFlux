# Web application (`apps/web`)

React, Vite, and TypeScript frontend for Project 1433 (CodeFlux).

**Current status:** The sample workspace contains a single-user Monaco scratch editor with language selection and a local Yjs binding. Edits remain in memory while navigating within the page, but are lost on refresh or close. Authentication, real workspaces, network collaboration, presence, persistence, snapshots, and code execution are not yet implemented.

## Editor implementation

`src/CodeEditor.tsx` creates a local Yjs document, its shared text, a Monaco model and a `y-monaco` binding when the workspace opens. The binding is disposed before the editor, model and document on unmount. React retains the scratch text while navigating within the page and seeds a fresh Yjs document when returning. No network provider is connected. A Vite alias resolves the legacy Monaco import used by `y-monaco` against Monaco 0.58's package exports. Browser-level compatibility and StrictMode remount behavior still need verification. Language selection controls syntax highlighting; it does not enable code execution. Vite bundles Monaco and its editor and TypeScript workers locally. Monaco is loaded when the workspace is opened.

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
