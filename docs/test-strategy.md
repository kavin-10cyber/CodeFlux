# Test strategy

Record actual runs in the [test execution log](test-execution-log.md), including environment, result and evidence. Automated protocol, authentication and browser tests use mocked identity and membership services. Live multi-account authorization and persistence scenarios remain to be verified.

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

Run `npm run test:collaboration` for isolated protocol, concurrency, reconnection and access-path tests. Run `npm run test:workspaces` for Express workspace routes against mocked identity and database services, and `npm run test:browser` for the UI in isolated Chromium browser contexts. These mocks do not verify actual database privileges or SQL. The browser test uses installed Chrome or Edge on Windows, Chromium/Chrome at common Linux paths, or a Chromium executable specified by `CODEFLUX_BROWSER_PATH`. Neither test uses the user's running server or source content. The protocol tests create concurrent edits by disconnecting replicas before editing and reconnecting them; browser tests do not simulate network loss. No test here measures production-scale performance or proves persistence. See [workspace setup](workspace-setup.md) for the unrun SQL permission test.
