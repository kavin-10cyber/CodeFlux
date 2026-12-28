import type { Session, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '')
  .trim()
  .replace(/\/+$/, '');
const supabaseKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();
const apiBase = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
const legacyStorageKey = 'codeflux.auth.session';

export interface AuthUser {
  id: string;
  email: string | null;
}

function validUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' ||
      (url.protocol === 'http:' &&
        ['localhost', '127.0.0.1'].includes(url.hostname))
    );
  } catch {
    return false;
  }
}

export const isAuthConfigured = Boolean(supabaseKey && validUrl(supabaseUrl));
let clientPromise: Promise<SupabaseClient> | undefined;
let initialization: Promise<Session | null> | undefined;

export function getAuthClient(): Promise<SupabaseClient> {
  if (!isAuthConfigured)
    return Promise.reject(new Error('Authentication is not configured.'));
  clientPromise ??= import('@supabase/supabase-js')
    .then(({ createClient }) =>
      createClient(supabaseUrl, supabaseKey, {
        auth: {
          autoRefreshToken: true,
          persistSession: true,
          detectSessionInUrl: true,
        },
      }),
    )
    .catch((error: unknown) => {
      clientPromise = undefined;
      throw error;
    });
  return clientPromise;
}

function readLegacySession(): {
  access_token: string;
  refresh_token: string;
} | null {
  try {
    const raw = localStorage.getItem(legacyStorageKey);
    if (!raw) return null;
    const legacy = JSON.parse(raw) as {
      accessToken?: unknown;
      refreshToken?: unknown;
    };
    return typeof legacy.accessToken === 'string' &&
      typeof legacy.refreshToken === 'string'
      ? { access_token: legacy.accessToken, refresh_token: legacy.refreshToken }
      : null;
  } catch {
    return null;
  }
}

export function clearLegacySession(): void {
  try {
    localStorage.removeItem(legacyStorageKey);
  } catch {
    /* Storage can be unavailable. */
  }
}

// Share initialization across StrictMode mounts; lock migration across browser tabs.
export function initializeAuth(
  client: SupabaseClient,
): Promise<Session | null> {
  initialization ??= (async () => {
    const migrate = async () => {
      const { data, error } = await client.auth.getSession();
      if (error) throw error;
      if (data.session) {
        clearLegacySession();
        return data.session;
      }
      const legacy = readLegacySession();
      if (!legacy) return null;
      const migrated = await client.auth.setSession(legacy);
      if (migrated.error) return null;
      clearLegacySession();
      return migrated.data.session;
    };
    return navigator.locks
      ? navigator.locks.request('codeflux.auth.migration', migrate)
      : migrate();
  })();
  void initialization.then(
    () => {
      initialization = undefined;
    },
    () => {
      initialization = undefined;
    },
  );
  return initialization;
}

export async function verifyBackendSession(
  accessToken: string,
): Promise<AuthUser> {
  const response = await fetch(`${apiBase}/api/auth/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const body = (await response.json()) as { user?: AuthUser; error?: string };
  if (!response.ok || !body.user)
    throw new Error(body.error || 'Backend rejected the access token.');
  return body.user;
}
