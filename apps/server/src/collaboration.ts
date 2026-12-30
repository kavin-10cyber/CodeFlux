import { createHash, randomBytes } from 'node:crypto';
import type { Server, IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { Router, type RequestHandler } from 'express';
import { WebSocketServer } from 'ws';
import { setupWSConnection } from '@y/websocket-server/utils';
import {
  extractBearerToken,
  verifySupabaseToken,
  type AuthenticatedRequest,
  type SupabaseAuthConfig,
} from './auth.js';
import { DocumentStore } from './document-store.js';
import { createExecutionHandler, getExecutionStats } from './execution.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ticketLifetime = 30_000;
const recheckInterval = 60_000;
const maxAccessCacheSize = 10_000;

function readPositiveIntEnv(name: string, fallback: number, max: number): number {
  const raw = process.env[name];
  if (!raw || !/^\d+$/.test(raw.trim())) return fallback;
  return Math.min(Math.max(Number(raw.trim()), 0), max);
}

const accessCacheTtlMs = readPositiveIntEnv(
  'ACCESS_CACHE_TTL_MS',
  20_000,
  120_000,
);
const ticketRateLimitPerMin = readPositiveIntEnv(
  'TICKET_RATE_LIMIT_PER_MIN',
  60,
  600,
);

function hashAccessKey(token: string, workspaceId: string, fileId: string): string {
  return createHash('sha256')
    .update(token)
    .update(':')
    .update(workspaceId)
    .update(':')
    .update(fileId)
    .digest('hex');
}

function createWindowLimiter(maxPerMin: number): (key: string) => boolean {
  const windows = new Map<string, number[]>();
  return (key: string) => {
    if (maxPerMin <= 0) return true;
    const now = Date.now();
    if (windows.size >= 10_000) {
      for (const [entryKey, times] of windows) {
        if (!times.some((time) => now - time < 60_000)) windows.delete(entryKey);
      }
      if (windows.size >= 10_000) return false;
    }
    const times = (windows.get(key) ?? []).filter((time) => now - time < 60_000);
    if (times.length >= maxPerMin) return false;
    times.push(now);
    windows.set(key, times);
    return true;
  };
}
type Ticket = {
  workspaceId: string;
  fileId: string;
  token: string;
  expires: number;
};

export function createCollaboration(
  server: Server,
  config: SupabaseAuthConfig,
  requireAuth: RequestHandler,
  allowedOrigin: string,
) {
  const tickets = new Map<string, Ticket>();
  const accessCache = new Map<string, number>();
  const allowTicketRequest = createWindowLimiter(ticketRateLimitPerMin);
  const documents = new DocumentStore(
    config.url,
    (
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      ''
    ).trim(),
  );
  const router = Router();
  const sockets = new WebSocketServer({
    noServer: true,
    maxPayload: 1024 * 1024,
  });

  async function canAccessFile(
    token: string,
    workspaceId: string,
    fileId: string,
    identityVerified = false,
    useCache = false,
  ): Promise<boolean> {
    const cacheKey =
      useCache && accessCacheTtlMs > 0
        ? hashAccessKey(token, workspaceId, fileId)
        : '';
    if (cacheKey) {
      const expires = accessCache.get(cacheKey);
      if (expires && expires > Date.now()) {
        return true;
      }
      if (expires) accessCache.delete(cacheKey);
    }
    try {
      const [user, response] = await Promise.all([
        identityVerified
          ? Promise.resolve(true)
          : verifySupabaseToken(token, config),
        fetch(`${config.url}/rest/v1/rpc/codeflux_file_details`, {
          method: 'POST',
          headers: {
            apikey: config.anonKey,
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            p_workspace_id: workspaceId,
            p_file_id: fileId,
          }),
          signal: AbortSignal.timeout(8000),
        }),
      ]);
      if (!user || !response.ok) return false;
      const rows: unknown = await response.json();
      const allowed =
        Array.isArray(rows) &&
        rows.length === 1 &&
        rows[0]?.id === fileId &&
        rows[0]?.workspace_id === workspaceId;
      if (allowed && cacheKey) {
        const now = Date.now();
        if (accessCache.size >= maxAccessCacheSize) {
          for (const [key, expires] of accessCache) {
            if (expires <= now) accessCache.delete(key);
          }
          while (accessCache.size >= maxAccessCacheSize) {
            const oldest = accessCache.keys().next().value;
            if (!oldest) break;
            accessCache.delete(oldest);
          }
        }
        accessCache.set(cacheKey, now + accessCacheTtlMs);
      }
      return allowed;
    } catch {
      return false;
    }
  }

  const requireSnapshotAccess: RequestHandler = async (req, res, next) => {
    const workspaceId =
      typeof req.params.workspaceId === 'string'
        ? req.params.workspaceId.toLowerCase()
        : '';
    const fileId =
      typeof req.params.fileId === 'string'
        ? req.params.fileId.toLowerCase()
        : '';
    const token = extractBearerToken(req.headers.authorization);
    const user = (req as AuthenticatedRequest).user;
    if (!uuid.test(workspaceId) || !uuid.test(fileId))
      return void res
        .status(400)
        .json({ error: 'Invalid workspace or file ID.' });
    if (
      !token ||
      !user ||
      !(await canAccessFile(token, workspaceId, fileId, true, true))
    )
      return void res
        .status(403)
        .json({ error: 'Workspace not found or access denied.' });
    res.locals.snapshotAccess = { workspaceId, fileId, token, userId: user.id };
    res.set('Cache-Control', 'no-store');
    next();
  };
  const snapshotPath = '/:workspaceId/files/:fileId/snapshots';
  router.post(
    '/:workspaceId/files/:fileId/execute',
    requireAuth,
    requireSnapshotAccess,
    createExecutionHandler(),
  );
  const validHash = (value: unknown): value is string =>
    typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

  router.get(
    snapshotPath,
    requireAuth,
    requireSnapshotAccess,
    async (req, res) => {
      const before = req.query.before;
      const beforeId = req.query.beforeId;
      if (
        (before !== undefined || beforeId !== undefined) &&
        (typeof before !== 'string' ||
          before.length > 64 ||
          Number.isNaN(Date.parse(before)) ||
          typeof beforeId !== 'string' ||
          !uuid.test(beforeId))
      )
        return void res
          .status(400)
          .json({ error: 'Invalid snapshot history cursor.' });
      try {
        const cursor =
          typeof before === 'string' && typeof beforeId === 'string'
            ? { created_at: before, id: beforeId.toLowerCase() }
            : undefined;
        const snapshots = await documents.listSnapshots(
          res.locals.snapshotAccess.fileId,
          cursor,
        );
        const last = snapshots.at(-1);
        res.json({
          snapshots,
          nextCursor:
            snapshots.length === 50 && last
              ? { created_at: last.created_at, id: last.id }
              : null,
        });
      } catch {
        res.status(503).json({
          error: 'Snapshot service is unavailable. Check the database setup.',
        });
      }
    },
  );

  router.post(
    snapshotPath,
    requireAuth,
    requireSnapshotAccess,
    async (req, res) => {
      const label =
        typeof req.body?.label === 'string' ? req.body.label.trim() : '';
      if (
        !label ||
        Array.from(label).length > 80 ||
        !validHash(req.body?.expectedHash)
      )
        return void res.status(400).json({
          error:
            'Enter a snapshot name of 1-80 characters and wait for the file to sync.',
        });
      const { workspaceId, fileId, userId } = res.locals.snapshotAccess as {
        workspaceId: string;
        fileId: string;
        userId: string;
      };
      try {
        const room = await documents.getRoom(workspaceId, fileId);
        const current = documents.capture(room);
        if (
          documents.status(room).state !== 'saved' ||
          current.hash !== req.body.expectedHash
        )
          return void res.status(409).json({
            error:
              'The file changed or has not finished saving. Wait for Saved and try again.',
          });
        const snapshot = await documents.createSnapshot(
          fileId,
          label,
          'manual',
          current.state,
          userId,
        );
        res.status(201).json({ snapshot });
      } catch {
        res.status(503).json({
          error:
            'Could not create the snapshot. Check the database setup and try again.',
        });
      }
    },
  );

  router.get(
    `${snapshotPath}/:snapshotId`,
    requireAuth,
    requireSnapshotAccess,
    async (req, res) => {
      const snapshotId =
        typeof req.params.snapshotId === 'string'
          ? req.params.snapshotId.toLowerCase()
          : '';
      if (!uuid.test(snapshotId))
        return void res.status(400).json({ error: 'Invalid snapshot ID.' });
      try {
        const snapshot = await documents.readSnapshot(
          res.locals.snapshotAccess.fileId,
          snapshotId,
        );
        if (!snapshot)
          return void res.status(404).json({ error: 'Snapshot not found.' });
        res.json({ snapshot: snapshot.metadata, content: snapshot.content });
      } catch {
        res.status(503).json({ error: 'Could not open the snapshot.' });
      }
    },
  );

  router.post(
    `${snapshotPath}/:snapshotId/restore`,
    requireAuth,
    requireSnapshotAccess,
    async (req, res) => {
      const snapshotId =
        typeof req.params.snapshotId === 'string'
          ? req.params.snapshotId.toLowerCase()
          : '';
      if (!uuid.test(snapshotId) || !validHash(req.body?.expectedHash))
        return void res
          .status(400)
          .json({ error: 'Invalid snapshot or file state.' });
      const { workspaceId, fileId, token, userId } = res.locals
        .snapshotAccess as {
        workspaceId: string;
        fileId: string;
        token: string;
        userId: string;
      };
      let safetySnapshotCreated = false;
      try {
        const room = await documents.getRoom(workspaceId, fileId);
        const snapshot = await documents.readSnapshot(fileId, snapshotId);
        if (!snapshot)
          return void res.status(404).json({ error: 'Snapshot not found.' });
        const before = documents.capture(room);
        if (
          documents.status(room).state !== 'saved' ||
          before.hash !== req.body.expectedHash
        )
          return void res.status(409).json({
            error:
              'The file changed or has not finished saving. Wait for Saved and try again.',
          });
        await documents.createSnapshot(
          fileId,
          'Before restore',
          'pre_restore',
          before.state,
          userId,
        );
        safetySnapshotCreated = true;
        if (!(await canAccessFile(token, workspaceId, fileId)))
          return void res.status(403).json({
            error:
              'Access changed. The restore was not applied; a safety snapshot may have been created.',
            safetySnapshotCreated,
          });
        if (documents.capture(room).hash !== before.hash)
          return void res.status(409).json({
            error:
              'The file changed during restore. Nothing was replaced; a safety snapshot was created. Review the file and try again.',
            safetySnapshotCreated,
          });
        const generation = documents.applySnapshotText(room, snapshot.content);
        await documents.flush(room);
        res.json({
          applied: true,
          saved: documents.wasSaved(room, generation),
          safetySnapshotCreated,
        });
      } catch {
        res.status(503).json({
          error: safetySnapshotCreated
            ? 'The restore could not be completed. A safety snapshot was created; check the file before retrying.'
            : 'The restore was not applied because a safety snapshot could not be created.',
          safetySnapshotCreated,
        });
      }
    },
  );

  router.post('/:workspaceId/files/:fileId/ticket', async (req, res) => {
    const workspaceId =
      typeof req.params.workspaceId === 'string'
        ? req.params.workspaceId.toLowerCase()
        : '';
    const fileId =
      typeof req.params.fileId === 'string'
        ? req.params.fileId.toLowerCase()
        : '';
    if (!uuid.test(workspaceId) || !uuid.test(fileId))
      return void res.status(400).json({ error: 'Invalid workspace ID.' });
    if (!config.url || !config.anonKey)
      return void res.status(503).json({
        error: 'Authentication service is not configured on the server.',
      });
    const token = extractBearerToken(req.headers.authorization);
    if (!token)
      return void res
        .status(401)
        .json({ error: 'Missing or invalid Authorization Bearer token.' });
    let user;
    let allowed;
    try {
      [user, allowed] = await Promise.all([
        verifySupabaseToken(token, config),
        canAccessFile(token, workspaceId, fileId, true),
      ]);
    } catch {
      return void res
        .status(503)
        .json({ error: 'Authentication service is unavailable.' });
    }
    if (!user)
      return void res
        .status(401)
        .json({ error: 'Invalid or expired access token.' });
    if (!allowTicketRequest(user.id))
      return void res
        .status(429)
        .set('Retry-After', '10')
        .json({ error: 'Too many connection requests. Please wait a moment.' });
    if (!allowed)
      return void res
        .status(403)
        .json({ error: 'Workspace not found or access denied.' });
    try {
      await documents.getRoom(workspaceId, fileId);
    } catch {
      return void res.status(503).json({
        error:
          'Document storage is unavailable. Check the server configuration and database migration.',
      });
    }
    const now = Date.now();
    for (const [key, ticket] of tickets)
      if (ticket.expires <= now) tickets.delete(key);
    if (tickets.size >= 10_000)
      return void res
        .status(503)
        .json({ error: 'Collaboration is busy. Try again.' });
    const ticket = randomBytes(32).toString('base64url');
    tickets.set(ticket, {
      workspaceId,
      fileId,
      token,
      expires: now + ticketLifetime,
    });
    setTimeout(() => tickets.delete(ticket), ticketLifetime).unref();
    res.set('Cache-Control', 'no-store').json({ ticket });
  });

  router.get(
    '/:workspaceId/files/:fileId/status',
    requireAuth,
    async (req, res) => {
      const workspaceId =
        typeof req.params.workspaceId === 'string'
          ? req.params.workspaceId.toLowerCase()
          : '';
      const token = req.headers.authorization?.trim().split(/\s+/)[1];
      const fileId =
        typeof req.params.fileId === 'string'
          ? req.params.fileId.toLowerCase()
          : '';
      if (!uuid.test(workspaceId) || !uuid.test(fileId))
        return void res.status(400).json({ error: 'Invalid workspace ID.' });
      if (!token || !(await canAccessFile(token, workspaceId, fileId, true, true)))
        return void res
          .status(403)
          .json({ error: 'Workspace not found or access denied.' });
      try {
        const room = await documents.getRoom(workspaceId, fileId);
        res.set('Cache-Control', 'no-store').json(documents.status(room));
      } catch {
        res.status(503).json({ error: 'Document storage is unavailable.' });
      }
    },
  );

  function reject(socket: Duplex, status: string) {
    if (!socket.destroyed)
      socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
  }
  server.on(
    'upgrade',
    (request: IncomingMessage, socket: Duplex, head: Buffer) => {
      let url: URL;
      try {
        url = new URL(request.url ?? '', 'http://localhost');
      } catch {
        reject(socket, '400 Bad Request');
        return;
      }
      const match = /^\/collaboration\/([0-9a-f-]+)\/([0-9a-f-]+)$/.exec(
        url.pathname,
      );
      const workspaceId = match?.[1];
      const fileId = match?.[2];
      if (
        !workspaceId ||
        !uuid.test(workspaceId) ||
        !fileId ||
        !uuid.test(fileId) ||
        request.headers.origin !== allowedOrigin
      ) {
        reject(socket, '403 Forbidden');
        return;
      }
      const key = url.searchParams.get('ticket') ?? '';
      const ticket = tickets.get(key);
      tickets.delete(key);
      if (
        !ticket ||
        ticket.workspaceId !== workspaceId ||
        ticket.fileId !== fileId ||
        ticket.expires <= Date.now()
      ) {
        reject(socket, '401 Unauthorized');
        return;
      }
      socket.pause();
      socket.on('error', () => socket.destroy());
      void (async () => {
        if (
          !(await canAccessFile(ticket.token, workspaceId, fileId)) ||
          socket.destroyed
        ) {
          reject(socket, '403 Forbidden');
          return;
        }
        sockets.handleUpgrade(request, socket, head, (connection) => {
          documents.cancelEviction(workspaceId, fileId);
          setupWSConnection(connection, request, {
            docName: `workspace:${workspaceId}:file:${fileId}`,
          });
          let checking = false;
          const interval = setInterval(() => {
            if (checking) return;
            checking = true;
            void canAccessFile(ticket.token, workspaceId, fileId).then(
              (allowed) => {
                checking = false;
                if (!allowed)
                  connection.close(4403, 'Access expired or revoked');
              },
            );
          }, recheckInterval);
          connection.on('close', () => {
            clearInterval(interval);
            void documents.flushIfIdle(workspaceId, fileId);
          });
          socket.resume();
        });
      })();
    },
  );
  return {
    router,
    stats: () => ({
      activeSockets: sockets.clients.size,
      activeTickets: tickets.size,
      ...documents.stats(),
      execution: getExecutionStats(),
    }),
    close: async () => {
      tickets.clear();
      accessCache.clear();
      for (const client of sockets.clients) client.terminate();
      sockets.close();
      return documents.shutdown();
    },
  };
}
