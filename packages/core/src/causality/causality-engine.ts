import {
  DEFAULT_CLOCK_BOUNDS,
  compareVectorClocksDetailed,
  deserializeCausalClockV1,
  incrementVectorClock,
  mergeVectorClocks,
  observeHlc,
  observeLamport,
  observeVectorClock,
  serializeCausalClockV1,
  tickHlc,
  tickLamport,
  type ClockBoundsPolicy,
  type DomainCausalRelationship,
  type HybridTimestamp,
  type ReplicaId,
  type SerializedCausalClockV1,
  type VectorClock,
  type VectorComponentComparison,
} from '@synclab/algorithms';

export interface ReplicaClockState {
  readonly replicaId: ReplicaId;
  readonly causalDomainId: string;
  readonly clockSchemaVersion: 1;
  readonly lamport: bigint;
  readonly vector: VectorClock;
  readonly hlc: HybridTimestamp;
  readonly stateRevision: number;
  readonly updatedAtIso: string;
}

export interface CausalEventEnvelope {
  readonly eventId: string;
  readonly causalDomainId: string;
  readonly replicaId: ReplicaId;
  readonly operationId: string | null;
  readonly recordId: string | null;
  readonly clock: SerializedCausalClockV1 | null;
  readonly metadataComplete: boolean;
}

/**
 * Distinct version dimensions for record-level tracking (`CLK-021`).
 * Never collapse these fields into one ambiguous version number.
 */
export interface VersionedCausalRecord {
  readonly recordId: string;
  readonly causalDomainId: string;
  readonly localRevision: number;
  readonly serverRevision: string | null;
  readonly schemaVersion: number;
  readonly protocolVersion: number;
  readonly clockVersion: number | null;
  readonly causalContext: SerializedCausalClockV1 | null;
  readonly lastOperationId: string | null;
  readonly deletedAt: string | null;
}

export interface CausalComparisonEvidence {
  readonly relationship: DomainCausalRelationship;
  readonly causalDomainA: string;
  readonly causalDomainB: string;
  readonly compatible: boolean;
  readonly metadataComplete: boolean;
  readonly components: readonly VectorComponentComparison[];
  readonly merged: SerializedCausalClockV1 | null;
  readonly explanation: string;
}

export interface ClockValidationResult {
  readonly valid: boolean;
  readonly error: string | null;
}

/**
 * Framework-independent causality service (`CLK-001`–`CLK-030`).
 * Detects ordering and concurrency ONLY — never auto-resolves business conflicts (`CLK-030`).
 */
export class CausalityEngine {
  constructor(private readonly bounds: ClockBoundsPolicy = DEFAULT_CLOCK_BOUNDS) {}

  public createInitialClockState(
    replicaId: ReplicaId,
    causalDomainId: string,
    nowIso: string,
  ): ReplicaClockState {
    return {
      replicaId,
      causalDomainId,
      clockSchemaVersion: 1,
      lamport: 0n,
      vector: new Map(),
      hlc: { physical: BigInt(Date.parse(nowIso) || 0), logical: 0n },
      stateRevision: 0,
      updatedAtIso: nowIso,
    };
  }

  public advanceLocalMutation(
    state: ReplicaClockState,
    physicalNowMs: bigint,
    nowIso: string,
  ): {
    readonly nextState: ReplicaClockState;
    readonly serializedEventClock: SerializedCausalClockV1;
  } {
    const nextLamport = tickLamport(state.lamport, this.bounds).next;
    const nextVector = incrementVectorClock(state.vector, state.replicaId, this.bounds);
    const nextHlc = tickHlc(state.hlc, physicalNowMs, this.bounds).next;

    const nextState: ReplicaClockState = {
      ...state,
      lamport: nextLamport,
      vector: nextVector,
      hlc: nextHlc,
      stateRevision: state.stateRevision + 1,
      updatedAtIso: nowIso,
    };

    const serializedEventClock = serializeCausalClockV1(
      { lamport: nextLamport, vector: nextVector, hlc: nextHlc },
      this.bounds,
    );
    return { nextState, serializedEventClock };
  }

  public observeRemoteEvent(
    state: ReplicaClockState,
    remoteClockRaw: SerializedCausalClockV1,
    physicalNowMs: bigint,
    nowIso: string,
  ): {
    readonly nextState: ReplicaClockState;
    readonly serializedStateClock: SerializedCausalClockV1;
  } {
    const remote = deserializeCausalClockV1(remoteClockRaw, this.bounds);
    const nextLamport = observeLamport(state.lamport, remote.lamport, this.bounds).next;
    const nextVector = observeVectorClock(
      state.vector,
      remote.vector,
      state.replicaId,
      this.bounds,
    );
    const nextHlc = observeHlc(state.hlc, remote.hlc, physicalNowMs, this.bounds).next;

    const nextState: ReplicaClockState = {
      ...state,
      lamport: nextLamport,
      vector: nextVector,
      hlc: nextHlc,
      stateRevision: state.stateRevision + 1,
      updatedAtIso: nowIso,
    };

    const serializedStateClock = serializeCausalClockV1(
      { lamport: nextLamport, vector: nextVector, hlc: nextHlc },
      this.bounds,
    );
    return { nextState, serializedStateClock };
  }

