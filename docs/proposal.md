# Project proposal

**Project:** 1433 — Real-Time Collaborative Code Editor with Distributed Synchronization  
**Level:** Undergraduate semester 6 team project  
**Status:** Draft; requirements and technology choices require team confirmation.

## Overview and problem

The project is a browser-based editor where authorized users can edit a shared source file, see collaborators, recover saved work and execute supported code through an external service. Existing collaborative products already address this problem; the academic objective is to build and evaluate a manageable implementation, particularly its concurrent editing, reconnection and consistency behavior.

## Aim and objectives

Develop and evaluate a collaborative editor using CRDT-based synchronization. Build authenticated workspaces; synchronize concurrent edits with Yjs over WebSockets; demonstrate convergence and reconnection; display presence; persist documents and snapshots; integrate limited code execution; and test correctness, access control and recovery.

## Scope

The initial release targets authenticated workspaces and membership, file editing, collaborative synchronization, presence, server-side persistence, named snapshots, and execution of a small set of single-file non-interactive programs. Prioritize one shared file and reliable recovery first, then add multiple files, snapshots and execution.

Excluded from the initial scope: a custom compiler or CRDT, full Git-style version control, AI generation, advanced debugging, voice/video, arbitrary builds or package installation, guaranteed offline editing across browser restarts, and enterprise-scale deployment.

## Functional requirements

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-01 | Register, sign in and sign out. | Must |
| FR-02 | Create a workspace and invite registered users. | Must |
| FR-03 | Restrict API and synchronization access to authorized members. | Must |
| FR-04 | Open and collaboratively edit a shared file. | Must |
| FR-05 | Synchronize concurrent edits and converge after updates are delivered. | Must |
| FR-06 | Synchronize a reconnecting client. | Must |
| FR-07 | Recover persisted state after a server restart, within documented persistence limits. | Must |
| FR-08 | Show active participants and cursors. | Should |
| FR-09 | Create and open multiple files. | Should |
| FR-10 | Create, view and restore named snapshots. | Should |
| FR-11 | Execute a supported file and show results. | Should |
| FR-12 | Clearly report save, synchronization and execution failures. | Should |

## Quality requirements

Authorize both HTTP and WebSocket access; keep secrets server-side; enforce execution isolation and resource limits; document the persistence loss window; measure update delay under a defined workload; and provide understandable connection and error status. Do not claim production-grade security without a separate assessment.

## Proposed stack

React, Vite, Monaco Editor, a Yjs-compatible Monaco binding, Node.js, Express, Yjs, WebSockets, Supabase Auth and PostgreSQL, and Judge0. Hosting must support the chosen WebSocket and persistence design. See [architecture](system-architecture.md).

## Deliverables and success criteria

Deliver a working application, source and setup instructions, architecture and data model, test evidence, final report and a demonstration with at least two independent browsers. Success requires authorized shared editing, convergence after tested concurrent edits and reconnection, denied unauthorized access, recovery within documented persistence guarantees, presence, snapshot restore and supported code execution. Record incomplete features honestly.

The more detailed earlier proposal is retained as the [Word document](Project%201433%20-%20Revised%20Proposal.docx) in this folder.
