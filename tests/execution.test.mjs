import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const workspace = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const file = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const userId = '11111111-1111-4111-8111-111111111111';
const encode = (value) => Buffer.from(value).toString('base64');

test(
  'execution checks membership, limits and Judge0 results',
  { timeout: 60000 },
  async () => {
    let submitted = [];
    let mode = 'ok';
    let polls = 0;
    const mock = createServer(async (req, res) => {
      const send = (status, body) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.url === '/auth/v1/user')
        return req.headers.authorization === 'Bearer owner' ||
          req.headers.authorization === 'Bearer outsider'
          ? send(200, { id: userId })
          : send(401, {});
      if (req.url === '/rest/v1/rpc/codeflux_file_details') {
        let raw = '';
        for await (const chunk of req) raw += chunk;
        const args = JSON.parse(raw);
        return send(
          200,
          req.headers.authorization === 'Bearer owner' &&
            args.p_workspace_id === workspace &&
            args.p_file_id === file
            ? [{ id: file, workspace_id: workspace }]
            : [],
        );
      }
      if (req.url.startsWith('/submissions?') && req.method === 'POST') {
        assert.equal(req.headers['x-auth-token'], 'server-secret');
        let raw = '';
        for await (const chunk of req) raw += chunk;
        submitted.push(JSON.parse(raw));
        polls = 0;
        return mode === 'error'
          ? send(503, {})
          : send(201, { token: 'test-token' });
      }
      if (req.url.startsWith('/submissions/test-token?')) {
        polls++;
        if (mode === 'queued' && polls === 1)
          return send(200, { status: { id: 1, description: 'In Queue' } });
        return send(200, {
          status: {
            id: mode === 'compile' ? 6 : 3,
            description: mode === 'compile' ? 'Compilation Error' : 'Accepted',
          },
          stdout: encode('hello ✓\n'),
          stderr: null,
          compile_output: mode === 'compile' ? encode('syntax error') : null,
          message: null,
          time: '0.01',
          memory: 1234,
        });
      }
      send(404, {});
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
        CORS_ORIGIN: 'http://localhost:5173',
        SUPABASE_URL: `http://127.0.0.1:${mock.address().port}`,
        SUPABASE_ANON_KEY: 'public-key',
        SUPABASE_SECRET_KEY: 'sb_secret_test',
        JUDGE0_URL: `http://127.0.0.1:${mock.address().port}`,
        JUDGE0_AUTH_TOKEN: 'server-secret',
        JUDGE0_LANGUAGE_PYTHON_ID: '171',
      },
      stdio: 'ignore',
    });
    const base = `http://127.0.0.1:${port}`;
    const call = (
      token,
      body,
      path = `/api/collaboration/${workspace}/files/${file}/execute`,
    ) =>
      fetch(base + path, {
        method: 'POST',
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
      });
    try {
      for (let i = 0; i < 200; i++) {
        try {
          if ((await fetch(`${base}/api/health`)).ok) break;
        } catch {
          // Wait for the development server to start.
        }
        await delay(50);
      }
      const payload = {
        source: 'print("hello ✓")',
        language: 'python',
        stdin: 'input ✓',
      };
      assert.equal((await call(null, payload)).status, 401);
      assert.equal((await call('outsider', payload)).status, 403);
      assert.equal(
        (await call('owner', { ...payload, language: 'bash' })).status,
        400,
      );
      assert.equal(
        (await call('owner', { ...payload, source: ' ' })).status,
        400,
      );
      assert.equal(
        (await call('owner', { ...payload, source: 'x'.repeat(32769) })).status,
        400,
      );
      assert.equal(
        (await call('owner', { ...payload, stdin: 'x'.repeat(8193) })).status,
        400,
      );
      assert.equal(submitted.length, 0);
      mode = 'queued';
      const first = await call('owner', payload);
      assert.equal(first.status, 200);
      assert.deepEqual(await first.json(), {
        status: 'Accepted',
        stdout: 'hello ✓\n',
        stderr: '',
        compileOutput: '',
        message: '',
        time: '0.01',
        memory: 1234,
      });
      assert.equal(polls, 2);
      assert.equal(submitted[0].language_id, 171);
      assert.equal(
        Buffer.from(submitted[0].source_code, 'base64').toString(),
        payload.source,
      );
      assert.equal(
        Buffer.from(submitted[0].stdin, 'base64').toString(),
        payload.stdin,
      );
      assert.equal(submitted[0].enable_network, false);
      mode = 'ok';
      for (const [language, id] of Object.entries({
        c: 50,
        cpp: 54,
        java: 62,
        javascript: 63,
        typescript: 74,
      })) {
        assert.equal(
          (await call('owner', { ...payload, language })).status,
          200,
        );
        assert.equal(submitted.at(-1).language_id, id);
      }
      mode = 'compile';
      const compile = await (await call('owner', payload)).json();
      assert.equal(compile.status, 'Compilation Error');
      assert.equal(compile.compileOutput, 'syntax error');
      mode = 'error';
      assert.equal((await call('owner', payload)).status, 502);
      assert.equal((await call('owner', payload)).status, 502);
      assert.equal((await call('owner', payload)).status, 502);
      assert.equal((await call('owner', payload)).status, 429);
    } finally {
      server.kill();
      await new Promise((resolve) => mock.close(resolve));
    }
  },
);

