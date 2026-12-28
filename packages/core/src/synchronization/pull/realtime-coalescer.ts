/**
 * Coalesces bursty/duplicate Supabase Realtime wake-up signals into bounded,
 * single-flight incremental pull triggers (`PULL-002`, `PULL-024`).
 * Never mutates records directly from notification payloads.
 */
export class RealtimeWakeupCoalescer {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;
  private inFlight = false;
  private receivedCount = 0;
  private triggeredCount = 0;

  constructor(
    private readonly onTriggerPull: () => Promise<void>,
    private readonly debounceMs = 150,
  ) {}

  public notify(): void {
    this.receivedCount += 1;
    this.dirty = true;
    if (this.timer !== null || this.inFlight) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.debounceMs);
  }

  public async flush(): Promise<void> {
    if (!this.dirty || this.inFlight) return;
    this.dirty = false;
    this.inFlight = true;
    this.triggeredCount += 1;
    try {
      await this.onTriggerPull();
    } finally {
      this.inFlight = false;
      if (this.dirty && this.timer === null) {
        this.timer = setTimeout(() => {
          this.timer = null;
          void this.flush();
        }, this.debounceMs);
      }
    }
  }

  public dispose(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.dirty = false;
  }

  public getStats(): { readonly receivedCount: number; readonly triggeredCount: number } {
    return { receivedCount: this.receivedCount, triggeredCount: this.triggeredCount };
  }
}
