import type {
  ChangeEnvelopeV1,
  PullRequestV1,
  PullResponseV1,
  ResyncRequired,
  SnapshotBootstrapRequestV1,
  SnapshotBootstrapResponseV1,
  SnapshotManifest,
  SnapshotRecord,
} from '@synclab/protocol';
import type { MutationContext } from '../../mutations/types.js';
import type { SyncErrorCategory } from '../types.js';

export type MutationOrigin =
  'local_user' | 'remote_authoritative' | 'snapshot_bootstrap' | 'acknowledgement_reconciliation';

export type BidirectionalMode =
  'push_only' | 'pull_only' | 'bidirectional' | 'bootstrap' | 'recovery';

export type ExtendedSyncLifecycle =
  | 'idle'
  | 'offline'
  | 'authenticating'
  | 'preparing'
  | 'bootstrapping'
  | 'pushing'
  | 'pulling'
  | 'applying_remote_changes'
  | 'reconciling'
  | 'checkpointing'
  | 'completed'
  | 'partially_completed'
  | 'blocked'
  | 'recovery_required'
  | 'failed'
  | 'cancelled';

export interface SyncContext extends MutationContext {
  readonly protocolVersion: number;
  readonly streamId: string;
  readonly executionGeneration: string;
}

export interface PullTransportResult {
  readonly ok: boolean;
  readonly httpStatus: number | null;
  readonly requestId: string;
  readonly durationMs: number;
  readonly response?: PullResponseV1;
  readonly resyncRequired?: ResyncRequired;
  readonly error?: {
    readonly category: SyncErrorCategory;
    readonly code: string;
    readonly message: string;
  };
}

export interface SnapshotTransportResult {
  readonly ok: boolean;
  readonly httpStatus: number | null;
  readonly requestId: string;
  readonly durationMs: number;
  readonly response?: SnapshotBootstrapResponseV1;
  readonly error?: {
    readonly category: SyncErrorCategory;
    readonly code: string;
    readonly message: string;
  };
}

export interface PullTransportAdapter {
  pull(
    request: PullRequestV1,
    options?: {
      readonly signal?: AbortSignal;
      readonly timeoutMs?: number;
      readonly correlationId?: string;
    },
  ): Promise<PullTransportResult>;
  bootstrap?(
    request: SnapshotBootstrapRequestV1,
    options?: {
      readonly signal?: AbortSignal;
      readonly timeoutMs?: number;
      readonly correlationId?: string;
    },
  ): Promise<SnapshotTransportResult>;
}

export interface LocalCheckpointRecord {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly streamId: string;
  readonly cursorSequence: string;
  readonly lastReportedSequence: string | null;
  readonly executionGeneration: string | null;
  readonly status: 'active' | 'recovery_required' | 'bootstrapping';
  readonly updatedAt: string;
}

export interface AuthoritativeShadowRecord {
  readonly recordId: string;
  readonly collectionId: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly serverRevision: string;
  readonly schemaVersion: number;
  readonly lastChangeSequence: string;
  readonly deletedAt: string | null;
  readonly origin: MutationOrigin;
  readonly updatedAt: string;
}

export interface LocalSyncConflictRecord {
  readonly id: string;
  readonly recordId: string;
  readonly collectionId: string;
  readonly serverRevision: string;
  readonly localRevision: number;
  readonly conflictType: 'concurrent_update' | 'delete_update' | 'incompatible_revision';
  readonly serverPayload: Readonly<Record<string, unknown>> | null;
  readonly localPayload: Readonly<Record<string, unknown>> | null;
  readonly changeSequence: string;
  readonly status: 'open' | 'resolved';
  readonly detectedAt: string;
}

export interface ApplyPullPageInput {
  readonly streamId: string;
  readonly expectedPreviousSequence: string;
  readonly nextCursorSequence: string;
  readonly executionGeneration: string;
  readonly changes: readonly ChangeEnvelopeV1[];
  readonly appliedAt: string;
}

export interface ApplyPullPageResult {
  readonly committed: boolean;
  readonly appliedCount: number;
  readonly duplicateCount: number;
  readonly skippedOlderCount: number;
  readonly conflictsRecorded: number;
  readonly checkpointAdvancedTo: string;
  readonly error?: string;
}

export interface PullLocalStore {
  getScopeContext(): MutationContext;
  getCheckpoint(streamId: string): LocalCheckpointRecord | null;
  applyRemotePageAndAdvanceCheckpoint(input: ApplyPullPageInput): ApplyPullPageResult;
  listShadowRecords(): readonly AuthoritativeShadowRecord[];
  listLocalConflicts(): readonly LocalSyncConflictRecord[];
  markCheckpointRecoveryRequired(streamId: string, reason: string, updatedAt: string): void;
  stageSnapshotPage(manifest: SnapshotManifest, records: readonly SnapshotRecord[]): void;
  activateSnapshot(
    manifest: SnapshotManifest,
    executionGeneration: string,
    activatedAt: string,
  ): {
    readonly activated: boolean;
    readonly appliedCount: number;
    readonly preservedPendingCount: number;
    readonly conflictsRecorded: number;
  };
}

export interface PullExecutionSummary {
  readonly runId: string;
  readonly lifecycle: ExtendedSyncLifecycle;
  readonly streamId: string;
  readonly startingCursor: string | null;
  readonly endingCursor: string | null;
  readonly pagesFetched: number;
  readonly appliedCount: number;
  readonly duplicateCount: number;
  readonly skippedOlderCount: number;
  readonly conflictsRecorded: number;
  readonly recoveryReason: string | null;
  readonly durationMs: number;
  readonly errorMessage: string | null;
}

export interface BootstrapExecutionSummary {
  readonly runId: string;
  readonly lifecycle: ExtendedSyncLifecycle;
  readonly snapshotId: string | null;
  readonly boundaryCursor: string | null;
  readonly pagesStaged: number;
  readonly recordsActivated: number;
  readonly preservedPendingCount: number;
  readonly conflictsRecorded: number;
  readonly durationMs: number;
  readonly errorMessage: string | null;
}

export interface BidirectionalSyncSummary {
  readonly runId: string;
  readonly mode: BidirectionalMode;
  readonly lifecycle: ExtendedSyncLifecycle;
  readonly executionGeneration: string;
  readonly pushAppliedCount: number;
  readonly pushUnknownCount: number;
  readonly pullAppliedCount: number;
  readonly pullConflictsCount: number;
  readonly endingCursor: string | null;
  readonly durationMs: number;
  readonly recoveryReason: string | null;
  readonly errorMessage: string | null;
}
