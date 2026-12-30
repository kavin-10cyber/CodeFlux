import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { createServer as createHttpServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer as createViteServer } from 'vite';
import { chromium } from 'playwright-core';

const mockUser = {
  id: 'test-user',
  email: 'dev@example.test',
  aud: 'authenticated',
  role: 'authenticated',
  app_metadata: {},
  user_metadata: {},
  created_at: '2026-01-01T00:00:00Z',
};
const mockSession = () => ({
  access_token: `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: mockUser.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url')}.test`,
  refresh_token: 'test-refresh-token',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  token_type: 'bearer',
  user: mockUser,
});

async function mockAuthentication(context, counters, options = {}) {
  await context.route('https://codeflux-test.invalid/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
    };
    if (request.method() === 'OPTIONS')
      return route.fulfill({ status: 204, headers });
    if (url.pathname === '/auth/v1/token') {
      if (url.searchParams.get('grant_type') === 'refresh_token')
        counters.refresh += 1;
      else {
        counters.signIn += 1;
        if (request.postDataJSON()?.password !== 'test-password') {
          return route.fulfill({
            status: 400,
            headers,
            json: {
              error: 'invalid_grant',
              error_description: 'Invalid login credentials',
            },
          });
        }
      }
      const session = mockSession();
      if (
        options.shortSession &&
        url.searchParams.get('grant_type') === 'password'
      ) {
        session.expires_at = Math.floor(Date.now() / 1000) + 130;
        session.expires_in = 130;
      }
      return route.fulfill({ status: 200, headers, json: session });
    }
    if (url.pathname === '/auth/v1/signup')
      return route.fulfill({ status: 200, headers, json: mockUser });
    if (url.pathname === '/auth/v1/user')
      return route.fulfill({ status: 200, headers, json: mockUser });
    if (url.pathname === '/auth/v1/logout')
      return route.fulfill({ status: 204, headers });
    return route.fulfill({
      status: 404,
      headers,
      json: { message: 'Unexpected mock request' },
    });
  });
}

async function mockWorkspaceApi(context, state, role = 'owner') {
  await context.route('**/api/workspaces**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!request.headers().authorization?.startsWith('Bearer '))
      return route.fulfill({ status: 401, json: { error: 'Please sign in.' } });
    if (url.pathname === '/api/workspaces' && request.method() === 'GET') {
      return route.fulfill({
        status: 200,
        json: {
          workspaces: state.workspace ? [{ ...state.workspace, role }] : [],
        },
      });
    }
    if (url.pathname === '/api/workspaces' && request.method() === 'POST') {
      state.workspace = {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        name: request.postDataJSON().name,
        owner_id: mockUser.id,
        created_at: '2026-12-27T00:00:00Z',
        role: 'owner',
      };
      return route.fulfill({
        status: 201,
        json: { workspace: state.workspace },
      });
    }
    if (url.pathname.endsWith('/members') && request.method() === 'GET')
      return route.fulfill({ status: 200, json: { members: state.members } });
    if (url.pathname.endsWith('/members') && request.method() === 'POST') {
      state.members.push({
        user_id: 'member-1',
        email: request.postDataJSON().email,
        role: 'member',
        joined_at: '2026-12-27T00:00:00Z',
      });
      return route.fulfill({
        status: 201,
        json: { message: 'Member added. No invitation email was sent.' },
      });
    }
    if (
      state.workspace &&
      url.pathname === `/api/workspaces/${state.workspace.id}/files`
    ) {
      state.files ??= [
        {
          id: state.workspace.id,
          workspace_id: state.workspace.id,
          name: 'scratch.txt',
          created_at: '2026-12-27T00:00:00Z',
        },
      ];
      if (request.method() === 'GET')
        return route.fulfill({ status: 200, json: { files: state.files } });
      if (request.method() === 'POST') {
        const name = request.postDataJSON().name;
        if (
          state.files.some(
            (file) => file.name.toLowerCase() === name.toLowerCase(),
          )
        )
          return route.fulfill({
            status: 409,
            json: { error: 'A file with this name already exists.' },
          });
        const file = {
          id: randomUUID(),
          workspace_id: state.workspace.id,
          name,
          created_at: new Date().toISOString(),
        };
        state.files.push(file);
        return route.fulfill({ status: 201, json: { file } });
      }
    }
    if (
      state.workspace &&
      url.pathname.startsWith(`/api/workspaces/${state.workspace.id}/files/`) &&
      request.method() === 'PATCH'
    ) {
      const id = url.pathname.split('/').pop();
      const file = state.files?.find((item) => item.id === id);
      if (!file)
        return route.fulfill({
          status: 404,
          json: { error: 'File not found.' },
        });
      file.name = request.postDataJSON().name;
      return route.fulfill({ status: 200, json: { file } });
    }
    if (state.workspace && url.pathname.endsWith(state.workspace.id))
      return route.fulfill({
        status: 200,
        json: { workspace: { ...state.workspace, role } },
      });
    return route.fulfill({
      status: 404,
      json: { error: 'Workspace not found or access denied.' },
    });
  });
}

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function waitForServer(port, child) {
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null)
      throw new Error(`Server exited: ${child.exitCode}`);
    try {
      const response = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (response.ok) return;
    } catch {
      /* Server is still starting. */
    }
    await delay(50);
  }
  throw new Error('Timed out waiting for server');
}

