import { canonicalizeStateValue, sha256HexUtf8 } from '@synclab/algorithms';

export const REPLAY_FORMAT_VERSION = 1 as const;
export const REPLAY_ENGINE_VERSION = 'time-machine-v1' as const;

export type ReplayMode =
  'historical_reconstruction' | 'deterministic_simulation' | 'real_infrastructure_reproduction';

export type ReplayVerificationStatus =
  'verified' | 'diverged' | 'partial' | 'incompatible' | 'inconclusive' | 'unavailable';

export interface ReplicaInventoryState {
  readonly alpha: number;
  readonly beta: number;
  readonly server: number;
  readonly pendingOps: number;
  readonly lostAckPending: boolean;
  readonly note: string;
}

export interface ReplayEventV1 {
  readonly eventId: string;
  readonly experimentId: string;
  readonly sequence: number;
  readonly schemaVersion: typeof REPLAY_FORMAT_VERSION;
  readonly virtualTimeMs: number;
  readonly category:
    | 'experiment_init'
    | 'local_mutation'
    | 'dispatch'
    | 'response_lost'
    | 'receipt_recovered'
    | 'sync_complete';
  readonly source: 'system' | 'alpha' | 'beta' | 'server' | 'network';
  readonly title: string;
  readonly description: string;
  readonly stateAfter: ReplicaInventoryState;
}

export interface ReplaySnapshotV1 {
  readonly snapshotId: string;
  readonly experimentId: string;
  readonly sequence: number;
  readonly virtualTimeMs: number;
  readonly formatVersion: typeof REPLAY_FORMAT_VERSION;
  readonly state: ReplicaInventoryState;
  readonly checksumSha256: string;
}

export interface ReplayManifestV1 {
  readonly experimentId: string;
  readonly parentExperimentId: string | null;
  readonly forkBoundarySequence: number | null;
  readonly formatVersion: typeof REPLAY_FORMAT_VERSION;
  readonly engineVersion: string;
  readonly name: string;
  readonly mode: ReplayMode;
  readonly eventCount: number;
  readonly createdAt: string;
}

export interface DeclarativeBreakpoint {
  readonly breakpointId: string;
  readonly field: 'sequence' | 'category' | 'source' | 'lostAckPending';
  readonly op: 'eq' | 'gte';
  readonly value: string | number | boolean;
}

/**
 * Formats integer virtual milliseconds cleanly as `MM:SS.mmm` (`TIME-008`).
 */
