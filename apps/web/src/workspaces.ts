import { getAuthClient } from './auth';

const apiBase = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');

export interface Workspace {
  id: string;
  name: string;
  owner_id: string;
  created_at: string;
  role: 'owner' | 'member';
}

export interface WorkspaceMember {
  user_id: string;
  email: string | null;
  role: 'owner' | 'member';
  joined_at: string;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const client = await getAuthClient();
  const { data, error } = await client.auth.getSession();
  if (error || !data.session)
    throw new Error('Your session has expired. Please sign in again.');
  const response = await fetch(`${apiBase}/api/workspaces${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${data.session.access_token}`,
      'Content-Type': 'application/json',
    },
  });
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok)
    throw new Error(body.error || 'Unable to complete the request.');
  return body;
}

export const listWorkspaces = (signal?: AbortSignal) =>
  request<{ workspaces: Workspace[] }>('', { signal });
export const createWorkspace = (name: string) =>
  request<{ workspace: Workspace }>('', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
export const getWorkspace = (id: string, signal?: AbortSignal) =>
  request<{ workspace: Workspace }>(`/${encodeURIComponent(id)}`, { signal });
export const listMembers = (id: string, signal?: AbortSignal) =>
  request<{ members: WorkspaceMember[] }>(
    `/${encodeURIComponent(id)}/members`,
    { signal },
  );
export const addMember = (id: string, email: string) =>
  request<{ message: string }>(`/${encodeURIComponent(id)}/members`, {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
