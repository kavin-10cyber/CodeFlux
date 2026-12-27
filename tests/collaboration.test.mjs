import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import WebSocket from 'ws';
import { createServer as createViteServer } from 'vite';

class LocalBrowserSocket extends WebSocket {
  constructor(url, protocols) {
    super(url, protocols, { headers: { Origin: 'http://localhost:5173' } });
  }
}

async function waitFor(condition, label) {
  for (let i = 0; i < 100; i++) {
    if (condition()) return;
    await delay(50);
  }
  throw new Error(`Timed out waiting for ${label}`);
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

async function freePort() {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

test('Vite proxy synchronizes two clients and server rejects other origins and paths', async () => {
  const port = await freePort();
  const server = spawn(
    process.execPath,
    ['apps/server/dist/index.js', '--dev-collab'],
    {
      env: { ...process.env, PORT: String(port), NODE_ENV: 'development' },
      stdio: 'ignore',
    },
  );
  const docs = [new Y.Doc(), new Y.Doc()];
  const providers = [];
  let vite;
  try {
    await waitForServer(port, server);
    assert.equal(server.exitCode, null, 'server should be running');
    // Exercise the real proxy configuration, with an isolated backend port.
    vite = await createViteServer({
      configFile: 'apps/web/vite.config.ts',
      root: 'apps/web',
      server: {
        host: '127.0.0.1',
        port: await freePort(),
        proxy: {
          '/collaboration': { target: `ws://127.0.0.1:${port}`, ws: true },
        },
      },
      optimizeDeps: { noDiscovery: true },
      logLevel: 'silent',
    });
    await vite.listen();
    const proxyPort = vite.httpServer.address().port;
    const url = `ws://127.0.0.1:${proxyPort}/collaboration`;
    for (const doc of docs) {
      providers.push(
        new WebsocketProvider(url, 'sample', doc, {
          WebSocketPolyfill: LocalBrowserSocket,
          disableBc: true,
        }),
      );
    }
    await waitFor(
      () => providers.every((provider) => provider.synced),
      'both clients to sync',
    );
    docs[0].getText('content').insert(0, 'Hello from A');
    await waitFor(
      () => docs[1].getText('content').toString() === 'Hello from A',
      'A to B update',
    );
    docs[1].getText('content').insert(12, ' and B');
    await waitFor(
      () => docs[0].getText('content').toString() === 'Hello from A and B',
      'B to A update',
    );

    // Generate genuinely concurrent edits from the same shared state.
    providers[0].disconnect();
    providers[1].disconnect();
    await waitFor(
      () => providers.every((provider) => !provider.wsconnected),
      'both clients to disconnect',
    );
    docs[0].getText('content').insert(0, '[A]');
    docs[1].getText('content').insert(docs[1].getText('content').length, '[B]');
    providers.forEach((provider) => provider.connect());
    await waitFor(
      () => providers.every((provider) => provider.synced),
      'concurrent edits to reconnect',
    );
    await waitFor(
      () =>
        docs[0].getText('content').toString() === '[A]Hello from A and B[B]' &&
        docs[1].getText('content').toString() === '[A]Hello from A and B[B]',
      'different-region edits to converge',
    );

    // Both replicas insert at exactly the same position before exchanging updates.
    providers.forEach((provider) => provider.disconnect());
    await waitFor(
      () => providers.every((provider) => !provider.wsconnected),
      'both clients to disconnect again',
    );
    docs[0].getText('content').insert(0, 'X');
    docs[1].getText('content').insert(0, 'Y');
    providers.forEach((provider) => provider.connect());
    await waitFor(
      () => providers.every((provider) => provider.synced),
      'overlapping edits to reconnect',
    );
    await waitFor(() => {
      const first = docs[0].getText('content').toString();
      const second = docs[1].getText('content').toString();
      return (
        first === second &&
        (first.startsWith('XY[A]') || first.startsWith('YX[A]'))
      );
    }, 'overlapping edits to converge');

    // One offline editor keeps local changes while the other continues online.
    providers[1].disconnect();
    await waitFor(
      () => !providers[1].wsconnected,
      'offline editor to disconnect',
    );
    docs[0]
      .getText('content')
      .insert(docs[0].getText('content').length, '|online|');
    docs[1].getText('content').insert(0, '|offline|');
    providers[1].connect();
    await waitFor(() => providers[1].synced, 'offline editor to resynchronize');
    await waitFor(() => {
      const first = docs[0].getText('content').toString();
      const second = docs[1].getText('content').toString();
      return (
        first === second &&
        first.startsWith('|offline|') &&
        first.endsWith('|online|')
      );
    }, 'online and offline changes to converge');

    // A later participant receives the entire existing document.
    const lateDoc = new Y.Doc();
    docs.push(lateDoc);
    const lateProvider = new WebsocketProvider(url, 'sample', lateDoc, {
      WebSocketPolyfill: LocalBrowserSocket,
      disableBc: true,
    });
    providers.push(lateProvider);
    await waitFor(
      () =>
        lateProvider.synced &&
        lateDoc.getText('content').toString() ===
          docs[0].getText('content').toString(),
      'late client to receive existing state',
    );

    // An unexpected network break must trigger automatic reconnection.
    let sawDisconnect = false;
    const onStatus = ({ status }) => {
      if (status === 'disconnected') sawDisconnect = true;
    };
    providers[1].on('status', onStatus);
    assert.ok(providers[1].ws, 'expected active WebSocket before disconnect');
    providers[1].ws.terminate();
    await waitFor(
      () => sawDisconnect && providers[1].synced,
      'automatic reconnection',
    );
    providers[1].off('status', onStatus);
    docs[0]
      .getText('content')
      .insert(docs[0].getText('content').length, '|reconnected|');
    await waitFor(
      () =>
        docs[1].getText('content').toString() ===
        docs[0].getText('content').toString(),
      'updates after automatic reconnect',
    );

    for (const [path, origin] of [
      ['/collaboration/sample', 'http://untrusted.example'],
      ['/collaboration/other', 'http://localhost:5173'],
    ]) {
      const rejected = await new Promise((resolve) => {
        const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`, {
          headers: { Origin: origin },
        });
        socket.on('open', () => {
          socket.terminate();
          resolve(false);
        });
        socket.on('error', () => resolve(true));
      });
      assert.equal(
        rejected,
        true,
        `connection should be rejected for ${path} / ${origin}`,
      );
    }
  } finally {
    providers.forEach((provider) => provider.destroy());
    docs.forEach((doc) => doc.destroy());
    if (vite) await vite.close();
    server.kill();
  }
});

test('production mode rejects the prototype even when the development flag is supplied', async () => {
  const port = await freePort();
  const server = spawn(
    process.execPath,
    ['apps/server/dist/index.js', '--dev-collab'],
    {
      env: { ...process.env, PORT: String(port), NODE_ENV: 'production' },
      stdio: 'ignore',
    },
  );
  try {
    await waitForServer(port, server);
    assert.equal(server.exitCode, null);
    const rejected = await new Promise((resolve) => {
      const socket = new WebSocket(
        `ws://127.0.0.1:${port}/collaboration/sample`,
        { headers: { Origin: 'http://localhost:5173' } },
      );
      socket.on('open', () => {
        socket.terminate();
        resolve(false);
      });
      socket.on('error', () => resolve(true));
    });
    assert.equal(rejected, true);
  } finally {
    server.kill();
  }
});
