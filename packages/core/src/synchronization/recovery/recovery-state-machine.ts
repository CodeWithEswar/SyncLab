export type RecoveryLifecycleState =
  | 'uninitialized'
  | 'detecting_interruption'
  | 'acquiring_ownership'
  | 'opening_storage'
  | 'validating_schema'
  | 'inspecting_journal'
  | 'planning_recovery'
  | 'reconciling_operations'
  | 'validating_checkpoints'
  | 'restoring_scheduler'
  | 'verifying_invariants'
  | 'operational'
  | 'degraded'
  | 'blocked'
  | 'failed'
  | 'stopping'
  | 'stopped';

export type DegradedModeReason =
  | 'remote_reconciliation_blocked'
  | 'authentication_required'
  | 'network_unavailable'
  | 'receipt_evidence_unavailable'
  | 'worker_restart_budget_exhausted'
  | 'integrity_verification_incomplete'
  | 'unsupported_storage_capability'
  | 'read_only_diagnostic_mode';

export interface RecoveryReadiness {
  readonly state: RecoveryLifecycleState;
  readonly localWritable: boolean;
  readonly cloudSyncReady: boolean;
  readonly readOnlyDiagnostics: boolean;
  readonly degradedReasons: readonly DegradedModeReason[];
}

export const RECOVERY_LIFECYCLE_TRANSITIONS: Readonly<
  Record<RecoveryLifecycleState, readonly RecoveryLifecycleState[]>
> = {
  uninitialized: ['detecting_interruption', 'stopping', 'failed'],
  detecting_interruption: ['acquiring_ownership', 'degraded', 'blocked', 'failed', 'stopping'],
  acquiring_ownership: ['opening_storage', 'degraded', 'blocked', 'failed', 'stopping'],
  opening_storage: ['validating_schema', 'degraded', 'blocked', 'failed', 'stopping'],
  validating_schema: ['inspecting_journal', 'blocked', 'failed', 'stopping'],
  inspecting_journal: ['planning_recovery', 'degraded', 'blocked', 'failed', 'stopping'],
  planning_recovery: ['reconciling_operations', 'degraded', 'blocked', 'failed', 'stopping'],
  reconciling_operations: ['validating_checkpoints', 'degraded', 'blocked', 'failed', 'stopping'],
  validating_checkpoints: ['restoring_scheduler', 'degraded', 'blocked', 'failed', 'stopping'],
  restoring_scheduler: ['verifying_invariants', 'degraded', 'blocked', 'failed', 'stopping'],
  verifying_invariants: ['operational', 'degraded', 'blocked', 'failed', 'stopping'],
  operational: ['detecting_interruption', 'degraded', 'blocked', 'stopping', 'failed'],
  degraded: [
    'detecting_interruption',
    'reconciling_operations',
    'operational',
    'blocked',
    'stopping',
    'failed',
  ],
  blocked: ['detecting_interruption', 'planning_recovery', 'degraded', 'stopping', 'failed'],
  failed: ['detecting_interruption', 'stopping', 'stopped'],
  stopping: ['stopped', 'failed'],
  stopped: ['detecting_interruption'],
};

export interface RecoveryTransitionRecord {
  readonly from: RecoveryLifecycleState;
  readonly to: RecoveryLifecycleState;
  readonly atIso: string;
  readonly reason: string | null;
}

/**
 * Controlled lifecycle state machine for startup restoration and crash recovery (`REC-028`).
 * Distinguishes local readiness from cloud synchronization readiness so safe local operations
 * remain available when remote reconciliation is offline or awaiting auth.
 */
export class RecoveryLifecycleMachine {
  private state: RecoveryLifecycleState = 'uninitialized';
  private readonly history: RecoveryTransitionRecord[] = [];
  private degradedReasons = new Set<DegradedModeReason>();

  public getState(): RecoveryLifecycleState {
    return this.state;
  }

  public getHistory(): readonly RecoveryTransitionRecord[] {
    return this.history;
  }

  public getDegradedReasons(): readonly DegradedModeReason[] {
    return [...this.degradedReasons];
  }

  public canTransition(next: RecoveryLifecycleState): boolean {
    if (this.state === next) return true;
    return RECOVERY_LIFECYCLE_TRANSITIONS[this.state].includes(next);
  }

  public transition(
    next: RecoveryLifecycleState,
    options?: {
      readonly atIso?: string;
      readonly reason?: string;
      readonly degradedReasons?: readonly DegradedModeReason[];
    },
  ): void {
    if (!this.canTransition(next)) {
      throw new Error(`Invalid recovery lifecycle transition: ${this.state} -> ${next}.`);
    }
    const prev = this.state;
    this.state = next;
    if (next === 'operational') {
      this.degradedReasons.clear();
    } else if (options?.degradedReasons) {
      this.degradedReasons = new Set(options.degradedReasons);
    }
    if (prev !== next) {
      this.history.push({
        from: prev,
        to: next,
        atIso: options?.atIso ?? new Date().toISOString(),
        reason: options?.reason ?? null,
      });
    }
  }

  public getReadiness(): RecoveryReadiness {
    const reasons = [...this.degradedReasons];
    const readOnlyOnly =
      reasons.includes('read_only_diagnostic_mode') ||
      reasons.includes('integrity_verification_incomplete') ||
      reasons.includes('unsupported_storage_capability');
    const cloudBlocked =
      reasons.includes('remote_reconciliation_blocked') ||
      reasons.includes('authentication_required') ||
      reasons.includes('network_unavailable') ||
      reasons.includes('receipt_evidence_unavailable');

    if (this.state === 'operational') {
      return {
        state: this.state,
        localWritable: true,
        cloudSyncReady: true,
        readOnlyDiagnostics: false,
        degradedReasons: [],
      };
    }
    if (this.state === 'degraded') {
      return {
        state: this.state,
        localWritable: !readOnlyOnly,
        cloudSyncReady: !readOnlyOnly && !cloudBlocked,
        readOnlyDiagnostics: true,
        degradedReasons: reasons,
      };
    }
    return {
      state: this.state,
      localWritable: false,
      cloudSyncReady: false,
      readOnlyDiagnostics: this.state === 'blocked' || this.state === 'failed',
      degradedReasons: reasons,
    };
  }
}

export interface DegradedModePolicy {
  readonly allowLocalReads: boolean;
  readonly allowLocalWrites: boolean;
  readonly allowRemotePush: boolean;
  readonly allowRemotePull: boolean;
  readonly allowDiagnosticsExport: boolean;
}

export function evaluateDegradedModePolicy(
  reasons: readonly DegradedModeReason[],
): DegradedModePolicy {
  const has = (r: DegradedModeReason) => reasons.includes(r);
  const corruptOrReadOnly =
    has('read_only_diagnostic_mode') ||
    has('unsupported_storage_capability') ||
    has('integrity_verification_incomplete');
  const remoteBlocked =
    corruptOrReadOnly ||
    has('network_unavailable') ||
    has('authentication_required') ||
    has('remote_reconciliation_blocked') ||
    has('receipt_evidence_unavailable');

  return {
    allowLocalReads: !has('unsupported_storage_capability'),
    allowLocalWrites: !corruptOrReadOnly,
    allowRemotePush: !remoteBlocked,
    allowRemotePull: !remoteBlocked && !has('receipt_evidence_unavailable'),
    allowDiagnosticsExport: true,
  };
}
