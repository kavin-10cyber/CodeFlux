import { createHash } from 'node:crypto';
import { docs, getYDoc, type WSSharedDoc } from '@y/websocket-server/utils';
import * as Y from 'yjs';

const maxDocumentBytes = 5 * 1024 * 1024;
const defaultIdleEvictMs = 5 * 60 * 1000;
const maxRetryBackoffMs = 30_000;

function readIdleEvictMs(): number {
  const raw = process.env.ROOM_IDLE_TTL_MS;
  if (!raw || !/^\d+$/.test(raw.trim())) return defaultIdleEvictMs;
  return Math.min(Math.max(Number(raw.trim()), 1_000), 24 * 60 * 60 * 1000);
}

type Room = {
  doc: WSSharedDoc;
  docName: string;
  workspaceId: string;
  fileId: string;
  databaseVersion: number;
  generation: number;
  savedGeneration: number;
  savedHash: string;
  dirtySince: number | null;
  consecutiveFailures: number;
  timer?: ReturnType<typeof setTimeout>;
  evictionTimer?: ReturnType<typeof setTimeout>;
  onUpdate: () => void;
  inFlight?: Promise<void>;
  failed: boolean;
};
export type DocumentStatus = {
  state: 'saved' | 'saving' | 'error';
  savedHash: string;
};
export type SnapshotMetadata = {
  id: string;
  file_id: string;
  label: string;
  kind: 'manual' | 'pre_restore';
  created_by: string | null;
  created_at: string;
};
function isSnapshotMetadata(
  value: unknown,
  fileId: string,
): value is SnapshotMetadata {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    row.file_id === fileId &&
    typeof row.id === 'string' &&
    typeof row.label === 'string' &&
    (row.kind === 'manual' || row.kind === 'pre_restore') &&
    (row.created_by === null || typeof row.created_by === 'string') &&
    typeof row.created_at === 'string' &&
    !Number.isNaN(Date.parse(row.created_at))
  );
}
const hash = (bytes: Uint8Array) =>
  createHash('sha256').update(bytes).digest('hex');

export class DocumentStore {
  private rooms = new Map<string, Room>();
  private loading = new Map<string, Promise<Room>>();
  private stopping = false;
  private idleEvictMs: number;
  constructor(
    private url: string,
    private serviceKey: string,
    options: { idleEvictMs?: number } = {},
  ) {
    this.idleEvictMs = options.idleEvictMs ?? readIdleEvictMs();
  }

