# Project change log

Record meaningful project-level changes and link to the relevant issue, pull request or decision. Git remains the detailed source of code history.

| Date | Change | Reference |
| --- | --- | --- |
| 2026-12-26 | Established the initial project structure and documentation baseline. | Initial documentation setup |
| 2026-12-27 | Documented the team GitHub workflow and updated foundation progress. | Step 3 |
| 2026-12-27 | Added the entry, dashboard and read-only workspace interface preview. | Step 4 |
| 2026-12-27 | Added a single-user Monaco scratch editor with language selection. | Step 5 |
| 2026-12-27 | Added local Yjs–Monaco binding; browser verification remains pending. | Step 6 |
| 2026-12-27 | Improved interface readability, responsive layouts and workspace panel controls. | UI improvement pass |
| 2026-12-27 | Added localhost-only development WebSocket room and two-client protocol test; browser verification pending. | Step 7 |
| 2026-12-27 | Replaced hand-written client session lifecycle with Supabase SDK, gated authenticated navigation, and stopped language changes rewriting shared code. Live authentication verification remains pending. | Steps 8–9 review fixes |
| 2026-12-27 | Pinned Monaco and applied a patched DOMPurify dependency override; npm audit reports no vulnerabilities. | Dependency maintenance |
| 2026-12-27 | Added workspace and membership UI, authenticated API routes and a proposed Supabase migration. Mocked tests pass; migration and database permissions remain unverified. | Step 10 in progress |
| 2026-12-27 | Reduced editor language imports, added C highlighting, and tested collaboration through the Vite proxy. | Editor performance pass |
| 2026-12-27 | Tested concurrent edits, reconnection and two-browser editing; restored required Monaco service registrations. | Step 8 |
| 2026-12-27 | Integrated Supabase Auth REST client, session restore, AuthPanel UI, and fail-closed backend JWT middleware (`GET /api/auth/me`) without new npm dependencies. | Step 9 |
| 2026-12-27 | Deferred editor and collaboration loading until the workspace is requested and removed the external font dependency. | Initial page loading improvement |
| 2026-12-26 | Completed Step 1 documentation: defined MVP vs. post-MVP scope, added proposed `ADR-001`–`ADR-004`, updated project plan with milestone checklist and Step 2 as first implementation task, and added risks `R-07`–`R-09`. | Step 1 (`docs/architecture-decisions.md`, `docs/project-plan.md`) |
| 2026-12-26 | Completed Step 2 development environment setup: scaffolded npm workspaces with TypeScript, `apps/web` (React + Vite starter page), `apps/server` (Express + `/api/health`), ESLint/Prettier config, `.env.example` files, and updated READMEs. | Step 2 (`package.json`, `apps/web`, `apps/server`) |

| 2026-12-27 | Added authenticated workspace-specific editor rooms and one-use WebSocket tickets. Automated tests use mock identity and membership; live multi-account verification and persistence remain pending. | Step 11 in progress |

| 2026-12-27 | Implemented workspace Yjs persistence, recovery, save-status UI, optimistic version checks and migration. Mock tests pass; live setup and database verification pending. | Step 12 in progress |
| 2026-12-27 | Preloaded editor modules on the dashboard, reduced duplicate session verification, and added opt-in shared language starter code. | Editor performance and usability |
| 2026-12-28 | Replaced the starter-code button with a language-specific visual hint in an empty editor; existing code is not changed. | Editor usability |
| 2026-12-28 | Added file creation, rename, per-file editor rooms and per-file persistence with a legacy-state migration; live migration and SQL permission tests remain pending. | Step 13 in progress |
| 2026-12-28 | Improved file switching with short-lived in-memory connections for confirmed-saved files and parallel identity and membership checks. | File-switch performance |
| 2026-12-28 | Added named per-file snapshots, paginated history, preview and guarded shared restore with a safety copy. | Step 14 in progress; live migration and verification pending |
| 2026-12-28 | Added per-file participant list and colored shared cursors and selections. | Step 15 in progress; live verification pending |
| 2026-12-28 | Added authorized single-file Judge0 execution, input and output UI, execution limits and provider setup guidance. | Step 16 in progress; live provider verification pending |
| 2026-12-28 | Ran the full automated suite and quality checks and recorded a system test report with outstanding live checks and a build-size issue. | Step 17 in progress |
