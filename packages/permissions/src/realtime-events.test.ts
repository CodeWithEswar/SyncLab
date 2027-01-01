import { describe, expect, it } from 'vitest';
import {
  BoundedEventDeduplicator,
  REALTIME_SCHEMA_VERSION,
  computeReconnectBackoffMs,
  isAllowedRealtimeTable,
  mapPostgresChangeToRealtimeEvent,
  parseCrossTabMessage,
} from './realtime-events.js';

describe('realtime-events contracts', () => {
  it('allows only explicitly approved tables and rejects unknown or internal ones', () => {
    expect(isAllowedRealtimeTable('notifications')).toBe(true);
    expect(isAllowedRealtimeTable('devices')).toBe(true);
    expect(isAllowedRealtimeTable('change_log')).toBe(true);
    expect(isAllowedRealtimeTable('status_checks')).toBe(false);
    expect(isAllowedRealtimeTable('auth.users')).toBe(false);
    expect(isAllowedRealtimeTable('unknown_table')).toBe(false);
  });

  it('maps INSERT/UPDATE/DELETE safely under DEFAULT replica identity', () => {
    const inserted = mapPostgresChangeToRealtimeEvent({
      table: 'devices',
      eventType: 'INSERT',
      newRow: {
        id: 'dev-1',
        workspace_id: 'ws-1',
        project_id: 'proj-1',
        created_by: 'user-1',
      },
      oldRow: null,
      commitTimestamp: '2027-01-01T00:00:00.000Z',
      originTabId: 'tab-a',
    });
    expect(inserted?.eventType).toBe('device.registered');
    expect(inserted?.scope).toBe('project');
    expect(inserted?.workspaceId).toBe('ws-1');
    expect(inserted?.projectId).toBe('proj-1');

    // Under DEFAULT replica identity, DELETE oldRow contains only PK `id`.
    const deleted = mapPostgresChangeToRealtimeEvent({
      table: 'projects',
      eventType: 'DELETE',
      newRow: null,
      oldRow: { id: 'proj-9' },
      scopeWorkspaceId: 'ws-fallback',
      commitTimestamp: '2027-01-01T00:00:01.000Z',
      originTabId: 'tab-a',
    });
    expect(deleted?.eventType).toBe('project.deleted');
    expect(deleted?.workspaceId).toBe('ws-fallback');
    expect(deleted?.entityId).toBe('proj-9');
  });

  it('marks simulation rows strictly with simulation executionScope', () => {
    const sim = mapPostgresChangeToRealtimeEvent({
      table: 'simulation_runs',
      eventType: 'UPDATE',
      newRow: { id: 'run-1', workspace_id: 'ws-1', project_id: 'proj-1' },
      oldRow: null,
      originTabId: 'tab-a',
    });
    expect(sim?.executionScope).toBe('simulation');
    expect(sim?.eventType).toBe('simulation.updated');
  });

  it('captures BigInt-safe string sequence for change_log without dropping precision', () => {
    const change = mapPostgresChangeToRealtimeEvent({
      table: 'change_log',
      eventType: 'INSERT',
      newRow: {
        id: 'chg-1',
        workspace_id: 'ws-1',
        project_id: 'proj-1',
        sequence: '9007199254740995',
      },
      oldRow: null,
      originTabId: 'tab-a',
    });
    expect(change?.eventType).toBe('sync.changes.available');
    expect(change?.sequence).toBe('9007199254740995');
  });

  it('rejects cross-tab messages with tokens, mismatched accounts, or self-origin loops', () => {
    const base = {
      accountId: 'user-1',
      eventId: 'evt-1',
      eventType: 'notification.read',
      schemaVersion: REALTIME_SCHEMA_VERSION,
      scope: 'user',
      entityType: 'notification',
      originTabId: 'tab-b',
      occurredAt: '2027-01-01T00:00:00.000Z',
      executionScope: 'live',
    };

    expect(parseCrossTabMessage(base, 'user-1', 'tab-a')).not.toBeNull();
    // Loop prevention: own tab echo ignored.
    expect(parseCrossTabMessage(base, 'user-1', 'tab-b')).toBeNull();
    // Account isolation.
    expect(parseCrossTabMessage(base, 'user-2', 'tab-a')).toBeNull();
    // Credential exfiltration guard.
    expect(parseCrossTabMessage({ ...base, access_token: 'secret' }, 'user-1', 'tab-a')).toBeNull();
    expect(parseCrossTabMessage({ ...base, token: 'secret' }, 'user-1', 'tab-a')).toBeNull();
  });

  it('deduplicates within TTL and bounds memory capacity', () => {
    const dedup = new BoundedEventDeduplicator(3, 1_000);
    expect(dedup.accept('a', 0)).toBe(true);
    expect(dedup.accept('a', 500)).toBe(false);
    expect(dedup.accept('a', 1_001)).toBe(true);

    expect(dedup.accept('b', 1_002)).toBe(true);
    expect(dedup.accept('c', 1_003)).toBe(true);
    expect(dedup.accept('d', 1_004)).toBe(true);
    expect(dedup.size()).toBeLessThanOrEqual(3);
  });

  it('computes bounded exponential backoff with jitter', () => {
    expect(computeReconnectBackoffMs(0, { random: () => 0.5 })).toBe(1_000);
    expect(computeReconnectBackoffMs(3, { random: () => 0.5 })).toBe(8_000);
    expect(computeReconnectBackoffMs(20, { random: () => 1 })).toBe(30_000);
  });
});
