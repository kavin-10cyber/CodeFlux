import 'dotenv/config';
import { createServer } from 'node:http';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { createWorkspaceRouter } from './workspaces.js';
import { createCollaboration } from './collaboration.js';
import {
  createRequireAuth,
  getSupabaseAuthConfig,
  type AuthenticatedRequest,
} from './auth.js';

const port = Number(process.env.PORT ?? 4000);
const corsOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
const apiRateLimitPerMin = (() => {
  const raw = process.env.API_RATE_LIMIT_PER_MIN;
  if (!raw || !/^\d+$/.test(raw.trim())) return 600;
  return Math.min(Math.max(Number(raw.trim()), 0), 100_000);
})();

const apiRateWindows = new Map<string, number[]>();
const app = express();
app.use(cors({ origin: corsOrigin }));
app.use('/api', (req: Request, res: Response, next) => {
  if (apiRateLimitPerMin <= 0 || req.path === '/health') {
    next();
    return;
  }
  const now = Date.now();
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  if (apiRateWindows.size >= 10_000) {
    for (const [entryKey, times] of apiRateWindows) {
      if (!times.some((time) => now - time < 60_000)) {
        apiRateWindows.delete(entryKey);
      }
    }
    if (apiRateWindows.size >= 10_000 && !apiRateWindows.has(key)) {
      res.status(429).set('Retry-After', '10').json({
        error: 'Server is busy. Please try again shortly.',
      });
      return;
    }
  }
  const times = (apiRateWindows.get(key) ?? []).filter(
    (time) => now - time < 60_000,
  );
  if (times.length >= apiRateLimitPerMin) {
    res.status(429).set('Retry-After', '10').json({
      error: 'Too many requests. Please slow down and try again.',
    });
    return;
  }
  times.push(now);
  apiRateWindows.set(key, times);
  next();
});
app.use('/api/collaboration', express.json({ limit: '96kb' }));
app.use(express.json({ limit: '16kb' }));
const authConfig = getSupabaseAuthConfig();
const requireAuth = createRequireAuth(authConfig);
app.use('/api/workspaces', createWorkspaceRouter(authConfig, requireAuth));
app.get(
  '/api/auth/me',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    res.status(200).json({ user: req.user });
  },
);
const server = createServer(app);
const collaboration = createCollaboration(
  server,
  authConfig,
  requireAuth,
  corsOrigin,
);
app.use('/api/collaboration', collaboration.router);
app.get('/api/health', (_req: Request, res: Response) => {
  const memory = process.memoryUsage();
  res.status(200).json({
    status: 'ok',
    service: 'codeflux-server',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    memoryMb: Math.round(memory.rss / (1024 * 1024)),
    collaboration: collaboration.stats(),
  });
});
if (process.env.HOST) {
  server.listen(port, process.env.HOST, onListening);
} else {
  server.listen(port, onListening);
}
function onListening(): void {
  console.log(`CodeFlux server listening on http://localhost:${port}`);
}
let shuttingDown = false;
async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}; shutting down server...`);
  server.close();
  const saved = await collaboration.close();
  if (!saved) console.error('Shutdown could not save all workspace changes.');
  process.exit(saved ? 0 : 1);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
