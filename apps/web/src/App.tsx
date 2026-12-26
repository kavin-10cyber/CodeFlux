import { useEffect, useState } from 'react';
import './App.css';

interface HealthResponse {
  status: string;
  service: string;
  timestamp: string;
}

type HealthState =
  | { kind: 'loading' }
  | { kind: 'ok'; data: HealthResponse }
  | { kind: 'error'; message: string };

const apiBaseUrl = import.meta.env.VITE_API_URL ?? '';

export function App() {
  const [health, setHealth] = useState<HealthState>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();

    async function checkHealth() {
      try {
        const response = await fetch(`${apiBaseUrl}/api/health`, {
          signal: controller.signal,
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = (await response.json()) as HealthResponse;
        setHealth({ kind: 'ok', data });
      } catch (error) {
        if (controller.signal.aborted) {
          return;
        }
        const message =
          error instanceof Error ? error.message : 'Unable to reach backend';
        setHealth({ kind: 'error', message });
      }
    }

    void checkHealth();
    return () => controller.abort();
  }, []);

  return (
    <main className="page">
      <section className="card">
        <p className="eyebrow">Project 1433 · Development Environment</p>
        <h1>CodeFlux</h1>
        <p className="description">
          Real-time collaborative code editor foundation (React + Vite +
          TypeScript).
        </p>

        <div className="status-box" role="status" aria-live="polite">
          <span className="status-label">Backend health</span>
          {health.kind === 'loading' && (
            <span className="badge badge-neutral">Checking…</span>
          )}
          {health.kind === 'ok' && (
            <span className="badge badge-ok">
              Connected ({health.data.service})
            </span>
          )}
          {health.kind === 'error' && (
            <span className="badge badge-error">
              Unavailable ({health.message})
            </span>
          )}
        </div>

        <p className="note">
          Not yet implemented: authentication, workspaces, Monaco editor, Yjs
          real-time collaboration, persistence, snapshots, and code execution.
        </p>
      </section>
    </main>
  );
}
