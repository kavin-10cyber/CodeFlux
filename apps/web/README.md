# Web application (`apps/web`)

React, Vite, and TypeScript frontend for Project 1433 (CodeFlux).

**Current status:** Multi-file creation, renaming and file-specific collaboration are implemented. The user applied the migration and reported that files work on the team project. Follow [multi-file setup](../../docs/multi-file-setup.md) before migrating another environment.

Named snapshots and shared-file restore are implemented, but require the separate [snapshot migration and verification](../../docs/snapshot-setup.md). Restore makes a safety snapshot first; concurrent or offline edits may still merge afterward.



## Authentication

The official Supabase client manages email/password sessions, confirmation redirects, refresh and sign-out. Dashboard and editor navigation require a session; the backend independently checks sessions and workspace membership before WebSocket connections. The application migrates sessions stored by the earlier draft when possible. Live sign-up and confirmation settings depend on the team's Supabase project and must be verified separately.

## Editor implementation

To make repeat file switches faster, up to three recently viewed files with
confirmed saves keep their live connections in memory for 60 seconds. They
continue receiving updates, and the save status is checked again when reopened.
Disconnected or unconfirmed files are not reused. Cached connections are
closed on sign-out or workspace change; the server's periodic authorization
checks continue to apply. No file cache is written to browser storage.

An empty editor displays a language-specific comment as a visual hint; it is
not inserted into the shared document. Changing the language only changes the
hint and highlighting. The editor modules are prepared in the background after
the dashboard opens, so the welcome screen does not download Monaco. New Monaco
models use LF line endings to keep multiline edit offsets aligned with Yjs on
Windows.

`src/useCollaboration.ts` creates a Yjs document for the selected file, obtains a one-use connection ticket, and reconnects with a fresh ticket. `src/CodeEditor.tsx` binds the document to Monaco. The editor loads when the dashboard is opened. Highlighting defaults from the file extension; local overrides do not change the file. Execution is not implemented. The editor displays a database-confirmed save status. Until setup is complete, collaboration fails closed; unsaved changes can be lost on abrupt termination or failed saves.


Monaco is pinned in both the root and web workspace. The root dependency lets npm apply the root DOMPurify override across the workspace dependency graph; this works around [npm workspace override behavior](https://github.com/npm/cli/issues/9659). Retest the editor and remove the duplicate root dependency and override when a compatible Monaco release includes a patched DOMPurify version.

## Prerequisites

- Node.js 20+ (tested on Node.js 24.14.1)
- npm 10+ (installed from the repository root via npm workspaces)

## Environment variables

If `apps/web/.env` does not already exist, copy the example file before configuring it (never overwrite an existing `.env` or commit it):

```powershell
if (!(Test-Path apps/web/.env)) { Copy-Item apps/web/.env.example apps/web/.env }
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_API_URL` | *(empty)* | Backend base URL. Leave empty in dev to use the Vite `/api` proxy (`http://localhost:4000`). |
| `VITE_SUPABASE_URL` | *(empty)* | Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | *(empty)* | Supabase public/anon key; never use a service-role key. |

## Running locally

From the repository root:

```powershell
npm run dev:web
```

The dev server starts at `http://localhost:5173` and requires that port. Start the backend with `npm run dev:server` as well, or run `npm run dev` from the root. The proxy targets backend port 4000. See the root README for the two-window test and safety limits.
