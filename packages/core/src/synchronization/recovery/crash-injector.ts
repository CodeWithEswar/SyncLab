export type CrashBoundaryPoint =
  | 'before_local_transaction'
  | 'after_local_transaction_commit'
  | 'after_operation_claim'
  | 'before_network_submission'
  | 'after_network_submission'
  | 'after_server_commit'
  | 'before_response_delivery'
  | 'after_response_delivery'
  | 'before_local_acknowledgement'
  | 'after_local_acknowledgement'
  | 'before_checkpoint_commit'
  | 'after_checkpoint_commit'
  | 'during_worker_initialization'
  | 'during_recovery_step';

export class SimulatedCrashError extends Error {
  public readonly boundary: CrashBoundaryPoint;
  public readonly hitCount: number;

  constructor(boundary: CrashBoundaryPoint, hitCount: number) {
    super(`Simulated interruption at boundary "${boundary}" (hit #${hitCount}).`);
    this.name = 'SimulatedCrashError';
    this.boundary = boundary;
    this.hitCount = hitCount;
  }
}

/**
 * Deterministic, test/laboratory-only crash injector (`REC-030`).
 * Never installed as an unrestricted production API endpoint.
 * Note: distinguishes simulated exceptions from actual process/worker termination.
 */
export class CrashInjector {
  private readonly armed = new Map<CrashBoundaryPoint, number>();
  private readonly hits = new Map<CrashBoundaryPoint, number>();

  public arm(boundary: CrashBoundaryPoint, remainingHits = 1): void {
    this.armed.set(boundary, Math.max(1, Math.trunc(remainingHits)));
  }

  public disarm(boundary?: CrashBoundaryPoint): void {
    if (boundary) {
      this.armed.delete(boundary);
    } else {
      this.armed.clear();
    }
  }

  public getHitCount(boundary: CrashBoundaryPoint): number {
    return this.hits.get(boundary) ?? 0;
  }

  public checkpoint(boundary: CrashBoundaryPoint): void {
    const nextHit = (this.hits.get(boundary) ?? 0) + 1;
    this.hits.set(boundary, nextHit);
    const remaining = this.armed.get(boundary);
    if (remaining === undefined || remaining <= 0) return;
    if (remaining === 1) {
      this.armed.delete(boundary);
    } else {
      this.armed.set(boundary, remaining - 1);
    }
    throw new SimulatedCrashError(boundary, nextHit);
  }
}
