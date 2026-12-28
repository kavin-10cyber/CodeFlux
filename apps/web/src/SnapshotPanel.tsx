import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Doc } from 'yjs';
import {
  createSnapshot,
  documentHash,
  listSnapshots,
  readSnapshot,
  restoreSnapshot,
  type Snapshot,
  type SnapshotCursor,
} from './snapshots';

interface Props {
  workspaceId: string;
  fileId: string;
  fileName: string;
  document: Doc | null;
  canModify: boolean;
  onRestoring: (value: boolean) => void;
  onClose: () => void;
}
const previewLimit = 200_000;
export function SnapshotPanel({
  workspaceId,
  fileId,
  fileName,
  document,
  canModify,
  onRestoring,
  onClose,
}: Props) {
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [nextCursor, setNextCursor] = useState<SnapshotCursor | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<{
    snapshot: Snapshot;
    content: string;
  } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const previewRequest = useRef(0);
  const listRequest = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    const counter = previewRequest;
    const listCounter = listRequest;
    const currentRequest = ++listCounter.current;
    listSnapshots(workspaceId, fileId, controller.signal)
      .then((result) => {
        if (
          !controller.signal.aborted &&
          currentRequest === listCounter.current
        ) {
          setSnapshots(result.snapshots);
          setNextCursor(result.nextCursor);
        }
      })
      .catch((err: unknown) => {
        if (
          !controller.signal.aborted &&
          currentRequest === listCounter.current
        )
          setError(
            err instanceof Error ? err.message : 'Could not load snapshots.',
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      mounted.current = false;
      counter.current++;
      listCounter.current++;
      controller.abort();
    };
  }, [workspaceId, fileId]);

  async function refresh(reportError = true) {
    const currentRequest = ++listRequest.current;
    setRefreshing(true);
    try {
      const result = await listSnapshots(workspaceId, fileId);
      if (mounted.current && currentRequest === listRequest.current) {
        setSnapshots(result.snapshots);
        setNextCursor(result.nextCursor);
      }
    } catch {
      if (
        mounted.current &&
        reportError &&
        currentRequest === listRequest.current
      )
        setError(
          'The action completed, but the snapshot list could not be refreshed. Reopen the panel to check.',
        );
    } finally {
      if (mounted.current && currentRequest === listRequest.current)
        setRefreshing(false);
    }
  }
  async function loadMore() {
    if (!nextCursor || busy || loadingMore || refreshing) return;
    const currentRequest = ++listRequest.current;
    setLoadingMore(true);
    setError('');
    try {
      const result = await listSnapshots(
        workspaceId,
        fileId,
        undefined,
        nextCursor,
      );
      if (mounted.current && currentRequest === listRequest.current) {
        setSnapshots((previous) => {
          const existing = new Set(previous.map((item) => item.id));
          return [
            ...previous,
            ...result.snapshots.filter((item) => !existing.has(item.id)),
          ];
        });
        setNextCursor(result.nextCursor);
      }
    } catch (err) {
      if (mounted.current && currentRequest === listRequest.current)
        setError(
          err instanceof Error
            ? err.message
            : 'Could not load older snapshots.',
        );
    } finally {
      if (mounted.current && currentRequest === listRequest.current)
        setLoadingMore(false);
    }
  }
  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!document || !canModify || busy || loading || loadingMore || refreshing)
      return;
    setBusy(true);
    listRequest.current++;
    setError('');
    setNotice('');
    try {
      const expectedHash = await documentHash(document);
      await createSnapshot(workspaceId, fileId, label.trim(), expectedHash);
      if (mounted.current) {
        setLabel('');
        setNotice('Snapshot created.');
      }
      void refresh();
    } catch (err) {
      if (mounted.current)
        setError(
          err instanceof Error ? err.message : 'Could not create snapshot.',
        );
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  async function handlePreview(snapshot: Snapshot) {
    const request = ++previewRequest.current;
    setPreviewLoading(true);
    setError('');
    setNotice('');
    setPreview(null);
    try {
      const result = await readSnapshot(workspaceId, fileId, snapshot.id);
      if (mounted.current && request === previewRequest.current)
        setPreview(result);
    } catch (err) {
      if (mounted.current && request === previewRequest.current)
        setError(
          err instanceof Error ? err.message : 'Could not open snapshot.',
        );
    } finally {
      if (mounted.current && request === previewRequest.current)
        setPreviewLoading(false);
    }
  }
  async function handleRestore() {
    if (
      !document ||
      !canModify ||
      !preview ||
      busy ||
      loadingMore ||
      refreshing
    )
      return;
    if (
      !window.confirm(
        'Restore this snapshot for everyone? Current text will be replaced. A safety snapshot will be created first. Concurrent or offline edits can still merge afterward.',
      )
    )
      return;
    setBusy(true);
    listRequest.current++;
    onRestoring(true);
    setError('');
    setNotice('');
    try {
      const expectedHash = await documentHash(document);
      const result = await restoreSnapshot(
        workspaceId,
        fileId,
        preview.snapshot.id,
        expectedHash,
      );
      if (mounted.current) {
        if (result.applied && result.saved)
          setNotice(
            'Snapshot restored. A safety snapshot was created; later edits may still merge.',
          );
        else if (result.applied)
          setError(
            'Restore was applied but could not be confirmed saved. Keep this page open and copy your code until saving succeeds.',
          );
        else
          setError('Restore was not applied. Check the file before retrying.');
      }
      void refresh();
    } catch (err) {
      if (mounted.current)
        setError(
          err instanceof Error ? err.message : 'Could not restore snapshot.',
        );
      void refresh(false);
    } finally {
      onRestoring(false);
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <section className="snapshot-panel" aria-labelledby="snapshots-heading">
      <div className="snapshot-heading">
        <div>
          <p className="overline">FILE HISTORY</p>
          <h2 id="snapshots-heading">Snapshots for {fileName}</h2>
        </div>
        <button
          type="button"
          className="toolbar-button"
          disabled={busy}
          onClick={onClose}
        >
          Close
        </button>
      </div>
      <p>
        Save named versions, preview them, and restore one for everyone in this
        workspace.
      </p>
      <form
        className="snapshot-create"
        onSubmit={(event) => void handleCreate(event)}
      >
        <label htmlFor="snapshot-label">Snapshot name</label>
        <div>
          <input
            id="snapshot-label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            maxLength={80}
            placeholder="e.g. Before adding login"
            required
          />
          <button
            className="button button-primary"
            type="submit"
            disabled={
              !canModify || busy || loading || loadingMore || refreshing
            }
          >
            {busy ? 'Working...' : 'Save snapshot'}
          </button>
        </div>
      </form>
      {!canModify && (
        <p className="snapshot-help">
          Wait until the file is connected and shows Saved to create or restore
          a snapshot.
        </p>
      )}
      {error && (
        <div className="auth-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="auth-verified" role="status">
          {notice}
        </div>
      )}
      {loading ? (
        <p role="status">Loading snapshots...</p>
      ) : snapshots.length === 0 ? (
        <p>No snapshots yet for this file.</p>
      ) : (
        <ul className="snapshot-list">
          {snapshots.map((snapshot) => (
            <li key={snapshot.id}>
              <div>
                <strong>{snapshot.label}</strong>
                <small>
                  {snapshot.kind === 'pre_restore' ? 'Safety snapshot - ' : ''}
                  {new Date(snapshot.created_at).toLocaleString()}
                </small>
              </div>
              <button
                className="toolbar-button"
                type="button"
                disabled={busy}
                onClick={() => void handlePreview(snapshot)}
              >
                Preview
              </button>
            </li>
          ))}
        </ul>
      )}
      {nextCursor && (
        <button
          className="toolbar-button"
          type="button"
          disabled={busy || loadingMore || refreshing}
          onClick={() => void loadMore()}
        >
          {loadingMore ? 'Loading...' : 'Load older snapshots'}
        </button>
      )}
      {previewLoading && <p role="status">Loading preview...</p>}
      {preview && (
        <div className="snapshot-preview">
          <h3>Preview: {preview.snapshot.label}</h3>
          {preview.content.length > previewLimit && (
            <p>Preview truncated. Restoring uses the full snapshot.</p>
          )}
          <pre>
            {preview.content.length
              ? preview.content.slice(0, previewLimit)
              : '(Empty file)'}
          </pre>
          <p>
            Restoring replaces the current text for everyone. A safety snapshot
            is made first. Edits made concurrently or offline can still merge
            later.
          </p>
          <button
            type="button"
            className="button button-primary"
            disabled={!canModify || busy || loadingMore || refreshing}
            onClick={() => void handleRestore()}
          >
            {busy ? 'Restoring...' : 'Restore this snapshot'}
          </button>
        </div>
      )}
    </section>
  );
}
