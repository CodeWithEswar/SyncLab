export interface FaultOverlay {
  readonly overlayId: string;
  readonly runId: string;
  readonly deviceId: string;
  readonly priority: number;
  readonly blackout?: boolean;
  readonly baseLatencyMs?: number;
  readonly lossProbability?: number;
  readonly duplicateProbability?: number;
  readonly clockOffsetMs?: number;
}

export interface EffectiveOverlayState {
  readonly blackout: boolean;
  readonly baseLatencyMs: number;
  readonly lossProbability: number;
  readonly duplicateProbability: number;
  readonly clockOffsetMs: number;
  readonly activeOverlayIds: readonly string[];
}

/**
 * Deterministic overlay composer (`CHAOS-022`).
 * Adding or removing one experiment overlay preserves all other active overlays
 * and never wipes unrelated device policies!
 */
export class FaultOverlayRegistry {
  private readonly overlays = new Map<string, FaultOverlay>();

  public add(overlay: FaultOverlay): void {
    this.overlays.set(overlay.overlayId, overlay);
  }

  public remove(overlayId: string): boolean {
    return this.overlays.delete(overlayId);
  }

  public removeByRun(runId: string): number {
    let removed = 0;
    for (const [id, ov] of this.overlays.entries()) {
      if (ov.runId === runId) {
        this.overlays.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  public getEffectiveForDevice(
    deviceId: string,
    base: Partial<Omit<EffectiveOverlayState, 'activeOverlayIds'>> = {},
  ): EffectiveOverlayState {
    const active = Array.from(this.overlays.values())
      .filter((o) => o.deviceId === deviceId)
      .sort((a, b) => a.priority - b.priority || (a.overlayId < b.overlayId ? -1 : 1));

    let blackout = base.blackout ?? false;
    let baseLatencyMs = base.baseLatencyMs ?? 0;
    let lossProbability = base.lossProbability ?? 0;
    let duplicateProbability = base.duplicateProbability ?? 0;
    let clockOffsetMs = base.clockOffsetMs ?? 0;

    for (const ov of active) {
      if (ov.blackout === true) blackout = true;
      if (ov.baseLatencyMs !== undefined) baseLatencyMs = Math.max(baseLatencyMs, ov.baseLatencyMs);
      if (ov.lossProbability !== undefined) {
        lossProbability = Math.max(lossProbability, ov.lossProbability);
      }
      if (ov.duplicateProbability !== undefined) {
        duplicateProbability = Math.max(duplicateProbability, ov.duplicateProbability);
      }
      if (ov.clockOffsetMs !== undefined) clockOffsetMs += ov.clockOffsetMs;
    }

    return {
      blackout,
      baseLatencyMs,
      lossProbability,
      duplicateProbability,
      clockOffsetMs,
      activeOverlayIds: active.map((o) => o.overlayId),
    };
  }

  public countByRun(runId: string): number {
    let count = 0;
    for (const ov of this.overlays.values()) {
      if (ov.runId === runId) count += 1;
    }
    return count;
  }
}
