import type { Doc } from 'yjs';
import { getAuthClient } from './auth';

const apiBase = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
export interface Snapshot {
  id: string;
  file_id: string;
  label: string;
  kind: 'manual' | 'pre_restore';
  created_by: string | null;
  created_at: string;
}
export interface SnapshotCursor {
  created_at: string;
  id: string;
}
export interface SnapshotPage {
  snapshots: Snapshot[];
  nextCursor: SnapshotCursor | null;
}
async function request<T>(
  workspaceId: string,
  fileId: string,
  path: string,
  options: RequestInit = {},
  uncertainOnNetworkFailure = false,
): Promise<T> {
  const client = await getAuthClient();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session)
    throw new Error('Your session has expired. Please sign in again.');
  let response: Response;
  let body: T & { error?: string };
  try {
    response = await fetch(
      `${apiBase}/api/collaboration/${encodeURIComponent(workspaceId)}/files/${encodeURIComponent(fileId)}/snapshots${path}`,
      {
        ...options,
        signal: options.signal ?? AbortSignal.timeout(90_000),
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
          'Content-Type': 'application/json',
        },
      },
    );
    body = (await response.json()) as T & { error?: string };
  } catch (error) {
    if (uncertainOnNetworkFailure)
      throw new Error(
        'Could not confirm whether the restore completed. Check the current file and safety snapshots before trying again.',
      );
    throw error;
  }
  if (!response.ok)
    throw new Error(body.error || 'Snapshot service is unavailable.');
  return body;
}
export async function documentHash(doc: Doc): Promise<string> {
  if (!globalThis.crypto?.subtle)
    throw new Error('Snapshot verification requires a secure connection.');
  const Y = await import('yjs');
  const state = Y.encodeStateAsUpdate(doc);
  const digest = await crypto.subtle.digest('SHA-256', state as BufferSource);
  return Array.from(new Uint8Array(digest), (value) =>
    value.toString(16).padStart(2, '0'),
  ).join('');
}
export const listSnapshots = (
  workspaceId: string,
  fileId: string,
  signal?: AbortSignal,
  cursor?: SnapshotCursor,
) => {
  const query = cursor
    ? `?${new URLSearchParams({ before: cursor.created_at, beforeId: cursor.id })}`
    : '';
  return request<SnapshotPage>(workspaceId, fileId, query, { signal });
};
export const createSnapshot = (
  workspaceId: string,
  fileId: string,
  label: string,
  expectedHash: string,
) =>
  request<{ snapshot: Snapshot }>(workspaceId, fileId, '', {
    method: 'POST',
    body: JSON.stringify({ label, expectedHash }),
  });
export const readSnapshot = (
  workspaceId: string,
  fileId: string,
  snapshotId: string,
  signal?: AbortSignal,
) =>
  request<{ snapshot: Snapshot; content: string }>(
    workspaceId,
    fileId,
    `/${encodeURIComponent(snapshotId)}`,
    { signal },
  );
export const restoreSnapshot = (
  workspaceId: string,
  fileId: string,
  snapshotId: string,
  expectedHash: string,
) =>
  request<{ applied: boolean; saved: boolean; safetySnapshotCreated: boolean }>(
    workspaceId,
    fileId,
    `/${encodeURIComponent(snapshotId)}/restore`,
    { method: 'POST', body: JSON.stringify({ expectedHash }) },
    true,
  );
