# Test execution log

| Date | Test / scenario | Environment | Result | Evidence / issue |
| --- | --- | --- | --- | --- |
| 2026-12-27 | Two Yjs protocol clients exchange edits through the Vite WebSocket proxy; other origins and room paths are rejected; production mode rejects the prototype. | Local Node.js, Vite proxy, development server, WebSocket clients | Pass | `npm run test:collaboration`; browser UI, concurrency and reconnection not tested in this run. |
| 2026-12-27 | Concurrent edits in separate and overlapping positions; edits made while offline; late join and automatic reconnection. | Isolated local Node.js development server, Vite proxy, Yjs clients | Pass | `npm run test:collaboration`; overlapping inserts converge in either deterministic order; no correctness claim about user intent. |
| 2026-12-27 | Two browser contexts open the workspace, select C, edit both ways and retain content after navigation. | Isolated Vite and development server, headless Chromium on Windows; React StrictMode | Pass | `npm run test:browser`; browser network loss and persistence were not tested. |
| 2026-12-27 | Welcome-page loading before and after deferring editor and collaboration initialization. | Isolated Vite development server, headless Chromium on Windows; first 1.5 seconds after welcome button appears | Pass | Resource entries fell from 70 to 15; editor requests and collaboration sockets fell from present to none. This is not a wall-clock or production benchmark. |
