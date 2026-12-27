import 'dotenv/config';
import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { WebSocketServer } from 'ws';
import { setupWSConnection } from '@y/websocket-server/utils';

const port = Number(process.env.PORT ?? 4000);
const corsOrigin = process.env.CORS_ORIGIN ?? 'http://localhost:5173';

const app = express();

app.use(
  cors({
    origin: corsOrigin,
  }),
);
app.use(express.json());

app.get('/api/health', (_req: Request, res: Response) => {
  res.status(200).json({
    status: 'ok',
    service: 'codeflux-server',
    timestamp: new Date().toISOString(),
  });
});

// The unauthenticated prototype must only run when explicitly requested locally.
const devCollaboration =
  process.argv.includes('--dev-collab') &&
  process.env.NODE_ENV !== 'production';
const devOrigin = process.env.DEV_COLLAB_ORIGIN ?? 'http://localhost:5173';
if (devCollaboration) {
  let parsed: URL;
  try {
    parsed = new URL(devOrigin);
  } catch {
    throw new Error('DEV_COLLAB_ORIGIN must be an HTTP localhost origin');
  }
  if (
    parsed.protocol !== 'http:' ||
    !['localhost', '127.0.0.1'].includes(parsed.hostname) ||
    parsed.origin !== devOrigin
  ) {
    throw new Error('DEV_COLLAB_ORIGIN must be an HTTP localhost origin');
  }
}
const host = devCollaboration ? '127.0.0.1' : process.env.HOST;
const server = host
  ? app.listen(port, host, onListening)
  : app.listen(port, onListening);

function onListening(): void {
  console.log(`CodeFlux server listening on http://localhost:${port}`);
  if (devCollaboration)
    console.log('Development-only collaboration enabled on localhost.');
}

const websocketServer = new WebSocketServer({
  noServer: true,
  maxPayload: 1024 * 1024,
});
server.on('upgrade', (request, socket, head) => {
  // This is not authentication. Keep the prototype local and limited to Vite's origin.
  if (!devCollaboration || request.url !== '/collaboration/sample') {
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  if (request.headers.origin !== devOrigin) {
    socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  websocketServer.handleUpgrade(request, socket, head, (connection) => {
    setupWSConnection(connection, request, { docName: 'sample' });
  });
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}; shutting down server...`);
  for (const client of websocketServer.clients) client.terminate();
  websocketServer.close();
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
