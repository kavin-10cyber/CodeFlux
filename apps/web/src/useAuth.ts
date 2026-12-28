import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  clearLegacySession,
  getAuthClient,
  initializeAuth,
  isAuthConfigured,
  verifyBackendSession,
} from './auth';

export function useAuth(enabled = true) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isAuthConfigured);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled || !isAuthConfigured) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    async function start() {
      try {
        const client = await getAuthClient();
        if (cancelled) return;
        const { data } = client.auth.onAuthStateChange((_event, next) => {
          if (!cancelled) setSession(next);
        });
        unsubscribe = () => data.subscription.unsubscribe();
        const initial = await initializeAuth(client);
        if (!cancelled) setSession(initial);
      } catch {
        if (!cancelled)
          setError('Could not restore your session. Please sign in again.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void start();
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [enabled]);

  const signIn = useCallback(async (email: string, password: string) => {
    setError(null);
    setNotice(null);
    const client = await getAuthClient();
    const { error: authError } = await client.auth.signInWithPassword({
      email,
      password,
    });
    if (authError) throw authError;
    clearLegacySession();
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    setError(null);
    setNotice(null);
    const client = await getAuthClient();
    const { data, error: authError } = await client.auth.signUp({
      email,
      password,
    });
    if (authError) throw authError;
    if (data.session) clearLegacySession();
    else
      setNotice(
        'If this address can be registered, check your email for a confirmation link.',
      );
  }, []);

  const signOut = useCallback(async () => {
    setError(null);
    setNotice(null);
    try {
      const client = await getAuthClient();
      const { error: authError } = await client.auth.signOut({
        scope: 'local',
      });
      if (authError) throw authError;
      clearLegacySession();
    } catch {
      setError('Could not sign out. Check your connection and try again.');
    }
  }, []);

  const verifyWithServer = useCallback(async () => {
    const client = await getAuthClient();
    const { data, error: authError } = await client.auth.getSession();
    if (authError) throw authError;
    if (!data.session)
      throw new Error('Sign in first to verify your backend session.');
    return verifyBackendSession(data.session.access_token);
  }, []);

  return {
    user: session?.user
      ? { id: session.user.id, email: session.user.email ?? null }
      : null,
    loading,
    error,
    notice,
    isConfigured: isAuthConfigured,
    setError,
    setNotice,
    signIn,
    signUp,
    signOut,
    verifyWithServer,
  };
}