test(
  'two browsers edit together, select C, and preserve text across navigation',
  { timeout: 240000 },
  async () => {
    const browserPath = [
      process.env.CODEFLUX_BROWSER_PATH,
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      '/usr/bin/chromium',
      '/usr/bin/google-chrome',
    ].find((path) => path && existsSync(path));
    assert.ok(
      browserPath,
      'Install Chrome/Edge or set CODEFLUX_BROWSER_PATH to a Chromium executable',
    );

    const serverPort = await freePort();
    const vite = await createViteServer({
      configFile: 'apps/web/vite.config.ts',
      root: 'apps/web',
      define: {
        'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(
          'https://codeflux-test.invalid',
        ),
        'import.meta.env.VITE_SUPABASE_ANON_KEY':
          JSON.stringify('test-public-key'),
      },
      server: {
        host: '127.0.0.1',
        port: await freePort(),
        proxy: {
          '/collaboration': {
            target: `ws://127.0.0.1:${serverPort}`,
            ws: true,
          },
          '/api': { target: `http://127.0.0.1:${serverPort}` },
        },
      },
      logLevel: 'silent',
    });
    let server;
    let browser;
    const storedDocuments = new Map();
    const storedSnapshots = new Map();
    let failDocumentSave = false;
    let lastExecution;
    let snapshotBarrier = null;
    let releasePendingSnapshot;
    const authServer = createHttpServer(async (req, res) => {
      if (req.url.startsWith('/submissions?') && req.method === 'POST') {
        let body = '';
        for await (const chunk of req) body += chunk;
        lastExecution = JSON.parse(body);
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ token: 'browser-test-token' }));
        return;
      }
      if (req.url.startsWith('/submissions/browser-test-token?')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            status: { id: 3, description: 'Accepted' },
            stdout: Buffer.from('browser run output').toString('base64'),
            stderr: null,
            compile_output: null,
            message: null,
            time: '0.01',
            memory: 100,
          }),
        );
        return;
      }
      if (req.url === '/auth/v1/user') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(mockUser));
        return;
      }
      if (req.url === '/rest/v1/rpc/codeflux_file_details') {
        let body = '';
        for await (const chunk of req) body += chunk;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        const args = JSON.parse(body);
        res.end(
          JSON.stringify([
            { id: args.p_file_id, workspace_id: args.p_workspace_id },
          ]),
        );
        return;
      }
      if (
        [
          'codeflux_create_file_snapshot',
          'codeflux_list_file_snapshots',
          'codeflux_get_file_snapshot',
        ].some((operation) => req.url.endsWith(operation))
      ) {
        if (req.headers.authorization !== 'Bearer storage-key') {
          res.writeHead(403);
          res.end('{}');
          return;
        }
        let body = '';
        for await (const chunk of req) body += chunk;
        const args = JSON.parse(body);
        res.setHeader('Content-Type', 'application/json');
        if (req.url.endsWith('codeflux_create_file_snapshot')) {
          if (args.p_kind === 'pre_restore' && snapshotBarrier) {
            const gate = snapshotBarrier;
            snapshotBarrier = null;
            gate.started();
            await gate.release;
          }
          const row = {
            id: randomUUID(),
            file_id: args.p_file_id,
            label: args.p_label,
            kind: args.p_kind,
            created_by: args.p_created_by,
            created_at: new Date().toISOString(),
            state_base64: args.p_state_base64,
          };
          storedSnapshots.set(row.id, row);
          const { state_base64: _state, ...metadata } = row;
          void _state;
          res.end(JSON.stringify([metadata]));
          return;
        }
        if (req.url.endsWith('codeflux_list_file_snapshots')) {
          res.end(
            JSON.stringify(
              [...storedSnapshots.values()]
                .filter((row) => row.file_id === args.p_file_id)
                .filter(
                  (row) =>
                    !args.p_before_created_at ||
                    row.created_at < args.p_before_created_at ||
                    (row.created_at === args.p_before_created_at &&
                      row.id < args.p_before_id),
                )
                .sort(
                  (a, b) =>
                    b.created_at.localeCompare(a.created_at) ||
                    b.id.localeCompare(a.id),
                )
                .slice(0, 50)
                .map(({ state_base64: _state, ...metadata }) => {
                  void _state;
                  return metadata;
                }),
            ),
          );
          return;
        }
        const row = storedSnapshots.get(args.p_snapshot_id);
        res.end(JSON.stringify(row?.file_id === args.p_file_id ? [row] : []));
        return;
      }
      if (
        req.url === '/rest/v1/rpc/codeflux_load_file_document' ||
        req.url === '/rest/v1/rpc/codeflux_save_file_document'
      ) {
        if (req.headers.authorization !== 'Bearer storage-key') {
          res.writeHead(403);
          res.end('{}');
          return;
        }
        let body = '';
        for await (const chunk of req) body += chunk;
        const args = JSON.parse(body);
        const prior = storedDocuments.get(args.p_file_id);
        res.setHeader('Content-Type', 'application/json');
        if (req.url.endsWith('load_file_document')) {
          res.end(JSON.stringify(prior ? [prior] : []));
          return;
        }
        if (failDocumentSave) {
          res.writeHead(503);
          res.end('{}');
          return;
        }
        if ((prior?.version ?? 0) !== args.p_expected_version) {
          res.writeHead(409);
          res.end('{}');
          return;
        }
        const entry = {
          state_base64: args.p_state_base64,
          version: args.p_expected_version + 1,
        };
        storedDocuments.set(args.p_file_id, entry);
        res.end(JSON.stringify([{ version: entry.version }]));
        return;
      }
      res.writeHead(404);
      res.end();
    });
    await new Promise((resolve) => authServer.listen(0, '127.0.0.1', resolve));
    try {
      await vite.listen();
      const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
      server = spawn(process.execPath, ['apps/server/dist/index.js'], {
        env: {
          ...process.env,
          PORT: String(serverPort),
          NODE_ENV: 'development',
          CORS_ORIGIN: origin,
          SUPABASE_URL: `http://127.0.0.1:${authServer.address().port}`,
          VITE_API_URL: '',
          SUPABASE_ANON_KEY: 'test-public-key',
          SUPABASE_SECRET_KEY: '',
          SUPABASE_SERVICE_ROLE_KEY: 'storage-key',
          JUDGE0_URL: `http://127.0.0.1:${authServer.address().port}`,
        },
        stdio: 'ignore',
      });
      await waitForServer(serverPort, server);
      browser = await chromium.launch({
        executablePath: browserPath,
        headless: true,
      });
      const contexts = await Promise.all([
        browser.newContext(),
        browser.newContext(),
      ]);
      contexts.forEach((context) => context.setDefaultNavigationTimeout(90000));
      const counters = { signIn: 0, refresh: 0 };
      const workspaceState = {
        workspace: null,
        members: [
          {
            user_id: mockUser.id,
            email: mockUser.email,
            role: 'owner',
            joined_at: '2026-12-27T00:00:00Z',
          },
        ],
      };
      await Promise.all(
        contexts.map(async (context, index) => {
          await mockAuthentication(context, counters);
          await mockWorkspaceApi(
            context,
            workspaceState,
            index === 0 ? 'owner' : 'member',
          );
        }),
      );
      const pages = await Promise.all(
        contexts.map((context) => context.newPage()),
      );
      pages.forEach((page) =>
        page.on('dialog', (dialog) => void dialog.accept()),
      );
      const errors = [];
      const collaborationSockets = pages.map(() => []);
      pages.forEach((page) =>
        page.on('pageerror', (error) => errors.push(error.message)),
      );

      for (const [index, page] of pages.entries()) {
        const sockets = [];
        page.on('websocket', (socket) => {
          sockets.push(socket.url());
          if (socket.url().includes('/collaboration/'))
            collaborationSockets[index].push(socket);
        });
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        if (index === 0) {
          await page
            .getByRole('button', { name: /Start a workspace/ })
            .waitFor();
          await page.waitForTimeout(1500);
          const resources = await page.evaluate(() =>
            performance.getEntriesByType('resource').map((entry) => entry.name),
          );
          const initialLoad = {
            resourceCount: resources.length,
            editorRequested: resources.some((name) =>
              name.includes('CodeEditor.tsx'),
            ),
            authLibraryRequested: resources.some((name) =>
              name.includes('@supabase_supabase-js'),
            ),
            collaborationSockets: sockets.filter((url) =>
              url.includes('/collaboration/'),
            ).length,
          };
          console.log(`WELCOME_LOAD ${JSON.stringify(initialLoad)}`);
          assert.equal(
            initialLoad.editorRequested,
            false,
            'welcome page must not load Monaco',
          );
          assert.equal(
            initialLoad.authLibraryRequested,
            false,
            'welcome page must defer the authentication library',
          );
          assert.equal(
            initialLoad.collaborationSockets,
            0,
            'welcome page must not connect to a workspace',
          );
        }
        await page.getByRole('button', { name: /Start a workspace/ }).click();
        await page.getByText('Sign in to open your workspaces.').waitFor();
        await page
          .locator('.auth-card')
          .getByLabel('Email')
          .fill('dev@example.test');
        if (index === 0) {
          await page
            .locator('.auth-card')
            .getByLabel('Password')
            .fill('wrong-password');
          await page
            .locator('.auth-card')
            .getByRole('button', { name: 'Sign in', exact: true })
            .click();
          await page
            .getByRole('alert')
            .getByText(/Invalid login credentials/)
            .waitFor();
          assert.equal(await page.locator('.workspace-card').count(), 0);
        }
        await page
          .locator('.auth-card')
          .getByLabel('Password')
          .fill('test-password');
        await page
          .locator('.auth-card')
          .getByRole('button', { name: 'Sign in', exact: true })
          .click();
        if (index === 0) {
          await page.getByRole('button', { name: '+ New workspace' }).click();
          await page.getByLabel('Workspace name').fill('Team Alpha');
          await page
            .getByRole('button', { name: 'Create workspace', exact: true })
            .click();
          await page
            .getByLabel('Add an existing registered user')
            .fill('member@example.test');
          await page
            .getByRole('button', { name: 'Add member', exact: true })
            .click();
          await page
            .getByText('Member added. No invitation email was sent.')
            .waitFor();
          await page.getByText('member@example.test').waitFor();
        } else {
          await page.getByRole('button', { name: /View members/ }).click();
          await page.getByText('You are a member.').waitFor();
          assert.equal(
            await page
              .getByRole('button', { name: 'Add member', exact: true })
              .count(),
            0,
          );
        }
        const editorStart = Date.now();
        await page.getByRole('button', { name: /Open editor/ }).click();
        await page
          .getByText('Saved', { exact: true })
          .waitFor({ timeout: 45000 });
        try {
          await page
            .getByRole('textbox', { name: 'Source code editor' })
            .waitFor({ timeout: 30000, state: 'attached' });
        } catch (error) {
          const editor = page.locator('.editor-content');
          const markup = (await editor.count())
            ? (await editor.innerHTML()).slice(0, 1000)
            : 'not present';
          throw new Error(
            `Editor input missing. Browser errors: ${errors.join(' | ') || 'none'}. Editor: ${markup}`,
            { cause: error },
          );
        }
        if (index === 0)
          console.log(`EDITOR_LOAD ${Date.now() - editorStart}ms`);
      }
      for (const page of pages) {
        await page.waitForFunction(
          () =>
            document.querySelectorAll('[aria-label="People in this file"] li')
              .length === 2,
          null,
          { timeout: 15000 },
        );
        assert.equal(
          await page.locator('[aria-label="People in this file"] li').count(),
          2,
        );
        assert.equal(
          await page
            .locator('[aria-label="People in this file"] li')
            .filter({ hasText: '(you)' })
            .count(),
          1,
        );
      }
      const hints = [
        ['typescript', '// Write your TypeScript code here'],
        ['javascript', '// Write your JavaScript code here'],
        ['python', '# Write your Python code here'],
        ['java', '// Write your Java code here'],
        ['c', '// Write your C code here'],
        ['cpp', '// Write your C++ code here'],
      ];
      assert.equal(
        await pages[0]
          .getByRole('button', { name: 'Add starter code' })
          .count(),
        0,
      );
      for (const [language, expected] of hints) {
        await pages[0].getByLabel('Language').selectOption(language);
        await pages[0]
          .locator('.editor-empty-hint')
          .getByText(expected, { exact: true })
          .waitFor();
      }
      console.log('EDITOR_HINTS verified');
      await pages[1]
        .locator('.editor-empty-hint')
        .getByText('// Write your TypeScript code here', { exact: true })
        .waitFor();
      assert.equal(
        storedDocuments.size,
        0,
        'visual hints must not be persisted',
      );
      await pages[0]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[0].keyboard.insertText('line one\nline two\nline three');
      await pages[1]
        .locator('.yRemoteSelectionHead')
        .first()
        .waitFor({ timeout: 15000 });
      assert.match(
        await pages[1]
          .locator('.yRemoteSelectionHead')
          .first()
          .evaluate((element) => getComputedStyle(element, '::after').content),
        /dev/,
        'remote cursor has a visible participant name',
      );
      await pages[0].keyboard.press('Shift+ArrowLeft');
      await pages[1]
        .locator('.yRemoteSelection')
        .first()
        .waitFor({ timeout: 15000 });
      const editorBox = await pages[0].locator('.editor-content').boundingBox();
      const runBox = await pages[0]
        .getByRole('button', { name: 'Run code' })
        .boundingBox();
      assert.ok(
        editorBox && runBox && runBox.x >= editorBox.x + editorBox.width - 1,
        'run controls should sit beside the editor on desktop',
      );
      assert.ok(
        runBox.y < editorBox.y + editorBox.height,
        'the run button should be visible alongside the editor',
      );
      const outputToggle = pages[0].getByRole('button', {
        name: /Run & output/,
      });
      await outputToggle.click();
      assert.equal(await outputToggle.getAttribute('aria-expanded'), 'false');
      await outputToggle.click();
      assert.equal(await outputToggle.getAttribute('aria-expanded'), 'true');
      await pages[0].setViewportSize({ width: 390, height: 844 });
      assert.equal(
        await pages[0].evaluate(
          () =>
            document.documentElement.scrollWidth <=
            document.documentElement.clientWidth,
        ),
        true,
        'the editor should fit a mobile viewport without horizontal page scrolling',
      );
      assert.equal(
        await pages[0].getByRole('button', { name: 'Run code' }).isVisible(),
        true,
      );
      await pages[0].setViewportSize({ width: 1280, height: 720 });
      await pages[0].getByLabel(/Standard input/).fill('sample input');
      await pages[0].getByRole('button', { name: 'Run code' }).click();
      await pages[0]
        .getByText('browser run output')
        .waitFor({ timeout: 15000 });
      assert.equal(await pages[1].getByText('browser run output').count(), 0);
      assert.equal(
        Buffer.from(lastExecution.source_code, 'base64').toString(),
        'line one\nline two\nline three',
      );
      assert.equal(
        Buffer.from(lastExecution.stdin, 'base64').toString(),
        'sample input',
      );
      assert.equal(lastExecution.language_id, 54);
      await pages[1].waitForFunction(
        () =>
          document
            .querySelector('.view-lines')
            ?.textContent?.replaceAll('\u00a0', ' ')
            .includes('line three'),
        null,
        { timeout: 15000 },
      );
      assert.equal(await pages[0].locator('.editor-empty-hint').count(), 0);
      assert.equal(await pages[1].locator('.editor-empty-hint').count(), 0);
      await pages[0]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[0].keyboard.press('Control+A');
      await pages[0].keyboard.press('Backspace');
      await pages[1]
        .locator('.editor-empty-hint')
        .getByText('// Write your TypeScript code here', { exact: true })
        .waitFor({ timeout: 15000 });
      console.log('EDITOR_HINTS synchronized');
      await pages[0].getByLabel('Language').selectOption('c');
      await pages[0].locator('.monaco-container[data-mode-id="c"]').waitFor();
      assert.ok(await pages[0].locator('.line-numbers').count());
      await pages[0]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[0].keyboard.press('Control+End');
      await pages[0].keyboard.insertText(
        '// C — write your code below\nint main() { return 0; }',
      );
      try {
        await pages[1].waitForFunction(
          () =>
            document
              .querySelector('.view-lines')
              ?.textContent?.replaceAll('\u00a0', ' ')
              .includes('int main()'),
          null,
          { timeout: 10000 },
        );
      } catch (error) {
        const contents = await Promise.all(
          pages.map((page) => page.locator('.view-lines').textContent()),
        );
        throw new Error(
          `Changes not visible: ${JSON.stringify(contents)}; browser errors: ${errors.join(' | ') || 'none'}`,
          { cause: error },
        );
      }
      await pages[1]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[1].keyboard.press('Control+End');
      await pages[1].keyboard.insertText(' // teammate');
      await pages[0].waitForFunction(
        () =>
          document
            .querySelector('.view-lines')
            ?.textContent?.includes('teammate'),
        null,
        { timeout: 15000 },
      );
      await Promise.all(
        pages.map((page) =>
          page.getByText('Saved', { exact: true }).waitFor({ timeout: 20000 }),
        ),
      );
      failDocumentSave = true;
      await pages[0]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[0].keyboard.press('Control+End');
      await pages[0].keyboard.insertText('\n// retry save');
      await pages[0]
        .getByText('Save failed or unavailable - copy your code')
        .waitFor({ timeout: 20000 });
      failDocumentSave = false;
      await Promise.all(
        pages.map((page) =>
          page.getByText('Saved', { exact: true }).waitFor({ timeout: 20000 }),
        ),
      );
      // Choosing a local language must never edit either collaborator's text.
      await pages[0].getByLabel('Language').selectOption('python');
      await pages[0]
        .locator('.monaco-container[data-mode-id="python"]')
        .waitFor();
      await pages[1].getByLabel('Language').selectOption('javascript');
      await pages[0]
        .locator('.breadcrumbs')
        .getByRole('button', { name: 'Workspaces', exact: true })
        .click();
      await pages[0].getByRole('button', { name: /Open editor/ }).click();
      await pages[0].waitForFunction(
        () =>
          document
            .querySelector('.view-lines')
            ?.textContent?.includes('teammate'),
        null,
        { timeout: 15000 },
      );
      for (const page of pages) {
        const content = (await page.locator('.view-lines').textContent())
          ?.replaceAll('\u00a0', ' ')
          .trim();
        assert.equal(
          (content.match(/int\s+main\(\)/g) ?? []).length,
          1,
          'editing or remounting must not duplicate text',
        );
        assert.ok(
          content.includes('// C — write your code below'),
          'changing language must not rewrite shared text',
        );
        assert.ok(
          content.includes('int main() { return 0; } // teammate'),
          'both pages must converge to the same final text',
        );
      }
      await pages[0]
        .getByText('Saved', { exact: true })
        .waitFor({ timeout: 25000 });
      await pages[0]
        .getByRole('button', { name: 'Snapshots', exact: true })
        .click();
      await pages[0]
        .getByText('No snapshots yet for this file.')
        .waitFor({ timeout: 25000 });
      await pages[0].getByLabel('Snapshot name').fill('Baseline');
      await pages[0].getByRole('button', { name: 'Save snapshot' }).click();
      await pages[0].getByText('Snapshot created.').waitFor({ timeout: 25000 });
      await pages[0]
        .getByRole('button', { name: 'Preview', exact: true })
        .click();
      await pages[0]
        .getByRole('heading', { name: 'Preview: Baseline' })
        .waitFor();
      assert.ok(
        (
          await pages[0].locator('.snapshot-preview pre').textContent()
        ).includes('teammate'),
      );
      await pages[0]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[0].keyboard.press('Control+End');
      await pages[0].keyboard.insertText('\n// snapshot_edit_marker');
      await pages[1].waitForFunction(
        () =>
          document
            .querySelector('.view-lines')
            ?.textContent?.includes('snapshot_edit_marker'),
        null,
        { timeout: 15000 },
      );
      await pages[0]
        .getByText('Saved', { exact: true })
        .waitFor({ timeout: 25000 });
      let signalSafety;
      const safetyStarted = new Promise((resolve) => {
        signalSafety = resolve;
      });
      const safetyRelease = new Promise((resolve) => {
        releasePendingSnapshot = resolve;
      });
      snapshotBarrier = { started: signalSafety, release: safetyRelease };
      const restoreDialog = pages[0].waitForEvent('dialog');
      await pages[0]
        .getByRole('button', { name: 'Restore this snapshot' })
        .click();
      assert.match(
        (await restoreDialog).message(),
        /concurrent or offline edits/i,
      );
      await Promise.race([
        safetyStarted,
        delay(20000).then(() => {
          throw new Error('Safety snapshot was not requested');
        }),
      ]);
      assert.equal(
        await pages[0]
          .getByRole('button', { name: 'Hide snapshots' })
          .isDisabled(),
        true,
      );
      assert.equal(
        await pages[0].getByRole('button', { name: '+ New file' }).isDisabled(),
        true,
      );
      await pages[0]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[0].keyboard.insertText('should_not_be_written');
      assert.ok(
        !(await pages[0].locator('.view-lines').textContent()).includes(
          'should_not_be_written',
        ),
        'editor must be read-only during restore',
      );
      releasePendingSnapshot();
      releasePendingSnapshot = undefined;
      await pages[0]
        .getByText(/Snapshot restored\. A safety snapshot was created/)
        .waitFor({ timeout: 25000 });
      await pages[1].waitForFunction(
        () =>
          !(document.querySelector('.view-lines')?.textContent ?? '').includes(
            'snapshot_edit_marker',
          ),
        null,
        { timeout: 20000 },
      );
      await pages[0].getByText('Before restore', { exact: true }).waitFor();
      await pages[0].getByRole('button', { name: 'Hide snapshots' }).click();
      await pages[0].getByRole('button', { name: '+ New file' }).click();
      await pages[0].getByLabel('New file name').fill('main.py');
      await pages[0]
        .getByRole('button', { name: 'Create', exact: true })
        .click();
      await pages[0].locator('.active-tab').getByText('main.py').waitFor();
      for (const page of pages) {
        await page.waitForFunction(
          () =>
            document.querySelectorAll('[aria-label="People in this file"] li')
              .length === 1,
          null,
          { timeout: 15000 },
        );
      }
      await pages[0]
        .locator('.editor-empty-hint')
        .getByText('# Write your Python code here', { exact: true })
        .waitFor({ timeout: 30000 });
      assert.equal(
        await pages[0].getByLabel('Language').inputValue(),
        'python',
      );
      await pages[0]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[0].keyboard.insertText('print("isolated Python file")');
      await pages[0]
        .getByText('Saved', { exact: true })
        .waitFor({ timeout: 30000 });
      await pages[1]
        .getByRole('navigation', { name: 'Workspace files' })
        .getByRole('button', { name: 'main.py' })
        .click({ timeout: 25000 });
      await pages[1].waitForFunction(
        () =>
          document
            .querySelector('.view-lines')
            ?.textContent?.includes('isolated'),
        null,
        { timeout: 20000 },
      );
      for (const page of pages) {
        await page.waitForFunction(
          () =>
            document.querySelectorAll('[aria-label="People in this file"] li')
              .length === 2,
          null,
          { timeout: 15000 },
        );
      }
      assert.ok(
        !(await pages[1].locator('.view-lines').textContent()).includes(
          'teammate',
        ),
        'new file must not contain the scratch file',
      );
      await pages[0]
        .getByRole('button', { name: 'Rename', exact: true })
        .click();
      await pages[0].getByLabel('Rename file').fill('run.py');
      await pages[0]
        .getByRole('button', { name: 'Rename', exact: true })
        .last()
        .click();
      await pages[1]
        .getByRole('navigation', { name: 'Workspace files' })
        .getByRole('button', { name: 'run.py' })
        .waitFor({ timeout: 25000 });
      for (const page of pages) {
        await page
          .getByText('Saved', { exact: true })
          .waitFor({ timeout: 25000 });
        await page
          .getByRole('navigation', { name: 'Workspace files' })
          .getByRole('button', { name: 'scratch.txt' })
          .click();
        await page.waitForFunction(
          () =>
            document
              .querySelector('.view-lines')
              ?.textContent?.includes('teammate'),
          null,
          { timeout: 25000 },
        );
        assert.ok(
          !(await page.locator('.view-lines').textContent()).includes(
            'isolated',
          ),
          'scratch file must not contain Python file text',
        );
      }
      await pages[1]
        .getByText('Saved', { exact: true })
        .waitFor({ timeout: 25000 });
      await pages[1]
        .getByRole('navigation', { name: 'Workspace files' })
        .getByRole('button', { name: 'run.py' })
        .click();
      await pages[1]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[1].keyboard.press('Control+End');
      await pages[1].keyboard.insertText('\n# updated while teammate is away');
      await pages[1]
        .getByText('Saved', { exact: true })
        .waitFor({ timeout: 25000 });
      await pages[0]
        .getByText('Saved', { exact: true })
        .waitFor({ timeout: 25000 });
      const socketsBeforeReturn = collaborationSockets[0].length;
      const cachedSwitchStart = Date.now();
      await pages[0]
        .getByRole('navigation', { name: 'Workspace files' })
        .getByRole('button', { name: 'run.py' })
        .click();
      await pages[0].waitForFunction(
        () =>
          document
            .querySelector('.view-lines')
            ?.textContent?.includes('updated'),
        null,
        { timeout: 25000 },
      );
      console.log(`CACHED_FILE_SWITCH ${Date.now() - cachedSwitchStart}ms`);
      for (const page of pages) {
        await page.waitForFunction(
          () =>
            document.querySelectorAll('[aria-label="People in this file"] li')
              .length === 2,
          null,
          { timeout: 15000 },
        );
      }
      assert.equal(
        collaborationSockets[0].length,
        socketsBeforeReturn,
        'returning to a cached file reuses its live connection',
      );
      await pages[0]
        .getByText('Saved', { exact: true })
        .waitFor({ timeout: 25000 });
      failDocumentSave = true;
      await pages[0]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[0].keyboard.press('Control+End');
      await pages[0].keyboard.insertText('\n# unsaved cache check');
      await pages[0]
        .getByText('Save failed or unavailable - copy your code')
        .waitFor({ timeout: 25000 });
      const pendingWarning = pages[0].waitForEvent('dialog');
      await pages[0]
        .getByRole('navigation', { name: 'Workspace files' })
        .getByRole('button', { name: 'scratch.txt' })
        .click();
      assert.match((await pendingWarning).message(), /unsaved changes/i);
      failDocumentSave = false;
      await pages[1]
        .getByText('Saved', { exact: true })
        .waitFor({ timeout: 25000 });
      await pages[0]
        .getByText('Saved', { exact: true })
        .waitFor({ timeout: 25000 });
      const beforeUnsavedReturn = collaborationSockets[0].length;
      await pages[0]
        .getByRole('navigation', { name: 'Workspace files' })
        .getByRole('button', { name: 'run.py' })
        .click();
      await pages[0].waitForFunction(
        () =>
          document
            .querySelector('.view-lines')
            ?.textContent?.includes('unsaved'),
        null,
        { timeout: 25000 },
      );
      assert.ok(
        collaborationSockets[0].length > beforeUnsavedReturn,
        'a file with unconfirmed changes must reconnect instead of using the cache',
      );
      await pages[0]
        .getByText('Saved', { exact: true })
        .waitFor({ timeout: 25000 });
      await pages[0]
        .getByRole('navigation', { name: 'Workspace files' })
        .getByRole('button', { name: 'scratch.txt' })
        .click();
      assert.equal(
        counters.signIn,
        3,
        'each browser signs in independently and one invalid attempt is rejected',
      );
      // Reload restores the authenticated session without sending the password again.
      await pages[1].reload({ waitUntil: 'domcontentloaded' });
      await pages[1].getByRole('button', { name: /Start a workspace/ }).click();
      await pages[1].getByRole('button', { name: /Open editor/ }).waitFor();
      assert.equal(
        counters.signIn,
        3,
        'session restoration must not sign in with a password',
      );
      // An expired stored session is refreshed once, including under StrictMode.
      const expiredContext = await browser.newContext();
      await mockAuthentication(expiredContext, counters);
      const expired = {
        ...mockSession(),
        expires_at: Math.floor(Date.now() / 1000) - 60,
      };
      await expiredContext.addInitScript((stored) => {
        localStorage.setItem(
          'sb-codeflux-test-auth-token',
          JSON.stringify(stored),
        );
      }, expired);
      const expiredPage = await expiredContext.newPage();
      await expiredPage.goto(origin, { waitUntil: 'domcontentloaded' });
      await expiredPage
        .getByRole('button', { name: 'dev@example.test' })
        .waitFor({ timeout: 15000 });
      assert.equal(counters.refresh, 1, 'expired session must refresh once');
      await expiredContext.close();

      // The official client also refreshes an active session before it expires.
      const activeContext = await browser.newContext();
      await mockAuthentication(activeContext, counters, { shortSession: true });
      await mockWorkspaceApi(activeContext, workspaceState);
      const activePage = await activeContext.newPage();
      await activePage.clock.install({ time: new Date() });
      await activePage.goto(origin, { waitUntil: 'domcontentloaded' });
      await activePage
        .getByRole('button', { name: /Start a workspace/ })
        .click();
      await activePage
        .locator('.auth-card')
        .getByLabel('Email')
        .fill('dev@example.test');
      await activePage
        .locator('.auth-card')
        .getByLabel('Password')
        .fill('test-password');
      await activePage
        .locator('.auth-card')
        .getByRole('button', { name: 'Sign in', exact: true })
        .click();
      await activePage.getByRole('button', { name: /Open editor/ }).waitFor();
      const previousRefreshes = counters.refresh;
      await activePage.clock.fastForward(31000);
      for (
        let attempt = 0;
        attempt < 100 && counters.refresh === previousRefreshes;
        attempt++
      )
        await delay(50);
      assert.equal(
        counters.refresh,
        previousRefreshes + 1,
        'active session should refresh before expiration',
      );
      await activeContext.close();

      // Sessions saved by the earlier draft migrate without asking users to sign in again.
      const legacyContext = await browser.newContext();
      await mockAuthentication(legacyContext, counters);
      const legacyToken = mockSession();
      await legacyContext.addInitScript((stored) => {
        localStorage.setItem(
          'codeflux.auth.session',
          JSON.stringify({
            accessToken: stored.access_token,
            refreshToken: stored.refresh_token,
            expiresAt: stored.expires_at * 1000,
            user: stored.user,
          }),
        );
      }, legacyToken);
      const legacyPage = await legacyContext.newPage();
      await legacyPage.goto(origin, { waitUntil: 'domcontentloaded' });
      await legacyPage
        .getByRole('button', { name: 'dev@example.test' })
        .waitFor({ timeout: 15000 });
      assert.equal(
        await legacyPage.evaluate(() =>
          localStorage.getItem('codeflux.auth.session'),
        ),
        null,
        'migrated legacy tokens should be removed',
      );
      await legacyContext.close();
      // Sign out and verify that the dashboard and room are no longer shown.
      const activeSockets = collaborationSockets[0].filter(
        (socket) => !socket.isClosed(),
      );
      assert.ok(
        activeSockets.length > 0,
        'signed-in editor should have a collaboration connection',
      );
      await pages[0].getByRole('button', { name: 'dev@example.test' }).click();
      await pages[0]
        .getByRole('button', { name: 'Sign out', exact: true })
        .click();
      await Promise.all(
        activeSockets.map((socket) =>
          socket.isClosed()
            ? undefined
            : socket.waitForEvent('close', { timeout: 10000 }),
        ),
      );
      await pages[0]
        .locator('.topbar')
        .getByRole('button', { name: 'Workspaces' })
        .click();
      await pages[0].locator('.auth-card').getByLabel('Email').waitFor();
      assert.equal(await pages[0].locator('.workspace-card').count(), 0);
      await pages[0].getByRole('tab', { name: 'Create account' }).click();
      await pages[0]
        .locator('.auth-card')
        .getByLabel('Email')
        .fill('new@example.test');
      await pages[0]
        .locator('.auth-card')
        .getByLabel('Password')
        .fill('test-password');
      await pages[0]
        .locator('.auth-card')
        .getByRole('button', { name: 'Create account', exact: true })
        .click();
      await pages[0]
        .getByRole('status')
        .getByText(/check your email/i)
        .waitFor();
      assert.equal(await pages[0].locator('.workspace-card').count(), 0);
      // Simulate Supabase's email confirmation redirect without a real account.
      const confirmation = mockSession();
      const hash = new URLSearchParams({
        access_token: confirmation.access_token,
        refresh_token: confirmation.refresh_token,
        expires_in: String(confirmation.expires_in),
        expires_at: String(confirmation.expires_at),
        token_type: confirmation.token_type,
        type: 'signup',
      });
      await pages[0].goto(`${origin}/#${hash}`, {
        waitUntil: 'domcontentloaded',
      });
      // A real confirmation returns from Supabase as a full navigation; merely
      // changing the current page's hash would not reload the auth client.
      await pages[0].reload({ waitUntil: 'domcontentloaded' });
      try {
        await pages[0]
          .getByRole('button', { name: 'dev@example.test' })
          .waitFor({ timeout: 10000 });
      } catch (error) {
        throw new Error(
          `Confirmation redirect did not sign in; errors: ${errors.join(' | ') || 'none'}; page: ${(await pages[0].locator('body').innerText()).slice(0, 800)}; hash present: ${Boolean(new URL(pages[0].url()).hash)}`,
          { cause: error },
        );
      }
      assert.equal(
        new URL(pages[0].url()).hash,
        '',
        'confirmation tokens should be removed from the URL',
      );
      assert.deepEqual(errors, []);
    } finally {
      releasePendingSnapshot?.();
      if (browser) await browser.close();
      if (server) server.kill();
      await vite.close();
      await new Promise((resolve) => authServer.close(resolve));
    }
  },
);
