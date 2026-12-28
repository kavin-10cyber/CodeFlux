# Project plan

Status values: Not started, In progress, Blocked, Complete. Dates and owners are intentionally unassigned until the team agrees on them.

**Next verification task:** Complete the remaining live checks in the [Step 17 system test report](system-test-report.md).



## Phase overview

| Phase | Steps | Milestone | Scope | Status | Owner | Target |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | 1–3 | Foundation: draft decisions, scaffold dev environment, document team workflow. | Foundation | In progress (ADRs await team confirmation) | Unassigned | TBD |
| 2 | 4–5 | Single-user editor: layout shell and Monaco Editor integration. | MVP | Complete | Unassigned | TBD |
| 3 | 6–8 | Collaboration prototype: local Yjs+Monaco binding, dev-only WebSocket sync, concurrency & reconnection testing. | MVP | Complete (local prototype only) | Unassigned | TBD |
| 4 | 9-11 | Auth and access control: Supabase Auth, workspaces and secured WebSocket authorization. | MVP | Complete; live verification reported by user | Unassigned | TBD |
| 5 | 12-14 | Persistence and recovery (MVP: Step 12; post-MVP: multi-file and snapshots). | MVP / Post-MVP | Complete; functionality verified by user | Unassigned | TBD |
| 6 | 15 | Live presence and collaborator cursors (Yjs Awareness). | Post-MVP | Complete; user reported working | Unassigned | TBD |
| 7 | 16 | Limited single-file Judge0 code execution. | Post-MVP | Complete; user reported working | Unassigned | TBD |
| 8 | 17–19 | System testing, deployment preparation, final report and two-browser demo. | Delivery | In progress; Step 17 live checks pending | Unassigned | TBD |

## Milestone checklist

### Phase 1: Project foundation
- [x] **Step 1:** Draft MVP scope, decision ADRs (`ADR-001`–`ADR-004`), risks and milestone plan *(awaiting team confirmation)*.
- [x] **Step 2:** Set up `apps/web` (React/Vite/TS) and `apps/server` (Node/Express/TS) with health endpoint and npm scripts. *(First implementation task)*
- [x] **Step 3:** Document team GitHub workflow (branching, PRs, reviews, secret handling). See [team workflow](team-workflow.md).

### Phase 2: Single-user editor (MVP)
- [x] **Step 4:** Build application layout (entry screen, dashboard placeholder, editor shell).
- [x] **Step 5:** Integrate Monaco Editor with syntax highlighting, line numbers and language selector.

### Phase 3: Real-time collaboration prototype (MVP)
- [x] **Step 6:** Connect Yjs (`Y.Doc` / `Y.Text`) to Monaco via `y-monaco`.
- [x] **Step 7:** Add dev-only `y-websocket` sync service with visible connection status.
- [x] **Step 8:** Test concurrent edits, disconnects, reconnection and convergence; results in [test-execution-log.md](test-execution-log.md). Browser network-loss testing remains future work.

### Phase 4: Authentication and workspace access (MVP)
- [x] **Step 9:** Integrate Supabase Auth, session management, protected navigation and backend token verification. User reported verified; detailed live test results were not provided.
- [x] **Step 10:** Implement workspaces, owners and memberships with server-side authorization. User reported verified; the isolated SQL permission test remains unrun in this environment.
- [x] **Step 11:** Secure WebSocket upgrades with auth + membership checks; remove dev-only unauthenticated sync path. The user confirmed live member and non-member checks; automated security tests use mocked services.

### Phase 5: Persistence and recovery (MVP → Post-MVP)
- [x] **Step 12 (MVP):** Persist Yjs state with debounced saves, lifecycle flushes, recovery and save-status UI. User reported verified; isolated SQL permission tests remain unrun in this environment.
- [x] **Step 13 (Post-MVP):** Add multi-file creation, renaming and switching per workspace with isolated Yjs documents. The user confirmed it works; detailed live test results were not provided, and isolated SQL permission tests remain unrun in this environment.
- [x] **Step 14 (Post-MVP):** Add named snapshots, preview and restore with documented concurrent-edit behavior. User reported setup and functionality work; detailed live test results and isolated SQL permission tests were not provided.

### Phase 6: Collaboration features (Post-MVP)
- [x] **Step 15:** Add live participant list, cursors and selections via Yjs Awareness. User reported it works; detailed live test results were not provided.

### Phase 7: Code execution (Post-MVP)
- [x] **Step 16:** Integrate Judge0 server-side for a small set of single-file, non-interactive languages. User reported programs run successfully on the configured Judge0-compatible provider; detailed live test results (two-tab isolation, non-member denial, error/stdin cases) were not separately provided.

### Phase 8: Testing, deployment and delivery
- [ ] **Step 17:** Execute full system test pass and log evidence in [test-execution-log.md](test-execution-log.md). Automated tests and quality checks passed; remaining live verification is listed in the [system test report](system-test-report.md).
- [ ] **Step 18:** Prepare and verify deployment configuration (including persistent WebSockets) with two users.
- [ ] **Step 19:** Finalize report and two-browser demonstration script based only on verified features.

Prioritize the single-file collaboration, authorization and recovery path (Steps 1–12) before expanding to optional features (Steps 13–16). Link issues and evidence here as milestones progress.
