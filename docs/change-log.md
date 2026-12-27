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
| 2026-12-27 | Reduced editor language imports, added C highlighting, and tested collaboration through the Vite proxy. | Editor performance pass |
| 2026-12-27 | Tested concurrent edits, reconnection and two-browser editing; restored required Monaco service registrations. | Step 8 |
| 2026-12-27 | Deferred editor and collaboration loading until the workspace is requested and removed the external font dependency. | Initial page loading improvement |
| 2026-12-26 | Completed Step 1 documentation: defined MVP vs. post-MVP scope, added proposed `ADR-001`–`ADR-004`, updated project plan with milestone checklist and Step 2 as first implementation task, and added risks `R-07`–`R-09`. | Step 1 (`docs/architecture-decisions.md`, `docs/project-plan.md`) |
| 2026-12-26 | Completed Step 2 development environment setup: scaffolded npm workspaces with TypeScript, `apps/web` (React + Vite starter page), `apps/server` (Express + `/api/health`), ESLint/Prettier config, `.env.example` files, and updated READMEs. | Step 2 (`package.json`, `apps/web`, `apps/server`) |
