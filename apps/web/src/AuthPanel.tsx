import { useState, type FormEvent } from 'react';
import type { AuthUser } from './auth';

interface AuthPanelProps {
  user: AuthUser | null;
  loading: boolean;
  error: string | null;
  notice: string | null;
  isConfigured: boolean;
  requiresSignIn: boolean;
  onError: (message: string | null) => void;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (email: string, password: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onVerifyWithServer: () => Promise<AuthUser>;
  onBack: () => void;
}

export function AuthPanel({
  user,
  loading,
  error,
  notice,
  isConfigured,
  requiresSignIn,
  onError,
  onSignIn,
  onSignUp,
  onSignOut,
  onVerifyWithServer,
  onBack,
}: AuthPanelProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [serverStatus, setServerStatus] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onError(null);
    setServerStatus(null);
    if (!email.trim() || !password) {
      onError('Enter both your email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'signin') {
        await onSignIn(email.trim(), password);
      } else {
        await onSignUp(email.trim(), password);
      }
      setPassword('');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVerify() {
    onError(null);
    setServerStatus('Verifying token with server…');
    try {
      const verified = await onVerifyWithServer();
      setServerStatus(
        `Backend verified session for ${verified.email ?? verified.id}.`,
      );
    } catch (err) {
      setServerStatus(null);
      onError(
        err instanceof Error ? err.message : 'Backend verification failed.',
      );
    }
  }

  return (
    <main className="auth-page page-width">
      <div className="breadcrumbs">
        <button onClick={onBack}>Home</button>
        <span>/</span>
        <span>Account</span>
      </div>
      <section className="auth-card" aria-label="Authentication">
        <p className="section-kicker">
          <span className="kicker-line" /> SUPABASE AUTH
        </p>
        {loading ? (
          <p className="auth-muted" role="status">
            Restoring session…
          </p>
        ) : user ? (
          <>
            <h1>
              Signed in to <em>CodeFlux.</em>
            </h1>
            <p className="auth-muted">
              Active account: <strong>{user.email ?? user.id}</strong>
            </p>
            {serverStatus && (
              <div className="auth-verified" role="status">
                {serverStatus}
              </div>
            )}
            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
            <div className="auth-actions">
              <button
                type="button"
                className="button button-primary"
                onClick={() => void handleVerify()}
              >
                Verify backend session
              </button>
              <button
                type="button"
                className="button auth-secondary-button"
                onClick={() => void onSignOut()}
              >
                Sign out
              </button>
            </div>
          </>
        ) : (
          <>
            <h1>
              {mode === 'signin' ? (
                <>
                  Welcome <em>back.</em>
                </>
              ) : (
                <>
                  Create your <em>account.</em>
                </>
              )}
            </h1>
            {requiresSignIn && (
              <div className="auth-notice" role="note">
                Sign in to open your workspaces.
              </div>
            )}
            {!isConfigured && (
              <div className="auth-notice" role="note">
                <strong>Auth not configured locally.</strong> Set{' '}
                <code>VITE_SUPABASE_URL</code> and{' '}
                <code>VITE_SUPABASE_ANON_KEY</code> in{' '}
                <code>apps/web/.env</code> (and matching server variables in{' '}
                <code>apps/server/.env</code>) to enable sign-in.
              </div>
            )}
            <div className="auth-tabs" role="tablist" aria-label="Auth mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signin'}
                className={mode === 'signin' ? 'auth-tab active' : 'auth-tab'}
                onClick={() => {
                  setMode('signin');
                  onError(null);
                }}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'signup'}
                className={mode === 'signup' ? 'auth-tab active' : 'auth-tab'}
                onClick={() => {
                  setMode('signup');
                  onError(null);
                }}
              >
                Create account
              </button>
            </div>
            {notice && (
              <div className="auth-verified" role="status">
                {notice}
              </div>
            )}
            {error && (
              <div className="auth-error" role="alert">
                {error}
              </div>
            )}
            <form className="auth-form" onSubmit={(e) => void handleSubmit(e)}>
              <label>
                <span>Email</span>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  disabled={!isConfigured || submitting}
                  required
                />
              </label>
              <label>
                <span>Password</span>
                <input
                  type="password"
                  autoComplete={
                    mode === 'signin' ? 'current-password' : 'new-password'
                  }
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 6 characters"
                  disabled={!isConfigured || submitting}
                  minLength={mode === 'signup' ? 6 : undefined}
                  required
                />
              </label>
              <button
                type="submit"
                className="button button-primary"
                disabled={!isConfigured || submitting}
              >
                {submitting
                  ? 'Please wait…'
                  : mode === 'signin'
                    ? 'Sign in'
                    : 'Create account'}
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}
