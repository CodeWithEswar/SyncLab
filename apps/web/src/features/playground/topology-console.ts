import { BUILTIN_BENCHMARK_DEFINITIONS, type ManagedDeviceRecord } from '@synclab/core';
import { generateOperationId } from '@synclab/protocol';
import { runBenchmarkSuite } from '../benchmarks/suite-runners';
import { compareInventory } from '../devices/InventoryComparison';
import { pullInventory } from '../devices/lab';
import type { useDeviceRegistry } from '../devices/registry';
import { fetchPublicStatusSnapshot } from '../status/status-api';

export type ConsoleSeverity = 'info' | 'success' | 'warning' | 'error';

export type ConsoleTargetKind = 'device' | 'service';

export type TopologyOperationId =
  | 'device.inspect'
  | 'device.start'
  | 'device.pause'
  | 'device.stop'
  | 'device.disconnect'
  | 'device.reconnect'
  | 'storage.inspect'
  | 'queue.inspect'
  | 'queue.create'
  | 'sync.run'
  | 'convergence.verify'
  | 'benchmark.run'
  | 'health.check';

export interface TopologyOperationSpec {
  readonly id: TopologyOperationId;
  readonly command: string;
  readonly label: string;
  readonly targetKinds: readonly ConsoleTargetKind[];
  readonly description: string;
  readonly requiresDevicePermission?:
    'device:start' | 'device:pause' | 'device:stop' | 'device:isolate';
}

/**
 * Single allowlisted operation registry shared by the Topology toolbar,
 * node context menu, and restricted application console input.
 *
 * Security: Zero arbitrary shell, SQL, eval, or external network execution.
 */
export const TOPOLOGY_OPERATIONS: readonly TopologyOperationSpec[] = [
  {
    id: 'device.inspect',
    command: 'device inspect',
    label: 'Inspect device',
    targetKinds: ['device'],
    description: 'Reads live runtime lifecycle, storage mode, transport, and queue counts.',
  },
  {
    id: 'device.start',
    command: 'device start',
    label: 'Start runtime',
    targetKinds: ['device'],
    description: 'Starts the selected virtual device runtime.',
    requiresDevicePermission: 'device:start',
  },
  {
    id: 'device.pause',
    command: 'device pause',
    label: 'Pause runtime',
    targetKinds: ['device'],
    description: 'Pauses the selected virtual device runtime.',
    requiresDevicePermission: 'device:pause',
  },
  {
    id: 'device.stop',
    command: 'device stop',
    label: 'Stop runtime',
    targetKinds: ['device'],
    description: 'Stops the selected virtual device runtime.',
    requiresDevicePermission: 'device:stop',
  },
  {
    id: 'device.disconnect',
    command: 'device disconnect',
    label: 'Disconnect transport',
    targetKinds: ['device'],
    description: 'Isolates device transport gate without stopping its runtime.',
    requiresDevicePermission: 'device:isolate',
  },
  {
    id: 'device.reconnect',
    command: 'device reconnect',
    label: 'Reconnect transport',
    targetKinds: ['device'],
    description: 'Re-enables device transport gate.',
    requiresDevicePermission: 'device:isolate',
  },
  {
    id: 'storage.inspect',
    command: 'storage inspect',
    label: 'Inspect local storage',
    targetKinds: ['device'],
    description: 'Reads session record count and pull cursor (in-memory store).',
  },
  {
    id: 'queue.inspect',
    command: 'queue inspect',
    label: 'Inspect queue',
    targetKinds: ['device'],
    description: 'Reports pending, claimed, in-flight, unknown, and dead-letter counts.',
  },
  {
    id: 'queue.create',
    command: 'queue create',
    label: 'Create local operation',
    targetKinds: ['device'],
    description: 'Commits a validated inventory mutation into the local outbox queue.',
    requiresDevicePermission: 'device:start',
  },
  {
    id: 'sync.run',
    command: 'sync run',
    label: 'Synchronize device',
    targetKinds: ['device'],
    description: 'Executes push + pull sync through the device transport gate.',
    requiresDevicePermission: 'device:start',
  },
  {
    id: 'convergence.verify',
    command: 'convergence verify',
    label: 'Verify convergence',
    targetKinds: ['device'],
    description: 'Computes real SHA-256 Merkle comparison against a peer replica.',
  },
  {
    id: 'benchmark.run',
    command: 'benchmark run',
    label: 'Run benchmark',
    targetKinds: ['device', 'service'],
    description: 'Executes isolated standard-sqlite-1k Browser store benchmark suite.',
  },
  {
    id: 'health.check',
    command: 'health check',
    label: 'Inspect service health',
    targetKinds: ['service', 'device'],
    description: 'Calls the live public /status/monitoring snapshot endpoint.',
  },
];

