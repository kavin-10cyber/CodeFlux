# Step 17 system test report

Date: 2026-12-28. Environment: Windows, Node.js v24.14.1, npm 11.11.0, local server and headless Chromium. The automated services used mock Supabase identity and database responses and a mock Judge0-compatible service; they did not access the team's real accounts, database or execution provider.

## Automated results

| Area | Result | Evidence |
| --- | --- | --- |
| Authentication | Pass | Server rejects missing or invalid tokens and fails closed when auth is not configured. |
| Workspaces and file access | Pass | API validates requests and forwards identity; collaboration tests check unauthorized access and file/workspace isolation. |
| Collaboration and interface | Pass | Two browser contexts exercised editing, language hints, presence, snapshots, execution output isolation and file switching. Protocol tests exercised synchronization and authorization. |
| Persistence and recovery | Pass | Mock storage tests exercised failed saves, retries and recovery after server restart. |
| Snapshots | Pass | Mock tests exercised access, pagination, conflicts, safety copies and failed saves. |
| Execution | Pass | Mock tests exercised authorization, limits, language mappings, polling, compiler output and provider failures; no real compiler was run. |
| Build and quality | Pass with build warning | Production build, TypeScript checks, ESLint and Prettier checks passed. Vite reported chunks larger than 500 kB; generated editor and TypeScript worker assets were approximately 3.32 MB and 7.09 MB respectively, uncompressed. No live network performance target was measured. |

The complete serial test command was:

```powershell
node --test --test-concurrency=1 tests/auth.test.mjs tests/workspaces.test.mjs tests/collaboration.test.mjs tests/persistence.test.mjs tests/snapshots.test.mjs tests/execution.test.mjs tests/browser-collaboration.test.mjs
```

Result: **8 tests passed, 0 failed**. To repeat the suite, use `npm run test:system`, which builds the server first. The production build ran with `npm run build`; the separate quality checks were `npm run typecheck`, `npm run lint` and `npm run format:check`.

## Previously reported live results

The user reported that authentication, workspaces, access checks, persistence, multiple files, snapshots, presence and a program run with OnlineCompiler.io work. Detailed procedures and per-language results were not provided; the automated results above should not be treated as verification of the real provider or database permissions.

## Remaining live verification

Use test accounts and a dedicated test workspace, avoid sensitive code, and wait for **Saved** before restarting. Record actual results and any failures in [test-execution-log](test-execution-log.md).

- [ ] With two authorized accounts, concurrently edit the same file, verify both converge, then switch files and confirm isolation. A user previously reported presence works; record the detailed result.
- [ ] Interrupt and restore one browser's network connection, make test edits while disconnected and check synchronization, save state and presence after reconnecting. Do not assume unsaved offline edits survive closing the tab.
- [ ] Wait for **Saved**, restart the server, reopen the file and verify text and snapshot recovery against the real database.
- [ ] In a test workspace, verify a member can access a file and a signed-in non-member cannot access it or its snapshots. Do not modify production membership solely to conduct a test.
- [ ] Run a small program for each supported language, including a program with input and one with an error. Confirm output stays in the initiating browser tab. Provider availability, language versions and limits depend on the configured service.
- [ ] Run the SQL permission and isolation scripts in `supabase/tests/` only on a disposable local Supabase/PostgreSQL database after applying its migrations. `psql` and Docker were not available in the test environment; these scripts were not run. Never run fixture scripts against the team's live project.
- [ ] Measure initial load, file switching and synchronization on a representative network and record conditions and timings. The build warning alone is not a performance measurement.

Step 17 remains in progress until the team completes or explicitly accepts the remaining live checks. Deployment checks are part of Step 18.
