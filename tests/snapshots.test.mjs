import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';

const workspace = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const file = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const otherFile = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const userId = '11111111-1111-4111-8111-111111111111';
const origin = 'http://localhost:5173';
class BrowserSocket extends WebSocket {
  constructor(url, protocols) {
    super(url, protocols, { headers: { Origin: origin } });
  }
}
async function waitFor(fn, label) {
  for (let i = 0; i < 240; i++) {
    if (await fn()) return;
    await delay(50);
  }
  throw new Error(`Timed out: ${label}`);
}
const hash = (doc) =>
  createHash('sha256').update(Y.encodeStateAsUpdate(doc)).digest('hex');

test(
  'snapshots enforce access, reject conflicts, protect restores and report failed saves',
  { timeout: 90000 },
  async () => {
    const stored = new Map();
    const snapshots = new Map();
    let failSafety = false;
    let failSave = false;
    let access = true;
    let safetyGate = null;
    const mock = createServer(async (req, res) => {
      const token = (req.headers.authorization ?? '').replace('Bearer ', '');
      const send = (status, value) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(value));
      };
      if (req.url === '/auth/v1/user')
        return ['owner', 'member', 'outsider'].includes(token)
          ? send(200, { id: userId })
          : send(401, {});
      let raw = '';
      for await (const chunk of req) raw += chunk;
      const args = JSON.parse(raw || '{}');
      if (req.url.endsWith('codeflux_file_details'))
        return send(
          200,
          access &&
            token !== 'outsider' &&
            args.p_workspace_id === workspace &&
            [file, otherFile].includes(args.p_file_id)
            ? [{ id: args.p_file_id, workspace_id: workspace }]
            : [],
        );
      if (req.headers.apikey !== 'sb_secret_test' || req.headers.authorization)
        return send(403, {});
      if (req.url.endsWith('codeflux_load_file_document'))
        return send(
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
      if (req.url.endsWith('codeflux_create_file_snapshot')) {
        if (args.p_kind === 'pre_restore' && failSafety) return send(503, {});
        if (args.p_kind === 'pre_restore' && safetyGate) {
          const gate = safetyGate;
          safetyGate = null;
          gate.arrived();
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
        snapshots.set(row.id, row);
        const { state_base64: _state, ...metadata } = row;
        void _state;
        return send(200, [metadata]);
      }
      if (req.url.endsWith('codeflux_list_file_snapshots'))
        return send(
          200,
          [...snapshots.values()]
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
        );
      if (req.url.endsWith('codeflux_get_file_snapshot')) {
        const row = snapshots.get(args.p_snapshot_id);
        return send(200, row?.file_id === args.p_file_id ? [row] : []);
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
        SUPABASE_ANON_KEY: 'public-key',
        SUPABASE_SECRET_KEY: 'sb_secret_test',
      },
      stdio: 'ignore',
    });
    const base = `http://127.0.0.1:${port}/api/collaboration/${workspace}/files/${file}`;
    const docs = [];
    const providers = [];
    const call = (path, token = 'owner', body) =>
      fetch(`${base}${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'Content-Type': 'application/json',
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
    const saved = async (doc) => {
      const response = await call('/status');
      const data = await response.json();
      return data.state === 'saved' && data.savedHash === hash(doc);
    };
    try {
      await waitFor(async () => {
        try {
          return (await fetch(`http://127.0.0.1:${port}/api/health`)).ok;
        } catch {
          return false;
        }
      }, 'server');
      assert.equal((await call('/snapshots', null)).status, 401);
      assert.equal((await call('/snapshots', 'outsider')).status, 403);
      assert.equal(
        (
          await call('/snapshots', 'outsider', {
            label: 'Denied',
            expectedHash: '0'.repeat(64),
          })
        ).status,
        403,
      );
      assert.equal(
        (await call('/snapshots', 'owner', { label: '', expectedHash: 'bad' }))
          .status,
        400,
      );
      for (const token of ['owner', 'member']) {
        const ticket = await call('/ticket', token, {});
        assert.equal(ticket.status, 200);
        const { ticket: value } = await ticket.json();
        const doc = new Y.Doc();
        docs.push(doc);
        providers.push(
          new WebsocketProvider(
            `ws://127.0.0.1:${port}/collaboration/${workspace}`,
            file,
            doc,
            {
              params: { ticket: value },
              WebSocketPolyfill: BrowserSocket,
              disableBc: true,
              shouldReconnect: () => false,
            },
          ),
        );
      }
      await waitFor(() => providers.every((p) => p.synced), 'clients synced');
      failSave = true;
      docs[0].getText('content').insert(0, 'version one');
      await waitFor(
        () => docs[1].getText('content').toString() === 'version one',
        'first update',
      );
      await waitFor(
        async () => (await (await call('/status')).json()).state === 'error',
        'unsaved status',
      );
      assert.equal(
        (
          await call('/snapshots', 'owner', {
            label: 'Unsaved',
            expectedHash: hash(docs[0]),
          })
        ).status,
        409,
      );
      failSave = false;
      await waitFor(() => saved(docs[0]), 'first save');
      const oldHash = hash(docs[0]);
      const created = await call('/snapshots', 'owner', {
        label: 'First version',
        expectedHash: oldHash,
      });
      assert.equal(created.status, 201);
      const snapshot = (await created.json()).snapshot;
      assert.equal(
        (
          await call(`/snapshots/${snapshot.id}/restore`, 'outsider', {
            expectedHash: oldHash,
          })
        ).status,
        403,
      );
      assert.equal(
        (await (await call('/snapshots')).json()).snapshots.length,
        1,
      );
      assert.equal(
        (await (await call(`/snapshots/${snapshot.id}`)).json()).content,
        'version one',
      );
      const crossFile = await fetch(
        `http://127.0.0.1:${port}/api/collaboration/${workspace}/files/${otherFile}/snapshots/${snapshot.id}`,
        { headers: { Authorization: 'Bearer owner' } },
      );
      assert.equal(
        crossFile.status,
        404,
        'a snapshot cannot be read through another file',
      );
      docs[1]
        .getText('content')
        .insert(docs[1].getText('content').length, ' plus two');
      await waitFor(
        () => docs[0].getText('content').toString() === 'version one plus two',
        'second update',
      );
      await waitFor(() => saved(docs[0]), 'second save');
      assert.equal(
        (
          await call(`/snapshots/${snapshot.id}/restore`, 'owner', {
            expectedHash: oldHash,
          })
        ).status,
        409,
        'stale client is rejected',
      );
      assert.equal(
        docs[0].getText('content').toString(),
        'version one plus two',
      );
      {
        let entered;
        let resume;
        const enteredPromise = new Promise((resolve) => {
          entered = resolve;
        });
        const resumePromise = new Promise((resolve) => {
          resume = resolve;
        });
        safetyGate = { arrived: entered, release: resumePromise };
        const pending = call(`/snapshots/${snapshot.id}/restore`, 'owner', {
          expectedHash: hash(docs[0]),
        });
        await enteredPromise;
        access = false;
        resume();
        const denied = await pending;
        assert.equal(denied.status, 403);
        assert.equal((await denied.json()).safetySnapshotCreated, true);
        assert.equal(
          docs[0].getText('content').toString(),
          'version one plus two',
        );
        access = true;
      }
      let arrived;
      let release;
      const arrivedPromise = new Promise((resolve) => {
        arrived = resolve;
      });
      const releasePromise = new Promise((resolve) => {
        release = resolve;
      });
      safetyGate = { arrived, release: releasePromise };
      const competing = call(`/snapshots/${snapshot.id}/restore`, 'owner', {
        expectedHash: hash(docs[0]),
      });
      await arrivedPromise;
      docs[1]
        .getText('content')
        .insert(docs[1].getText('content').length, ' concurrent');
      await waitFor(
        () => docs[0].getText('content').toString().endsWith('concurrent'),
        'concurrent edit',
      );
      release();
      const conflict = await competing;
      assert.equal(conflict.status, 409);
      assert.equal((await conflict.json()).safetySnapshotCreated, true);
      assert.equal(
        docs[0].getText('content').toString(),
        'version one plus two concurrent',
      );
      await waitFor(() => saved(docs[0]), 'concurrent save');
      failSafety = true;
      const safetyFailure = await call(
        `/snapshots/${snapshot.id}/restore`,
        'owner',
        { expectedHash: hash(docs[0]) },
      );
      assert.equal(safetyFailure.status, 503);
      assert.equal(
        docs[0].getText('content').toString(),
        'version one plus two concurrent',
      );
      failSafety = false;
      const restored = await call(
        `/snapshots/${snapshot.id}/restore`,
        'owner',
        { expectedHash: hash(docs[0]) },
      );
      assert.equal(restored.status, 200);
      assert.deepEqual(await restored.json(), {
        applied: true,
        saved: true,
        safetySnapshotCreated: true,
      });
      await waitFor(
        () =>
          docs.every(
            (doc) => doc.getText('content').toString() === 'version one',
          ),
        'restore broadcast',
      );
      const safety = [...snapshots.values()]
        .filter((row) => row.kind === 'pre_restore')
        .at(-1);
      assert.equal(
        (await (await call(`/snapshots/${safety.id}`)).json()).content,
        'version one plus two concurrent',
      );
      docs[0]
        .getText('content')
        .insert(docs[0].getText('content').length, ' latest');
      await waitFor(
        () => docs[1].getText('content').toString() === 'version one latest',
        'latest update',
      );
      await waitFor(() => saved(docs[0]), 'latest save');
      failSave = true;
      const appliedUnsaved = await call(
        `/snapshots/${snapshot.id}/restore`,
        'owner',
        { expectedHash: hash(docs[0]) },
      );
      assert.equal(appliedUnsaved.status, 200);
      assert.equal((await appliedUnsaved.json()).saved, false);
      await waitFor(
        () =>
          docs.every(
            (doc) => doc.getText('content').toString() === 'version one',
          ),
        'unsaved restore broadcast',
      );
      failSave = false;
      await waitFor(() => saved(docs[0]), 'restore retry');
      const persisted = new Y.Doc();
      Y.applyUpdate(
        persisted,
        Buffer.from(stored.get(file).state_base64, 'base64'),
      );
      assert.equal(persisted.getText('content').toString(), 'version one');
      persisted.destroy();
      const baseSnapshot = snapshots.get(snapshot.id);
      for (let i = 0; i < 55; i++) {
        const id = randomUUID();
        snapshots.set(id, {
          ...baseSnapshot,
          id,
          label: `Older ${i}`,
          created_at: new Date(1700000000000 + i * 1000).toISOString(),
        });
      }
      const pageOne = await (await call('/snapshots')).json();
      assert.equal(pageOne.snapshots.length, 50);
      assert.ok(pageOne.nextCursor);
      const before = new URLSearchParams({
        before: pageOne.nextCursor.created_at,
        beforeId: pageOne.nextCursor.id,
      });
      const pageTwo = await (await call(`/snapshots?${before}`)).json();
      assert.ok(pageTwo.snapshots.length > 0);
      assert.equal(pageTwo.nextCursor, null);
      const ids = [...pageOne.snapshots, ...pageTwo.snapshots].map(
        (item) => item.id,
      );
      assert.equal(new Set(ids).size, ids.length, 'pages must not overlap');
      assert.equal(ids.length, snapshots.size);
      assert.equal(
        (await call('/snapshots?before=invalid&beforeId=bad')).status,
        400,
      );
    } finally {
      providers.forEach((provider) => provider.destroy());
      docs.forEach((doc) => doc.destroy());
      server.kill();
      await new Promise((resolve) => mock.close(resolve));
    }
  },
);
