import { getAuthClient } from './auth';
import type { Language } from './language-hints';

const apiBase = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
export interface WorkspaceFile {
  id: string;
  workspace_id: string;
  name: string;
  created_at: string;
}
async function request<T>(
  workspaceId: string,
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const client = await getAuthClient();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session)
    throw new Error('Your session has expired. Please sign in again.');
  const response = await fetch(
    `${apiBase}/api/workspaces/${encodeURIComponent(workspaceId)}/files${path}`,
    {
      ...options,
      headers: {
        Authorization: `Bearer ${data.session.access_token}`,
        'Content-Type': 'application/json',
      },
    },
  );
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(body.error || 'Unable to manage files.');
  return body;
}
export const listFiles = (id: string, signal?: AbortSignal) =>
  request<{ files: WorkspaceFile[] }>(id, '', { signal });
export const createFile = (id: string, name: string) =>
  request<{ file: WorkspaceFile }>(id, '', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
export const renameFile = (id: string, fileId: string, name: string) =>
  request<{ file: WorkspaceFile }>(id, `/${encodeURIComponent(fileId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  });

export function languageForFile(name: string): Language {
  const extension = name.toLowerCase().split('.').pop();
  switch (extension) {
    case 'c':
      return 'c';
    case 'cpp':
    case 'cc':
    case 'cxx':
    case 'hpp':
      return 'cpp';
    case 'java':
      return 'java';
    case 'py':
      return 'python';
    case 'js':
    case 'mjs':
    case 'cjs':
    case 'jsx':
      return 'javascript';
    case 'ts':
    case 'tsx':
      return 'typescript';
    default:
      return 'typescript';
  }
}
