# System architecture

**Status:** Proposed design; implementation and specific deployment choices are pending.

## Overview

The system uses browser clients, an application API, a Yjs WebSocket synchronization service, a database and an external execution service. For the prototype, the Express API and synchronization service may run in one Node.js process while retaining separate responsibilities.

```mermaid
flowchart TB
    subgraph Clients[Browser clients]
        A[User A: React + Monaco + Yjs]
        B[User B: React + Monaco + Yjs]
    end
    subgraph Backend[Backend services]
        API[Express API: workspaces, files, snapshots, execution]
        SYNC[Yjs WebSocket synchronization and presence]
    end
    AUTH[Supabase Auth]
    DB[(PostgreSQL: metadata, state, snapshots)]
    EXEC[Judge0 execution service]
    A -->|HTTPS| API
    B -->|HTTPS| API
    A <-->|WebSocket| SYNC
    B <-->|WebSocket| SYNC
    API --> AUTH
    API <--> DB
    SYNC <--> DB
    API <--> EXEC
```

## Components

### Browser client

React presents authentication, workspace and editor screens. Monaco supplies editing and syntax highlighting. A compatible binding connects Monaco to a local Yjs document. The client displays connection and save state, collaborators, cursors, files, snapshots and execution results.

### Application API

Express handles workspace and file management, membership, snapshots and execution requests. It verifies user identity and workspace membership for every protected operation. Room IDs and invitation links locate workspaces; possession alone does not authorize access.

### Synchronization and presence

The service authenticates WebSocket connections, verifies workspace access, loads persisted state and exchanges Yjs updates for each file. Yjs Awareness distributes ephemeral presence, cursors and selections; presence expires on disconnect and is not durable document content. A revocation strategy for already connected users remains to be decided.

Yjs replicas converge when they receive the same updates. Convergence does not ensure user intent or syntactically valid code, particularly for overlapping edits.

### Persistence and snapshots

PostgreSQL stores workspace membership, metadata, snapshots and the selected representation of Yjs state or updates. The service must recover persisted state after restart. Decide and document update storage, compaction, persistence timing and the possible loss window before implementation is considered complete.

Named snapshots are point-in-time recovery, not Git. Restore must affect the active collaborative document, warn users that current content will be replaced, and have defined behavior for edits occurring concurrently with restoration.

### Code execution

The API validates the user, membership, file and language, then submits a single-file non-interactive program to Judge0. It returns status, output or errors to the browser. Configure isolation and time, memory and output limits; keep service credentials server-side and render output as untrusted text.

## Collaboration flow

1. A member opens a file and the server verifies workspace access.
2. The client establishes an authenticated WebSocket connection.
3. The synchronization service loads persisted Yjs state if needed.
4. Client and service exchange state and updates; other clients receive and merge changes.
5. Presence is exchanged separately and expires on disconnect.
6. The service persists document state or updates according to its chosen strategy.
7. After temporary disconnection, missing updates are exchanged and clients converge.

Temporary disconnection while a browser remains open is in scope. Durable offline editing across browser restarts requires additional client-side persistence and is not an initial commitment.

## Conceptual data model

| Entity | Main fields or purpose |
| --- | --- |
| User | Authentication identity and display name |
| Workspace | ID, name, owner and creation time |
| Membership | Workspace, user and membership status |
| File | ID, workspace, filename, language and timestamps |
| Collaborative document | File ID and persisted Yjs state or updates |
| Snapshot | File, document state or content, author, label and creation time |
| Execution record | Optional file reference, requester, status and timestamps |

One workspace has many members and files; each file has one collaborative document and can have many snapshots. Apply membership checks to metadata, snapshots, execution and synchronization connections.

## Deployment boundaries

The frontend requires HTTPS static hosting. The Node.js service requires hosting compatible with persistent WebSocket connections. Supabase provides authentication and PostgreSQL; Judge0 provides execution. Validate hosting connection limits, persistence and costs before selecting providers. See [deployment notes](deployment.md).

## Open design decisions

- Select and validate the Yjs provider, Monaco binding and server-side persistence mechanism.
- Define how WebSocket sessions are authenticated, revalidated and revoked.
- Specify snapshot restore semantics under concurrent editing.
- Select supported languages, execution limits and hosting.
- Define measurable latency targets and workload after establishing a baseline.
