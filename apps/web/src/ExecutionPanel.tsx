import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Doc } from 'yjs';
import type { Language } from './language-hints';
import { getAuthClient } from './auth';

const apiBase = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
type Result = {
  status: string;
  stdout: string;
  stderr: string;
  compileOutput: string;
  message: string;
  time: string | null;
  memory: number | null;
};

export function ExecutionPanel({
  workspaceId,
  fileId,
  document,
  language,
  enabled,
}: {
  workspaceId: string;
  fileId: string;
  document: Doc;
  language: Language;
  enabled: boolean;
}) {
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function run(event: FormEvent) {
    event.preventDefault();
    if (busy || !enabled) return;
    const source = document.getText('content').toString();
    if (!source.trim()) {
      setError('Write some code before running.');
      return;
    }
    if (
      new TextEncoder().encode(source).length > 32 * 1024 ||
      new TextEncoder().encode(input).length > 8 * 1024
    ) {
      setError('Code must be at most 32 KiB and input at most 8 KiB.');
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const client = await getAuthClient();
      const { data, error: authError } = await client.auth.getSession();
      if (authError || !data.session)
        throw new Error('Your session has expired. Please sign in again.');
      const response = await fetch(
        `${apiBase}/api/collaboration/${encodeURIComponent(workspaceId)}/files/${encodeURIComponent(fileId)}/execute`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${data.session.access_token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ source, language, stdin: input }),
          signal: request.signal,
        },
      );
      const body = (await response.json()) as Result & { error?: string };
      if (!response.ok) throw new Error(body.error || 'Unable to run code.');
      if (!request.signal.aborted) setResult(body);
    } catch (cause) {
      if (!request.signal.aborted)
        setError(
          cause instanceof Error ? cause.message : 'Unable to run code.',
        );
    } finally {
      if (!request.signal.aborted) {
        setBusy(false);
        controller.current = null;
      }
    }
  }

  function cancelRun() {
    controller.current?.abort();
    controller.current = null;
    setBusy(false);
    setError('Execution canceled.');
  }

  return (
    <div className="execution-panel">
      <p className="execution-note">
        Run the current file as {language}. Code and input are sent to the
        configured execution service. Output is visible only in this tab.
      </p>
      <form onSubmit={(event) => void run(event)}>
        <button type="submit" disabled={!enabled || busy}>
          {busy ? (
            'Running…'
          ) : (
            <>
              <span aria-hidden="true">▶</span> Run code
            </>
          )}
        </button>
        {busy && (
          <button
            type="button"
            className="toolbar-button"
            onClick={cancelRun}
          >
            Cancel
          </button>
        )}
        <label htmlFor="execution-input">
          Standard input <span>Optional</span>
        </label>
        <textarea
          id="execution-input"
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Input for your program"
          rows={2}
          maxLength={8192}
        />
      </form>
      {busy && <p role="status">Running code…</p>}
      {error && (
        <p className="execution-error" role="alert">
          {error}
        </p>
      )}
      {result && (
        <div className="execution-result" aria-live="polite">
          <p>
            <strong>{result.status}</strong>
            {result.time !== null && ` · ${result.time}s`}
            {result.memory !== null && ` · ${result.memory} KB`}
          </p>
          {result.compileOutput && (
            <>
              <h3>Compiler output</h3>
              <pre>{result.compileOutput}</pre>
            </>
          )}
          {result.stdout && (
            <>
              <h3>Output</h3>
              <pre>{result.stdout}</pre>
            </>
          )}
          {result.stderr && (
            <>
              <h3>Errors</h3>
              <pre>{result.stderr}</pre>
            </>
          )}
          {result.message && (
            <>
              <h3>Service message</h3>
              <pre>{result.message}</pre>
            </>
          )}
          {!result.stdout &&
            !result.stderr &&
            !result.compileOutput &&
            !result.message && <p>Program finished without output.</p>}
        </div>
      )}
      {!result && !busy && !error && (
        <div className="execution-empty">
          <span aria-hidden="true">&gt;_</span>
          <strong>Ready when you are</strong>
          <p>Your program’s output will appear here.</p>
        </div>
      )}
    </div>
  );
}