  public validateCausalContext(raw: unknown): ClockValidationResult {
    try {
      deserializeCausalClockV1(raw, this.bounds);
      return { valid: true, error: null };
    } catch (err) {
      return {
        valid: false,
        error: err instanceof Error ? err.message : 'Invalid causal clock metadata.',
      };
    }
  }

  public mergeCausalContexts(
    a: SerializedCausalClockV1,
    b: SerializedCausalClockV1,
  ): SerializedCausalClockV1 {
    const pa = deserializeCausalClockV1(a, this.bounds);
    const pb = deserializeCausalClockV1(b, this.bounds);
    const mergedVec = mergeVectorClocks(pa.vector, pb.vector, this.bounds);
    const maxLamport = pa.lamport >= pb.lamport ? pa.lamport : pb.lamport;
    const maxHlc =
      pa.hlc.physical > pb.hlc.physical ||
      (pa.hlc.physical === pb.hlc.physical && pa.hlc.logical >= pb.hlc.logical)
        ? pa.hlc
        : pb.hlc;
    return serializeCausalClockV1(
      { lamport: maxLamport, vector: mergedVec, hlc: maxHlc },
      this.bounds,
    );
  }

  public compareEvents(a: CausalEventEnvelope, b: CausalEventEnvelope): CausalComparisonEvidence {
    if (a.causalDomainId !== b.causalDomainId) {
      return {
        relationship: 'incompatible',
        causalDomainA: a.causalDomainId,
        causalDomainB: b.causalDomainId,
        compatible: false,
        metadataComplete: a.metadataComplete && b.metadataComplete,
        components: [],
        merged: null,
        explanation:
          'Events belong to different causal domains; cross-domain vector comparison is invalid (CLK-006).',
      };
    }

    if (!a.clock || !b.clock || !a.metadataComplete || !b.metadataComplete) {
      return {
        relationship: 'unknown',
        causalDomainA: a.causalDomainId,
        causalDomainB: b.causalDomainId,
        compatible: true,
        metadataComplete: false,
        components: [],
        merged: null,
        explanation:
          'One or both events lack complete causal clock metadata (e.g., legacy records). Missing vectors are never fabricated as zero (CLK-005, CLK-024).',
      };
    }

    const pa = deserializeCausalClockV1(a.clock, this.bounds);
    const pb = deserializeCausalClockV1(b.clock, this.bounds);
    const detailed = compareVectorClocksDetailed(pa.vector, pb.vector);
    const merged = this.mergeCausalContexts(a.clock, b.clock);

    const explanationMap = {
      before:
        'Event A causally precedes Event B: every component of A is <= B and at least one is strictly smaller.',
      after:
        'Event A causally follows Event B: every component of A is >= B and at least one is strictly larger.',
      equal:
        'Vector clocks match identically. Note: equal vectors do not prove identical operation IDs or payloads.',
      concurrent:
        'Events are concurrent: each vector contains causal progress absent from the other. Preserve both histories for conflict detection (Phase 17).',
    } as const;

    return {
      relationship: detailed.relationship,
      causalDomainA: a.causalDomainId,
      causalDomainB: b.causalDomainId,
      compatible: true,
      metadataComplete: true,
      components: detailed.components,
      merged,
      explanation: explanationMap[detailed.relationship],
    };
  }

  public compareRecordVersions(
    a: VersionedCausalRecord,
    b: VersionedCausalRecord,
  ): CausalComparisonEvidence {
    return this.compareEvents(
      {
        eventId: `${a.recordId}@local-${a.localRevision}`,
        causalDomainId: a.causalDomainId,
        replicaId: 'record',
        operationId: a.lastOperationId,
        recordId: a.recordId,
        clock: a.causalContext,
        metadataComplete: a.causalContext !== null,
      },
      {
        eventId: `${b.recordId}@local-${b.localRevision}`,
        causalDomainId: b.causalDomainId,
        replicaId: 'record',
        operationId: b.lastOperationId,
        recordId: b.recordId,
        clock: b.causalContext,
        metadataComplete: b.causalContext !== null,
      },
    );
  }
}
