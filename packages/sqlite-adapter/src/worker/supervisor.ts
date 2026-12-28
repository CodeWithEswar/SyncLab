import {
  DEFAULT_RETRY_POLICY,
  TokenBucketBudget,
  computeJitteredDelay,
  type RetryPolicyConfig,
} from '@synclab/algorithms';
import {
  LocalStorageError,
  MUTATING_WORKER_ACTIONS,
  type WorkerAction,
} from '@synclab/storage-contracts';
import { BoundedWorkerScheduler, type WorkerPortLike } from './scheduler.js';

export type WorkerSupervisorState =
  | 'starting'
  | 'ready'
  | 'busy'
  | 'unresponsive'
  | 'terminating'
  | 'terminated'
  | 'restarting'
  | 'recovery_required'
  | 'failed';

export interface WorkerSupervisorPolicy {
  readonly maxRestartAttempts: number;
  readonly retryPolicy: RetryPolicyConfig;
  readonly requestTimeoutMs: number;
  readonly maxPendingRequests: number;
}

export const DEFAULT_WORKER_SUPERVISOR_POLICY: WorkerSupervisorPolicy = {
  maxRestartAttempts: 3,
  retryPolicy: {
    ...DEFAULT_RETRY_POLICY,
    baseDelayMs: 500,
    maxDelayMs: 10_000,
    maxAttempts: 3,
  },
  requestTimeoutMs: 5_000,
  maxPendingRequests: 64,
};

export interface WorkerSupervisorSnapshot {
  readonly state: WorkerSupervisorState;
  readonly executionGeneration: number;
  readonly databaseScope: string;
  readonly activeRequestCount: number;
  readonly restartAttempts: number;
  readonly maxRestartAttempts: number;
  readonly staleResponsesRejected: number;
  readonly lastResponseAtIso: string | null;
  readonly lastErrorCode: string | null;
  readonly nextRestartDelayMs: number | null;
  readonly recoveryEligible: boolean;
}

export type WorkerFactory = (generation: number) => WorkerPortLike;

/**
 * Bounded, generation-tagged worker supervisor (`REC-010`, `REC-022`, `REC-023`).
 *
 * Guarantees:
 * - Every worker replacement increments `executionGeneration`.
 * - Obsolete responses from prior generations or switched scopes are rejected safely.
 * - Restart loops are bounded by both `maxRestartAttempts` and a `TokenBucketBudget`.
 * - Mutating RPC timeouts classify as `OPERATION_OUTCOME_UNKNOWN` and are NEVER auto-replayed.
 */
export class WorkerSupervisor {
  private state: WorkerSupervisorState = 'starting';
  private executionGeneration = 0;
  private databaseScope: string;
  private activeScheduler: BoundedWorkerScheduler | null = null;
  private restartAttempts = 0;
  private staleResponsesRejected = 0;
  private lastResponseAtIso: string | null = null;
  private lastErrorCode: string | null = null;
  private nextRestartDelayMs: number | null = null;
  private readonly budget: TokenBucketBudget;
  private readonly policy: WorkerSupervisorPolicy;

  constructor(
    private readonly factory: WorkerFactory,
    databaseScope: string,
    policy: Partial<WorkerSupervisorPolicy> = {},
    private readonly options?: {
      readonly now?: () => number;
      readonly rng?: () => number;
    },
  ) {
    this.databaseScope = databaseScope;
    this.policy = { ...DEFAULT_WORKER_SUPERVISOR_POLICY, ...policy };
    this.budget = new TokenBucketBudget(
      this.policy.maxRestartAttempts,
      0.05,
      this.options?.now?.() ?? Date.now(),
    );
  }

  public start(): void {
    if (this.state === 'ready' || this.state === 'busy') return;
    this.spawnNextGeneration();
  }

  public getExecutionGeneration(): number {
    return this.executionGeneration;
  }

  public getState(): WorkerSupervisorState {
    return this.state;
  }

  public getSnapshot(): WorkerSupervisorSnapshot {
    const activeRequestCount = this.activeScheduler?.getPendingCount() ?? 0;
    const recoveryEligible =
      this.state === 'terminated' ||
      this.state === 'unresponsive' ||
      this.state === 'recovery_required';
    return {
      state: this.state,
      executionGeneration: this.executionGeneration,
      databaseScope: this.databaseScope,
      activeRequestCount,
      restartAttempts: this.restartAttempts,
      maxRestartAttempts: this.policy.maxRestartAttempts,
      staleResponsesRejected: this.staleResponsesRejected,
      lastResponseAtIso: this.lastResponseAtIso,
      lastErrorCode: this.lastErrorCode,
      nextRestartDelayMs: this.nextRestartDelayMs,
      recoveryEligible: recoveryEligible && this.restartAttempts < this.policy.maxRestartAttempts,
    };
  }

  public switchScope(nextScope: string): void {
    if (nextScope === this.databaseScope) return;
    this.databaseScope = nextScope;
    this.activeScheduler?.terminate('Execution scope changed; detaching previous worker.');
    this.activeScheduler = null;
    this.executionGeneration += 1;
    this.state = 'terminated';
    this.lastErrorCode = 'SCOPE_SWITCHED';
  }

