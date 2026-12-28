import 'dotenv/config';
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
const app = express();
app.use(cors({ origin: corsOrigin }));
app.use('/api/collaboration', express.json({ limit: '96kb' }));
app.use(express.json({ limit: '16kb' }));
const authConfig = getSupabaseAuthConfig();
const requireAuth = createRequireAuth(authConfig);
app.use('/api/workspaces', createWorkspaceRouter(authConfig, requireAuth));
app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'codeflux-server',
    timestamp: new Date().toISOString(),
  });
});
app.get(
  '/api/auth/me',
  requireAuth,
  (req: AuthenticatedRequest, res: Response) => {
    res.status(200).json({ user: req.user });
  },
);
const server = process.env.HOST
  ? app.listen(port, process.env.HOST, onListening)
  : app.listen(port, onListening);
const collaboration = createCollaboration(
  server,
  authConfig,
  requireAuth,
  corsOrigin,
);
app.use('/api/collaboration', collaboration.router);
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
