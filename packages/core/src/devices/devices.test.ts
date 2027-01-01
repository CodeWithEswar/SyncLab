import { describe, expect, it } from 'vitest';
import {
  BUILTIN_DEVICE_TEMPLATES,
  DeviceTransportGate,
  VirtualDeviceRuntimeManager,
  canTransitionDeviceLifecycle,
  validateDeviceTemplate,
} from '../index.js';

const WS = '00000000-0000-4000-8000-000000000001';
const PROJ = '00000000-0000-4000-8000-000000000002';

describe('Phase 21: VirtualDeviceRuntimeManager, lifecycle, isolation, cloning & templates', () => {
  it('enforces legal lifecycle transitions and independent state dimensions', () => {
    expect(canTransitionDeviceLifecycle('ready', 'running')).toBe(true);
    expect(canTransitionDeviceLifecycle('retired', 'running')).toBe(false);

    const mgr = new VirtualDeviceRuntimeManager({ workspaceId: WS, projectId: PROJ });
    const tpl = BUILTIN_DEVICE_TEMPLATES[0];
    if (!tpl) throw new Error('Expected template');
    const [a, b, c] = mgr.provisionFromTemplate(tpl, 3);
    expect(a && b && c).toBeTruthy();
    if (!a || !b || !c) return;

    // Distinct identities & incarnations (DEV-001, DEV-008)
    expect(new Set([a.identity.deviceId, b.identity.deviceId, c.identity.deviceId]).size).toBe(3);
    expect(new Set([a.identity.replicaId, b.identity.replicaId, c.identity.replicaId]).size).toBe(
      3,
    );

    mgr.start(a.identity.deviceId);
    mgr.start(b.identity.deviceId);
    mgr.start(c.identity.deviceId);
    expect(mgr.getActiveRuntimeCount()).toBe(3);

    // Pause preserves ops; Stop preserves durable DB; Restart increments generation (DEV-017..019, DEV-023)
    mgr.recordObservedMetrics(a.identity.deviceId, 1, {
      pendingOperationCount: 2,
      unknownOutcomeCount: 0,
      unresolvedConflictCount: 0,
      localRecordCount: 5,
      durableCheckpoint: '3',
    });
    const paused = mgr.pause(a.identity.deviceId);
    expect(paused.dimensions.runtime).toBe('paused');
    expect(paused.pendingOperationCount).toBe(2);

    mgr.start(a.identity.deviceId);
    expect(mgr.listEvents(1)[0]?.eventType).toBe('device.resumed');
    mgr.stop(a.identity.deviceId);
    expect(mgr.start(a.identity.deviceId).pendingOperationCount).toBe(2);
    const restored = new VirtualDeviceRuntimeManager({ workspaceId: WS, projectId: PROJ });
    expect(restored.attachRegistration(a.identity, a.config, a.createdAt).dimensions.runtime).toBe(
      'ready',
    );
    expect(restored.listEvents()).toEqual([]);
    expect(() =>
      restored.registerDevice(b.config, { ...b.identity, replicaId: a.identity.replicaId }),
    ).toThrow(/Replica/);
    const restarted = mgr.restart(a.identity.deviceId);
    expect(restarted.executionGeneration).toBe(2);
    expect(mgr.isGenerationCurrent(a.identity.deviceId, 1)).toBe(false);
    expect(mgr.isGenerationCurrent(a.identity.deviceId, 2)).toBe(true);

    // Stale generation metrics update rejected
    expect(
      mgr.recordObservedMetrics(a.identity.deviceId, 1, {
        pendingOperationCount: 99,
        unknownOutcomeCount: 0,
        unresolvedConflictCount: 0,
        localRecordCount: 99,
        durableCheckpoint: '99',
      }),
    ).toBe(false);
  });

  it('enforces resource quotas, safe cloning, and retirement impact checks', () => {
    const mgr = new VirtualDeviceRuntimeManager(
      { workspaceId: WS, projectId: PROJ },
      {
        defaultLabDevices: 2,
        maxRegisteredDevices: 3,
        maxActiveRuntimes: 1,
        maxQueuedOperationsPerDevice: 100,
        maxConcurrentRequestsPerDevice: 1,
      },
    );
    const d1 = mgr.registerDevice({
      configurationVersion: 1,
      displayName: 'Primary',
      description: '',
      profile: 'desktop',
      initialTransportMode: 'enabled',
      maxQueuedOperations: 100,
      autoSyncEnabled: true,
    });
    const d2 = mgr.registerDevice({
      configurationVersion: 1,
      displayName: 'Secondary',
      description: '',
      profile: 'mobile',
      initialTransportMode: 'isolated',
      maxQueuedOperations: 100,
      autoSyncEnabled: true,
    });
    mgr.start(d1.identity.deviceId);
    expect(() => mgr.start(d2.identity.deviceId)).toThrow(/Active runtime limit reached/);

    // Cloning allocates new identities and strips pending operations (DEV-009)
    mgr.recordObservedMetrics(d1.identity.deviceId, 1, {
      pendingOperationCount: 4,
      unknownOutcomeCount: 1,
      unresolvedConflictCount: 0,
      localRecordCount: 10,
      durableCheckpoint: '7',
    });
    const clone = mgr.cloneDevice(d1.identity.deviceId, 'authoritative-snapshot', 'Cloned Alpha');
    expect(clone.identity.deviceId).not.toBe(d1.identity.deviceId);
    expect(clone.identity.replicaId).not.toBe(d1.identity.replicaId);
    expect(clone.pendingOperationCount).toBe(0);
    expect(clone.durableCheckpoint).toBe('7');

    // Quota cap enforced
    expect(() =>
      mgr.registerDevice({
        configurationVersion: 1,
        displayName: 'Overflow',
        description: '',
        profile: 'tablet',
        initialTransportMode: 'enabled',
        maxQueuedOperations: 100,
        autoSyncEnabled: true,
      }),
    ).toThrow(/Device quota exceeded/);

    // Retirement requires acknowledgement for unsynchronized work (DEV-025, DEV-026)
    expect(() => mgr.retireDevice(d1.identity.deviceId, false)).toThrow(/unsynchronized work/);
    expect(mgr.retireDevice(d1.identity.deviceId, true).dimensions.registration).toBe('retired');
  });

  it('rejects secret/identity fields in templates and isolates transport gates safely', async () => {
    expect(() =>
      validateDeviceTemplate({
        ...BUILTIN_DEVICE_TEMPLATES[0],
        accessToken: 'should-fail',
      }),
    ).toThrow(/Forbidden secret\/identity field/);

    const gate = new DeviceTransportGate('dev-1', 'isolated');
    const preBlocked = await gate.execute(async () => 'ok');
    expect(preBlocked.ok).toBe(false);
    if (!preBlocked.ok) {
      expect(preBlocked.reason).toBe('isolated_before_dispatch');
      expect(preBlocked.possiblyDispatched).toBe(false);
    }

    gate.enable();
    const inFlight = gate.execute(
      (signal) =>
        new Promise<string>((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    gate.isolate();
    const outcome = await inFlight;
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.reason).toBe('isolated_in_flight');
      expect(outcome.possiblyDispatched).toBe(true);
    }
  });
});
