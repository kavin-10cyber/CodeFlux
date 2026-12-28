# Live presence

Step 15 displays the sessions currently viewing a file, plus remote cursor positions and text selections. The display name comes from the part of the signed-in account's email address before `@`; tabs signed into the same account appear separately. Names and colors are only visual cues, not proof of identity or a source of authorization. A connected client can send its own awareness data.

Presence is temporary Yjs Awareness data scoped to the current file. It is not saved as file content or in snapshots. Switching files clears the old file's local presence even if its connection is kept briefly in the cache. A normal departure removes presence promptly; an unexpected network loss may take time to detect. A client that reconnects will announce its presence again.

## Try it with a teammate

1. Restart the local development server with `npm run dev` if necessary. No new database migration or environment variables are required.
2. Sign in with two authorized accounts, open the same workspace and file, and wait for the editor to connect. Each browser should show both sessions under **People in this file**.
3. Click and type in each editor. The other browser should show a colored cursor with a name. Select text to show a colored selection.
4. Switch one browser to another file. Each file's list should show only the session viewing that file. Switch back to check that both return to the list.
5. Leave the file, close the tab or interrupt the connection and check the other browser. A sudden loss may take longer to disappear than an ordinary file switch.

Automated browser tests use mocked authentication and storage. The user reported that Step 15 works in the team project; detailed live test results were not provided. Presence is advisory and is not a replacement for workspace membership checks. The app uses a single server process for collaboration; independently writing replicas are not supported.
