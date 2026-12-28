import { useEffect, useState } from 'react';
import type { Awareness } from 'y-protocols/awareness';
import { presenceColors, presenceName } from './presence';

export function PresenceBar({
  awareness,
  connected,
}: {
  awareness: Awareness | null;
  connected: boolean;
}) {
  const [participants, setParticipants] = useState<
    Array<{ id: number; name: string }>
  >([]);
  useEffect(() => {
    if (!awareness || !connected) {
      setParticipants([]);
      return;
    }
    const update = () => {
      const next: Array<{ id: number; name: string }> = [];
      awareness.getStates().forEach((state, id) => {
        const name = presenceName(state);
        if (name) next.push({ id, name });
      });
      next.sort((a, b) =>
        a.id === awareness.clientID
          ? -1
          : b.id === awareness.clientID
            ? 1
            : a.name.localeCompare(b.name),
      );
      setParticipants(next);
    };
    awareness.on('change', update);
    update();
    return () => awareness.off('change', update);
  }, [awareness, connected]);
  return (
    <section className="presence-bar" aria-label="People in this file">
      <span className="presence-heading">People in this file</span>
      {!connected ? (
        <span className="presence-note">Connecting…</span>
      ) : participants.length === 0 ? (
        <span className="presence-note">Waiting for presence…</span>
      ) : (
        <ul className="presence-list">
          {participants.map(({ id, name }) => (
            <li key={id}>
              <span
                className="presence-dot"
                style={{
                  backgroundColor: presenceColors[id % presenceColors.length],
                }}
                aria-hidden="true"
              />
              <span>
                {name}
                {id === awareness?.clientID ? ' (you)' : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
