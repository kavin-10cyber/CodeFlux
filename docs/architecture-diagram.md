# Project architecture diagram

This proposed architecture shows how browser clients, the server and external services communicate. The application has not yet been implemented. See [system architecture](system-architecture.md) for component responsibilities, data flows and open decisions.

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

The Express API and synchronization service may run in the same Node.js process for the prototype. Use a Markdown preview that supports Mermaid to render the diagram.
