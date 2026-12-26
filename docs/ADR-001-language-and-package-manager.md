# ADR-001: Language and package manager

- **Status:** Proposed (recommended baseline; awaiting team confirmation)
- **Date:** 2026-12-26
- **Owners:** Project 1433 team (unassigned)

## Context

The repository is structured as a multi-package workspace with `apps/web` (React + Vite), `apps/server` (Node.js + Express + Yjs WebSocket service), and `packages/shared` (shared types and validation). Before creating application code in Step 2, the team needs to agree on the primary programming language for frontend and backend and the package manager/workspace tool.

## Decision

1. **Language:** Use **TypeScript** for both `apps/web`, `apps/server`, and `packages/shared`.
   - Use strict mode (`"strict": true`) with sensible defaults so type errors are caught early without heavy boilerplate.
2. **Package manager:** Use **npm workspaces** (bundled with Node.js) as the default recommended choice for an undergraduate team, with `pnpm` noted as a drop-in alternative if the team already uses it.
   - Using npm workspaces avoids requiring every teammate to install and version-match an extra package manager globally on Windows/macOS/Linux.

## Alternatives considered

- **JavaScript (ES modules) without TypeScript:** Faster initial setup, but makes API contracts, Yjs/Monaco event handling, and refactoring across `apps/web` and `apps/server` more error-prone for a multi-person team.
- **pnpm workspaces:** Faster installs and stricter dependency isolation, but introduces an extra global install step and occasional Windows sandbox/symlink friction for students unfamiliar with it.
- **Yarn / Bun:** Unnecessary tooling variation compared to standard Node.js + npm.

## Consequences and follow-up

- **Positive:** Shared request/response and workspace types live cleanly in `packages/shared`; better IDE autocomplete for Monaco, Yjs, Express, and Supabase SDKs; zero extra package manager prerequisite beyond Node.js LTS.
- **Trade-off:** Team members less familiar with TypeScript will spend a short initial ramp-up fixing type errors, and `apps/server` requires a TypeScript build/dev step (`tsx` for dev, `tsc` for production build).
- **Unverified assumptions:**
  - All teammates have Node.js LTS (e.g., v20 or v22) installed locally.
  - All team members are comfortable reading and writing basic TypeScript.
- **Follow-up:** Confirm Node.js version and TypeScript/npm agreement at the next team meeting, then scaffold `apps/web` and `apps/server` in Step 2.

