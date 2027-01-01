import { z } from 'zod';
import type { DeviceLifecycleEvent } from '@synclab/core';

const MAX_LOCAL_RUNTIME_EVENTS = 100;

const persistedEventSchema = z.object({
  eventId: z.string().min(1),
  deviceId: z.string().min(1),
  eventType: z.string().min(1),
  occurredAt: z.string().min(1),
  summary: z.string(),
  actor: z.string().nullable(),
});

export type PersistedRuntimeEvent = z.infer<typeof persistedEventSchema>;

function storageKey(accountId: string, workspaceId: string, projectId: string): string {
  return `synclab.device-events.v1.${accountId}.${workspaceId}.${projectId}`;
}

/**
 * Reads browser-local virtual device runtime events strictly scoped to
 * `(accountId, workspaceId, projectId)`. Returns an empty array if storage
 * is unavailable or corrupt.
 */
export function readLocalRuntimeEvents(
  accountId: string,
  workspaceId: string,
  projectId: string,
): PersistedRuntimeEvent[] {
  if (typeof localStorage === 'undefined' || !accountId || !workspaceId || !projectId) {
    return [];
  }
  try {
    const raw = localStorage.getItem(storageKey(accountId, workspaceId, projectId));
    if (!raw) return [];
    const parsed = persistedEventSchema.array().safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

/**
 * Deduplicates and persists browser-local virtual device runtime transitions
 * (start, pause, resume, stop, restart, transport isolation) so they survive
 * browser refreshes. Never claims to be server-side PostgreSQL audit data.
 */
export function persistLocalRuntimeEvents(
  accountId: string,
  workspaceId: string,
  projectId: string,
  events: readonly DeviceLifecycleEvent[],
): PersistedRuntimeEvent[] {
  const existing = readLocalRuntimeEvents(accountId, workspaceId, projectId);
  const byId = new Map<string, PersistedRuntimeEvent>();
  for (const item of existing) {
    byId.set(item.eventId, item);
  }
  for (const event of events) {
    byId.set(event.eventId, {
      eventId: event.eventId,
      deviceId: event.deviceId,
      eventType: event.eventType,
      occurredAt: event.occurredAt,
      summary: event.summary,
      actor: accountId,
    });
  }
  const merged = [...byId.values()]
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt))
    .slice(0, MAX_LOCAL_RUNTIME_EVENTS);

  if (typeof localStorage !== 'undefined' && accountId && workspaceId && projectId) {
    try {
      localStorage.setItem(storageKey(accountId, workspaceId, projectId), JSON.stringify(merged));
    } catch {
      // Ignore quota / privacy mode failures; in-memory session events still render.
    }
  }
  return merged;
}