export function formatVirtualTime(virtualTimeMs: number): string {
  const clamped = Math.max(0, Math.floor(virtualTimeMs));
  const minutes = Math.floor(clamped / 60_000);
  const seconds = Math.floor((clamped % 60_000) / 1_000);
  const millis = clamped % 1_000;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/**
 * Binary search (`O(log S)`) returning the index of the latest ordered snapshot
 * whose sequence is <= `targetSequence`, or `-1` if none exists (`TIME-014`).
 */
export function findNearestSnapshotIndex(
  orderedSnapshots: readonly ReplaySnapshotV1[],
  targetSequence: number,
): number {
  let lo = 0;
  let hi = orderedSnapshots.length - 1;
  let best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const snap = orderedSnapshots[mid];
    if (!snap) break;
    if (snap.sequence <= targetSequence) {
      best = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return best;
}

/**
 * Computes canonical SHA-256 checksum for a replay snapshot (`TIME-015`).
 */
export async function createReplaySnapshot(input: {
  readonly snapshotId: string;
  readonly experimentId: string;
  readonly sequence: number;
  readonly virtualTimeMs: number;
  readonly state: ReplicaInventoryState;
}): Promise<ReplaySnapshotV1> {
  const checksumSha256 = await sha256HexUtf8(
    canonicalizeStateValue({
      experimentId: input.experimentId,
      sequence: input.sequence,
      virtualTimeMs: input.virtualTimeMs,
      formatVersion: REPLAY_FORMAT_VERSION,
      state: input.state,
    }),
  );
  return {
    snapshotId: input.snapshotId,
    experimentId: input.experimentId,
    sequence: input.sequence,
    virtualTimeMs: input.virtualTimeMs,
    formatVersion: REPLAY_FORMAT_VERSION,
    state: input.state,
    checksumSha256,
  };
}

/**
 * Verifies a snapshot's canonical SHA-256 integrity (`TIME-015`, `TIME-023`).
 */
export async function verifySnapshotIntegrity(
  snapshot: ReplaySnapshotV1,
): Promise<ReplayVerificationStatus> {
  if (snapshot.formatVersion !== REPLAY_FORMAT_VERSION) {
    return 'incompatible';
  }
  const expected = await sha256HexUtf8(
    canonicalizeStateValue({
      experimentId: snapshot.experimentId,
      sequence: snapshot.sequence,
      virtualTimeMs: snapshot.virtualTimeMs,
      formatVersion: snapshot.formatVersion,
      state: snapshot.state,
    }),
  );
  return expected === snapshot.checksumSha256 ? 'verified' : 'diverged';
}

/**
 * Validates replay recording compatibility explicitly — never silently reinterprets unknown versions (`TIME-023`).
 */
export function validateReplayCompatibility(manifest: {
  readonly formatVersion: number;
  readonly engineVersion: string;
}): { readonly compatible: boolean; readonly reason: string } {
  if (manifest.formatVersion !== REPLAY_FORMAT_VERSION) {
    return {
      compatible: false,
      reason: `Unsupported recording formatVersion ${manifest.formatVersion} (expected ${REPLAY_FORMAT_VERSION}).`,
    };
  }
  if (manifest.engineVersion !== REPLAY_ENGINE_VERSION) {
    return {
      compatible: false,
      reason: `Incompatible engineVersion "${manifest.engineVersion}" (expected "${REPLAY_ENGINE_VERSION}").`,
    };
  }
  return { compatible: true, reason: 'Compatible replay artifact.' };
}

/**
 * Reconstructs historical state at `targetSequence` using binary-search snapshot restoration
 * plus forward event application inside an isolated read-only result (`TIME-001`, `TIME-017`).
 */
export function reconstructStateAtSequence(
  events: readonly ReplayEventV1[],
  orderedSnapshots: readonly ReplaySnapshotV1[],
  targetSequence: number,
): {
  readonly snapshotUsed: ReplaySnapshotV1 | null;
  readonly appliedEventCount: number;
  readonly activeEvent: ReplayEventV1 | null;
  readonly state: ReplicaInventoryState | null;
} {
  if (events.length === 0) {
    return { snapshotUsed: null, appliedEventCount: 0, activeEvent: null, state: null };
  }
  const snapIdx = findNearestSnapshotIndex(orderedSnapshots, targetSequence);
  const snapshotUsed = snapIdx >= 0 ? (orderedSnapshots[snapIdx] ?? null) : null;
  const startSeq = snapshotUsed ? snapshotUsed.sequence + 1 : 0;

  let currentState: ReplicaInventoryState | null = snapshotUsed ? snapshotUsed.state : null;
  let activeEvent: ReplayEventV1 | null = null;
  let appliedEventCount = 0;

  for (const ev of events) {
    if (ev.sequence > targetSequence) break;
    if (ev.sequence >= startSeq) {
      currentState = ev.stateAfter;
      appliedEventCount += 1;
    }
    if (ev.sequence <= targetSequence) {
      activeEvent = ev;
    }
  }

  return { snapshotUsed, appliedEventCount, activeEvent, state: currentState };
}

/**
 * Locates the earliest mismatching verification boundary via linear scan
 * (does NOT assume state divergence is monotonic!).
 */
export function findFirstDivergence(
  boundaries: readonly {
    readonly sequence: number;
    readonly expectedChecksum: string;
    readonly actualChecksum: string;
  }[],
): {
  readonly sequence: number;
  readonly expectedChecksum: string;
  readonly actualChecksum: string;
} | null {
  for (const b of boundaries) {
    if (b.expectedChecksum !== b.actualChecksum) {
      return b;
    }
  }
  return null;
}

/**
 * Evaluates a bounded declarative breakpoint predicate (zero `eval`/`Function`!).
 */
export function evaluateDeclarativeBreakpoint(
  bp: DeclarativeBreakpoint,
  event: ReplayEventV1,
): boolean {
  switch (bp.field) {
    case 'sequence':
      return bp.op === 'gte'
        ? event.sequence >= Number(bp.value)
        : event.sequence === Number(bp.value);
    case 'category':
      return bp.op === 'eq' && event.category === String(bp.value);
    case 'source':
      return bp.op === 'eq' && event.source === String(bp.value);
    case 'lostAckPending':
      return bp.op === 'eq' && event.stateAfter.lostAckPending === Boolean(bp.value);
  }
}

/**
 * Creates an isolated experiment fork leaving parent experiment history immutable (`TIME-018`, `TIME-019`).
 */
export function forkExperiment(input: {
  readonly parent: ReplayManifestV1;
  readonly forkExperimentId: string;
  readonly forkName: string;
  readonly forkBoundarySequence: number;
  readonly events: readonly ReplayEventV1[];
  readonly createdAt: string;
}): {
  readonly manifest: ReplayManifestV1;
  readonly sharedEvents: readonly ReplayEventV1[];
} {
  if (input.forkBoundarySequence < 1 || input.forkBoundarySequence > input.events.length) {
    throw new Error(`Invalid fork boundary sequence ${input.forkBoundarySequence}.`);
  }
  const sharedEvents = input.events
    .filter((ev) => ev.sequence <= input.forkBoundarySequence)
    .map((ev) => ({ ...ev, experimentId: input.forkExperimentId }));
  return {
    manifest: {
      experimentId: input.forkExperimentId,
      parentExperimentId: input.parent.experimentId,
      forkBoundarySequence: input.forkBoundarySequence,
      formatVersion: REPLAY_FORMAT_VERSION,
      engineVersion: REPLAY_ENGINE_VERSION,
      name: input.forkName,
      mode: 'deterministic_simulation',
      eventCount: sharedEvents.length,
      createdAt: input.createdAt,
    },
    sharedEvents,
  };
}

/**
 * Educational 10-event fixture for Experiment `SIM-0028`: Inventory failure recovery.
 */
export const SIM_0028_MANIFEST: ReplayManifestV1 = {
  experimentId: 'SIM-0028',
  parentExperimentId: null,
  forkBoundarySequence: null,
  formatVersion: REPLAY_FORMAT_VERSION,
  engineVersion: REPLAY_ENGINE_VERSION,
  name: 'Inventory failure recovery',
  mode: 'historical_reconstruction',
  eventCount: 10,
  createdAt: '2026-12-28T12:00:00.000Z',
};

export const SIM_0028_EVENTS: readonly ReplayEventV1[] = [
  {
    eventId: 'ev-01',
    experimentId: 'SIM-0028',
    sequence: 1,
    schemaVersion: 1,
    virtualTimeMs: 0,
    category: 'experiment_init',
    source: 'system',
    title: 'Experiment initialized',
    description: 'All replicas start from the same inventory state (100 units).',
    stateAfter: {
      alpha: 100,
      beta: 100,
      server: 100,
      pendingOps: 0,
      lostAckPending: false,
      note: 'Matching',
    },
  },
  {
    eventId: 'ev-02',
    experimentId: 'SIM-0028',
    sequence: 2,
    schemaVersion: 1,
    virtualTimeMs: 500,
    category: 'local_mutation',
    source: 'alpha',
    title: 'Alpha sells 10 units offline',
    description: 'Device Alpha commits local SQLite mutation (-10) + outbox entry op_alpha.',
    stateAfter: {
      alpha: 90,
      beta: 100,
      server: 100,
      pendingOps: 1,
      lostAckPending: false,
      note: 'Alpha pending',
    },
  },
  {
    eventId: 'ev-03',
    experimentId: 'SIM-0028',
    sequence: 3,
    schemaVersion: 1,
    virtualTimeMs: 900,
    category: 'local_mutation',
    source: 'beta',
    title: 'Beta sells 20 units offline',
    description: 'Device Beta commits local SQLite mutation (-20) + outbox entry op_beta.',
    stateAfter: {
      alpha: 90,
      beta: 80,
      server: 100,
      pendingOps: 2,
      lostAckPending: false,
      note: 'Diverged (provisional)',
    },
  },
  {
    eventId: 'ev-04',
    experimentId: 'SIM-0028',
    sequence: 4,
    schemaVersion: 1,
    virtualTimeMs: 1400,
    category: 'dispatch',
    source: 'alpha',
    title: 'Alpha dispatches op_alpha',
    description: 'Push request transmitted to authoritative server.',
    stateAfter: {
      alpha: 90,
      beta: 80,
      server: 100,
      pendingOps: 2,
      lostAckPending: false,
      note: 'In flight',
    },
  },
  {
    eventId: 'ev-05',
    experimentId: 'SIM-0028',
    sequence: 5,
    schemaVersion: 1,
    virtualTimeMs: 1650,
    category: 'response_lost',
    source: 'network',
    title: 'Server commits op_alpha; HTTP response LOST',
    description: 'Authoritative inventory is 90; Alpha sees outcome_unknown.',
    stateAfter: {
      alpha: 90,
      beta: 80,
      server: 90,
      pendingOps: 2,
      lostAckPending: true,
      note: 'Outcome unknown',
    },
  },
  {
    eventId: 'ev-06',
    experimentId: 'SIM-0028',
    sequence: 6,
    schemaVersion: 1,
    virtualTimeMs: 2200,
    category: 'receipt_recovered',
    source: 'server',
    title: 'Alpha retries op_alpha -> duplicate receipt',
    description: 'Idempotency prevents double subtraction; server stays at 90.',
    stateAfter: {
      alpha: 90,
      beta: 80,
      server: 90,
      pendingOps: 1,
      lostAckPending: false,
      note: '1 server effect preserved',
    },
  },
  {
    eventId: 'ev-07',
    experimentId: 'SIM-0028',
    sequence: 7,
    schemaVersion: 1,
    virtualTimeMs: 2800,
    category: 'dispatch',
    source: 'beta',
    title: 'Beta dispatches op_beta (-20)',
    description: 'Authoritative server validates 90 - 20 = 70.',
    stateAfter: {
      alpha: 90,
      beta: 80,
      server: 70,
      pendingOps: 0,
      lostAckPending: false,
      note: 'Server at 70',
    },
  },
  {
    eventId: 'ev-08',
    experimentId: 'SIM-0028',
    sequence: 8,
    schemaVersion: 1,
    virtualTimeMs: 3200,
    category: 'sync_complete',
    source: 'alpha',
    title: 'Alpha pulls incremental change log',
    description: 'Alpha applies op_beta and advances checkpoint to 70.',
    stateAfter: {
      alpha: 70,
      beta: 80,
      server: 70,
      pendingOps: 0,
      lostAckPending: false,
      note: 'Beta behind',
    },
  },
  {
    eventId: 'ev-09',
    experimentId: 'SIM-0028',
    sequence: 9,
    schemaVersion: 1,
    virtualTimeMs: 3600,
    category: 'sync_complete',
    source: 'beta',
    title: 'Beta pulls incremental change log',
    description: 'Beta applies op_alpha and advances checkpoint to 70.',
    stateAfter: {
      alpha: 70,
      beta: 70,
      server: 70,
      pendingOps: 0,
      lostAckPending: false,
      note: 'Quiescent',
    },
  },
  {
    eventId: 'ev-10',
    experimentId: 'SIM-0028',
    sequence: 10,
    schemaVersion: 1,
    virtualTimeMs: 4000,
    category: 'sync_complete',
    source: 'system',
    title: 'Convergence verified',
    description: 'Alpha (70), Beta (70), and Server (70) match with zero duplicate effects.',
    stateAfter: {
      alpha: 70,
      beta: 70,
      server: 70,
      pendingOps: 0,
      lostAckPending: false,
      note: 'Matching',
    },
  },
];
