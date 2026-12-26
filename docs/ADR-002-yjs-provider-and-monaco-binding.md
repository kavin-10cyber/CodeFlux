# ADR-002: Yjs provider and Monaco binding

- **Status:** Proposed (recommended baseline; awaiting team confirmation)
- **Date:** 2026-12-26
- **Owners:** Project 1433 team (unassigned)

## Context

The core academic objective of Project 1433 is real-time collaborative editing using CRDT-based synchronization (Yjs) over WebSockets, displayed in Monaco Editor. The team must choose both:
1. The **Yjs network provider** connecting browser clients to the synchronization service.
2. The **Monaco binding** connecting the local `Y.Text` to the Monaco editor model and cursor awareness.

## Decision

1. **Yjs provider:** Use **`y-websocket`** with a custom WebSocket server attached to the existing Node.js/Express HTTP server (using the `ws` package).
   - Keeping HTTP API and WebSocket sync in one Node.js process simplifies local development and deployment while keeping route/sync modules logically separated.
   - Using a custom `ws` upgrade handler allows us to authenticate and authorize connections before upgrading to the Yjs room (see [ADR-004](ADR-004-authentication-and-ws-authorization.md)).
2. **Monaco binding:** Use **`y-monaco`** (`MonacoBinding`) to bind a `Y.Text` instance to the Monaco `ITextModel` and wire up `y-protocols/awareness` for cursors/selections when Step 15 is reached.
   - In Step 6, bind `y-monaco` to a local `Y.Doc` without networking to verify lifecycle and cleanup first.

## Alternatives considered

- **Hocuspocus:** Offers built-in hooks, auth, and persistence extensions, which are convenient for production apps. Rejected for the initial MVP because it adds an extra framework layer that obscures how Yjs rooms, WebSocket upgrades, and persistence actually work for an academic evaluation.
- **y-webrtc:** Peer-to-peer WebRTC avoids a sync server, but does not satisfy server-enforced authorization, central persistence, or reliable restart recovery.
- **Custom manual WebSocket protocol over Yjs:** Re-invents `y-websocket`'s sync steps (`syncStep1`, `syncStep2`, `update`) and awareness framing without clear academic benefit.
- **CodeMirror + `y-codemirror.next`:** Lighter editor bundle, but the proposal and existing docs specifically commit to Monaco Editor.

## Consequences and follow-up

- **Positive:** Well-documented, minimal moving parts, directly exposes Yjs sync/awareness concepts for the final report and testing, and works cleanly with a single Node.js backend.
- **Trade-off:** We must write our own glue code for WebSocket authentication, room lifecycle cleanup, and database persistence rather than getting them out of the box from a platform like Hocuspocus.
- **Unverified assumptions:**
  - `y-monaco` is compatible with the exact installed versions of `monaco-editor` and `yjs` (must be verified in Step 6, including under React `StrictMode` double-mounts).
  - Target hosting for `apps/server` supports persistent WebSocket connections and does not aggressively drop idle sockets without ping/pong keepalive (see risk `R-05`).
- **Follow-up:** Validate `y-monaco` mounting/unmounting and `y-websocket` reconnection behavior in Steps 6–8.

