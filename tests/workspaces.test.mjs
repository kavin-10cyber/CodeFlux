import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

const workspaceId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ownerId = '11111111-1111-4111-8111-111111111111';
const memberId = '22222222-2222-4222-8222-222222222222';
const outsiderId = '33333333-3333-4333-8333-333333333333';
const ids = {
  'owner-token': ownerId,
  'member-token': memberId,
  'outsider-token': outsiderId,
  'missingdb-token': ownerId,
  'badshape-token': ownerId,
};

async function freePort() {
  const socket = createNetServer();
  await new Promise((resolve) => socket.listen(0, '127.0.0.1', resolve));
  const { port } = socket.address();
  await new Promise((resolve, reject) =>
    socket.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

async function waitForServer(port, child) {
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null)
      throw new Error(`Server exited: ${child.exitCode}`);
    try {
      if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return;
    } catch {
      /* Starting. */
    }
    await delay(50);
  }
  throw new Error('Timed out waiting for server');
}

test('workspace API validates input and forwards each user identity to database operations', async () => {
  let workspace = null;
  const members = new Map();
  const files = [];
  let rpcCalls = 0;
  const mock = createHttpServer(async (req, res) => {
    const token = (req.headers.authorization ?? '').replace(/^Bearer /i, '');
    const user = ids[token];
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.headers.apikey !== 'test-public-key') return send(401, {});
    if (req.url === '/auth/v1/user')
      return user
        ? send(200, { id: user, email: 'test@example.test' })
        : send(401, {});
    if (!user || !req.url?.startsWith('/rest/v1/rpc/')) return send(401, {});
    rpcCalls += 1;
    if (token === 'missingdb-token') return send(404, { code: 'PGRST202' });
    if (token === 'badshape-token') return send(200, { unexpected: true });
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const args = JSON.parse(raw || '{}');
    const operation = req.url.split('/').pop();
    const isMember = members.has(user);
    if (
      [
        'codeflux_list_files',
        'codeflux_create_file',
        'codeflux_rename_file',
      ].includes(operation)
    ) {
      if (!isMember || args.p_workspace_id !== workspaceId)
        return send(403, { code: '42501' });
      if (operation === 'codeflux_list_files') return send(200, files);
      if (
        files.some(
          (file) =>
            file.name.toLowerCase() === args.p_name.toLowerCase() &&
            file.id !== args.p_file_id,
        )
      )
        return send(409, { code: '23505' });
      if (operation === 'codeflux_create_file') {
        const file = {
          id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
          workspace_id: workspaceId,
          name: args.p_name,
          created_at: '2026-12-27T00:00:00Z',
        };
        files.push(file);
        return send(200, [file]);
      }
      const file = files.find((item) => item.id === args.p_file_id);
      if (!file) return send(404, { code: 'P0002' });
      file.name = args.p_name;
      return send(200, [file]);
    }
    if (operation === 'codeflux_create_workspace') {
      workspace = {
        id: workspaceId,
        name: args.p_name,
        owner_id: user,
        created_at: '2026-12-27T00:00:00Z',
      };
      members.set(user, 'owner');
      return send(200, [{ ...workspace, role: 'owner' }]);
    }
    if (operation === 'codeflux_list_workspaces')
      return send(
        200,
        isMember && workspace
          ? [{ ...workspace, role: members.get(user) }]
          : [],
      );
    if (operation === 'codeflux_workspace_details')
      return send(
        200,
        isMember && workspace && args.p_workspace_id === workspaceId
          ? [{ ...workspace, role: members.get(user) }]
          : [],
      );
    if (operation === 'codeflux_list_workspace_members') {
      if (!isMember || args.p_workspace_id !== workspaceId)
        return send(403, { code: '42501' });
      return send(
        200,
        [...members].map(([user_id, role]) => ({
          user_id,
          role,
          email:
            user_id === ownerId ? 'owner@example.test' : 'member@example.test',
          joined_at: '2026-12-27T00:00:00Z',
        })),
      );
    }
    if (operation === 'codeflux_add_workspace_member') {
      if (user !== ownerId || args.p_workspace_id !== workspaceId)
        return send(403, { code: '42501' });
      if (args.p_email !== 'member@example.test')
        return send(404, { code: 'P0002' });
      if (members.has(memberId)) return send(409, { code: '23505' });
      members.set(memberId, 'member');
      res.writeHead(204).end();
      return;
    }
    send(404, { code: 'PGRST202' });
  });
  await new Promise((resolve) => mock.listen(0, '127.0.0.1', resolve));
  const mockPort = mock.address().port;
  const port = await freePort();
  const server = spawn(process.execPath, ['apps/server/dist/index.js'], {
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'development',
      SUPABASE_URL: `http://127.0.0.1:${mockPort}`,
      SUPABASE_ANON_KEY: 'test-public-key',
    },
    stdio: 'ignore',
  });
  const call = (path, token, options = {}) =>
    fetch(`http://127.0.0.1:${port}/api/workspaces${path}`, {
      ...options,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        'Content-Type': 'application/json',
      },
    });
  try {
    await waitForServer(port, server);
    assert.equal((await call('', null)).status, 401);
    assert.equal((await call('', 'invalid-token')).status, 401);
    assert.equal((await call('', 'missingdb-token')).status, 503);
    assert.equal((await call('', 'badshape-token')).status, 503);
    const before = rpcCalls;
    assert.equal(
      (
        await call('', 'owner-token', {
          method: 'POST',
          body: JSON.stringify({ name: '   ' }),
        })
      ).status,
      400,
    );
    assert.equal((await call('/not-an-id', 'owner-token')).status, 400);
    assert.equal(
      (
        await call(`/${workspaceId}/members`, 'owner-token', {
          method: 'POST',
          body: JSON.stringify({ email: 'invalid' }),
        })
      ).status,
      400,
    );
    assert.equal(
      rpcCalls,
      before,
      'invalid input should not reach the database',
    );
    const created = await call('', 'owner-token', {
      method: 'POST',
      body: JSON.stringify({ name: ' Team Alpha ' }),
    });
    assert.equal(created.status, 201);
    assert.equal((await created.json()).workspace.name, 'Team Alpha');
    assert.equal(
      (await (await call('', 'owner-token')).json()).workspaces.length,
      1,
    );
    assert.deepEqual(
      (await (await call('', 'outsider-token')).json()).workspaces,
      [],
    );
    assert.equal((await call(`/${workspaceId}`, 'outsider-token')).status, 404);
    assert.equal(
      (await call(`/${workspaceId}/members`, 'outsider-token')).status,
      403,
    );
    assert.equal(
      (
        await call(`/${workspaceId}/members`, 'outsider-token', {
          method: 'POST',
          body: JSON.stringify({ email: 'member@example.test' }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await call(`/${workspaceId}/members`, 'owner-token', {
          method: 'POST',
          body: JSON.stringify({ email: 'absent@example.test' }),
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await call(`/${workspaceId}/members`, 'owner-token', {
          method: 'POST',
          body: JSON.stringify({ email: ' MEMBER@EXAMPLE.TEST ' }),
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await call(`/${workspaceId}/members`, 'owner-token', {
          method: 'POST',
          body: JSON.stringify({ email: 'member@example.test' }),
        })
      ).status,
      409,
    );
    assert.equal(
      (await call(`/${workspaceId}/files`, 'outsider-token')).status,
      403,
    );
    assert.equal(
      (
        await call(`/${workspaceId}/files`, 'member-token', {
          method: 'POST',
          body: JSON.stringify({ name: '../secret' }),
        })
      ).status,
      400,
    );
    const fileResponse = await call(`/${workspaceId}/files`, 'member-token', {
      method: 'POST',
      body: JSON.stringify({ name: 'main.c' }),
    });
    assert.equal(fileResponse.status, 201);
    const file = (await fileResponse.json()).file;
    assert.equal(
      (
        await call(`/${workspaceId}/files`, 'member-token', {
          method: 'POST',
          body: JSON.stringify({ name: 'MAIN.C' }),
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await call(`/${workspaceId}/files/${file.id}`, 'outsider-token', {
          method: 'PATCH',
          body: JSON.stringify({ name: 'blocked.py' }),
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await call(`/${workspaceId}/files/${file.id}`, 'owner-token', {
          method: 'PATCH',
          body: JSON.stringify({ name: 'main.py' }),
        })
      ).status,
      200,
    );
    assert.equal(
      (await (await call(`/${workspaceId}/files`, 'member-token')).json())
        .files[0].name,
      'main.py',
    );
    assert.equal((await call(`/${workspaceId}`, 'member-token')).status, 200);
    assert.equal(
      (await (await call(`/${workspaceId}/members`, 'member-token')).json())
        .members.length,
      2,
    );
    assert.equal(
      (
        await call(`/${workspaceId}/members`, 'member-token', {
          method: 'POST',
          body: JSON.stringify({ email: 'other@example.test' }),
        })
      ).status,
      403,
    );
  } finally {
    server.kill();
    await new Promise((resolve) => mock.close(resolve));
  }
});