test(
  'execution queue serializes excess concurrent runs and rejects overflow',
  { timeout: 60000 },
  async () => {
    let activeJudge0 = 0;
    let peakJudge0 = 0;
    let submittedCount = 0;
    const mock = createServer(async (req, res) => {
      const send = (status, body) => {
        res.writeHead(status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      if (req.url === '/auth/v1/user') {
        const token = (req.headers.authorization ?? '').replace('Bearer ', '');
        return token.startsWith('user-') ? send(200, { id: token }) : send(401, {});
      }
      if (req.url === '/rest/v1/rpc/codeflux_file_details') {
        return send(200, [{ id: file, workspace_id: workspace }]);
      }
      if (req.url.startsWith('/submissions?') && req.method === 'POST') {
        submittedCount++;
        activeJudge0++;
        peakJudge0 = Math.max(peakJudge0, activeJudge0);
        const token = `job-${submittedCount}`;
        return send(201, { token });
      }
      if (req.url.startsWith('/submissions/job-')) {
        activeJudge0 = Math.max(0, activeJudge0 - 1);
        return send(200, {
          status: { id: 3, description: 'Accepted' },
          stdout: encode('ok'),
          stderr: null,
          compile_output: null,
          message: null,
          time: '0.01',
          memory: 512,
        });
      }
      send(404, {});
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
        CORS_ORIGIN: 'http://localhost:5173',
        SUPABASE_URL: `http://127.0.0.1:${mock.address().port}`,
        SUPABASE_ANON_KEY: 'public-key',
        SUPABASE_SECRET_KEY: 'sb_secret_test',
        JUDGE0_URL: `http://127.0.0.1:${mock.address().port}`,
        JUDGE0_MAX_CONCURRENT: '1',
        JUDGE0_MAX_QUEUE: '1',
        JUDGE0_QUEUE_WAIT_MS: '5000',
      },
      stdio: 'ignore',
    });
    const base = `http://127.0.0.1:${port}`;
    const run = (user) =>
      fetch(`${base}/api/collaboration/${workspace}/files/${file}/execute`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${user}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          source: 'print("ok")',
          language: 'python',
          stdin: '',
        }),
      });
    try {
      for (let i = 0; i < 200; i++) {
        try {
          if ((await fetch(`${base}/api/health`)).ok) break;
        } catch {
          // Wait for server startup.
        }
        await delay(50);
      }
      const results = await Promise.all([
        run('user-1'),
        run('user-2'),
        run('user-3'),
      ]);
      const statuses = results.map((r) => r.status).sort();
      assert.deepEqual(statuses, [200, 200, 429]);
      assert.equal(submittedCount, 2);
      assert.equal(peakJudge0, 1);
    } finally {
      server.kill();
      await new Promise((resolve) => mock.close(resolve));
    }
  },
);
