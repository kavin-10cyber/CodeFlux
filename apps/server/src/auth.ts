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
}

export function getSupabaseAuthConfig(): SupabaseAuthConfig {
  const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const anonKey = (process.env.SUPABASE_ANON_KEY ?? '').trim();
  return { url, anonKey };
}

export function extractBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }
  return parts[1];
}

export async function verifySupabaseToken(
  token: string,
  config: SupabaseAuthConfig,
): Promise<AuthenticatedUser | null> {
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
  return {
    id: data.id,
    email: typeof data.email === 'string' ? data.email : null,
  };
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
      const user = await verifySupabaseToken(token, config);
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