export interface ConsoleRequestRecord {
  readonly id: string;
  readonly method: 'GET' | 'POST';
  readonly endpoint: string;
  readonly status: string;
  readonly durationMs: number;
  readonly operationCount: number;
  readonly receiptCount: number;
  readonly observedAt: string;
  readonly source: 'lab_transport' | 'public_api';
}

export interface ConsoleEvent {
  readonly eventId: string;
  readonly executionId: string;
  readonly seq: number;
  readonly timestamp: string;
  readonly severity: ConsoleSeverity;
  readonly phase: string;
  readonly targetLabel: string;
  readonly targetId: string;
  readonly message: string;
  readonly durationMs?: number;
  readonly request?: ConsoleRequestRecord;
}

export interface ConsoleExecutionContext {
  readonly registry: ReturnType<typeof useDeviceRegistry>;
  readonly devices: readonly ManagedDeviceRecord[];
  readonly apiBaseUrl: string;
  readonly targetId: string;
  readonly targetKind: ConsoleTargetKind;
  readonly targetLabel: string;
  readonly emit: (event: Omit<ConsoleEvent, 'eventId' | 'seq' | 'timestamp'>) => void;
}

export function parseTopologyCommand(
  rawInput: string,
  targetKind: ConsoleTargetKind,
):
  | { readonly ok: true; readonly spec: TopologyOperationSpec }
  | { readonly ok: false; readonly error: string } {
  const normalized = rawInput.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized)
    return { ok: false, error: 'Enter a SyncLab console command (e.g. queue inspect).' };

  const match = TOPOLOGY_OPERATIONS.find((op) => op.command === normalized || op.id === normalized);
  if (!match) {
    return {
      ok: false,
      error: `Command "${rawInput.trim()}" is not in the allowlisted SyncLab console registry. Arbitrary shell/SQL execution is disabled.`,
    };
  }
  if (!match.targetKinds.includes(targetKind)) {
    return {
      ok: false,
      error: `"${match.command}" requires a ${match.targetKinds.join(' or ')} target.`,
    };
  }
  return { ok: true, spec: match };
}

export function getOperationsForTarget(
  targetKind: ConsoleTargetKind,
): readonly TopologyOperationSpec[] {
  return TOPOLOGY_OPERATIONS.filter((op) => op.targetKinds.includes(targetKind));
}

