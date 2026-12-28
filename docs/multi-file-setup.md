# Multi-file setup and verification

Step 13 changes a workspace from one shared document to multiple named files. The user applied the migration to the team project, reported zero mismatched copies, and reported that the files work. The steps below are for another environment; do not rerun the migration on a project where it has already succeeded. Isolated database permission tests remain unrun in this environment.

## Before applying the migration

1. Make sure everyone has stopped editing and sees **Saved**; copy important code to a safe place and back up the Supabase project.
2. Stop every CodeFlux backend and close old browser sessions, including those run by teammates. The migration copies the old documents once. If an old server writes afterward, the changes go to the old table and will not appear in the new files.
3. Review [the file migration](../supabase/migrations/20261228000000_workspace_files.sql). Test it against an isolated copy first if one is available. It creates a `scratch.txt` file for each existing workspace, copies the encoded Yjs state and version into the new file table, and deliberately keeps the old records as a backup.

## Apply and check

1. In the correct Supabase project, open **SQL Editor**, paste the complete migration and run it once. It depends on the Step 10 and Step 12 migrations. If an error occurs, stop and investigate instead of rerunning blindly.
2. Immediately after migration, while old servers and clients are still stopped and before any edits, run this read-only count in the SQL Editor:

```sql
select count(*) as old_documents,
       count(*) filter (where f.id is null or d.file_id is null or d.state is distinct from legacy.state or d.version is distinct from legacy.version) as mismatched_copies
from public.codeflux_workspace_documents legacy
left join public.codeflux_files f on f.id = legacy.workspace_id and f.workspace_id = legacy.workspace_id
left join public.codeflux_file_documents d on d.file_id = f.id;
```

`mismatched_copies` must be zero. If it is not, do not start editing; investigate the backup and migration. This compares stored encoded state, not the text displayed in the editor. The old document table is a snapshot from the migration, not a live backup after new edits.

3. Start only the updated backend and frontend with `npm run dev`. No new key is needed beyond the existing server secret.
4. Open each existing workspace and confirm `scratch.txt` contains the previous code. Create `main.c` and `Main.java`; add different text, wait for **Saved**, switch between them, restart the server and verify both files and the original scratch file retain their content. Rename a file and check its code stays intact. File names must be unique within a workspace, ignoring case; paths and folders are not supported.
5. Test with a confirmed teammate: both should see file changes after refresh or within roughly eight seconds, edit the same file together, and see different files remain separate. A non-member and a file ID from another workspace must be denied.

File deletion, folders, import/export and running code are not included in this step. Language highlighting is selected from the filename extension when a file is opened or renamed; the selector can override highlighting locally without changing a file's contents. The server continues to require one process for room coordination. The existing backup and data-loss limitations in [persistence setup](persistence-setup.md) still apply.

For faster repeat switching, a browser can keep up to three recently viewed, confirmed-saved files connected in memory for 60 seconds. Updates continue to arrive, and each reopened file's save status is checked again. Connections are cleared on sign-out or workspace change. A first open, an expired cache, or a disconnected session still requires a new authorized connection; server-side periodic access checks remain in force.

## Automated checks

`npm run test:workspaces`, `npm run test:collaboration`, `npm run test:persistence`, and `npm run test:browser` use mocked Supabase services. They do not run SQL or verify the live migration. The [isolated SQL test](../supabase/tests/workspace_files.sql) is intended only for a disposable local Supabase database:

```powershell
psql "$env:LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/workspace_files.sql
```

The SQL test has not been run in this environment; its synthetic Auth fixtures may need adjustment. Do not post database URLs or secret keys in chat.
