import {
  buildSimulationNamespace,
  type SimulationCheckpointRecord,
  type SimulationScopeKey,
  type SimulationSessionRecord,
} from '@synclab/core';

const DB_NAME = 'synclab-sim-sessions-v1';
const DB_VERSION = 1;
const SESSIONS_STORE = 'sessions';
const CHECKPOINTS_STORE = 'checkpoints';

function makeId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `sim-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

interface StoredSession extends SimulationSessionRecord {
  readonly namespace: string;
}

interface StoredCheckpoint<T = unknown> extends SimulationCheckpointRecord<T> {
  readonly namespace: string;
}

function openSimDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SESSIONS_STORE)) {
        const sessions = db.createObjectStore(SESSIONS_STORE, { keyPath: 'id' });
        sessions.createIndex('by_namespace', 'namespace', { unique: false });
      }
      if (!db.objectStoreNames.contains(CHECKPOINTS_STORE)) {
        const cps = db.createObjectStore(CHECKPOINTS_STORE, { keyPath: 'id' });
        cps.createIndex('by_session', 'sessionId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open local simulation store.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed.'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted.'));
  });
}

function reqValue<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

/**
 * Isolated durable browser IndexedDB store for saved engineering simulations.
 * Strictly separated from real project OPFS SQLite databases so simulated faults,
 * deletions, or resets can never touch actual project records.
 */
export async function listLocalSimulations(
  scope: SimulationScopeKey,
): Promise<readonly SimulationSessionRecord[]> {
  const namespace = buildSimulationNamespace(scope);
  const db = await openSimDb();
  try {
    const tx = db.transaction(SESSIONS_STORE, 'readonly');
    const idx = tx.objectStore(SESSIONS_STORE).index('by_namespace');
    const rows = await reqValue(idx.getAll(namespace) as IDBRequest<StoredSession[]>);
    return rows.filter((r) => !r.archivedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  } finally {
    db.close();
  }
}

export async function saveLocalSimulation<TState>(input: {
  readonly scope: SimulationScopeKey;
  readonly existingSessionId?: string;
  readonly expectedRevision?: number;
  readonly replaceCheckpoint?: boolean;
  readonly name: string;
  readonly description: string | null;
  readonly scenarioId: string | null;
  readonly engineVersion: string;
  readonly stateSchemaVersion: number;
  readonly status: SimulationSessionRecord['status'];
  readonly simulationClockIso: string;
  readonly checksum: string;
  readonly statePayload: TState;
  readonly actorId: string;
}): Promise<{
  readonly session: SimulationSessionRecord;
  readonly checkpoint: SimulationCheckpointRecord<TState>;
}> {
  const namespace = buildSimulationNamespace(input.scope);
  const nowIso = new Date().toISOString();
  const db = await openSimDb();
  try {
    const tx = db.transaction([SESSIONS_STORE, CHECKPOINTS_STORE], 'readwrite');
    const sessionsStore = tx.objectStore(SESSIONS_STORE);
    const cpsStore = tx.objectStore(CHECKPOINTS_STORE);

    const existing = input.existingSessionId
      ? await reqValue(
          sessionsStore.get(input.existingSessionId) as IDBRequest<StoredSession | undefined>,
        )
      : undefined;

    if (existing && existing.namespace !== namespace) throw new Error('Simulation scope changed.');
    if (
      input.expectedRevision !== undefined &&
      (existing?.revision ?? 0) !== input.expectedRevision
    )
      throw new Error('Simulation changed in another tab. Reload before continuing.');
    const sessionId =
      existing?.id ??
      (input.expectedRevision === 0 ? input.existingSessionId : undefined) ??
      makeId();
    const nextSeq = (existing?.latestCheckpointSeq ?? 0) + 1;
    const nextRev = (existing?.revision ?? 0) + 1;

    const session: StoredSession = {
      id: sessionId,
      namespace,
      workspaceId: input.scope.workspaceId,
      projectId: input.scope.projectId,
      studioId: input.scope.studioId,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      scenarioId: input.scenarioId,
      persistenceMode: 'local',
      status: input.status,
      engineVersion: input.engineVersion,
      stateSchemaVersion: input.stateSchemaVersion,
      revision: nextRev,
      config: existing?.config ?? {},
      latestCheckpointSeq: nextSeq,
      createdBy: existing?.createdBy ?? input.actorId,
      updatedBy: input.actorId,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      archivedAt: null,
    };

    const checkpoint: StoredCheckpoint<TState> = {
      id: input.replaceCheckpoint ? 'latest:' + sessionId : makeId(),
      namespace,
      sessionId,
      sequenceNumber: nextSeq,
      simulationClockIso: input.simulationClockIso,
      engineVersion: input.engineVersion,
      stateSchemaVersion: input.stateSchemaVersion,
      checksum: input.checksum,
      statePayload: input.statePayload,
      createdAt: nowIso,
    };

    sessionsStore.put(session);
    cpsStore.put(checkpoint);
    await txDone(tx);

    return { session, checkpoint };
  } finally {
    db.close();
  }
}

export async function loadLocalSimulation<TState>(sessionId: string): Promise<{
  readonly session: SimulationSessionRecord;
  readonly checkpoint: SimulationCheckpointRecord<TState> | null;
} | null> {
  const db = await openSimDb();
  try {
    const tx = db.transaction([SESSIONS_STORE, CHECKPOINTS_STORE], 'readonly');
    const session = await reqValue(
      tx.objectStore(SESSIONS_STORE).get(sessionId) as IDBRequest<StoredSession | undefined>,
    );
    if (!session) return null;
    const idx = tx.objectStore(CHECKPOINTS_STORE).index('by_session');
    const cps = await reqValue(idx.getAll(sessionId) as IDBRequest<StoredCheckpoint<TState>[]>);
    cps.sort((a, b) => b.sequenceNumber - a.sequenceNumber);
    return { session, checkpoint: cps[0] ?? null };
  } finally {
    db.close();
  }
}

export async function duplicateLocalSimulation(
  sessionId: string,
  actorId: string,
): Promise<SimulationSessionRecord | null> {
  const loaded = await loadLocalSimulation(sessionId);
  if (!loaded) return null;
  const scope: SimulationScopeKey = {
    accountId: actorId || 'guest-local',
    workspaceId: loaded.session.workspaceId,
    projectId: loaded.session.projectId,
    studioId: loaded.session.studioId,
  };
  const saved = await saveLocalSimulation({
    scope,
    name: `${loaded.session.name} (Copy)`,
    description: loaded.session.description,
    scenarioId: loaded.session.scenarioId,
    engineVersion: loaded.session.engineVersion,
    stateSchemaVersion: loaded.session.stateSchemaVersion,
    status: 'paused',
    simulationClockIso: loaded.checkpoint?.simulationClockIso ?? loaded.session.updatedAt,
    checksum: loaded.checkpoint?.checksum ?? '0'.repeat(64),
    statePayload: loaded.checkpoint?.statePayload ?? {},
    actorId,
  });
  return saved.session;
}

export async function deleteLocalSimulation(sessionId: string): Promise<void> {
  const db = await openSimDb();
  try {
    const tx = db.transaction([SESSIONS_STORE, CHECKPOINTS_STORE], 'readwrite');
    const idx = tx.objectStore(CHECKPOINTS_STORE).index('by_session');
    const cps = await reqValue(idx.getAll(sessionId) as IDBRequest<StoredCheckpoint[]>);
    for (const cp of cps) {
      tx.objectStore(CHECKPOINTS_STORE).delete(cp.id);
    }
    tx.objectStore(SESSIONS_STORE).delete(sessionId);
    await txDone(tx);
  } finally {
    db.close();
  }
}
