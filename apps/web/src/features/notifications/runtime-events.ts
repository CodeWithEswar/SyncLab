import { apiRequest } from '../workspaces/workspace-api';

export type RuntimeNotificationEventType =
  | 'protocol.version_incompatible'
  | 'protocol.fingerprint_mismatch'
  | 'storage.initialization_failed'
  | 'storage.pool_exhausted'
  | 'storage.recovery_completed'
  | 'sync.push_failed'
  | 'sync.outcome_unknown'
  | 'sync.recovered';

export interface RuntimeNotificationEventInput {
  readonly eventType: RuntimeNotificationEventType;
  readonly workspaceId: string;
  readonly projectId?: string;
  readonly component?: string;
  readonly errorCode?: string;
  readonly deviceName?: string;
}

const CLIENT_COOLDOWN_MS = 5 * 60 * 1000;
const PENDING_QUEUE_KEY = 'synclab.runtime-events.pending.v1';
const MAX_PENDING_EVENTS = 20;

const lastSentAt = new Map<string, number>();

function makeDedupKey(input: RuntimeNotificationEventInput): string {
  return [
    input.eventType,
    input.workspaceId,
    input.projectId ?? '-',
    input.errorCode ?? '-',
  ].join('|');
}

function enqueueFallbackEvent(input: RuntimeNotificationEventInput): void {
  try {
    const raw = window.localStorage.getItem(PENDING_QUEUE_KEY);
    const prev = raw ? (JSON.parse(raw) as RuntimeNotificationEventInput[]) : [];
    const dedup = makeDedupKey(input);
    if (prev.some((e) => makeDedupKey(e) === dedup)) return;
    const next = [...prev.slice(-(MAX_PENDING_EVENTS - 1)), input];
    window.localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // Bounded best-effort queue independent of SQLite; ignore quota errors.
  }
}

/**
 * Reports an actual, sanitized operational runtime event to the canonical backend
 * intake (`POST /v1/notifications/runtime-events`).
 *
 * - Never sends raw payloads, tokens, or synthetic sandbox validation errors.
 * - Deduplicates repeated failures with a 5-minute client cooldown.
 * - Falls back to a bounded `localStorage` queue (independent of SQLite) if offline.
 */
export async function reportRuntimeEvent(
  apiBaseUrl: string,
  getAccessToken: () => Promise<string | null>,
  input: RuntimeNotificationEventInput,
): Promise<boolean> {
  const key = makeDedupKey(input);
  const now = Date.now();
  const prev = lastSentAt.get(key);
  if (prev !== undefined && now - prev < CLIENT_COOLDOWN_MS) {
    return false;
  }
  lastSentAt.set(key, now);

  try {
    const token = await getAccessToken();
    if (!token) return false;
    await apiRequest(apiBaseUrl, '/v1/notifications/runtime-events', token, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return true;
  } catch {
    // Preserve sanitized failure event outside SQLite for later reconnect flush.
    enqueueFallbackEvent(input);
    return false;
  }
}

export async function flushPendingRuntimeEvents(
  apiBaseUrl: string,
  getAccessToken: () => Promise<string | null>,
): Promise<number> {
  let queue: RuntimeNotificationEventInput[] = [];
  try {
    const raw = window.localStorage.getItem(PENDING_QUEUE_KEY);
    if (!raw) return 0;
    queue = JSON.parse(raw) as RuntimeNotificationEventInput[];
    if (!Array.isArray(queue) || queue.length === 0) return 0;
  } catch {
    return 0;
  }

  const token = await getAccessToken();
  if (!token) return 0;

  const remaining: RuntimeNotificationEventInput[] = [];
  let flushed = 0;
  for (const item of queue) {
    try {
      await apiRequest(apiBaseUrl, '/v1/notifications/runtime-events', token, {
        method: 'POST',
        body: JSON.stringify(item),
      });
      flushed += 1;
    } catch {
      remaining.push(item);
    }
  }

  try {
    if (remaining.length === 0) {
      window.localStorage.removeItem(PENDING_QUEUE_KEY);
    } else {
      window.localStorage.setItem(PENDING_QUEUE_KEY, JSON.stringify(remaining));
    }
  } catch {
    // Ignore storage quota errors.
  }

  return flushed;
}
