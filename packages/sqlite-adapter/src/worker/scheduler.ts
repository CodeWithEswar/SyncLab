import {
  DEFAULT_LOCAL_RESOURCE_LIMITS,
  LocalStorageError,
  MUTATING_WORKER_ACTIONS,
  WORKER_PROTOCOL_VERSION,
  type LocalResourceLimits,
  type WorkerAction,
  type WorkerRequest,
  type WorkerResponse,
} from '@synclab/storage-contracts';

interface PendingRequest {
  readonly action: WorkerAction;
  readonly resolve: (data: unknown) => void;
  readonly reject: (err: LocalStorageError) => void;
  readonly timer: ReturnType<typeof setTimeout>;
}

export interface WorkerPortLike {
  postMessage(message: WorkerRequest): void;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  terminate(): void;
}

/**
 * Bounded, timeout-aware worker request scheduler (OFF-012).
 * Mutating request timeouts are classified as `OPERATION_OUTCOME_UNKNOWN`
 * rather than assuming rollback or blindly retrying.
 */
export class BoundedWorkerScheduler {
  private readonly pending = new Map<string, PendingRequest>();
  private readonly limits: LocalResourceLimits;
  private counter = 0;
  private terminated = false;

  constructor(
    private readonly worker: WorkerPortLike,
    limits: Partial<LocalResourceLimits> = {},
  ) {
    this.limits = { ...DEFAULT_LOCAL_RESOURCE_LIMITS, ...limits };
    this.worker.onmessage = (event) => this.handleMessage(event.data);
    this.worker.onerror = () =>
      this.terminateAll('WORKER_TERMINATED', 'Database worker encountered a fatal error.');
  }

  public getPendingCount(): number {
    return this.pending.size;
  }

  public send<TResponse, TPayload = unknown>(
    databaseId: string,
    action: WorkerAction,
    payload: TPayload,
  ): Promise<TResponse> {
    if (this.terminated) {
      return Promise.reject(
        new LocalStorageError('WORKER_TERMINATED', 'Database worker has been terminated.'),
      );
    }
    if (this.pending.size >= this.limits.maxPendingRequests) {
      return Promise.reject(
        new LocalStorageError(
          'DATABASE_BUSY',
          `Pending worker request limit (${this.limits.maxPendingRequests}) reached.`,
        ),
      );
    }

    this.counter += 1;
    const requestId = `req-${Date.now()}-${this.counter}`;

    return new Promise<TResponse>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        if (MUTATING_WORKER_ACTIONS.has(action)) {
          reject(
            new LocalStorageError(
              'OPERATION_OUTCOME_UNKNOWN',
              `Mutating action "${action}" timed out; verify persisted state before retrying.`,
            ),
          );
        } else {
          reject(
            new LocalStorageError(
              'WORKER_REQUEST_TIMEOUT',
              `Database action "${action}" timed out after ${this.limits.requestTimeoutMs}ms.`,
            ),
          );
        }
      }, this.limits.requestTimeoutMs);

      this.pending.set(requestId, {
        action,
        resolve: (data) => resolve(data as TResponse),
        reject,
        timer,
      });

      this.worker.postMessage({
        requestId,
        protocolVersion: WORKER_PROTOCOL_VERSION,
        databaseId,
        action,
        payload,
      });
    });
  }

  private handleMessage(raw: unknown): void {
    if (typeof raw !== 'object' || raw === null || !('requestId' in raw)) return;
    const response = raw as WorkerResponse;
    const entry = this.pending.get(response.requestId);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.pending.delete(response.requestId);

    if (response.success) {
      entry.resolve(response.data);
    } else {
      entry.reject(
        new LocalStorageError(response.error.code, response.error.message, {
          disposition: response.error.disposition,
        }),
      );
    }
  }

  public terminate(reason = 'Database worker shut down.'): void {
    if (this.terminated) return;
    this.terminated = true;
    this.terminateAll('WORKER_TERMINATED', reason);
    this.worker.terminate();
  }

  private terminateAll(code: 'WORKER_TERMINATED', message: string): void {
    for (const [id, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.reject(
        new LocalStorageError(
          MUTATING_WORKER_ACTIONS.has(entry.action) ? 'OPERATION_OUTCOME_UNKNOWN' : code,
          message,
        ),
      );
      this.pending.delete(id);
    }
  }
}
