import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

async function freePort() {
  const server = createNetServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function waitForServer(port, child) {
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) {
      throw new Error(`Server exited with code ${child.exitCode}`);
    }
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

test('unconfigured auth fails closed with 503 on /api/auth/me', async () => {
  const port = await freePort();
  const server = spawn(process.execPath, ['apps/server/dist/index.js'], {
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'development',
      SUPABASE_URL: '',
      SUPABASE_ANON_KEY: '',
    },
    stdio: 'ignore',
  });
  try {
    await waitForServer(port, server);
    const response = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: 'Bearer any-token' },
    });
    assert.equal(response.status, 503);
  } finally {
    server.kill();
  }
});

test('server verifies Bearer tokens via Supabase Auth endpoint', async () => {
  const mockAuth = createHttpServer((req, res) => {
    if (req.url !== '/auth/v1/user' || req.method !== 'GET') {
      res.writeHead(404).end();
      return;
    }
    if (req.headers.apikey !== 'test-anon-key') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ msg: 'Invalid API key' }));
      return;
    }
    if (req.headers.authorization === 'Bearer valid-test-token') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'user-123', email: 'alice@example.com' }));
      return;
    }
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ msg: 'Invalid JWT' }));
  });
  await new Promise((resolve) => mockAuth.listen(0, '127.0.0.1', resolve));
  const authPort = mockAuth.address().port;

  const port = await freePort();
  const server = spawn(process.execPath, ['apps/server/dist/index.js'], {
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'development',
      SUPABASE_URL: `http://127.0.0.1:${authPort}`,
      SUPABASE_ANON_KEY: 'test-anon-key',
    },
    stdio: 'ignore',
  });

  try {
    await waitForServer(port, server);

    const missing = await fetch(`http://127.0.0.1:${port}/api/auth/me`);
    assert.equal(missing.status, 401);

    const malformed = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: 'Basic abc123' },
    });
    assert.equal(malformed.status, 401);

    const invalid = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: 'Bearer expired-token' },
    });
    assert.equal(invalid.status, 401);

    const valid = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { Authorization: 'Bearer valid-test-token' },
    });
    assert.equal(valid.status, 200);
    const body = await valid.json();
    assert.deepEqual(body, {
      user: { id: 'user-123', email: 'alice@example.com' },
    });
  } finally {
    server.kill();
    await new Promise((resolve) => mockAuth.close(resolve));
  }
});
