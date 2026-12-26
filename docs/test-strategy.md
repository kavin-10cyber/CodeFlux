# Test strategy

No tests have been executed yet. Record actual runs in the [test execution log](test-execution-log.md), including environment, result and evidence.

## Functional and access tests

- Authorized members can open the same file; unauthenticated and unauthorized HTTP and WebSocket requests are denied.
- Members can create and reopen files and create and retrieve snapshots.
- Snapshot restore with connected collaborators follows the agreed concurrent-edit behavior and clients converge.
- Valid execution requests return results or clear errors; configured limits are enforced.

## Synchronization and recovery tests

- Simultaneous edits in different regions are retained after synchronization.
- Concurrent edits in the same region converge; record whether the result needs human correction.
- A temporarily disconnected client receives missed updates on reconnection; locally retained edits merge with remote updates.
- A new client receives current state. Presence expires after disconnection without removing content.
- A server restart reloads persisted state within the documented persistence limits.

## Evidence

Capture test environment, participants, network conditions, steps, expected and actual results, update-delay measurements under a defined workload, recovery behavior and known limitations. Do not claim a latency target or data durability before measuring and verifying it.
