# Workspace document persistence setup

For the current multi-file implementation, also follow [multi-file setup](multi-file-setup.md). Do not run the old single-file server after migrating.

Step 12 adds one saved Yjs document per workspace. The user reported Step 12 verified on the team project; detailed live test results were not provided. The isolated SQL permission test has not been run in this environment. The steps below describe setup and verification for other environments.

## Setup

1. Confirm the project is the same Supabase project already used for CodeFlux, and review [the document migration](../supabase/migrations/20261227010000_workspace_documents.sql). In the Supabase dashboard, open **SQL Editor**, paste the complete migration and run it once. If it fails or reports that an object already exists, investigate before retrying. This migration depends on the earlier workspace migration.
2. In the same project's **Settings > API Keys**, create or select a server **secret key** (`sb_secret_...`). In the local `apps/server/.env` file, add `SUPABASE_SECRET_KEY=` followed by that value. Keep it only in the ignored server environment file or a server-side secret manager; never put it in `apps/web/.env`, Git, screenshots, logs or chat. This key has broad project access and bypasses RLS. See [Supabase API keys](https://supabase.com/docs/guides/getting-started/api-keys).
3. Restart the backend or run `npm run dev` again. If the migration or secret is missing, the editor cannot connect and reports that document storage is unavailable. An older legacy JWT `service_role` key may be set as `SUPABASE_SERVICE_ROLE_KEY` instead, but the newer secret key is recommended.
4. Sign in and open a workspace editor. Type a distinctive test line and wait for **Saved**. Open a second confirmed member account and verify the same code appears. Close both tabs, restart the server, then sign back in and check that the line is still present. Remove the test line and wait for **Saved**.
5. Check a non-member cannot access the workspace. To test an outage in an isolated test setup, make document storage temporarily unavailable, edit, and confirm the interface reports a save error, then restore access and confirm retry reaches **Saved**. Do not disable the team's live database for a test.

Do not paste passwords, secret keys, database URLs, or access tokens into chat.

## Behavior and limits

- The server verifies identity and membership before a room is opened. It loads the stored document before accepting a WebSocket; if loading fails it does not start an empty room.
- The server writes the encoded Yjs state after two seconds of inactivity, or approximately every ten seconds during continuous edits, and attempts a flush after the last client disconnects and on graceful shutdown. Failed writes remain in memory and are retried. Abrupt termination, network outages or a failed flush can lose changes that have not reached the database; copy code if saving fails. Browser offline edits are not durable across browser closure.
- The UI compares the current Yjs state with the server's last database-confirmed state before showing **Saved**. Connection and save indicators are separate concepts. A confirmed save is not a backup or snapshot.
- Each document is limited to 5 MiB of encoded Yjs state. An oversized state is not saved and the UI reports an error. Room data remains in server memory while the process runs. Awareness and cursor data are not stored.
- One server process owns room state. Optimistic database versions reject stale writes, but multiple server replicas are not supported: conflicts require investigation and must not be resolved by blindly overwriting data. Snapshots, backups and multi-file support remain later work.
- The database table and document functions deny anonymous and authenticated roles; only the server's `service_role` can call them. The server checks workspace membership before exposing any document status or connection. Treat the secret as capable of accessing the wider Supabase project.

## Automated and database tests

`npm run test:persistence` uses a mock storage service to check failed loads, save failure and retry, last-disconnect flushing, and recovery after restarting the application server. It does not execute PostgreSQL, test real Supabase permissions, or prove crash safety.

[The SQL permission and version test](../supabase/tests/workspace_documents.sql) is intended only for an **isolated local Supabase database**, never the team project. After applying both migrations locally, a developer with `psql` can run:

```powershell
psql "$env:LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/workspace_documents.sql
```

This SQL test has not been run in the current environment. Its synthetic auth fixture may need adjustment for the installed Supabase version.
