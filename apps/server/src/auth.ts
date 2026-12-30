import {
  createHash,
  createHmac,
  createPublicKey,
  timingSafeEqual,
  verify as verifySignature,
  type JsonWebKey,
  type KeyObject,
} from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface AuthenticatedUser {
  id: string;
  email: string | null;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

export interface SupabaseAuthConfig {
  url: string;
  anonKey: string;
  jwtSecret?: string;
}

type CacheEntry = {
  user: AuthenticatedUser;
  expires: number;
};

type JwksEntry = {
  kid: string;
  key: KeyObject;
  alg?: string;
};

const maxTokenCacheSize = 10_000;
const tokenCache = new Map<string, CacheEntry>();
const jwksCache = new Map<
  string,
  { keys: JwksEntry[]; fetchedAt: number; lastAttemptAt: number }
>();
const jwksTtlMs = 10 * 60_000;
const jwksRetryCooldownMs = 30_000;

function readPositiveIntEnv(name: string, fallback: number, max: number): number {
  const raw = process.env[name];
  if (!raw || !/^\d+$/.test(raw.trim())) return fallback;
  return Math.min(Math.max(Number(raw.trim()), 0), max);
}

function getAuthCacheTtlMs(): number {
  return readPositiveIntEnv('AUTH_CACHE_TTL_MS', 30_000, 300_000);
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function pruneTokenCache(now: number): void {
  for (const [key, entry] of tokenCache) {
    if (entry.expires <= now) tokenCache.delete(key);
  }
  while (tokenCache.size >= maxTokenCacheSize) {
    const oldest = tokenCache.keys().next().value;
    if (!oldest) break;
    tokenCache.delete(oldest);
  }
}

export function clearAuthCaches(): void {
  tokenCache.clear();
  jwksCache.clear();
}

export function getSupabaseAuthConfig(): SupabaseAuthConfig {
  const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const anonKey = (process.env.SUPABASE_ANON_KEY ?? '').trim();
  const jwtSecret = (process.env.SUPABASE_JWT_SECRET ?? '').trim() || undefined;
  return { url, anonKey, jwtSecret };
}

export function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const text = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed: unknown = JSON.parse(text);
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function validateJwtClaims(
  payload: Record<string, unknown>,
  config: SupabaseAuthConfig,
): AuthenticatedUser | null {
  const nowSec = Math.floor(Date.now() / 1000);
  if (typeof payload.sub !== 'string' || !payload.sub) return null;
  if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
    return null;
  }
  if (payload.exp <= nowSec) return null;
  if (
    typeof payload.nbf === 'number' &&
    Number.isFinite(payload.nbf) &&
    payload.nbf > nowSec + 5
  ) {
    return null;
  }
  if (typeof payload.iss === 'string' && config.url) {
    const expectedIss = `${config.url}/auth/v1`;
    if (payload.iss !== expectedIss && payload.iss !== config.url) {
      return null;
    }
  }
  return {
    id: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : null,
  };
}

function verifyHs256(
  signingInput: string,
  signatureB64: string,
  secret: string,
): boolean {
  const expected = createHmac('sha256', secret).update(signingInput).digest();
  let actual: Buffer;
  try {
    actual = Buffer.from(signatureB64, 'base64url');
  } catch {
    return false;
  }
  if (expected.length !== actual.length) return false;
  return timingSafeEqual(expected, actual);
}

async function getJwksKeys(
  config: SupabaseAuthConfig,
  forceRefresh = false,
): Promise<JwksEntry[] | null> {
  if (!config.url) return null;
  const now = Date.now();
  const cached = jwksCache.get(config.url);
  if (cached && !forceRefresh && now - cached.fetchedAt < jwksTtlMs) {
    return cached.keys;
  }
  if (cached && now - cached.lastAttemptAt < jwksRetryCooldownMs) {
    return cached.keys;
  }
  if (cached) {
    cached.lastAttemptAt = now;
  } else {
    jwksCache.set(config.url, { keys: [], fetchedAt: 0, lastAttemptAt: now });
  }
  try {
    const response = await fetch(
      `${config.url}/auth/v1/.well-known/jwks.json`,
      { signal: AbortSignal.timeout(3000) },
    );
    if (!response.ok) return cached?.keys.length ? cached.keys : null;
    const body = (await response.json()) as { keys?: unknown };
    if (!Array.isArray(body.keys)) {
      return cached?.keys.length ? cached.keys : null;
    }
    const keys: JwksEntry[] = [];
    for (const raw of body.keys) {
      if (typeof raw !== 'object' || raw === null) continue;
      const entry = raw as JsonWebKey & { kid?: unknown; alg?: unknown };
      if (typeof entry.kid !== 'string' || !entry.kid) continue;
      try {
        keys.push({
          kid: entry.kid,
          key: createPublicKey({ key: entry, format: 'jwk' }),
          alg: typeof entry.alg === 'string' ? entry.alg : undefined,
        });
      } catch {
        // Ignore unsupported JWK entries.
      }
    }
    jwksCache.set(config.url, { keys, fetchedAt: now, lastAttemptAt: now });
    return keys;
  } catch {
    return cached?.keys.length ? cached.keys : null;
  }
}

async function tryVerifyJwtLocally(
  token: string,
  config: SupabaseAuthConfig,
): Promise<{ handled: true; user: AuthenticatedUser | null } | { handled: false }> {
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    return { handled: false };
  }
  const header = decodeBase64UrlJson(parts[0]);
  const payload = decodeBase64UrlJson(parts[1]);
  if (!header || !payload) return { handled: false };
  const alg = typeof header.alg === 'string' ? header.alg : '';
  const signingInput = `${parts[0]}.${parts[1]}`;

  if (alg === 'HS256') {
    if (!config.jwtSecret) return { handled: false };
    if (!verifyHs256(signingInput, parts[2], config.jwtSecret)) {
      return { handled: true, user: null };
    }
    return { handled: true, user: validateJwtClaims(payload, config) };
  }

  if (alg === 'ES256' || alg === 'RS256') {
    const kid = typeof header.kid === 'string' ? header.kid : '';
    if (!kid) return { handled: false };
    let keys = await getJwksKeys(config);
    let match = keys?.find((entry) => entry.kid === kid);
    if (!match) {
      keys = await getJwksKeys(config, true);
      match = keys?.find((entry) => entry.kid === kid);
    }
    if (!match) return { handled: false };
    let signature: Buffer;
    try {
      signature = Buffer.from(parts[2], 'base64url');
    } catch {
      return { handled: true, user: null };
    }
    const ok = verifySignature(
      'sha256',
      Buffer.from(signingInput),
      alg === 'ES256'
        ? { key: match.key, dsaEncoding: 'ieee-p1363' }
        : match.key,
      signature,
    );
    if (!ok) return { handled: true, user: null };
    return { handled: true, user: validateJwtClaims(payload, config) };
  }

  return { handled: false };
}

