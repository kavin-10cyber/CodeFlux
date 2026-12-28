# Risk and issue register

Update status, owners and follow-up as the project progresses. Initial entries are anticipated risks, not observed failures.

| ID | Type | Description | Mitigation / next action | Owner | Status |
| --- | --- | --- | --- | --- | --- |
| R-01 | Risk | Unauthorized WebSocket access exposes workspace content. | Verify membership on connection and test rejection and revocation. | Unassigned | Open |
| R-02 | Risk | Unpersisted changes are lost on server failure. | Select persistence strategy, document loss window and test recovery. | Unassigned | Open |
| R-03 | Risk | Snapshot restore overlaps with edits. | Define semantics, warn users and test with connected clients. | Unassigned | Open |
| R-04 | Risk | Execution service availability, safety or cost affects delivery. | Configure limits, validate provider and keep execution separate from core editing. | Unassigned | Open |
| R-05 | Risk | Hosting does not support the chosen WebSocket design. | Validate connection behavior and persistence early. | Unassigned | Open |
| R-06 | Risk | Scope exceeds the semester schedule. | Prioritize single-file collaboration and recovery. | Unassigned | Open |
| R-07 | Risk | `y-monaco` compatibility or React `StrictMode` double-mount causes duplicate bindings or listener leaks. | Verify installed versions in Step 6, implement clean dispose logic and test remounts. | Unassigned | Open |
| R-08 | Risk | Team assumes Supabase RLS replaces backend authorization or leaks service-role keys into `apps/web`. | Keep service-role keys strictly in `apps/server`, use `.env.example`, and enforce membership checks on Express and WS. | Unassigned | Open |
| R-09 | Risk | Unverified local dev prerequisites (Node.js LTS version, Supabase project access, Judge0 quota/availability). | Confirm prerequisites during team kickoff before starting Steps 2, 9 and 16. | Unassigned | Open |
| R-10 | Issue | `npm audit` flagged the Monaco-pinned DOMPurify version, including a high-severity advisory. | Resolved in the current lockfile by a tested patched override; remove the workaround when Monaco updates its dependency and continue monitoring advisories. | Unassigned | Resolved |
| R-11 | Issue | Production build warns about large editor chunks and workers, which may affect load time on slower networks. | Measure real loading and file-switch performance under representative conditions, then prioritize optimizations using the results. | Unassigned | Open |
