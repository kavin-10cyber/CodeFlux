# Deployment and operations

**Status:** Planning only. No deployment or operational guarantees have been established.

## Proposed components

- HTTPS static hosting for the web application.
- Node.js hosting supporting persistent WebSocket connections for the API and synchronization service.
- Supabase Auth and PostgreSQL for identity and data.
- An isolated Judge0 service for limited program execution.

## Decisions to complete

- Hosting providers, environments and deployment ownership.
- WebSocket connection limits, health checks, logs and restart behavior.
- Database backup, restore testing, retention and persistence loss window.
- Secret management, token validation and active-session revocation.
- Judge0 resource limits, availability, cost and failure handling.
- Setup instructions and environment variable names after implementation.

Do not commit credentials or real environment files. Document only non-secret configuration examples when they exist.
