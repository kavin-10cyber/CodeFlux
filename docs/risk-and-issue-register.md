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
