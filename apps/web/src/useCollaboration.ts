import { useEffect, useRef, useState } from 'react';
import type { Doc } from 'yjs';
import type { WebsocketProvider } from 'y-websocket';
import type { Awareness } from 'y-protocols/awareness';
import { getAuthClient } from './auth';

export type ConnectionStatus =
  'connecting' | 'syncing' | 'connected' | 'disconnected' | 'error';
export type SaveStatus = 'checking' | 'saving' | 'saved' | 'error';
const apiBase = (import.meta.env.VITE_API_URL ?? '').trim().replace(/\/+$/, '');
const maxCachedFiles = 1;
const cacheLifetime = 30_000;
const saveCheckDebounceMs = 2200;
const savePollRetryMs = 2000;
const maxSaveErrorBackoffMs = 15_000;
type CachedFile = {
  doc: Doc;
  provider: WebsocketProvider;
  timer: ReturnType<typeof setTimeout>;
  scope: string;
  changed: boolean;
  onUpdate: () => void;
};
function disposeCachedFile(entry: CachedFile) {
  clearTimeout(entry.timer);
  entry.doc.off('update', entry.onUpdate);
  entry.provider.destroy();
  entry.doc.destroy();
}

export function useCollaboration(
  workspaceId: string | null,
  fileId: string | null,
  userId: string | null,
  displayName: string | null,
) {
  const scope = userId && workspaceId ? `${userId}:${workspaceId}` : null;
  const key = scope && fileId ? `${scope}:${fileId}` : null;
  const scopeRef = useRef(scope);
  const cacheRef = useRef(new Map<string, CachedFile>());
  scopeRef.current = scope;
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [document, setDocument] = useState<Doc | null>(null);
  const [awareness, setAwareness] = useState<Awareness | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('checking');
  const [message, setMessage] = useState('');
  useEffect(() => {
    const cache = cacheRef.current;
    for (const [cachedKey, entry] of cache) {
      if (entry.scope !== scope) {
        cache.delete(cachedKey);
        disposeCachedFile(entry);
      }
    }
    setActiveKey(key);
    if (!workspaceId || !fileId || !scope || !key) {
      setDocument(null);
      setAwareness(null);
      setStatus('connecting');
      setSaveStatus('checking');
      setMessage('');
      return;
    }
    let cancelled = false;
    let doc: Doc | undefined;
    let provider: WebsocketProvider | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let poll: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let saveFailures = 0;
    let generation = 0;
    let cachedHashGeneration = -1;
    let cachedLocalHash = '';
    let synced = false;
    let confirmedSaved = false;
    let checkInFlight = false;
    const controller = new AbortController();
    const clearSaveTimer = () => {
      if (poll) {
        clearTimeout(poll);
        poll = undefined;
      }
    };
    const scheduleSaveCheck = (delayMs: number) => {
      if (cancelled || !synced) return;
      clearSaveTimer();
      poll = setTimeout(() => {
        poll = undefined;
        void checkSave();
      }, delayMs);
    };
    const onStatus = ({ status: connection }: { status: string }) => {
      if (connection !== 'connected') {
        synced = false;
        confirmedSaved = false;
        clearSaveTimer();
      }
      if (!cancelled)
        setStatus(
          connection === 'connected'
            ? 'syncing'
            : connection === 'connecting'
              ? 'connecting'
              : 'disconnected',
        );
    };
    const onSync = (isSynced: boolean) => {
      synced = isSynced;
      if (!isSynced) {
        confirmedSaved = false;
        clearSaveTimer();
      }
      if (isSynced) setMessage('');
      if (!cancelled)
        setStatus((current) =>
          isSynced
            ? 'connected'
            : current === 'connected'
              ? 'syncing'
              : current,
        );
      if (isSynced) {
        attempts = 0;
        saveFailures = 0;
        // The provider's sync event confirms network synchronization, not saving.
        void checkSave();
      }
    };
    const onUpdate = () => {
      generation++;
      confirmedSaved = false;
      if (!cancelled) setSaveStatus('saving');
      if (synced) scheduleSaveCheck(saveCheckDebounceMs);
    };
    async function computeLocalHash(currentGeneration: number): Promise<string> {
      if (cachedHashGeneration === currentGeneration && cachedLocalHash) {
        return cachedLocalHash;
      }
      const Y = await import('yjs');
      const bytes = Y.encodeStateAsUpdate(doc!);
      const digest = await crypto.subtle.digest(
        'SHA-256',
        bytes as BufferSource,
      );
      const localHash = Array.from(new Uint8Array(digest), (value) =>
        value.toString(16).padStart(2, '0'),
      ).join('');
      if (generation === currentGeneration) {
        cachedHashGeneration = currentGeneration;
        cachedLocalHash = localHash;
      }
      return localHash;
    }
    async function checkSave() {
      if (cancelled || !doc || !synced || checkInFlight) return;
      checkInFlight = true;
      const currentGeneration = generation;
      try {
        const client = await getAuthClient();
        const { data } = await client.auth.getSession();
        if (!data.session || !crypto.subtle)
          throw new Error('Session unavailable');
        const response = await fetch(
          `${apiBase}/api/collaboration/${encodeURIComponent(workspaceId!)}/files/${encodeURIComponent(fileId!)}/status`,
          {
            headers: { Authorization: `Bearer ${data.session.access_token}` },
            signal: controller.signal,
          },
        );
        if (!response.ok) throw new Error('Save status unavailable');
        const result: unknown = await response.json();
        if (
          typeof result !== 'object' ||
          result === null ||
          !('state' in result) ||
          !('savedHash' in result) ||
          typeof result.savedHash !== 'string'
        )
          throw new Error('Invalid save status');
        saveFailures = 0;
        if (!cancelled && synced && generation === currentGeneration) {
          if (result.state === 'error') {
            confirmedSaved = false;
            setSaveStatus('error');
            scheduleSaveCheck(savePollRetryMs);
          } else if (result.state === 'saving') {
            confirmedSaved = false;
            setSaveStatus('saving');
            scheduleSaveCheck(savePollRetryMs);
          } else {
            const localHash = await computeLocalHash(currentGeneration);
            if (!cancelled && synced && generation === currentGeneration) {
              const matches = result.savedHash === localHash;
              confirmedSaved = matches;
              setSaveStatus(matches ? 'saved' : 'saving');
              if (!matches) {
                scheduleSaveCheck(savePollRetryMs);
              }
            }
          }
        } else if (!cancelled && synced) {
          scheduleSaveCheck(saveCheckDebounceMs);
        }
      } catch {
        if (!cancelled) {
          confirmedSaved = false;
          setSaveStatus('error');
          const backoff = Math.min(
            savePollRetryMs * 2 ** saveFailures++,
            maxSaveErrorBackoffMs,
          );
          scheduleSaveCheck(backoff);
        }
      } finally {
        checkInFlight = false;
      }
    }
    const schedule = () => {
      if (cancelled) return;
      setStatus('disconnected');
      retry = setTimeout(
        () => void connect(),
        Math.min(1000 * 2 ** attempts++, 15000),
      );
    };
    async function connect() {
      if (cancelled || !provider) return;
      try {
        const client = await getAuthClient();
        const { data, error } = await client.auth.getSession();
        if (error || !data.session) throw new Error('Sign in again.');
        const response = await fetch(
          `${apiBase}/api/collaboration/${encodeURIComponent(workspaceId!)}/files/${encodeURIComponent(fileId!)}/ticket`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${data.session.access_token}` },
            signal: controller.signal,
          },
        );
        if (!response.ok) {
          const result = (await response.json()) as { error?: string };
          throw new Error(result.error || 'Unable to authorize collaboration.');
        }
        const body: unknown = await response.json();
        if (
          typeof body !== 'object' ||
          body === null ||
          !('ticket' in body) ||
          typeof body.ticket !== 'string'
        )
          throw new Error('Invalid ticket.');
        if (cancelled || !provider) return;
        provider.params = { ticket: body.ticket };
        provider.connect();
      } catch (error) {
        if (!cancelled) {
          setMessage(
            error instanceof Error ? error.message : 'Unable to connect.',
          );
          schedule();
        }
      }
    }
    async function start() {
      try {
        const cached = cache.get(key!);
        if (cached) {
          cache.delete(key!);
          clearTimeout(cached.timer);
          cached.doc.off('update', cached.onUpdate);
          if (cached.provider.wsconnected && cached.provider.synced) {
            doc = cached.doc;
            provider = cached.provider;
            provider.awareness.setLocalState({
              user: { name: displayName || 'Collaborator' },
            });
            synced = true;
            confirmedSaved = !cached.changed;
            doc.on('update', onUpdate);
            provider.on('status', onStatus);
            provider.on('sync', onSync);
            provider.on('closed', schedule);
            setDocument(doc);
            setAwareness(provider.awareness);
            setStatus('connected');
            setSaveStatus(confirmedSaved ? 'saved' : 'checking');
            setMessage('');
            if (!confirmedSaved) void checkSave();
            return;
          }
          disposeCachedFile(cached);
        }
        const [Y, websocket] = await Promise.all([
          import('yjs'),
          import('y-websocket'),
        ]);
        if (cancelled) return;
        doc = new Y.Doc();
        doc.on('update', onUpdate);
        setDocument(doc);
        const base = new URL(
          apiBase || window.location.origin,
          window.location.href,
        );
        base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
        provider = new websocket.WebsocketProvider(
          `${base.origin}/collaboration/${workspaceId!}`,
          fileId!,
          doc,
          {
            connect: false,
            disableBc: true,
            shouldReconnect: () => false,
          },
        );
        provider.awareness.setLocalState({
          user: { name: displayName || 'Collaborator' },
        });
        setAwareness(provider.awareness);
        provider.on('status', onStatus);
        provider.on('sync', onSync);
        provider.on('closed', schedule);
        await connect();
      } catch {
        if (!cancelled) setStatus('error');
      }
    }
    setDocument(null);
    setAwareness(null);
    setStatus('connecting');
    setSaveStatus('checking');
    setMessage('');
    void start();
    return () => {
      cancelled = true;
      controller.abort();
      if (retry) clearTimeout(retry);
      if (poll) clearTimeout(poll);
      provider?.off('status', onStatus);
      provider?.off('sync', onSync);
      provider?.off('closed', schedule);
      doc?.off('update', onUpdate);
      provider?.awareness.setLocalState(null);
      if (
        doc &&
        provider &&
        synced &&
        confirmedSaved &&
        provider.wsconnected &&
        provider.synced &&
        scopeRef.current === scope
      ) {
        const cachedDoc = doc;
        const cachedProvider = provider;
        const timer = setTimeout(() => {
          const entry = cache.get(key);
          if (entry?.doc === cachedDoc && entry.timer === timer) {
            cache.delete(key);
            disposeCachedFile(entry);
          }
        }, cacheLifetime);
        const entry: CachedFile = {
          doc: cachedDoc,
          provider: cachedProvider,
          timer,
          scope,
          changed: false,
          onUpdate: () => {
            entry.changed = true;
          },
        };
        cachedDoc.on('update', entry.onUpdate);
        cache.set(key, entry);
        while (cache.size > maxCachedFiles) {
          const oldestKey = cache.keys().next().value as string;
          const oldest = cache.get(oldestKey);
          cache.delete(oldestKey);
          if (oldest) disposeCachedFile(oldest);
        }
      } else {
        provider?.destroy();
        doc?.destroy();
      }
    };
  }, [workspaceId, fileId, userId, displayName, scope, key]);
  useEffect(() => {
    const cache = cacheRef.current;
    return () => {
      for (const entry of cache.values()) disposeCachedFile(entry);
      cache.clear();
    };
  }, []);
  return activeKey === key
    ? { document, awareness, status, saveStatus, message }
    : {
        document: null,
        awareness: null,
        status: 'connecting' as const,
        saveStatus: 'checking' as const,
        message: '',
      };
}
