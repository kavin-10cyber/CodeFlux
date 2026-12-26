# ADR-003: Document persistence and recovery

- **Status:** Proposed (recommended baseline; awaiting team confirmation)
- **Date:** 2026-12-26
- **Owners:** Project 1433 team (unassigned)

## Context

Collaborative documents live in memory as `Y.Doc` instances while users are connected. Without persistence, any server restart or crash loses all edits. The team needs a straightforward, reliable persistence approach backed by PostgreSQL (Supabase) that clearly defines when writes happen and what data-loss window exists.

## Decision

1. **Storage representation:** Store the **compacted encoded Yjs document state** (`Y.encodeStateAsUpdate(doc)`) as binary data (`bytea`) in PostgreSQL, keyed by a stable `file_id` (alongside `updated_at` and an optional monotonically increasing `version` or metadata row).
2. **Load behavior:** When the first authorized client opens a file not currently active in memory, load its latest `bytea` state from PostgreSQL and apply it via `Y.applyUpdate(doc, state)` before completing sync.
3. **Write timing (debounced snapshot + lifecycle flush):**
   - Debounce writes after document updates (e.g., **2 seconds** after the last edit, with a **max-wait cap of 10 seconds** during continuous typing) to avoid hitting PostgreSQL on every keystroke.
   - Flush pending writes immediately when the last client disconnects from a room and on graceful server shutdown (`SIGTERM`/`SIGINT`).
   - Surface persistence errors visibly to logs (without logging document contents or secrets) and send a save-status indicator to connected clients so failures are never silently presented as saved.
4. **Ephemeral vs. durable data:** Yjs Awareness (cursors, selections, active participant list) is **never** persisted to PostgreSQL.

## Alternatives considered

- **Append-only Yjs update log on every keystroke:** Lower loss window, but requires compaction jobs and higher write volume to Supabase PostgreSQL. Can be revisited later if needed, or simulated in tests.
- **Plain-text only persistence:** Simpler to inspect in SQL, but loses CRDT history/state vectors and breaks seamless merge with reconnecting clients holding un-synced local updates.
- **In-memory / local file persistence (SQLite or disk JSON):** Fast for local demos, but fragile on ephemeral container hosting and separates collaborative state from the workspace/snapshot database.
- **Client-side IndexedDB (`y-indexeddb`):** Useful for durable offline editing across browser restarts, which is explicitly out of scope for the MVP.

## Consequences and follow-up

- **Positive:** Simple schema, fast document reload, small storage footprint for single-file undergraduate projects, and preserves full Yjs CRDT state across server restarts.
- **Trade-off / Data-loss window:** Under the proposed 2 s debounce / 10 s max-wait policy, an abrupt server crash (`SIGKILL`, power loss) can lose up to ~10 seconds of unpersisted edits during continuous typing (or ~2 seconds after typing stops). Graceful shutdowns and room closes flush immediately.
- **Unverified assumptions:**
  - Supabase PostgreSQL connection pooling and latency from `apps/server` handle periodic `bytea` upserts reliably.
  - Expected document sizes for single-file student programs remain small (well under a few MB per `Y.Doc`).
- **Follow-up:** Implement and test persistence, reload, server restart, and simulated write failure in Step 12. Document backup/recovery limitations in `docs/deployment.md`.

