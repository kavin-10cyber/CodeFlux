import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import WebSocket from 'ws';

const workspace = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const file = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const secondFile = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const origin = 'http://localhost:5173';
class BrowserSocket extends WebSocket {
  constructor(url, protocols) {
    super(url, protocols, { headers: { Origin: origin } });
  }
}
async function until(predicate, label) {
  for (let i = 0; i < 160; i++) {
    if (await predicate()) return;
    await delay(50);
  }
  throw new Error(`Timed out: ${label}`);
}
async function port() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const value = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return value;
}

test(
  'saves, reports failures, retries and restores after server restart',
  { timeout: 40000 },
  async () => {
    const stored = new Map();
    let failSave = false;
    let failLoad = false;
    const mock = createServer(async (req, res) => {
      const token = (req.headers.authorization ?? '').replace('Bearer ', '');
      const send = (status, value) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(value));
      };
      if (req.url === '/auth/v1/user')
        return token === 'member' ? send(200, { id: 'member' }) : send(401, {});
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const args = JSON.parse(raw || '{}');
      if (req.url.endsWith('codeflux_file_details'))
        return send(
          200,
          token === 'member'
            ? [{ id: args.p_file_id, workspace_id: args.p_workspace_id }]
            : [],
        );
      if (req.headers.apikey !== 'sb_secret_test' || req.headers.authorization)
        return send(403, {});
      if (req.url.endsWith('codeflux_load_file_document'))
        return failLoad
          ? send(503, {})
          : send(
              200,
              stored.has(args.p_file_id) ? [stored.get(args.p_file_id)] : [],
            );
      if (req.url.endsWith('codeflux_save_file_document')) {
        if (failSave) return send(503, {});
        const prior = stored.get(args.p_file_id);
        if ((prior?.version ?? 0) !== args.p_expected_version)
          return send(409, {});
        const entry = {
          state_base64: args.p_state_base64,
          version: args.p_expected_version + 1,
        };
        stored.set(args.p_file_id, entry);
        return send(200, [{ version: entry.version }]);
      }
      return send(404, {});
    });
    await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
    const httpPort = await port();
    const base = `http://127.0.0.1:${httpPort}`;
    const wsbase = `ws://127.0.0.1:${httpPort}/collaboration`;
    let server;
    const clients = [];
    const start = async () => {
      server = spawn(process.execPath, ['apps/server/dist/index.js'], {
        env: {
          ...process.env,
          PORT: String(httpPort),
          CORS_ORIGIN: origin,
          SUPABASE_URL: `http://127.0.0.1:${mock.address().port}`,
          SUPABASE_ANON_KEY: 'public-key',
          SUPABASE_SECRET_KEY: 'sb_secret_test',
        },
        stdio: 'ignore',
      });
      await until(async () => {
        try {
          return (await fetch(`${base}/api/health`)).ok;
        } catch {
          return false;
        }
      }, 'server start');
    };
    const postTicket = (fileId = file) =>
      fetch(`${base}/api/collaboration/${workspace}/files/${fileId}/ticket`, {
        method: 'POST',
        headers: { Authorization: 'Bearer member' },
      });
    const getStatus = async (fileId = file) => {
      const r = await fetch(
        `${base}/api/collaboration/${workspace}/files/${fileId}/status`,
        {
          headers: { Authorization: 'Bearer member' },
        },
      );
      return r.json();
    };
    const connect = async (fileId = file) => {
      const result = await (await postTicket(fileId)).json();
      const doc = new Y.Doc();
      const provider = new WebsocketProvider(
        `${wsbase}/${workspace}`,
        fileId,
        doc,
        {
          params: { ticket: result.ticket },
          WebSocketPolyfill: BrowserSocket,
          disableBc: true,
          shouldReconnect: () => false,
        },
      );
      clients.push({ doc, provider });
      await until(() => provider.synced, 'client sync');
      return { doc, provider };
    };
    try {
      await start();
      failLoad = true;
      assert.equal(
        (await postTicket()).status,
        503,
        'failed loads must not open an empty room',
      );
      failLoad = false;
      const first = await connect();
      failSave = true;
      first.doc.getText('content').insert(0, 'persist this code');
      await until(
        async () => (await getStatus()).state === 'error',
        'save failure reported',
      );
      assert.equal(stored.size, 0, 'failed write must not claim persistence');
      failSave = false;
      await until(
        async () => (await getStatus()).state === 'saved' && stored.has(file),
        'retry saved',
      );
      const second = await connect(secondFile);
      second.doc.getText('content').insert(0, 'second file');
      await until(
        async () =>
          (await getStatus(secondFile)).state === 'saved' &&
          stored.has(secondFile),
        'second file saved',
      );
      second.provider.destroy();
      second.doc.destroy();
      first.provider.destroy();
      first.doc.destroy();
      server.kill();
      await new Promise((resolve) => server.once('exit', resolve));
      await start();
      const restored = await connect();
      await until(
        () =>
          restored.doc.getText('content').toString() === 'persist this code',
        'restart recovery',
      );
      const restoredSecond = await connect(secondFile);
      await until(
        () =>
          restoredSecond.doc.getText('content').toString() === 'second file',
        'second file restart recovery',
      );
      assert.equal(
        restored.doc.getText('content').toString(),
        'persist this code',
      );
      restored.doc.getText('content').insert(0, 'latest ');
      await until(
        async () => (await getStatus()).state === 'saving',
        'change reached server',
      );
      restored.provider.destroy();
      await until(
        () => (stored.get(file)?.version ?? 0) >= 2,
        'last disconnect flush',
      );
      const decoded = new Y.Doc();
      Y.applyUpdate(
        decoded,
        Buffer.from(stored.get(file).state_base64, 'base64'),
      );
      assert.equal(
        decoded.getText('content').toString(),
        'latest persist this code',
      );
      decoded.destroy();
      const { DocumentStore } =
        await import('../apps/server/dist/document-store.js');
      const directStore = new DocumentStore(
        `http://127.0.0.1:${mock.address().port}`,
        'sb_secret_test',
      );
      const directId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
      const directRoom = await directStore.getRoom(
        directId,
        'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      );
      directRoom.doc.getText('content').insert(0, 'shutdown flush');
      assert.equal(
        await directStore.shutdown(),
        true,
        'shutdown must flush pending edits',
      );
      const persisted = new Y.Doc();
      Y.applyUpdate(
        persisted,
        Buffer.from(
          stored.get('cccccccc-cccc-4ccc-8ccc-cccccccccccc').state_base64,
          'base64',
        ),
      );
      assert.equal(persisted.getText('content').toString(), 'shutdown flush');
      persisted.destroy();
      directRoom.doc.destroy();

      // Verify idle room eviction frees memory and reloads cleanly from storage.
      const evictStore = new DocumentStore(
        `http://127.0.0.1:${mock.address().port}`,
        'sb_secret_test',
        { idleEvictMs: 80 },
      );
      const evictFileId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
      const evictRoom = await evictStore.getRoom(directId, evictFileId);
      evictRoom.doc.getText('content').insert(0, 'evict and reload');
      await evictStore.flushIfIdle(directId, evictFileId);
      await until(
        () => evictStore.stats().activeRooms === 0,
        'idle room evicted',
      );
      const reloadedRoom = await evictStore.getRoom(directId, evictFileId);
      assert.notEqual(reloadedRoom.doc, evictRoom.doc);
      assert.equal(
        reloadedRoom.doc.getText('content').toString(),
        'evict and reload',
      );
      await evictStore.shutdown();
      reloadedRoom.doc.destroy();
    } finally {
      clients.forEach(({ doc, provider }) => {
        provider.destroy();
        doc.destroy();
      });
      if (server && server.exitCode === null) server.kill();
      await new Promise((resolve) => mock.close(resolve));
    }
  },
);
