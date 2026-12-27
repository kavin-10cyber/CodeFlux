# Project plan

Status values: Not started, In progress, Blocked, Complete. Dates and owners are intentionally unassigned until the team agrees on them.

**Next implementation task:** Verify the Step 5 editor and Step 6 local Yjs binding in a browser, including navigation and React StrictMode remounts, then proceed to Step 7. The architecture decisions drafted in Step 1 remain proposed and await team confirmation. See [architecture decisions](architecture-decisions.md).

## Phase overview

| Phase | Steps | Milestone | Scope | Status | Owner | Target |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 1–3 | Foundation: draft decisions, scaffold dev environment, document team workflow. | Foundation | In progress (ADRs await team confirmation) | Unassigned | TBD |
| 2 | 4–5 | Single-user editor: layout shell and Monaco Editor integration. | MVP | In progress (browser verification pending) | Unassigned | TBD |
| 3 | 6–8 | Collaboration prototype: local Yjs+Monaco binding, dev-only WebSocket sync, concurrency & reconnection testing. | MVP | In progress (local binding awaiting browser verification) | Unassigned | TBD |
| 4 | 9–11 | Auth & access control: Supabase Auth, workspaces & memberships, secured WebSocket authorization. | MVP | Not started | Unassigned | TBD |
| 5 | 12–14 | Persistence & recovery (MVP: Step 12 single-file persistence; Post-MVP: Step 13 multi-file, Step 14 snapshots). | MVP / Post-MVP | Not started | Unassigned | TBD |
| 6 | 15 | Live presence and collaborator cursors (Yjs Awareness). | Post-MVP | Not started | Unassigned | TBD |
| 7 | 16 | Limited single-file Judge0 code execution. | Post-MVP | Not started | Unassigned | TBD |
| 8 | 17–19 | System testing, deployment preparation, final report and two-browser demo. | Delivery | Not started | Unassigned | TBD |

## Milestone checklist

### Phase 1: Project foundation
- [x] **Step 1:** Draft MVP scope, decision ADRs (`ADR-001`–`ADR-004`), risks and milestone plan *(awaiting team confirmation)*.
- [x] **Step 2:** Set up `apps/web` (React/Vite/TS) and `apps/server` (Node/Express/TS) with health endpoint and npm scripts. *(First implementation task)*
- [x] **Step 3:** Document team GitHub workflow (branching, PRs, reviews, secret handling). See [team workflow](team-workflow.md).

### Phase 2: Single-user editor (MVP)
- [x] **Step 4:** Build application layout (entry screen, dashboard placeholder, editor shell).
- [ ] **Step 5:** Integrate Monaco Editor with syntax highlighting, line numbers and language selector. Implemented; browser interaction checks remain to be performed.

### Phase 3: Real-time collaboration prototype (MVP)
- [ ] **Step 6:** Connect Yjs (`Y.Doc` / `Y.Text`) to Monaco via `y-monaco`. Implemented; browser and StrictMode lifecycle verification pending.
- [ ] **Step 7:** Add dev-only `y-websocket` sync service with visible connection status.
- [ ] **Step 8:** Test concurrent edits, disconnects, reconnection and convergence; record results in [test-execution-log.md](test-execution-log.md).

### Phase 4: Authentication and workspace access (MVP)
- [ ] **Step 9:** Integrate Supabase Auth (register, sign in, sign out, session restore, backend JWT check).
- [ ] **Step 10:** Implement workspaces, owners and memberships with server-side authorization.
- [ ] **Step 11:** Secure WebSocket upgrades with auth + membership checks; remove dev-only unauthenticated sync path.

### Phase 5: Persistence and recovery (MVP → Post-MVP)
- [ ] **Step 12 (MVP):** Persist Yjs state to PostgreSQL with debounced saves, flush on close/shutdown, restart recovery and visible error states.
- [ ] **Step 13 (Post-MVP):** Add multi-file management per workspace with isolated Yjs documents.
- [ ] **Step 14 (Post-MVP):** Add named snapshots, preview and restore with documented concurrent-edit behavior.

### Phase 6: Collaboration features (Post-MVP)
- [ ] **Step 15:** Add live participant list, cursors and selections via Yjs Awareness.

### Phase 7: Code execution (Post-MVP)
- [ ] **Step 16:** Integrate Judge0 server-side for a small set of single-file, non-interactive languages.

### Phase 8: Testing, deployment and delivery
- [ ] **Step 17:** Execute full system test pass and log evidence in [test-execution-log.md](test-execution-log.md).
- [ ] **Step 18:** Prepare and verify deployment configuration (including persistent WebSockets) with two users.
- [ ] **Step 19:** Finalize report and two-browser demonstration script based only on verified features.

Prioritize the single-file collaboration, authorization and recovery path (Steps 1–12) before expanding to optional features (Steps 13–16). Link issues and evidence here as milestones progress.
