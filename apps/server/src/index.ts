import 'dotenv/config';
import cors from 'cors';
import express, { type Request, type Response } from 'express';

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

const server = app.listen(port, () => {
  console.log(`CodeFlux server listening on http://localhost:${port}`);
});

function shutdown(signal: string): void {
  console.log(`Received ${signal}; shutting down server...`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
