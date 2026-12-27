import { useEffect, useState } from 'react';
import type { Doc } from 'yjs';
import type { WebsocketProvider } from 'y-websocket';

export type ConnectionStatus =
  'connecting' | 'syncing' | 'connected' | 'disconnected' | 'local' | 'error';

// The document lives for the page session, including navigation out of the editor.
export function useCollaboration(enabled: boolean) {
  const [document, setDocument] = useState<Doc | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>('connecting');

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let doc: Doc | undefined;
    let provider: WebsocketProvider | undefined;
    const onStatus = ({ status: connection }: { status: string }) => {
      setStatus(
        connection === 'connected'
          ? 'syncing'
          : connection === 'connecting'
            ? 'connecting'
            : 'disconnected',
      );
    };
    const onSync = (synced: boolean) => {
      setStatus((current) =>
        synced ? 'connected' : current === 'connected' ? 'syncing' : current,
      );
    };

    async function start() {
      try {
        const [Y, websocket] = await Promise.all([
          import('yjs'),
          import.meta.env.DEV ? import('y-websocket') : Promise.resolve(null),
        ]);
        if (cancelled) return;
        doc = new Y.Doc();
        setDocument(doc);
        if (!websocket) {
          setStatus('local');
          return;
        }
        const scheme = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        provider = new websocket.WebsocketProvider(
          `${scheme}//${window.location.host}/collaboration`,
          'sample',
          doc,
          { disableBc: true },
        );
        provider.on('status', onStatus);
        provider.on('sync', onSync);
      } catch {
        if (!cancelled) setStatus('error');
      }
    }
    void start();

    return () => {
      cancelled = true;
      provider?.off('status', onStatus);
      provider?.off('sync', onSync);
      provider?.destroy();
      doc?.destroy();
    };
  }, [enabled]);

  return { document, status };
}
