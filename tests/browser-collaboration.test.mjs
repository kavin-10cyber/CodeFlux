import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { createServer as createViteServer } from 'vite';
import { chromium } from 'playwright-core';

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
  { timeout: 120000 },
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
      server: {
        host: '127.0.0.1',
        port: await freePort(),
        proxy: {
          '/collaboration': {
            target: `ws://127.0.0.1:${serverPort}`,
            ws: true,
          },
        },
      },
      logLevel: 'silent',
    });
    let server;
    let browser;
    try {
      await vite.listen();
      const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
      server = spawn(
        process.execPath,
        ['apps/server/dist/index.js', '--dev-collab'],
        {
          env: {
            ...process.env,
            PORT: String(serverPort),
            NODE_ENV: 'development',
            DEV_COLLAB_ORIGIN: origin,
          },
          stdio: 'ignore',
        },
      );
      await waitForServer(serverPort, server);
      browser = await chromium.launch({
        executablePath: browserPath,
        headless: true,
      });
      const contexts = await Promise.all([
        browser.newContext(),
        browser.newContext(),
      ]);
      const pages = await Promise.all(
        contexts.map((context) => context.newPage()),
      );
      const errors = [];
      pages.forEach((page) =>
        page.on('pageerror', (error) => errors.push(error.message)),
      );

      for (const [index, page] of pages.entries()) {
        const sockets = [];
        page.on('websocket', (socket) => sockets.push(socket.url()));
        await page.goto(origin, { waitUntil: 'domcontentloaded' });
        if (index === 0) {
          await page
            .getByRole('button', { name: /Explore workspace/ })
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
            initialLoad.collaborationSockets,
            0,
            'welcome page must not connect to a workspace',
          );
        }
        await page.getByRole('button', { name: /Explore workspace/ }).click();
        await page
          .getByRole('button', { name: 'Open sample workspace' })
          .click();
        await page
          .getByText('Synced to local server', { exact: true })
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
      }
      await pages[0].getByLabel('Language').selectOption('c');
      await pages[0].locator('.monaco-container[data-mode-id="c"]').waitFor();
      await pages[0].waitForFunction(
        () =>
          document
            .querySelector('.view-lines')
            ?.textContent?.replaceAll('\u00a0', ' ')
            .includes('// C — write your code below'),
        null,
        { timeout: 10000 },
      );
      assert.ok(await pages[0].locator('.line-numbers').count());
      await pages[0]
        .getByRole('textbox', { name: 'Source code editor' })
        .focus();
      await pages[0].keyboard.press('Control+End');
      await pages[0].keyboard.insertText('int main() { return 0; }');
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
      await pages[0]
        .getByRole('button', { name: 'Workspaces', exact: true })
        .click();
      await pages[0]
        .getByRole('button', { name: 'Open sample workspace' })
        .click();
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
          'starter comment line should be present for C',
        );
        assert.ok(
          content.includes('int main() { return 0; } // teammate'),
          'both pages must converge to the same final text',
        );
      }
      assert.deepEqual(errors, []);
    } finally {
      if (browser) await browser.close();
      if (server) server.kill();
      await vite.close();
    }
  },
);
