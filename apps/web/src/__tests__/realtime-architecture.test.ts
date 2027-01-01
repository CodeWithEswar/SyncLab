import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
import {
  REALTIME_SCHEMA_VERSION,
  mapPostgresChangeToRealtimeEvent,
  type RealtimeSignalEnvelope,
} from '@synclab/permissions';
import { RealtimeConnectionStore } from '../lib/realtime/connection-store';
import { CrossTabRealtimeBus } from '../lib/realtime/cross-tab-bus';
import { resolveInvalidationsForEvent } from '../lib/realtime/invalidation-registry';
import { queryKeys } from '../lib/realtime/query-keys';
import { RealtimeHub } from '../lib/realtime/realtime-hub';
import { BoundedEventDeduplicator } from '@synclab/permissions';

type PgCallback = (payload: {
  eventType: 'INSERT' | 'UPDATE' | 'DELETE';
  new?: Record<string, unknown> | undefined;
  old?: Record<string, unknown> | undefined;
  commit_timestamp?: string | undefined;
}) => void;

interface FakeChannelRecord {
  readonly name: string;
  readonly bindings: { table: string; filter: string; cb: PgCallback }[];
  statusCb?: (status: string) => void;
  removed: boolean;
}

function createFakeSupabaseClient() {
  const channels = new Map<string, FakeChannelRecord>();
  const client = {
    channel(name: string) {
      const record: FakeChannelRecord = { name, bindings: [], removed: false };
      channels.set(name, record);
      const api = {
        on(_type: string, opts: { table: string; filter: string }, cb: PgCallback) {
          record.bindings.push({ table: opts.table, filter: opts.filter, cb });
          return api;
        },
        subscribe(cb?: (status: string) => void) {
          if (cb) {
            record.statusCb = cb;
            cb('SUBSCRIBED');
          }
          return api;
        },
      };
      return api;
    },
    async removeChannel(ch: unknown) {
      void ch;
      for (const rec of channels.values()) {
        if (!rec.removed) {
          rec.removed = true;
          break;
        }
      }
    },
  };

  return {
    client: client as never,
    channels,
    emit(
      channelName: string,
      table: string,
      eventType: 'INSERT' | 'UPDATE' | 'DELETE',
      row: Record<string, unknown>,
    ) {
      const rec = channels.get(channelName);
      if (!rec || rec.removed) return;
      for (const binding of rec.bindings) {
        if (binding.table === table) {
          binding.cb({
            eventType,
            new: eventType === 'DELETE' ? undefined : row,
            old: eventType === 'DELETE' ? row : undefined,
            commit_timestamp: new Date().toISOString(),
          });
        }
      }
    },
  };
}

function makeHub() {
  const store = new RealtimeConnectionStore();
  const bus = new CrossTabRealtimeBus();
  const hub = new RealtimeHub({
    store,
    bus,
    deduplicator: new BoundedEventDeduplicator(128, 30_000),
    invalidateDebounceMs: 10,
  });
  return { hub, store, bus };
}