  /**
   * Executes an RPC bound strictly to the current execution generation.
   * Rejects stale outcomes if the worker was replaced or scope switched mid-flight.
   */
  public async execute<TResponse, TPayload = unknown>(
    databaseId: string,
    action: WorkerAction,
    payload: TPayload,
  ): Promise<TResponse> {
    if (!this.activeScheduler || (this.state !== 'ready' && this.state !== 'busy')) {
      throw new LocalStorageError(
        'DATABASE_NOT_READY',
        `Worker supervisor cannot accept requests in state "${this.state}".`,
      );
    }
    const dispatchGen = this.executionGeneration;
    const dispatchScope = this.databaseScope;
    this.state = 'busy';

    try {
      const result = await this.activeScheduler.send<TResponse, TPayload>(
        databaseId,
        action,
        payload,
      );
      if (dispatchGen !== this.executionGeneration || dispatchScope !== this.databaseScope) {
        this.staleResponsesRejected += 1;
        throw new LocalStorageError(
          'DATABASE_NOT_READY',
          `Rejected obsolete response from worker generation ${dispatchGen} (active: ${this.executionGeneration}).`,
        );
      }
      this.lastResponseAtIso = new Date(this.options?.now?.() ?? Date.now()).toISOString();
      this.lastErrorCode = null;
      if ((this.activeScheduler?.getPendingCount() ?? 0) === 0 && this.state === 'busy') {
        this.state = 'ready';
      }
      return result;
    } catch (err) {
      if (dispatchGen !== this.executionGeneration || dispatchScope !== this.databaseScope) {
        this.staleResponsesRejected += 1;
        throw new LocalStorageError(
          'DATABASE_NOT_READY',
          `Discarded error from obsolete worker generation ${dispatchGen}.`,
        );
      }
      const mapped =
        err instanceof LocalStorageError
          ? err
          : new LocalStorageError(
              MUTATING_WORKER_ACTIONS.has(action)
                ? 'OPERATION_OUTCOME_UNKNOWN'
                : 'WORKER_TERMINATED',
              'Worker request failed.',
              { cause: err },
            );
      this.lastErrorCode = mapped.code;
      if (!this.isHaltedState()) {
        if (mapped.code === 'WORKER_TERMINATED') {
          this.state = 'terminated';
        } else if (
          mapped.code === 'WORKER_REQUEST_TIMEOUT' ||
          mapped.code === 'OPERATION_OUTCOME_UNKNOWN'
        ) {
          this.state = 'unresponsive';
        } else if ((this.activeScheduler?.getPendingCount() ?? 0) === 0 && this.state === 'busy') {
          this.state = 'ready';
        }
      }
      throw mapped;
    }
  }

  public notifyUnexpectedTermination(reason = 'Worker process terminated unexpectedly.'): void {
    this.lastErrorCode = 'WORKER_TERMINATED';
    this.activeScheduler?.terminate(reason);
    this.activeScheduler = null;
    this.state =
      this.restartAttempts >= this.policy.maxRestartAttempts ? 'failed' : 'recovery_required';
  }

  /**
   * Attempts a bounded restart using Phase 14 jittered backoff and token bucket budget.
   * Never auto-replays uncertain mutating RPCs; callers must run startup reconciliation.
   */
  public requestRestart(): {
    readonly restarted: boolean;
    readonly delayMs: number | null;
    readonly reason: string;
  } {
    const nowMs = this.options?.now?.() ?? Date.now();
    if (
      this.restartAttempts >= this.policy.maxRestartAttempts ||
      !this.budget.tryConsume(nowMs, 1)
    ) {
      this.state = 'failed';
      this.nextRestartDelayMs = null;
      return {
        restarted: false,
        delayMs: null,
        reason: 'Worker restart budget exhausted; manual investigation required.',
      };
    }

    const { delayMs } = computeJitteredDelay(this.restartAttempts, this.policy.retryPolicy, {
      ...(this.options?.rng ? { rng: this.options.rng } : {}),
    });
    this.restartAttempts += 1;
    this.nextRestartDelayMs = delayMs;
    this.state = 'restarting';
    this.activeScheduler?.terminate('Restarting supervised worker.');
    this.spawnNextGeneration();
    return {
      restarted: true,
      delayMs,
      reason: `Worker restarted at execution generation ${this.executionGeneration}.`,
    };
  }

  public resetRestartBudget(): void {
    this.restartAttempts = 0;
    this.nextRestartDelayMs = null;
  }

  public terminate(reason = 'Worker supervisor shutting down.'): void {
    this.state = 'terminating';
    this.activeScheduler?.terminate(reason);
    this.activeScheduler = null;
    this.state = 'terminated';
  }

  private isHaltedState(): boolean {
    return (
      this.state === 'recovery_required' || this.state === 'terminated' || this.state === 'failed'
    );
  }

  private spawnNextGeneration(): void {
    this.executionGeneration += 1;
    const worker = this.factory(this.executionGeneration);
    this.activeScheduler = new BoundedWorkerScheduler(worker, {
      requestTimeoutMs: this.policy.requestTimeoutMs,
      maxPendingRequests: this.policy.maxPendingRequests,
    });
    this.state = 'ready';
  }
}
