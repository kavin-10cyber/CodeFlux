import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';

const workspace = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const otherWorkspace = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const firstFile = '11111111-1111-4111-8111-111111111111';
const secondFile = '22222222-2222-4222-8222-222222222222';
const otherFile = '33333333-3333-4333-8333-333333333333';
const origin = 'http://localhost:5173';
async function waitFor(check) {
  for (let i = 0; i < 150; i++) {
    if (check()) return;
    await delay(50);
  }
  throw new Error('Timed out');
}
class BrowserSocket extends WebSocket {
  constructor(url, protocols) {
    super(url, protocols, { headers: { Origin: origin } });
  }
}
async function rejected(url, headers = { Origin: origin }) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url, { headers });
    ws.on('unexpected-response', (_req, res) => {
      res.resume();
      resolve(res.statusCode);
    });
    ws.on('open', () => {
      ws.terminate();
      reject(new Error('Unexpectedly accepted'));
    });
    ws.on('error', reject);
  });
}

test(
  'file sockets require authorization and isolate files and workspaces',
  { timeout: 60000 },
  async () => {
    let allowed = true;
    let authChecks = 0;
    let parallelProbe = null;
    const saved = new Map();
    const mock = createServer(async (req, res) => {
      const token = (req.headers.authorization ?? '').replace('Bearer ', '');
      const send = (status, value) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(value));
      };
      if (req.url === '/auth/v1/user') {
        authChecks++;
        if (parallelProbe && token === 'owner') {
          await parallelProbe.ready;
          parallelProbe.authSawMembership = parallelProbe.sawMembership;
        }
        return ['owner', 'member', 'outsider'].includes(token)
          ? send(200, { id: token })
          : send(401, {});
      }
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const args = JSON.parse(raw || '{}');
      if (req.url === '/rest/v1/rpc/codeflux_load_file_document') {
        if (token !== 'storage-key') return send(403, {});
        const entry = saved.get(args.p_file_id);
        return send(200, entry ? [entry] : []);
      }
      if (req.url === '/rest/v1/rpc/codeflux_save_file_document') {
        if (token !== 'storage-key') return send(403, {});
        const prior = saved.get(args.p_file_id);
        if ((prior?.version ?? 0) !== args.p_expected_version)
          return send(409, {});
        const entry = {
          state_base64: args.p_state_base64,
          version: args.p_expected_version + 1,
        };
        saved.set(args.p_file_id, entry);
        return send(200, [{ version: entry.version }]);
      }
      if (req.url === '/rest/v1/rpc/codeflux_file_details') {
        if (parallelProbe && token === 'owner') {
          parallelProbe.sawMembership = true;
          parallelProbe.release();
        }
        const valid =
          (args.p_workspace_id === workspace &&
            [firstFile, secondFile].includes(args.p_file_id)) ||
          (args.p_workspace_id === otherWorkspace &&
            args.p_file_id === otherFile);
        const member =
          token === 'owner' ||
          (token === 'member' && args.p_workspace_id === workspace);
        return send(
          200,
          allowed && valid && member
            ? [{ id: args.p_file_id, workspace_id: args.p_workspace_id }]
            : [],
        );
      }
      return send(404, {});
    });
    await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
    const free = createServer();
    await new Promise((resolve) => free.listen(0, '127.0.0.1', resolve));
    const port = free.address().port;
    await new Promise((resolve) => free.close(resolve));
    const server = spawn(process.execPath, ['apps/server/dist/index.js'], {
      env: {
        ...process.env,
        PORT: String(port),
        CORS_ORIGIN: origin,
        SUPABASE_URL: `http://127.0.0.1:${mock.address().port}`,
        SUPABASE_ANON_KEY: 'test-key',
        SUPABASE_SECRET_KEY: '',
        SUPABASE_SERVICE_ROLE_KEY: 'storage-key',
      },
      stdio: 'ignore',
    });
    const docs = [];
    const providers = [];
    const base = `http://127.0.0.1:${port}`;
    const wsbase = `ws://127.0.0.1:${port}/collaboration`;
    async function ticket(w, f, token) {
      const r = await fetch(
        `${base}/api/collaboration/${w}/files/${f}/ticket`,
        { method: 'POST', headers: { Authorization: `Bearer ${token}` } },
      );
      return { status: r.status, body: await r.json() };
    }
    try {
      for (let i = 0; i < 100; i++) {
        try {
          if ((await fetch(`${base}/api/health`)).ok) break;
        } catch {
          /* starting */
        }
        await delay(50);
      }
      assert.equal(
        (await ticket(workspace, firstFile, 'outsider')).status,
        403,
      );
      assert.equal((await ticket(workspace, firstFile, 'invalid')).status, 401);
      let releaseProbe;
      const ready = new Promise((resolve) => {
        releaseProbe = resolve;
      });
      parallelProbe = { ready, release: releaseProbe, sawMembership: false };
      const releaseTimeout = setTimeout(() => releaseProbe(), 3000);
      const parallelTicket = await ticket(workspace, firstFile, 'owner');
      clearTimeout(releaseTimeout);
      assert.equal(parallelTicket.status, 200);
      assert.equal(
        parallelProbe.authSawMembership,
        true,
        'identity and membership checks start in parallel',
      );
      parallelProbe = null;
      assert.equal(
        (await ticket(workspace, otherFile, 'owner')).status,
        403,
        'a file from another workspace is denied',
      );
      assert.equal(await rejected(`${wsbase}/${workspace}/${firstFile}`), 401);
      assert.equal(await rejected(`${wsbase}/sample`), 403);
      const wrongOrigin = await ticket(workspace, firstFile, 'owner');
      assert.equal(
        await rejected(
          `${wsbase}/${workspace}/${firstFile}?ticket=${wrongOrigin.body.ticket}`,
          { Origin: 'https://other.example' },
        ),
        403,
      );
      const wrongFile = await ticket(workspace, firstFile, 'owner');
      assert.equal(
        await rejected(
          `${wsbase}/${workspace}/${secondFile}?ticket=${wrongFile.body.ticket}`,
        ),
        401,
      );
      const before = authChecks;
      const revoked = await ticket(workspace, firstFile, 'member');
      assert.equal(authChecks - before, 1);
      allowed = false;
      assert.equal(
        await rejected(
          `${wsbase}/${workspace}/${firstFile}?ticket=${revoked.body.ticket}`,
        ),
        403,
      );
      assert.equal(authChecks - before, 2);
      allowed = true;
      const first = await ticket(workspace, firstFile, 'owner');
      for (const [w, f, issued] of [
        [workspace, firstFile, first],
        [workspace, firstFile, await ticket(workspace, firstFile, 'member')],
        [workspace, secondFile, await ticket(workspace, secondFile, 'owner')],
        [
          otherWorkspace,
          otherFile,
          await ticket(otherWorkspace, otherFile, 'owner'),
        ],
      ]) {
        const doc = new Y.Doc();
        docs.push(doc);
        providers.push(
          new WebsocketProvider(`${wsbase}/${w}`, f, doc, {
            params: { ticket: issued.body.ticket },
            WebSocketPolyfill: BrowserSocket,
            disableBc: true,
            shouldReconnect: () => false,
          }),
        );
      }
      await waitFor(() => providers.every((p) => p.synced));
      assert.equal(
        await rejected(
          `${wsbase}/${workspace}/${firstFile}?ticket=${first.body.ticket}`,
        ),
        401,
      );
      docs[0].getText('content').insert(0, 'shared text');
      await waitFor(
        () => docs[1].getText('content').toString() === 'shared text',
      );
      await delay(300);
      assert.equal(
        docs[2].getText('content').toString(),
        '',
        'other file in same workspace remains empty',
      );
      assert.equal(
        docs[3].getText('content').toString(),
        '',
        'other workspace remains empty',
      );
      const retry = await ticket(workspace, firstFile, 'member');
      providers[1].disconnect();
      docs[1].getText('content').insert(0, 'offline ');
      providers[1].params = { ticket: retry.body.ticket };
      providers[1].connect();
      await waitFor(
        () =>
          providers[1].synced &&
          docs[0].getText('content').toString() === 'offline shared text',
      );
    } finally {
      providers.forEach((p) => p.destroy());
      docs.forEach((d) => d.destroy());
      server.kill();
      await new Promise((resolve) => mock.close(resolve));
    }
  },
);