describe('Global Realtime & Reactive Data Architecture (RT-04..RT-12)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('isolates query keys across users, workspaces, and projects', () => {
    expect(queryKeys.projects.list('user-a', 'ws-1')).not.toEqual(
      queryKeys.projects.list('user-b', 'ws-1'),
    );
    expect(queryKeys.projects.summary('user-a', 'ws-1', 'p-1')).not.toEqual(
      queryKeys.projects.summary('user-a', 'ws-2', 'p-1'),
    );
    expect(queryKeys.devices.registry('user-a', 'ws-1', 'p-1')).not.toEqual(
      queryKeys.devices.registry('user-a', 'ws-1', 'p-2'),
    );
  });

  it('targets invalidations strictly to affected resources (never refetches entire app)', () => {
    const notif: RealtimeSignalEnvelope = {
      eventId: 'n-1',
      eventType: 'notification.created',
      schemaVersion: REALTIME_SCHEMA_VERSION,
      scope: 'user',
      userId: 'user-a',
      entityType: 'notification',
      originTabId: 'tab-x',
      occurredAt: '2027-01-01T00:00:00.000Z',
      executionScope: 'live',
    };
    const notifRes = resolveInvalidationsForEvent(notif, 'user-a');
    expect(notifRes.queryKeys).toEqual([['notifications']]);
    expect(notifRes.wakesSync).toBe(false);

    const dev = mapPostgresChangeToRealtimeEvent({
      table: 'devices',
      eventType: 'INSERT',
      newRow: { id: 'd-1', workspace_id: 'ws-1', project_id: 'p-1' },
      oldRow: null,
      originTabId: 'tab-x',
    });
    expect(dev).not.toBeNull();
    if (!dev) throw new Error('Expected device event envelope');
    const devRes = resolveInvalidationsForEvent(dev, 'user-a');
    expect(devRes.queryKeys).toContainEqual(['device-registry', 'user-a', 'ws-1', 'p-1']);
    expect(devRes.queryKeys).toContainEqual(['project-summary', 'user-a', 'ws-1', 'p-1']);
    expect(devRes.queryKeys).toContainEqual(['audit-events', 'user-a', 'ws-1']);
    expect(devRes.queryKeys).not.toContainEqual(['notifications']);

    const chg = mapPostgresChangeToRealtimeEvent({
      table: 'change_log',
      eventType: 'INSERT',
      newRow: { id: 'c-1', workspace_id: 'ws-1', project_id: 'p-1', sequence: '42' },
      oldRow: null,
      originTabId: 'tab-x',
    });
    expect(chg).not.toBeNull();
    if (!chg) throw new Error('Expected change_log event envelope');
    const chgRes = resolveInvalidationsForEvent(chg, 'user-a');
    expect(chgRes.wakesSync).toBe(true);
    expect(chgRes.queryKeys).toContainEqual(['sync-change-log', 'user-a', 'ws-1', 'p-1']);
  });

  it('ref-counts shared channels and leaves zero leaked subscriptions on unmount', () => {
    const { hub, store } = makeHub();
    const fake = createFakeSupabaseClient();
    const qc = new QueryClient();

    hub.attach({ queryClient: qc, supabaseClient: fake.client, userId: 'user-a' });
    const rel1 = hub.acquireUserScope('user-a');
    const rel2 = hub.acquireUserScope('user-a');
    expect(hub.getActiveChannelCount()).toBe(1);
    expect(store.getSnapshot().state).toBe('connected');

    rel1();
    expect(hub.getActiveChannelCount()).toBe(1);
    rel2();
    expect(hub.getActiveChannelCount()).toBe(0);
    expect(store.getSnapshot().state).toBe('idle');
    hub.dispose();
  });

  it('simulates multi-client propagation (A laptop, B mobile, C reconnect, D unauthorized isolated)', async () => {
    vi.useFakeTimers();

    const laptop = makeHub();
    const mobile = makeHub();
    const desktop = makeHub();
    const unauthorized = makeHub();

    const qcA = new QueryClient();
    const qcB = new QueryClient();
    const qcC = new QueryClient();
    const qcD = new QueryClient();

    const invB = vi.spyOn(qcB, 'invalidateQueries');
    const invC = vi.spyOn(qcC, 'invalidateQueries');
    const invD = vi.spyOn(qcD, 'invalidateQueries');

    const fakeA = createFakeSupabaseClient();
    const fakeB = createFakeSupabaseClient();
    const fakeC = createFakeSupabaseClient();
    const fakeD = createFakeSupabaseClient();

    laptop.hub.attach({ queryClient: qcA, supabaseClient: fakeA.client, userId: 'user-1' });
    mobile.hub.attach({ queryClient: qcB, supabaseClient: fakeB.client, userId: 'user-1' });
    desktop.hub.attach({ queryClient: qcC, supabaseClient: fakeC.client, userId: 'user-1' });
    unauthorized.hub.attach({
      queryClient: qcD,
      supabaseClient: fakeD.client,
      userId: 'user-unauth',
    });

    const relBWs = mobile.hub.acquireWorkspaceScope('ws-1');
    const relBProj = mobile.hub.acquireProjectScope('ws-1', 'proj-1');
    const relCProj = desktop.hub.acquireProjectScope('ws-1', 'proj-1');
    // Unauthorized user D only subscribes to its own user scope — never ws-1/proj-1.
    const relDUser = unauthorized.hub.acquireUserScope('user-unauth');

    // 1. Project created -> Mobile B receives update; Unauthorized D does NOT.
    fakeB.emit('workspace:ws-1', 'projects', 'INSERT', {
      id: 'proj-2',
      workspace_id: 'ws-1',
    });
    // 2. Device registered -> Mobile B & Desktop C receive update.
    fakeB.emit('project:ws-1:proj-1', 'devices', 'INSERT', {
      id: 'dev-1',
      workspace_id: 'ws-1',
      project_id: 'proj-1',
    });

    await vi.advanceTimersByTimeAsync(25);
    expect(invB).toHaveBeenCalledWith({ queryKey: ['projects', 'user-1', 'ws-1'] });
    expect(invB).toHaveBeenCalledWith({
      queryKey: ['device-registry', 'user-1', 'ws-1', 'proj-1'],
    });
    expect(invD).not.toHaveBeenCalled();

    // 3. Desktop C disconnects, misses change, then reconciles on reconnect.
    invC.mockClear();
    desktop.hub.reconcileActiveScopes();
    await vi.advanceTimersByTimeAsync(25);
    expect(invC).toHaveBeenCalledWith({
      queryKey: ['device-registry', 'user-1', 'ws-1', 'proj-1'],
    });
    expect(invC).toHaveBeenCalledWith({
      queryKey: ['sync-change-log', 'user-1', 'ws-1', 'proj-1'],
    });

    // 4. Deduplication prevents bursty duplicate event invalidations.
    const dupEvent = {
      id: 'dev-9',
      workspace_id: 'ws-1',
      project_id: 'proj-1',
    };
    const rowTs = '2027-01-01T01:00:00.000Z';
    const recB = fakeB.channels.get('project:ws-1:proj-1');
    const devBind = recB?.bindings.find((b) => b.table === 'devices');
    devBind?.cb({ eventType: 'INSERT', new: dupEvent, commit_timestamp: rowTs });
    devBind?.cb({ eventType: 'INSERT', new: dupEvent, commit_timestamp: rowTs });
    expect(mobile.store.getSnapshot().duplicatesDiscarded).toBe(1);

    // 5. Cross-tab auth.session.changed clears cache and tears down channels.
    const clearSpy = vi.spyOn(qcB, 'clear');
    mobile.hub.handleSignal(
      {
        eventId: 'signout-1',
        eventType: 'auth.session.changed',
        schemaVersion: REALTIME_SCHEMA_VERSION,
        scope: 'user',
        userId: 'user-1',
        entityType: 'session',
        originTabId: 'other-tab',
        occurredAt: '2027-01-01T01:00:01.000Z',
        executionScope: 'live',
      },
      'cross-tab',
    );
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(mobile.store.getSnapshot().state).toBe('unauthorized');
    expect(mobile.hub.getActiveChannelCount()).toBe(0);

    relBWs();
    relBProj();
    relCProj();
    relDUser();
    laptop.hub.dispose();
    mobile.hub.dispose();
    desktop.hub.dispose();
    unauthorized.hub.dispose();
  });

  it('coalesces bursty sync wake-up signals via @synclab/core RealtimeWakeupCoalescer', async () => {
    vi.useFakeTimers();
    const { hub } = makeHub();
    const qc = new QueryClient();
    const fake = createFakeSupabaseClient();
    const wakeSpy = vi.fn();

    hub.attach({ queryClient: qc, supabaseClient: fake.client, userId: 'user-1' });
    const release = hub.acquireProjectScope('ws-1', 'proj-1');
    const unsubWake = hub.onSyncWakeup(wakeSpy);

    for (let i = 1; i <= 5; i += 1) {
      fake.emit('project:ws-1:proj-1', 'change_log', 'INSERT', {
        id: `c-${i}`,
        workspace_id: 'ws-1',
        project_id: 'proj-1',
        sequence: String(i),
      });
    }

    await vi.advanceTimersByTimeAsync(200);
    expect(wakeSpy).toHaveBeenCalledTimes(1);
    expect(wakeSpy).toHaveBeenCalledWith('ws-1', 'proj-1');

    unsubWake();
    release();
    hub.dispose();
  });
});
