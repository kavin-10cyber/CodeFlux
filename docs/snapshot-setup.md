# File snapshot setup and verification

Step 14 adds named snapshots, previews, and shared-file restore. The implementation and migration are prepared. **The snapshot migration and live end-to-end checks have not been run against the team's Supabase project from this environment.** The automated tests use mock identity and database services.

## Apply the migration

1. Wait for **Saved** on active files and keep a copy of important code before restarting the server. Confirm the target is the same Supabase project used by CodeFlux. Back up the project if appropriate.
2. In the Supabase **SQL Editor**, create a new query. Copy the complete [Step 14 snapshot migration](../supabase/migrations/20261228010000_file_snapshots.sql) into it and run it once. This additive migration depends on the earlier workspace, document and multi-file migrations. If it fails, investigate the error rather than rerunning blindly.
3. Restart `npm run dev` so the updated server code is running. The existing server-only `SUPABASE_SECRET_KEY` is used; no new key or frontend secret is needed. If the migration is missing, the snapshot panel reports that snapshot services are unavailable; ordinary file editing remains separate.

## Verify on the team project

1. Open a workspace and an existing test file. Wait for **Saved**, select **Snapshots**, enter a name, and click **Save snapshot**.
2. Add a recognizable test line to the file, wait for **Saved**, and preview the named snapshot. The preview should show the earlier contents without the new line.
3. Select **Restore this snapshot** and read the confirmation. Verify the earlier text appears in the editor, the file returns to **Saved**, and a **Before restore** safety snapshot appears in the history. Preview that safety snapshot and confirm it contains the text from immediately before the restore.
4. Check another file: it should have its own history. With a teammate, verify that a restore is visible to both collaborators and that a non-member cannot access the file or snapshots. A restore should be rejected if the server observes that the file changed before the replacement. Coordinate before trying restores; do not intentionally disrupt active team work.
5. Restart the server and confirm the restored text and snapshots remain available. This is a suggested live test plan; a pass has not been recorded in this environment.

## Restore behavior and limits

- A snapshot captures the server's encoded Yjs document state after the current file matches the caller's state and is saved. Only confirmed workspace members can list, create, preview or restore snapshots. The snapshot table and functions are restricted to the server role; no service secret is sent to the browser.
- Before replacing text, the server stores a **Before restore** safety snapshot. It checks file membership and the file state again after that write. If the file changed in between, the restore is rejected and the safety snapshot may remain in the history. The initiating editor becomes read-only during restore.
- Restore replaces the current text by making a new edit in the existing shared Yjs document; it does not reset other clients' CRDT history. Edits that are in transit, made concurrently after the server's final check, or made offline can still merge afterward. Notify collaborators and review the result. Yjs document updates are designed to merge; see [Yjs document updates](https://docs.yjs.dev/api/document-updates).
- The API reports whether the applied restore was confirmed saved. If the restore was applied but saving fails, keep the page open and copy the code until **Saved** returns. If the connection drops during restore, the result can be uncertain: inspect the file and safety snapshots before retrying. A server crash or storage outage can still lose unsaved changes.
- Snapshot history is paginated 50 items at a time. Each encoded snapshot is limited to 5 MiB; the on-screen preview is limited to the first 200,000 characters, but restore uses the full snapshot. Snapshot deletion is not implemented. Snapshots are removed if their file or workspace is deleted in the database, so they are not a substitute for backups.
- The application uses a single server process for document coordination. Multiple independently writing server replicas are not supported. Snapshots cover file text, not cursor state, workspace settings, other files or code execution output.

## Automated checks

`npm run test:snapshots` checks access, per-file isolation, stale-state rejection, membership revocation during restore, concurrent edits, a failed safety snapshot, propagation to two Yjs clients, failed restore persistence and paginated history using mocked services. `npm run test:browser` exercises the interface with mocked identity and storage. Neither test runs PostgreSQL or verifies the real project.

[The SQL permission and isolation test](../supabase/tests/snapshots.sql) is intended only for a disposable local Supabase database after all migrations:

```powershell
psql "$env:LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/snapshots.sql
```

This SQL test has not been run in the current environment. Its synthetic Auth fixtures may need adjustment for the installed Supabase version. Never put database URLs, tokens or secret keys in chat or source control.
