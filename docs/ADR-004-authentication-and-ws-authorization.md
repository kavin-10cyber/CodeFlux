# ADR-004: Authentication and WebSocket authorization

- **Status:** Proposed (recommended baseline; awaiting team confirmation)
- **Date:** 2026-12-26
- **Owners:** Project 1433 team (unassigned)

## Context

Both the HTTP Express API and the Yjs WebSocket synchronization service expose workspace and source-code data. Knowing a workspace ID, room name, or invitation link must **never** be sufficient to read or edit a document (risk `R-01`). The team needs a clear, undergraduate-manageable authentication and authorization flow using Supabase Auth.

## Decision

1. **Identity provider:** Use **Supabase Auth** with email/password registration, sign-in, sign-out, and session restoration via `@supabase/supabase-js` in `apps/web`.
2. **Backend HTTP API verification:**
   - The frontend sends the Supabase access token (JWT) in the `Authorization: Bearer <token>` header.
   - `apps/server` verifies the token server-side (via Supabase Auth SDK or JWT verification using server-side configuration — never trusting decoded payloads without signature verification).
   - For every workspace, file, snapshot, and execution route, `apps/server` queries PostgreSQL to confirm the authenticated user is a member (or owner where required) of the target workspace.
3. **WebSocket handshake authorization:**
   - The browser obtains a random, one-use, 30-second ticket through an authenticated HTTP request. The ticket (not the Supabase access token) is passed in the WebSocket query string. Proxy and access logs must omit query strings.
   - Before issuing a ticket and before upgrading, the server verifies the access token with Supabase Auth and checks workspace membership using the caller's database permissions. Room names are derived from the validated workspace ID.
4. **Revocation and expiry:**
   - The server revalidates identity and membership approximately every 60 seconds and closes connections if checks fail. Revocation is therefore not immediate; no member-removal API exists yet. The client obtains a new ticket when reconnecting.
   - Tickets and rooms are currently process-local; multi-instance deployments require shared coordination.
5. **Credential separation:**
   - Only the Supabase URL and public/anon key may exist in `apps/web` (via `VITE_*` env vars).
   - Service-role keys, database passwords, JWT secrets, and Judge0 API keys stay strictly in `apps/server` environment variables and are never committed.

## Alternatives considered

- **Custom username/password + bcrypt + custom JWT issuing:** More backend code to write, test, and secure, with higher risk of auth bugs in a semester project.
- **Unauthenticated room-ID sharing:** Violates `FR-03` and `R-01`; explicitly rejected except for the clearly labeled temporary local prototype in Steps 7–8.
- **Frontend-only Supabase database access (skipping Express auth):** Simplifies simple CRUD, but cannot securely authorize the Node.js Yjs WebSocket server or proxy Judge0 credentials.

## Consequences and follow-up

- **Positive:** Leverages Supabase Auth for secure password handling and session lifecycle while keeping all authorization decisions enforced server-side across both HTTP and WebSockets.
- **Trade-off:** Ticket URLs must be redacted from proxy and access logs; periodic checks mean a bounded revocation delay and fail closed on verification outages.
- **Unverified assumptions:**
  - Team members have access to a free-tier Supabase project (or agreed local setup) for development and testing.
  - Supabase email confirmation settings during development will be documented so teammates can register and test smoothly.
- **Follow-up:** Prototype unauthenticated sync only as a clearly marked dev-only step (Steps 7–8), integrate Supabase Auth (Step 9), workspace memberships (Step 10), and enforce WebSocket authorization (Step 11) before removing the dev-only path.

