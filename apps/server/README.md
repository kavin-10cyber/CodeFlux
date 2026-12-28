# Application server (`apps/server`)

Node.js, Express, and TypeScript backend for Project 1433 (CodeFlux).

**Current status:** File-specific collaboration and persistence are implemented. The user applied the migration and reported that files work on the team project. Follow [multi-file setup](../../docs/multi-file-setup.md) and stop all old servers before migrating another environment.



## Prerequisites

- Node.js 20+ (tested on Node.js 24.14.1)
- npm 10+ (installed from the repository root via npm workspaces)

## Environment variables

If `apps/server/.env` does not already exist, copy the example file before configuring it (never overwrite an existing `.env` or commit it):

```powershell
if (!(Test-Path apps/server/.env)) { Copy-Item apps/server/.env.example apps/server/.env }
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `4000` | HTTP server port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `NODE_ENV` | `development` | Runtime environment |
| `SUPABASE_URL` | *(empty)* | Supabase project URL. |
| `SUPABASE_ANON_KEY` | *(empty)* | Supabase public/anon key. |
| `SUPABASE_SECRET_KEY` | *(empty)* | Server-only Supabase secret key, required for document persistence. Never expose it to the browser or Git. |

## Running locally

From the repository root:

```powershell
npm run dev:server
```

The server requires matching Supabase configuration, both database migrations, and a server-only Supabase secret key. See [persistence setup](../../docs/persistence-setup.md). It checks authenticated membership before issuing a 30-second, one-use ticket, then rechecks identity and membership before WebSocket upgrade. Active connections are rechecked approximately every 60 seconds; removal is not immediate. Failed checks close the socket. The browser requests a fresh ticket to reconnect. No access token is placed in the WebSocket URL.

Rooms and tickets live in one server process. Encoded Yjs state is saved to Supabase after setup; unsaved edits may be lost on abrupt termination or a failed save. Use HTTPS/WSS and an exact `CORS_ORIGIN`; proxies must not log WebSocket query strings because the ticket is a credential. Multiple server replicas require shared coordination before deployment.

Or build and run the compiled JavaScript:

```powershell
npm run build --workspace=apps/server
npm run start --workspace=apps/server
```

## Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Returns `{ status: "ok", service: "codeflux-server", timestamp }` |
| `GET` | `/api/auth/me` | Verifies the bearer session with Supabase Auth. |
| `GET`, `POST` | `/api/workspaces` | Lists memberships or creates a workspace for the authenticated user. |
| `GET` | `/api/workspaces/:id` | Returns workspace details only to members. |
| `GET`, `POST` | `/api/workspaces/:id/members` | Lists members or adds an existing confirmed user (owner only). |
| `GET`, `POST` | `/api/workspaces/:workspaceId/files` | Lists or creates files for a workspace member. |
| `PATCH` | `/api/workspaces/:workspaceId/files/:fileId` | Renames a file for a workspace member. |
| `POST` | `/api/collaboration/:workspaceId/files/:fileId/ticket` | Issues a short-lived ticket after verifying file access. |
| `GET` | `/api/collaboration/:workspaceId/files/:fileId/status` | Returns a file's database-confirmed save status to a workspace member. |
| WebSocket | `/collaboration/:workspaceId/:fileId?ticket=...` | Checks ticket, origin and file membership; joins the file room. |
| `GET`, `POST` | `/api/collaboration/:workspaceId/files/:fileId/snapshots` | Lists paginated history or creates a named snapshot for a member. |
| `GET` | `/api/collaboration/:workspaceId/files/:fileId/snapshots/:snapshotId` | Previews a snapshot belonging to that file. |
| `POST` | `/api/collaboration/:workspaceId/files/:fileId/snapshots/:snapshotId/restore` | Creates a safety snapshot, checks for changes, and applies the restore. |
| `POST` | `/api/collaboration/:workspaceId/files/:fileId/execute` | Runs submitted single-file source through the configured Judge0 provider for an authorized member. |

See [workspace setup](../../docs/workspace-setup.md) for the migration, permissions and verification guidance.
Snapshot storage requires [the Step 14 migration](../../docs/snapshot-setup.md); concurrent or offline edits can merge after a restore.
Execution requires a trusted, separately configured service; see [code execution setup](../../docs/code-execution.md).
