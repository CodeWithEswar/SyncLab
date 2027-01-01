import type { RealtimeConnectionState } from '@synclab/permissions';

export interface RealtimeMetricsSnapshot {
  readonly state: RealtimeConnectionState;
  readonly activeSubscriptions: number;
  readonly channelStates: Readonly<Record<string, RealtimeConnectionState>>;
  readonly reconnectAttempts: number;
  readonly receivedEvents: number;
  readonly duplicatesDiscarded: number;
  readonly invalidationsTriggered: number;
  readonly droppedEvents: number;
  readonly lastEventAt: string | null;
}

const INITIAL_SNAPSHOT: RealtimeMetricsSnapshot = {
  state: 'idle',
  activeSubscriptions: 0,
  channelStates: {},
  reconnectAttempts: 0,
  receivedEvents: 0,
  duplicatesDiscarded: 0,
  invalidationsTriggered: 0,
  droppedEvents: 0,
  lastEventAt: null,
};

type Listener = () => void;

function deriveAggregateState(
  channelStates: Readonly<Record<string, RealtimeConnectionState>>,
): RealtimeConnectionState {
  const values = Object.values(channelStates);
  if (values.length === 0) return 'idle';
  if (values.includes('unauthorized')) return 'unauthorized';
  if (values.includes('offline')) return 'offline';
  if (values.every((s) => s === 'connected')) return 'connected';
  if (values.includes('degraded')) return 'degraded';
  if (values.includes('reconnecting')) return 'reconnecting';
  if (values.includes('connecting')) return 'connecting';
  return 'idle';
}

/**
 * Lightweight, React-independent store backing `useSyncExternalStore` so any
 * component can observe real Realtime transport health and diagnostics without
 * conflating it with `navigator.onLine` or API `/health`.
 */
export class RealtimeConnectionStore {
  private snapshot: RealtimeMetricsSnapshot = INITIAL_SNAPSHOT;
  private readonly listeners = new Set<Listener>();

  public getSnapshot = (): RealtimeMetricsSnapshot => this.snapshot;

  public subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit(next: RealtimeMetricsSnapshot): void {
    this.snapshot = next;
    for (const listener of this.listeners) {
      listener();
    }
  }

  public setChannelState(channelKey: string, state: RealtimeConnectionState): void {
    const channelStates = { ...this.snapshot.channelStates, [channelKey]: state };
    this.emit({
      ...this.snapshot,
      channelStates,
      activeSubscriptions: Object.keys(channelStates).length,
      state: deriveAggregateState(channelStates),
    });
  }

  public removeChannel(channelKey: string): void {
    if (!(channelKey in this.snapshot.channelStates)) return;
    const channelStates = Object.fromEntries(
      Object.entries(this.snapshot.channelStates).filter(([key]) => key !== channelKey),
    );
    this.emit({
      ...this.snapshot,
      channelStates,
      activeSubscriptions: Object.keys(channelStates).length,
      state: deriveAggregateState(channelStates),
    });
  }

  public setGlobalState(state: RealtimeConnectionState): void {
    this.emit({
      ...this.snapshot,
      state,
    });
  }

  public recordEvent(occurredAt: string): void {
    this.emit({
      ...this.snapshot,
      receivedEvents: this.snapshot.receivedEvents + 1,
      lastEventAt: occurredAt,
    });
  }

  public recordDuplicate(): void {
    this.emit({
      ...this.snapshot,
      duplicatesDiscarded: this.snapshot.duplicatesDiscarded + 1,
    });
  }

  public recordInvalidation(count = 1): void {
    this.emit({
      ...this.snapshot,
      invalidationsTriggered: this.snapshot.invalidationsTriggered + count,
    });
  }

  public recordReconnectAttempt(): void {
    this.emit({
      ...this.snapshot,
      reconnectAttempts: this.snapshot.reconnectAttempts + 1,
    });
  }

  public recordDroppedEvent(): void {
    this.emit({
      ...this.snapshot,
      droppedEvents: this.snapshot.droppedEvents + 1,
    });
  }

  public reset(): void {
    this.emit(INITIAL_SNAPSHOT);
  }
}

export const realtimeConnectionStore = new RealtimeConnectionStore();
