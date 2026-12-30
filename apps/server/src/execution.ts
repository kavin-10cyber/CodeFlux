import type { RequestHandler } from 'express';
import { setTimeout as sleep } from 'node:timers/promises';
import type { AuthenticatedRequest } from './auth.js';

const languages: Record<string, number> = {
  c: 50,
  cpp: 54,
  java: 62,
  javascript: 63,
  python: 71,
  typescript: 74,
};

function readBoundedIntEnv(
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = process.env[name];
  if (!raw || !/^\d+$/.test(raw.trim())) return fallback;
  return Math.min(Math.max(Number(raw.trim()), min), max);
}

const maxConcurrent = readBoundedIntEnv('JUDGE0_MAX_CONCURRENT', 4, 1, 200);
const maxQueue = readBoundedIntEnv('JUDGE0_MAX_QUEUE', 25, 0, 500);
const queueWaitMs = readBoundedIntEnv(
  'JUDGE0_QUEUE_WAIT_MS',
  15_000,
  500,
  60_000,
);
const maxRunsPerMinute = readBoundedIntEnv(
  'JUDGE0_MAX_RUNS_PER_MIN',
  10,
  1,
  120,
);
const pollIntervalsMs = [400, 700, 1000, 1500];

const activeUsers = new Set<string>();
const recentRuns = new Map<string, number[]>();
const maxSourceBytes = 32 * 1024;
const maxInputBytes = 8 * 1024;

type Waiter = {
  resolve: (acquired: boolean) => void;
  cleanup: () => void;
};

let activeRunning = 0;
const waitQueue: Waiter[] = [];

function acquireSlot(signal: AbortSignal): Promise<boolean> {
  if (activeRunning < maxConcurrent) {
    activeRunning++;
    return Promise.resolve(true);
  }
  if (waitQueue.length >= maxQueue) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (acquired: boolean) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
      const index = waitQueue.indexOf(waiter);
      if (index !== -1) waitQueue.splice(index, 1);
      resolve(acquired);
    };
    const onAbort = () => finish(false);
    const timer = setTimeout(() => finish(false), queueWaitMs);
    const waiter: Waiter = {
      resolve: (acquired) => finish(acquired),
      cleanup: () => finish(false),
    };
    signal.addEventListener('abort', onAbort, { once: true });
    waitQueue.push(waiter);
  });
}

function releaseSlot(): void {
  const next = waitQueue.shift();
  if (next) {
    next.resolve(true);
  } else {
    activeRunning = Math.max(0, activeRunning - 1);
  }
}

export function getExecutionStats() {
  return {
    active: activeRunning,
    queued: waitQueue.length,
    maxConcurrent,
    maxQueue,
  };
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.body) throw new Error('Empty response');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 256 * 1024) throw new Error('Response too large');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
}