  private async rpc(name: string, args: object): Promise<unknown> {
    if (!this.url || !this.serviceKey)
      throw new Error('Document storage is not configured');
    const response = await fetch(`${this.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: {
        apikey: this.serviceKey,
        ...(this.serviceKey.startsWith('sb_secret_')
          ? {}
          : { Authorization: `Bearer ${this.serviceKey}` }),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error('Document storage request failed');
    return response.json() as Promise<unknown>;
  }

  private cancelEvictionTimer(room: Room): void {
    if (room.evictionTimer) {
      clearTimeout(room.evictionTimer);
      room.evictionTimer = undefined;
    }
  }

  cancelEviction(workspaceId: string, fileId: string): void {
    const room = this.rooms.get(`${workspaceId}:${fileId}`);
    if (room) this.cancelEvictionTimer(room);
  }

  private scheduleEviction(key: string, room: Room): void {
    if (
      this.stopping ||
      room.doc.conns.size > 0 ||
      room.inFlight ||
      room.failed ||
      room.savedGeneration !== room.generation
    ) {
      return;
    }
    this.cancelEvictionTimer(room);
    room.evictionTimer = setTimeout(() => {
      room.evictionTimer = undefined;
      this.evict(key, room);
    }, this.idleEvictMs);
    room.evictionTimer.unref();
  }

  private evict(key: string, room: Room): void {
    if (
      this.stopping ||
      this.rooms.get(key) !== room ||
      room.doc.conns.size > 0 ||
      room.inFlight ||
      room.failed ||
      room.savedGeneration !== room.generation
    ) {
      return;
    }
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = undefined;
    }
    this.cancelEvictionTimer(room);
    room.doc.off('update', room.onUpdate);
    this.rooms.delete(key);
    if (docs.get(room.docName) === room.doc) {
      docs.delete(room.docName);
    }
    room.doc.destroy();
  }

  async getRoom(workspaceId: string, fileId: string): Promise<Room> {
    const key = `${workspaceId}:${fileId}`;
    const existing = this.rooms.get(key);
    if (existing) {
      this.cancelEvictionTimer(existing);
      return existing;
    }
    const pending = this.loading.get(key);
    if (pending) return pending;
    const promise = (async () => {
      const rows = await this.rpc('codeflux_load_file_document', {
        p_file_id: fileId,
      });
      if (!Array.isArray(rows) || rows.length > 1)
        throw new Error('Invalid stored document');
      const row = rows[0] as
        | { state_base64?: unknown; version?: unknown }
        | undefined;
      if (
        row &&
        (typeof row.state_base64 !== 'string' ||
          !Number.isSafeInteger(row.version) ||
          (row.version as number) < 1)
      )
        throw new Error('Invalid stored document');
      let validatedState: Uint8Array | undefined;
      if (row) {
        const state = Buffer.from(row.state_base64 as string, 'base64');
        if (state.length > maxDocumentBytes)
          throw new Error('Stored document is too large');
        const validation = new Y.Doc();
        try {
          Y.applyUpdate(validation, state);
          validatedState = Y.encodeStateAsUpdate(validation);
        } finally {
          validation.destroy();
        }
      }
      const docName = `workspace:${workspaceId}:file:${fileId}`;
      const doc = getYDoc(docName);
      if (validatedState) Y.applyUpdate(doc, validatedState);
      const room: Room = {
        doc,
        docName,
        workspaceId,
        fileId,
        databaseVersion: row ? (row.version as number) : 0,
        generation: 0,
        savedGeneration: 0,
        savedHash: hash(Y.encodeStateAsUpdate(doc)),
        dirtySince: null,
        consecutiveFailures: 0,
        failed: false,
        onUpdate: () => {
          room.generation++;
          room.dirtySince ??= Date.now();
          this.cancelEvictionTimer(room);
          this.schedule(room);
        },
      };
      doc.on('update', room.onUpdate);
      this.rooms.set(key, room);
      return room;
    })();
    this.loading.set(key, promise);
    try {
      return await promise;
    } finally {
      this.loading.delete(key);
    }
  }

  private schedule(room: Room) {
    if (this.stopping) return;
    if (room.timer) clearTimeout(room.timer);
    if (room.failed && room.consecutiveFailures > 0) {
      const delayMs = Math.min(
        2000 * 2 ** (room.consecutiveFailures - 1),
        maxRetryBackoffMs,
      );
      room.timer = setTimeout(() => {
        room.timer = undefined;
        void this.flush(room);
      }, delayMs);
      return;
    }
    const maxWait = Math.max(
      0,
      10_000 - (Date.now() - (room.dirtySince ?? Date.now())),
    );
    room.timer = setTimeout(
      () => {
        room.timer = undefined;
        void this.flush(room);
      },
      Math.min(2000, maxWait),
    );
  }

  async flush(room: Room): Promise<void> {
    if (room.inFlight) {
      await room.inFlight;
      if (!room.failed && room.savedGeneration < room.generation)
        return this.flush(room);
      return;
    }
    if (room.savedGeneration === room.generation) return;
    if (room.timer) {
      clearTimeout(room.timer);
      room.timer = undefined;
    }
    const generation = room.generation;
    const bytes = Y.encodeStateAsUpdate(room.doc);
    const write = (async () => {
      try {
        if (bytes.length > maxDocumentBytes)
          throw new Error('Document exceeds size limit');
        const rows = await this.rpc('codeflux_save_file_document', {
          p_file_id: room.fileId,
          p_state_base64: Buffer.from(bytes).toString('base64'),
          p_expected_version: room.databaseVersion,
        });
        if (
          !Array.isArray(rows) ||
          rows.length !== 1 ||
          !Number.isSafeInteger(rows[0]?.version) ||
          rows[0].version !== room.databaseVersion + 1
        )
          throw new Error('Invalid save response');
        room.databaseVersion = rows[0].version;
        room.savedGeneration = generation;
        room.savedHash = hash(bytes);
        room.failed = false;
        room.consecutiveFailures = 0;
        room.dirtySince =
          room.savedGeneration === room.generation ? null : Date.now();
      } catch {
        room.failed = true;
        room.consecutiveFailures++;
        console.error(
          'Could not save a workspace document; retaining its in-memory changes.',
        );
      }
    })();
    room.inFlight = write;
    await write;
    room.inFlight = undefined;
    if (room.savedGeneration < room.generation && !this.stopping) {
      if (room.failed) {
        room.dirtySince = Date.now();
      }
      this.schedule(room);
    } else if (room.doc.conns.size === 0 && !this.stopping) {
      this.scheduleEviction(`${room.workspaceId}:${room.fileId}`, room);
    }
  }

  status(room: Room): DocumentStatus {
    return {
      state: room.failed
        ? 'error'
        : room.savedGeneration === room.generation
          ? 'saved'
          : 'saving',
      savedHash: room.savedHash,
    };
  }

  stats(): { activeRooms: number; dirtyRooms: number; failedRooms: number } {
    let dirtyRooms = 0;
    let failedRooms = 0;
    for (const room of this.rooms.values()) {
      if (room.failed) failedRooms++;
      else if (room.savedGeneration !== room.generation) dirtyRooms++;
    }
    return { activeRooms: this.rooms.size, dirtyRooms, failedRooms };
  }

  capture(room: Room): { state: Uint8Array; hash: string } {
    const state = Y.encodeStateAsUpdate(room.doc);
    if (state.length > maxDocumentBytes)
      throw new Error('Document exceeds size limit');
    return { state, hash: hash(state) };
  }

  async createSnapshot(
    fileId: string,
    label: string,
    kind: 'manual' | 'pre_restore',
    state: Uint8Array,
    userId: string,
  ): Promise<SnapshotMetadata> {
    if (state.length > maxDocumentBytes)
      throw new Error('Document exceeds size limit');
    const rows = await this.rpc('codeflux_create_file_snapshot', {
      p_file_id: fileId,
      p_label: label,
      p_kind: kind,
      p_state_base64: Buffer.from(state).toString('base64'),
      p_created_by: userId,
    });
    if (
      !Array.isArray(rows) ||
      rows.length !== 1 ||
      !isSnapshotMetadata(rows[0], fileId)
    )
      throw new Error('Invalid snapshot response');
    return rows[0] as SnapshotMetadata;
  }

  async listSnapshots(
    fileId: string,
    cursor?: { created_at: string; id: string },
  ): Promise<SnapshotMetadata[]> {
    const rows = await this.rpc('codeflux_list_file_snapshots', {
      p_file_id: fileId,
      p_before_created_at: cursor?.created_at ?? null,
      p_before_id: cursor?.id ?? null,
    });
    if (
      !Array.isArray(rows) ||
      rows.length > 50 ||
      rows.some((row) => !isSnapshotMetadata(row, fileId))
    )
      throw new Error('Invalid snapshot response');
    return rows as SnapshotMetadata[];
  }

  async readSnapshot(
    fileId: string,
    snapshotId: string,
  ): Promise<{ metadata: SnapshotMetadata; content: string } | null> {
    const rows = await this.rpc('codeflux_get_file_snapshot', {
      p_file_id: fileId,
      p_snapshot_id: snapshotId,
    });
    if (!Array.isArray(rows) || rows.length > 1)
      throw new Error('Invalid snapshot response');
    if (rows.length === 0) return null;
    const row = rows[0] as SnapshotMetadata & { state_base64?: unknown };
    if (
      !isSnapshotMetadata(row, fileId) ||
      row.id !== snapshotId ||
      typeof row.state_base64 !== 'string'
    )
      throw new Error('Invalid snapshot response');
    const state = Buffer.from(row.state_base64, 'base64');
    if (state.length > maxDocumentBytes)
      throw new Error('Snapshot exceeds size limit');
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, state);
      const { state_base64: _state, ...metadata } = row;
      void _state;
      return { metadata, content: doc.getText('content').toString() };
    } finally {
      doc.destroy();
    }
  }

  applySnapshotText(room: Room, content: string): number {
    const text = room.doc.getText('content');
    room.doc.transact(() => {
      if (text.length) text.delete(0, text.length);
      if (content) text.insert(0, content);
    }, 'snapshot-restore');
    return room.generation;
  }

  wasSaved(room: Room, generation: number): boolean {
    return !room.failed && room.savedGeneration >= generation;
  }
  async flushIfIdle(workspaceId: string, fileId: string): Promise<void> {
    const key = `${workspaceId}:${fileId}`;
    const room = this.rooms.get(key);
    if (!room || room.doc.conns.size > 0) return;
    await this.flush(room);
    if (room.doc.conns.size === 0) {
      this.scheduleEviction(key, room);
    }
  }
  async shutdown(): Promise<boolean> {
    this.stopping = true;
    for (const room of this.rooms.values()) {
      if (room.timer) clearTimeout(room.timer);
      this.cancelEvictionTimer(room);
    }
    await Promise.all([...this.rooms.values()].map((room) => this.flush(room)));
    await Promise.all(
      [...this.rooms.values()]
        .filter(
          (room) => !room.failed && room.savedGeneration < room.generation,
        )
        .map((room) => this.flush(room)),
    );
    return [...this.rooms.values()].every(
      (room) => room.savedGeneration === room.generation,
    );
  }
}