export async function executeTopologyOperation(
  opId: TopologyOperationId,
  ctx: ConsoleExecutionContext,
): Promise<void> {
  const spec = TOPOLOGY_OPERATIONS.find((o) => o.id === opId);
  const executionId = `exec-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const emit = (
    severity: ConsoleSeverity,
    phase: string,
    message: string,
    extra?: { readonly durationMs?: number; readonly request?: ConsoleRequestRecord },
  ) => {
    ctx.emit({
      executionId,
      severity,
      phase,
      targetLabel: ctx.targetLabel,
      targetId: ctx.targetId,
      message,
      ...(extra?.durationMs !== undefined ? { durationMs: extra.durationMs } : {}),
      ...(extra?.request ? { request: extra.request } : {}),
    });
  };

  if (!spec) {
    emit('error', 'registry', `Unknown operation "${opId}".`);
    return;
  }

  emit('info', 'cmd', `$ ${spec.command} --target "${ctx.targetLabel}"`);

  const data = ctx.registry.query.data;
  const device =
    ctx.targetKind === 'device'
      ? ctx.devices.find((d) => d.identity.deviceId === ctx.targetId)
      : undefined;
  const lab = device ? data?.labs.get(device.identity.deviceId) : undefined;

  if (spec.requiresDevicePermission && !ctx.registry.can(spec.requiresDevicePermission)) {
    emit('error', 'authz', `Permission denied: requires "${spec.requiresDevicePermission}".`);
    return;
  }

  const requireDevice = (): { dev: ManagedDeviceRecord; lab: NonNullable<typeof lab> } | null => {
    if (!device || !lab || !data) {
      emit('error', 'target', 'Select a registered virtual device to run this command.');
      return null;
    }
    return { dev: device, lab };
  };

  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();

  try {
    if (opId === 'device.inspect') {
      const target = requireDevice();
      if (!target) return;
      const snap = target.lab.qEngine.getSnapshot();
      emit(
        'info',
        'device',
        `runtime=${target.dev.dimensions.runtime} · transport=${target.dev.dimensions.transport} · storage=${target.dev.dimensions.storage} · gen=${target.dev.executionGeneration} · pending=${snap.countsByStatus.pending}`,
      );
      return;
    }

    if (opId === 'device.start' || opId === 'device.pause' || opId === 'device.stop') {
      const target = requireDevice();
      if (!target || !data) return;
      const id = target.dev.identity.deviceId;
      if (opId === 'device.start') data.manager.start(id);
      else if (opId === 'device.pause') data.manager.pause(id);
      else data.manager.stop(id);
      ctx.registry.refresh();
      await ctx.registry.persist().catch(() => {
        emit('warning', 'checkpoint', 'Local runtime checkpoint could not be persisted.');
      });
      const updated = data.manager.getDevice(id);
      emit(
        'success',
        'runtime',
        `${target.dev.config.displayName} transitioned to ${updated?.dimensions.runtime ?? opId}.`,
      );
      return;
    }

    if (opId === 'device.disconnect' || opId === 'device.reconnect') {
      const target = requireDevice();
      if (!target || !data) return;
      const id = target.dev.identity.deviceId;
      if (opId === 'device.disconnect') data.manager.isolateTransport(id);
      else data.manager.enableTransport(id);
      ctx.registry.refresh();
      await ctx.registry.persist().catch(() => {
        emit('warning', 'checkpoint', 'Local runtime checkpoint could not be persisted.');
      });
      emit(
        opId === 'device.disconnect' ? 'warning' : 'success',
        'transport',
        opId === 'device.disconnect'
          ? `${target.dev.config.displayName} transport isolated (runtime remains ${target.dev.dimensions.runtime}).`
          : `${target.dev.config.displayName} transport reconnected.`,
      );
      return;
    }

    if (opId === 'storage.inspect') {
      const target = requireDevice();
      if (!target) return;
      const recs = target.lab.mutStore.listRecords(target.lab.collectionId);
      emit(
        'info',
        'storage',
        `adapter=in-memory session store · records=${recs.length} · pullCursor=${target.lab.pullCursor} (not durable disk SQLite/OPFS).`,
      );
      return;
    }

    if (opId === 'queue.inspect') {
      const target = requireDevice();
      if (!target) return;
      const s = target.lab.qEngine.getSnapshot();
      emit(
        'info',
        'queue',
        `pending=${s.countsByStatus.pending} · claimed=${s.countsByStatus.claimed} · in_flight=${s.countsByStatus.in_flight} · ack=${s.countsByStatus.acknowledged} · unknown=${s.outcomeUnknownCount} · dead=${s.deadLetterCount}`,
      );
      return;
    }

    if (opId === 'queue.create') {
      const target = requireDevice();
      if (!target) return;
      const snap = target.lab.qEngine.getSnapshot();
      if (snap.totalOutbox >= target.dev.config.maxQueuedOperations) {
        emit('error', 'queue', 'Session queue capacity reached.');
        return;
      }
      const operationId = generateOperationId();
      const result = await target.lab.mutEngine.execute(
        target.lab.context,
        {
          type: 'create',
          operationId,
          recordId: generateOperationId(),
          collectionId: target.lab.collectionId,
          payload: { product: 'Console batch', qty: 25 },
          schemaVersion: 1,
        },
        {
          policy: {
            role: ctx.registry.role,
            authState: ctx.registry.cloud ? 'verified' : 'guest-local',
          },
        },
      );
      if (result.status !== 'committed') {
        emit(
          'error',
          'mutation',
          result.status === 'rejected' ? result.error.message : 'Mutation outcome unknown.',
        );
        return;
      }
      const entry = target.lab.mutStore.getOutboxEntry(operationId);
      if (!entry) {
        emit('error', 'queue', 'Committed outbox entry missing.');
        return;
      }
      target.lab.qStore.seedFromOutboxEntry(entry);
      ctx.registry.refresh();
      emit('success', 'queue', `Enqueued operation ${operationId.slice(0, 8)} (qty=25).`);
      return;
    }

    if (opId === 'sync.run') {
      const target = requireDevice();
      if (!target) return;
      if (target.dev.dimensions.runtime !== 'running') {
        emit(
          'warning',
          'runtime',
          `Synchronization blocked: runtime is ${target.dev.dimensions.runtime}. Start device first.`,
        );
        return;
      }
      if (target.dev.dimensions.transport === 'isolated') {
        emit('warning', 'transport', 'Synchronization blocked: device transport is isolated.');
        return;
      }
      emit('info', 'sync', 'Running push + pull through lab transport gate…');
      const outcome = await target.dev.transportGate.execute(async () => {
        const run = await target.lab.pushEngine.executePush({
          ownerId: target.dev.identity.deviceId,
          maxBatches: 3,
        });
        target.lab.runs.unshift(run);
        if (target.lab.qEngine.getSnapshot().outcomeUnknownCount > 0) {
          throw new Error('Delivery outcome unknown. Reconcile receipts before pulling.');
        }
        pullInventory(target.lab);
        return run;
      });
      ctx.registry.refresh();
      const durationMs = Math.max(
        0,
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - started,
      );
      if (!outcome.ok) {
        emit('warning', 'transport', `Blocked (${outcome.reason}): ${outcome.message}`);
        return;
      }
      const run = outcome.value;
      emit(
        run.errorCategory ? 'error' : 'success',
        'sync',
        `Completed (${run.lifecycle}) · applied=${run.appliedCount} · conflicts=${run.conflictCount} · cursor=${target.lab.pullCursor}`,
        {
          durationMs,
          request: {
            id: run.runId,
            method: 'POST',
            endpoint: 'lab://sync/push+pull',
            status: run.errorCategory ? `error (${run.errorCategory})` : '200 (lab ledger)',
            durationMs: run.totalDurationMs,
            operationCount: run.appliedCount + run.conflictCount,
            receiptCount: run.appliedCount,
            observedAt: new Date().toISOString(),
            source: 'lab_transport',
          },
        },
      );
      return;
    }

    if (opId === 'convergence.verify') {
      const target = requireDevice();
      if (!target || !data) return;
      const peer = ctx.devices.find((d) => d.identity.deviceId !== target.dev.identity.deviceId);
      if (!peer) {
        emit('warning', 'merkle', 'Register a second virtual device to compare replicas.');
        return;
      }
      const peerLab = data.labs.get(peer.identity.deviceId);
      if (!peerLab) {
        emit('error', 'merkle', 'Peer replica lab unavailable.');
        return;
      }
      const verdict = await compareInventory(target.lab, peerLab);
      emit(
        verdict.includes('equivalent') ? 'success' : 'warning',
        'merkle',
        `${target.dev.config.displayName} vs ${peer.config.displayName}: ${verdict}`,
      );
      return;
    }

    if (opId === 'benchmark.run') {
      const def = BUILTIN_BENCHMARK_DEFINITIONS.find((d) => d.id === 'standard-sqlite-1k');
      if (!def) {
        emit('error', 'benchmark', 'Suite definition not found.');
        return;
      }
      emit('info', 'benchmark', `Running ${def.id} (isolated Browser store)…`);
      const res = await runBenchmarkSuite(def);
      emit(
        res.correctnessPassed ? 'success' : 'error',
        'benchmark',
        `${res.suiteId}: ${res.durationMs.toFixed(1)} ms · ${Math.round(res.opsPerSec ?? 0).toLocaleString()} ops/s (${res.runnerLabel})`,
        { durationMs: res.durationMs },
      );
      return;
    }

    if (opId === 'health.check') {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const snapshot = await fetchPublicStatusSnapshot(ctx.apiBaseUrl, '24h');
      const durationMs = Math.max(
        0,
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0,
      );
      const summary = snapshot.services
        .map((s) => `${s.id}=${s.stale ? 'stale' : s.status}`)
        .join(' · ');
      emit('success', 'health', `Public probes: ${summary}`, {
        durationMs,
        request: {
          id: `probe-${Date.now()}`,
          method: 'GET',
          endpoint: `${ctx.apiBaseUrl}/status/monitoring?range=24h`,
          status: '200 OK',
          durationMs,
          operationCount: 0,
          receiptCount: snapshot.services.length,
          observedAt: new Date().toISOString(),
          source: 'public_api',
        },
      });
    }
  } catch (err) {
    emit('error', 'error', err instanceof Error ? err.message : 'Operation execution failed.');
  }
}