function providerUrl(): string | null {
  const configured = (process.env.JUDGE0_URL || '').trim();
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (url.username || url.password || url.search || url.hash) return null;
    if (
      url.protocol !== 'https:' &&
      !(
        url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      )
    )
      return null;
    return url.toString().replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function decoded(value: unknown): string {
  if (typeof value !== 'string') return '';
  const text = Buffer.from(value, 'base64').toString('utf8');
  return text.length > 32_000
    ? text.slice(0, 32_000) + '\n[Output truncated]'
    : text;
}

export function createExecutionHandler(): RequestHandler {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const userId = (req as AuthenticatedRequest).user?.id;
    const { source, language, stdin } = req.body ?? {};
    if (
      !userId ||
      typeof source !== 'string' ||
      !source.trim() ||
      typeof language !== 'string' ||
      !Object.hasOwn(languages, language) ||
      typeof stdin !== 'string' ||
      Buffer.byteLength(source) > maxSourceBytes ||
      Buffer.byteLength(stdin) > maxInputBytes
    ) {
      return void res.status(400).json({
        error:
          'Provide supported language, non-empty source (up to 32 KiB), and input (up to 8 KiB).',
      });
    }
    const base = providerUrl();
    if (!base)
      return void res
        .status(503)
        .json({ error: 'Code execution is not configured on the server.' });
    const now = Date.now();
    for (const [id, times] of recentRuns)
      if (!times.some((time) => now - time < 60_000)) recentRuns.delete(id);
    const times = (recentRuns.get(userId) ?? []).filter(
      (time) => now - time < 60_000,
    );
    if (
      activeUsers.has(userId) ||
      times.length >= maxRunsPerMinute ||
      recentRuns.size >= 10_000
    ) {
      return void res
        .status(429)
        .json({ error: 'Execution limit reached. Please wait and try again.' });
    }
    if (activeRunning >= maxConcurrent && waitQueue.length >= maxQueue) {
      return void res.status(429).json({
        error: 'Execution queue is busy. Please wait a moment and try again.',
      });
    }

    activeUsers.add(userId);
    const queueAbort = new AbortController();
    const onQueueClose = () => {
      if (!res.writableEnded) queueAbort.abort();
    };
    res.on('close', onQueueClose);
    let slotAcquired = false;
    try {
      slotAcquired = await acquireSlot(queueAbort.signal);
    } finally {
      res.off('close', onQueueClose);
    }
    if (!slotAcquired) {
      activeUsers.delete(userId);
      if (!res.headersSent && !res.destroyed && !queueAbort.signal.aborted) {
        res.status(429).json({
          error: 'Execution queue is busy. Please wait and try again.',
        });
      }
      return;
    }

    times.push(Date.now());
    recentRuns.set(userId, times);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 35_000);
    const onClose = () => {
      if (!res.writableEnded) abort.abort();
    };
    res.on('close', onClose);
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      const token = (process.env.JUDGE0_AUTH_TOKEN || '').trim();
      if (token) headers['X-Auth-Token'] = token;
      const rapidKey = (process.env.JUDGE0_RAPIDAPI_KEY || '').trim();
      const rapidHost = (process.env.JUDGE0_RAPIDAPI_HOST || '').trim();
      if (rapidKey && rapidHost) {
        headers['X-RapidAPI-Key'] = rapidKey;
        headers['X-RapidAPI-Host'] = rapidHost;
      }
      const configuredId =
        process.env[`JUDGE0_LANGUAGE_${language.toUpperCase()}_ID`];
      const languageId =
        configuredId && /^\d+$/.test(configuredId)
          ? Number(configuredId)
          : languages[language];
      const created = await fetch(
        `${base}/submissions?base64_encoded=true&wait=false`,
        {
          method: 'POST',
          headers,
          redirect: 'error',
          signal: abort.signal,
          body: JSON.stringify({
            language_id: languageId,
            source_code: Buffer.from(source).toString('base64'),
            stdin: Buffer.from(stdin).toString('base64'),
            cpu_time_limit: 2,
            wall_time_limit: 5,
            enable_network: false,
          }),
        },
      );
      if (!created.ok) throw new Error('Provider rejected submission');
      const submitted = await readJson(created);
      if (
        typeof submitted !== 'object' ||
        submitted === null ||
        !('token' in submitted) ||
        typeof submitted.token !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(submitted.token)
      )
        throw new Error('Invalid provider token');
      let pollAttempt = 0;
      while (!abort.signal.aborted) {
        const waitMs =
          pollIntervalsMs[Math.min(pollAttempt, pollIntervalsMs.length - 1)];
        pollAttempt++;
        await sleep(waitMs, undefined, { signal: abort.signal });
        const response = await fetch(
          `${base}/submissions/${encodeURIComponent(submitted.token)}?base64_encoded=true&fields=status,stdout,stderr,compile_output,message,time,memory`,
          { headers, redirect: 'error', signal: abort.signal },
        );
        if (!response.ok) throw new Error('Provider could not retrieve result');
        const result = await readJson(response);
        if (
          typeof result !== 'object' ||
          result === null ||
          !('status' in result) ||
          typeof result.status !== 'object' ||
          result.status === null ||
          !('id' in result.status) ||
          typeof result.status.id !== 'number'
        )
          throw new Error('Invalid provider result');
        if (result.status.id <= 2) continue;
        const row = result as Record<string, unknown>;
        const description =
          'description' in result.status &&
          typeof result.status.description === 'string'
            ? result.status.description.slice(0, 120)
            : 'Finished';
        return void res.json({
          status: description,
          stdout: decoded(row.stdout),
          stderr: decoded(row.stderr),
          compileOutput: decoded(row.compile_output),
          message: decoded(row.message),
          time: typeof row.time === 'string' ? row.time.slice(0, 40) : null,
          memory: typeof row.memory === 'number' ? row.memory : null,
        });
      }
      throw new Error('Timeout');
    } catch {
      if (!res.headersSent && !res.destroyed)
        res.status(502).json({
          error: abort.signal.aborted
            ? 'Execution timed out or was interrupted. Check the service before retrying.'
            : 'The execution service could not complete the request. Check its configuration and availability.',
        });
    } finally {
      clearTimeout(timer);
      res.off('close', onClose);
      activeUsers.delete(userId);
      releaseSlot();
    }
  };
}
