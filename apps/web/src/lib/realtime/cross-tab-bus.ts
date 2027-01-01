import {
  REALTIME_SCHEMA_VERSION,
  parseCrossTabMessage,
  type RealtimeEventScope,
  type RealtimeEventType,
  type RealtimeExecutionScope,
  type RealtimeSignalEnvelope,
} from '@synclab/permissions';

export const CROSS_TAB_CHANNEL_NAME = 'synclab-realtime-v1';

function createTabId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export interface CrossTabPublishInput {
  readonly eventType: RealtimeEventType;
  readonly scope: RealtimeEventScope;
  readonly entityType: string;
  readonly accountId: string;
  readonly userId?: string;
  readonly workspaceId?: string;
  readonly projectId?: string;
  readonly entityId?: string;
  readonly executionScope?: RealtimeExecutionScope;
}

type CrossTabHandler = (signal: RealtimeSignalEnvelope) => void;

/**
 * Single shared `BroadcastChannel` bus for same-origin cross-tab state sync
 * (`RT-05`).
 *
 * Security & correctness:
 * - Never transmits credentials, access tokens, or raw record payloads.
 * - Strictly scoped to `accountId`.
 * - Rejects self-origin echoes (`originTabId === localTabId`) to prevent loops.
 * - Gracefully degrades to a no-op when `BroadcastChannel` is unavailable.
 */
export class CrossTabRealtimeBus {
  public readonly tabId: string = createTabId();
  private channel: BroadcastChannel | null = null;
  private activeAccountId: string | null = null;
  private readonly handlers = new Set<CrossTabHandler>();

  public ensureConnected(accountId: string | null): void {
    this.activeAccountId = accountId;
    if (!accountId) {
      this.close();
      return;
    }
    if (this.channel || typeof BroadcastChannel === 'undefined') return;
    try {
      const ch = new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
      ch.onmessage = (event: MessageEvent<unknown>) => {
        if (!this.activeAccountId) return;
        const parsed = parseCrossTabMessage(event.data, this.activeAccountId, this.tabId);
        if (!parsed) return;
        for (const handler of this.handlers) {
          handler(parsed);
        }
      };
      this.channel = ch;
    } catch {
      this.channel = null;
    }
  }

  public subscribe(handler: CrossTabHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  public publish(input: CrossTabPublishInput): void {
    if (typeof BroadcastChannel === 'undefined') return;
    const occurredAt = new Date().toISOString();
    const message = {
      eventId: `${input.eventType}:${input.entityId ?? 'scope'}:${createTabId()}`,
      eventType: input.eventType,
      schemaVersion: REALTIME_SCHEMA_VERSION,
      scope: input.scope,
      accountId: input.accountId,
      ...(input.userId ? { userId: input.userId } : {}),
      ...(input.workspaceId ? { workspaceId: input.workspaceId } : {}),
      ...(input.projectId ? { projectId: input.projectId } : {}),
      entityType: input.entityType,
      ...(input.entityId ? { entityId: input.entityId } : {}),
      originTabId: this.tabId,
      occurredAt,
      executionScope: input.executionScope ?? 'live',
    };

    try {
      if (this.channel) {
        this.channel.postMessage(message);
      } else {
        const temp = new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
        temp.postMessage(message);
        temp.close();
      }
    } catch {
      // Ignore environments where BroadcastChannel posting is disallowed.
    }
  }

  public close(): void {
    if (this.channel) {
      try {
        this.channel.close();
      } catch {
        // Ignore close errors during teardown.
      }
      this.channel = null;
    }
  }
}

export const crossTabBus = new CrossTabRealtimeBus();
