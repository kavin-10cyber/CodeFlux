# Workspace setup and verification

Step 10 adds workspace names and membership records. The user reported Step 10 verified on the team project; detailed live test results were not provided. Isolated Postgres permission tests remain unrun in this environment.

## Apply the migration

1. Back up or otherwise verify the target Supabase project before changing its database. Confirm that it is the project configured in the application's `.env` files.
2. Review [the workspace migration](../supabase/migrations/20261227000000_workspaces.sql).
3. In that project's Supabase dashboard, open **SQL Editor**, create a new query, paste the migration contents and run it once. It creates new `codeflux_*` objects in a transaction; it does not replace existing objects. If an object with the same name exists, the migration fails and the transaction rolls back. Investigate instead of rerunning blindly.
4. Restart `npm run dev` if needed and sign in to CodeFlux with a confirmed test account. Do not put passwords, tokens, database URLs or secret keys in the repository or chat.

If the UI reports that workspace services are unavailable, verify that the migration was applied to the configured project and that the frontend and server use the same Supabase URL and public/anon key. A missing migration and a network failure can both produce this message.

## Verify with two test accounts

1. Confirm Step 9 sign-in works using two existing registered accounts with confirmed email addresses.
2. As account A, create a workspace. Check that A appears as its owner.
3. Add account B by its confirmed account email. This grants membership immediately and **does not send an invitation email**.
4. Sign in as B in a separate browser profile. B should see the workspace and its members, but no control for adding members.
5. A third non-member must not see the workspace or access its details through the API. Test invalid names, unknown users and duplicate membership too.

These steps are a suggested live verification plan; the user reported Step 10 verified without providing a detailed test record. The automated `npm run test:workspaces` uses a mocked identity and database API; it checks the Express routes, not actual Postgres permissions.

## Data and permission model

- The API verifies each user's access token with Supabase Auth and forwards that same token and the public key to Supabase's database API. It does not use a service-role key.
- Raw workspace tables have RLS enabled and no direct grants to anonymous or authenticated roles. Narrow database functions enforce ownership and membership using `auth.uid()`. Functions use an empty search path and explicit execute grants. See [Supabase's database function security guidance](https://supabase.com/docs/guides/database/functions).
- Only accounts with a confirmed email can create or access workspaces. The owner can add exactly one matching, confirmed, existing user by email; already-added or unavailable users receive a clear error. Members can view workspace details and its member list but cannot add people. All members can see other members' account emails. Workspace deletion, member removal, roles beyond owner/member and invitation acceptance are outside this step.
- Workspace members can open a shared workspace-specific editor. Document saving requires the separate [Step 12 persistence setup](persistence-setup.md).

## Database permission test

[The SQL permission test](../supabase/tests/workspaces.sql) is intended only for an **isolated local Supabase test database**, not the team's live project. It inserts synthetic auth users inside a transaction and rolls back on success. After installing a local Supabase/Postgres environment and applying the migration there, a developer can run:

```powershell
psql "$env:LOCAL_DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/workspaces.sql
```

Treat the database URL as a secret. This SQL test has not been run in the current environment; verify fixture compatibility with the installed Supabase version and record actual results in the test execution log.