export async function verifySupabaseToken(
  token: string,
  config: SupabaseAuthConfig,
  options: { useCache?: boolean } = {},
): Promise<AuthenticatedUser | null> {
  const local = await tryVerifyJwtLocally(token, config);
  if (local.handled) return local.user;

  const ttlMs = options.useCache ? getAuthCacheTtlMs() : 0;
  const cacheKey = ttlMs > 0 ? hashToken(token) : '';
  if (cacheKey) {
    const cached = tokenCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
      return cached.user;
    }
    if (cached) tokenCache.delete(cacheKey);
  }

  const response = await fetch(`${config.url}/auth/v1/user`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: config.anonKey,
    },
    signal: AbortSignal.timeout(5000),
  });

  if (response.status === 401 || response.status === 403) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Supabase Auth responded with HTTP ${response.status}`);
  }

  const data = (await response.json()) as { id?: unknown; email?: unknown };
  if (typeof data.id !== 'string' || !data.id) {
    return null;
  }
  const user: AuthenticatedUser = {
    id: data.id,
    email: typeof data.email === 'string' ? data.email : null,
  };
  if (cacheKey && ttlMs > 0) {
    const now = Date.now();
    if (tokenCache.size >= maxTokenCacheSize) pruneTokenCache(now);
    tokenCache.set(cacheKey, { user, expires: now + ttlMs });
  }
  return user;
}

export function createRequireAuth(config: SupabaseAuthConfig) {
  return async function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    if (!config.url || !config.anonKey) {
      res.status(503).json({
        error: 'Authentication service is not configured on the server.',
      });
      return;
    }

    const token = extractBearerToken(req.headers.authorization);
    if (!token) {
      res.status(401).json({
        error: 'Missing or invalid Authorization Bearer token.',
      });
      return;
    }

    try {
      const user = await verifySupabaseToken(token, config, { useCache: true });
      if (!user) {
        res.status(401).json({ error: 'Invalid or expired access token.' });
        return;
      }
      req.user = user;
      next();
    } catch {
      res.status(502).json({
        error: 'Unable to verify authentication token with identity provider.',
      });
    }
  };
}
