import {
  DEFAULT_DEVICE_RESOURCE_POLICY,
  type DeviceCloneMode,
  type DeviceConfigurationV1,
  type DeviceEventType,
  type DeviceLifecycleEvent,
  type DeviceResourcePolicy,
  type DeviceRetirementImpact,
  type DeviceStateDimensions,
  type DeviceTemplateV1,
  type VirtualDeviceIdentity,
} from './contracts.js';
import { assertDeviceLifecycleTransition, isRuntimeActiveState } from './lifecycle.js';
import {
  allocateDeviceIdentity,
  validateDeviceConfiguration,
  validateDeviceTemplate,
} from './templates.js';
import { DeviceTransportGate } from './transport-gate.js';

export interface ManagedDeviceRecord {
  readonly identity: VirtualDeviceIdentity;
  readonly config: DeviceConfigurationV1;
  readonly executionGeneration: number;
  readonly dimensions: DeviceStateDimensions;
  readonly pendingOperationCount: number;
  readonly unknownOutcomeCount: number;
  readonly unresolvedConflictCount: number;
  readonly localRecordCount: number;
  readonly durableCheckpoint: string;
  readonly transportGate: DeviceTransportGate;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly retiredAt: string | null;
}

/**
 * Central bounded manager for independent virtual device runtimes (`DEV-001`–`035`).
 * Pure TypeScript (zero React/Fastify/Supabase imports) so it runs identically in Node and browser.
 */
export class VirtualDeviceRuntimeManager {
  private readonly devices = new Map<string, ManagedDeviceRecord>();
  private readonly events: DeviceLifecycleEvent[] = [];
  private schedulerCursor = 0;

  constructor(
    private readonly scope: { readonly workspaceId: string; readonly projectId: string },
    private readonly policy: DeviceResourcePolicy = DEFAULT_DEVICE_RESOURCE_POLICY,
    private readonly nowIso: () => string = () => new Date().toISOString(),
  ) {}

  public getPolicy(): DeviceResourcePolicy {
    return this.policy;
  }

  public registerDevice(
    rawConfig: DeviceConfigurationV1,
    explicitIdentity?: VirtualDeviceIdentity,
    registeredAt?: string,
  ): ManagedDeviceRecord {
    const registeredCount = Array.from(this.devices.values()).filter(
      (d) => d.dimensions.registration === 'registered',
    ).length;
    if (registeredCount >= this.policy.maxRegisteredDevices) {
      this.emit(
        'device.resource_limit_reached',
        'system',
        0,
        `Reached maxRegisteredDevices (${this.policy.maxRegisteredDevices}).`,
      );
      throw new Error(
        `Device quota exceeded (${registeredCount}/${this.policy.maxRegisteredDevices}).`,
      );
    }

    const config = validateDeviceConfiguration(rawConfig);
    const identity = explicitIdentity ?? allocateDeviceIdentity(this.scope);
    if (
      identity.workspaceId !== this.scope.workspaceId ||
      identity.projectId !== this.scope.projectId
    ) {
      throw new Error('Cannot register device from a different workspace/project scope.');
    }
    if (this.devices.has(identity.deviceId)) {
      throw new Error(`Device ID "${identity.deviceId}" already registered.`);
    }

    if (Array.from(this.devices.values()).some((d) => d.identity.replicaId === identity.replicaId))
      throw new Error('Replica already registered.');
    const now = registeredAt ?? this.nowIso();
    const record: ManagedDeviceRecord = {
      identity,
      config,
      executionGeneration: 1,
      dimensions: {
        registration: 'registered',
        runtime: 'ready',
        storage: 'ready',
        transport: config.initialTransportMode,
        reachability: config.initialTransportMode === 'isolated' ? 'unreachable' : 'unknown',
        synchronization: 'idle',
        consistency: 'unknown',
      },
      pendingOperationCount: 0,
      unknownOutcomeCount: 0,
      unresolvedConflictCount: 0,
      localRecordCount: 0,
      durableCheckpoint: '0',
      transportGate: new DeviceTransportGate(identity.deviceId, config.initialTransportMode),
      createdAt: now,
      updatedAt: now,
      retiredAt: null,
    };

    this.devices.set(identity.deviceId, record);
    if (!registeredAt)
      this.emit(
        'device.registered',
        identity.deviceId,
        1,
        `Registered "${config.displayName}" (${identity.replicaId}).`,
      );
    return record;
  }

  /** Attach a stored registration without replaying a creation event or restoring liveness. */
  public attachRegistration(
    identity: VirtualDeviceIdentity,
    config: DeviceConfigurationV1,
    createdAt: string,
  ): ManagedDeviceRecord {
    const existing = this.devices.get(identity.deviceId);
    if (existing) {
      if (
        existing.identity.replicaId !== identity.replicaId ||
        existing.identity.incarnationId !== identity.incarnationId ||
        identity.workspaceId !== this.scope.workspaceId ||
        identity.projectId !== this.scope.projectId
      )
        throw new Error('Registration identity changed.');
      const next = { ...existing, config: validateDeviceConfiguration(config) };
      this.devices.set(identity.deviceId, next);
      return next;
    }
    return this.registerDevice(config, identity, createdAt);
  }

  public restoreExecutionGeneration(deviceId: string, generation: number): void {
    const record = this.requireDevice(deviceId);
    if (
      record.dimensions.runtime !== 'ready' ||
      !Number.isSafeInteger(generation) ||
      generation < record.executionGeneration
    )
      throw new Error('Invalid saved execution generation.');
    this.devices.set(deviceId, { ...record, executionGeneration: generation });
  }

  public provisionFromTemplate(
    rawTemplate: DeviceTemplateV1,
    count: number,
  ): readonly ManagedDeviceRecord[] {
    if (!Number.isInteger(count) || count < 1 || count > this.policy.maxRegisteredDevices) {
      throw new Error(`Invalid provisioning count (${count}).`);
    }
    const template = validateDeviceTemplate(rawTemplate);
    const created: ManagedDeviceRecord[] = [];
    for (let i = 1; i <= count; i++) {
      created.push(
        this.registerDevice({
          configurationVersion: 1,
          displayName: `${template.displayNamePattern} ${i}`,
          description: template.description,
          profile: template.profile,
          initialTransportMode: template.initialTransportMode,
          maxQueuedOperations: template.maxQueuedOperations,
          autoSyncEnabled: template.autoSyncEnabled,
        }),
      );
    }
    return created;
  }

  public getDevice(deviceId: string): ManagedDeviceRecord | null {
    return this.devices.get(deviceId) ?? null;
  }

  public listDevices(): readonly ManagedDeviceRecord[] {
    return Array.from(this.devices.values());
  }

  public getActiveRuntimeCount(): number {
    return Array.from(this.devices.values()).filter((d) =>
      isRuntimeActiveState(d.dimensions.runtime),
    ).length;
  }

  public listEvents(limit = 50): readonly DeviceLifecycleEvent[] {
    return this.events.slice(0, limit);
  }

  public start(deviceId: string): ManagedDeviceRecord {
    const dev = this.requireDevice(deviceId);
    if (dev.dimensions.runtime === 'running') return dev;

    if (!isRuntimeActiveState(dev.dimensions.runtime)) {
      const active = this.getActiveRuntimeCount();
      if (active >= this.policy.maxActiveRuntimes) {
        this.emit(
          'device.resource_limit_reached',
          deviceId,
          dev.executionGeneration,
          `Cannot start "${dev.config.displayName}": active runtime limit (${this.policy.maxActiveRuntimes}) reached.`,
        );
        throw new Error(
          `Active runtime limit reached (${active}/${this.policy.maxActiveRuntimes}). Stop another device first.`,
        );
      }
    }

    if (dev.dimensions.runtime === 'stopped') {
      assertDeviceLifecycleTransition('stopped', 'starting');
      assertDeviceLifecycleTransition('starting', 'running');
    } else assertDeviceLifecycleTransition(dev.dimensions.runtime, 'running');
    const updated: ManagedDeviceRecord = {
      ...dev,
      dimensions: { ...dev.dimensions, runtime: 'running', synchronization: 'idle' },
      updatedAt: this.nowIso(),
    };
    this.devices.set(deviceId, updated);
    this.emit(
      dev.dimensions.runtime === 'paused' ? 'device.resumed' : 'device.started',
      deviceId,
      updated.executionGeneration,
      `Started "${dev.config.displayName}".`,
    );
    return updated;
  }

  public pause(deviceId: string): ManagedDeviceRecord {
    const dev = this.requireDevice(deviceId);
    assertDeviceLifecycleTransition(dev.dimensions.runtime, 'paused');
    const updated: ManagedDeviceRecord = {
      ...dev,
      dimensions: { ...dev.dimensions, runtime: 'paused', synchronization: 'waiting' },
      updatedAt: this.nowIso(),
    };
    this.devices.set(deviceId, updated);
    this.emit(
      'device.paused',
      deviceId,
      updated.executionGeneration,
      `Paused "${dev.config.displayName}" (pending ops preserved).`,
    );
    return updated;
  }

  public stop(deviceId: string): ManagedDeviceRecord {
    const dev = this.requireDevice(deviceId);
    if (dev.dimensions.runtime === 'running' || dev.dimensions.runtime === 'paused') {
      assertDeviceLifecycleTransition(dev.dimensions.runtime, 'stopping');
      assertDeviceLifecycleTransition('stopping', 'stopped');
    } else assertDeviceLifecycleTransition(dev.dimensions.runtime, 'stopped');
    const updated: ManagedDeviceRecord = {
      ...dev,
      dimensions: { ...dev.dimensions, runtime: 'stopped', synchronization: 'idle' },
      updatedAt: this.nowIso(),
    };
    this.devices.set(deviceId, updated);
    this.emit(
      'device.stopped',
      deviceId,
      updated.executionGeneration,
      `Stopped "${dev.config.displayName}" (durable DB preserved).`,
    );
    return updated;
  }

  public restart(deviceId: string): ManagedDeviceRecord {
    const dev = this.requireDevice(deviceId);
    assertDeviceLifecycleTransition(dev.dimensions.runtime, 'restarting');
    if (
      !isRuntimeActiveState(dev.dimensions.runtime) &&
      this.getActiveRuntimeCount() >= this.policy.maxActiveRuntimes
    )
      throw new Error('Active runtime limit reached.');
    const nextGen = dev.executionGeneration + 1;
    const updated: ManagedDeviceRecord = {
      ...dev,
      executionGeneration: nextGen,
      dimensions: { ...dev.dimensions, runtime: 'running', synchronization: 'idle' },
      updatedAt: this.nowIso(),
    };
    this.devices.set(deviceId, updated);
    this.emit(
      'device.recovered',
      deviceId,
      nextGen,
      `Restarted "${dev.config.displayName}" at generation ${nextGen} (pending ops preserved).`,
    );
    return updated;
  }

  public isolateTransport(deviceId: string): ManagedDeviceRecord {
    const dev = this.requireDevice(deviceId);
    dev.transportGate.isolate();
    const updated: ManagedDeviceRecord = {
      ...dev,
      dimensions: { ...dev.dimensions, transport: 'isolated', reachability: 'unreachable' },
      updatedAt: this.nowIso(),
    };
    this.devices.set(deviceId, updated);
    this.emit(
      'device.transport_isolated',
      deviceId,
      updated.executionGeneration,
      `Isolated transport for "${dev.config.displayName}".`,
    );
    return updated;
  }

  public enableTransport(deviceId: string): ManagedDeviceRecord {
    const dev = this.requireDevice(deviceId);
    dev.transportGate.enable();
    const updated: ManagedDeviceRecord = {
      ...dev,
      dimensions: { ...dev.dimensions, transport: 'enabled', reachability: 'unknown' },
      updatedAt: this.nowIso(),
    };
    this.devices.set(deviceId, updated);
    this.emit(
      'device.transport_enabled',
      deviceId,
      updated.executionGeneration,
      `Enabled transport for "${dev.config.displayName}".`,
    );
    return updated;
  }

  /**
   * Checks whether an async result belongs to the active execution generation (`DEV-023`).
   */
  public isGenerationCurrent(deviceId: string, generation: number): boolean {
    const dev = this.devices.get(deviceId);
    return (
      dev !== undefined &&
      dev.executionGeneration === generation &&
      dev.dimensions.registration === 'registered'
    );
  }

  /**
   * Safe snapshot-based clone: allocates fresh deviceId, replicaId, and incarnationId
   * and NEVER copies pending operations, receipts, or leases (`DEV-009`).
   */
  public cloneDevice(
    sourceDeviceId: string,
    mode: DeviceCloneMode,
    displayNameOverride?: string,
  ): ManagedDeviceRecord {
    const src = this.requireDevice(sourceDeviceId);
    const freshIdentity = allocateDeviceIdentity(this.scope);
    const cloneName = displayNameOverride?.trim() || `${src.config.displayName} (Clone)`;
    const cloned = this.registerDevice(
      {
        ...src.config,
        displayName: cloneName.slice(0, 80),
      },
      freshIdentity,
    );
    const updated: ManagedDeviceRecord = {
      ...cloned,
      durableCheckpoint: mode === 'configuration-only' ? '0' : src.durableCheckpoint,
      pendingOperationCount: 0,
      unknownOutcomeCount: 0,
      unresolvedConflictCount: 0,
    };
    this.devices.set(updated.identity.deviceId, updated);
    this.emit(
      'device.clone_created',
      updated.identity.deviceId,
      updated.executionGeneration,
      `Cloned "${src.config.displayName}" (${mode}) -> "${updated.config.displayName}" (${updated.identity.replicaId}).`,
    );
    return updated;
  }

  public assessRetirementImpact(deviceId: string): DeviceRetirementImpact {
    const dev = this.requireDevice(deviceId);
    const warnings: string[] = [];
    if (dev.pendingOperationCount > 0) {
      warnings.push(`${dev.pendingOperationCount} unsynchronized pending operation(s) exist.`);
    }
    if (dev.unknownOutcomeCount > 0) {
      warnings.push(`${dev.unknownOutcomeCount} operation(s) have unknown remote outcomes.`);
    }
    if (dev.unresolvedConflictCount > 0) {
      warnings.push(`${dev.unresolvedConflictCount} unresolved conflict(s) require attention.`);
    }
    const hasWork =
      dev.pendingOperationCount > 0 ||
      dev.unknownOutcomeCount > 0 ||
      dev.unresolvedConflictCount > 0;
    return {
      deviceId,
      pendingOperationCount: dev.pendingOperationCount,
      unknownOutcomeCount: dev.unknownOutcomeCount,
      unresolvedConflictCount: dev.unresolvedConflictCount,
      hasUnsynchronizedWork: hasWork,
      requiresExplicitAck: hasWork,
      warnings,
    };
  }

  public retireDevice(
    deviceId: string,
    acknowledgeUnsynchronizedData = false,
  ): ManagedDeviceRecord {
    const dev = this.requireDevice(deviceId);
    const impact = this.assessRetirementImpact(deviceId);
    if (impact.requiresExplicitAck && !acknowledgeUnsynchronizedData) {
      throw new Error(
        `Cannot retire device "${dev.config.displayName}" with unsynchronized work without explicit acknowledgement (DEV-025, DEV-026).`,
      );
    }
    if (isRuntimeActiveState(dev.dimensions.runtime)) {
      dev.transportGate.isolate();
    }
    const now = this.nowIso();
    const updated: ManagedDeviceRecord = {
      ...dev,
      dimensions: {
        ...dev.dimensions,
        registration: 'retired',
        runtime: 'retired',
        transport: 'isolated',
        synchronization: 'idle',
      },
      retiredAt: now,
      updatedAt: now,
    };
    this.devices.set(deviceId, updated);
    this.emit(
      'device.retired',
      deviceId,
      updated.executionGeneration,
      `Retired "${dev.config.displayName}".`,
    );
    return updated;
  }

  /**
   * Fair round-robin selection across running, non-isolated devices so no single
   * device monopolizes transport slots.
   */
  public selectNextEligibleDevice(): ManagedDeviceRecord | null {
    const eligible = Array.from(this.devices.values()).filter(
      (d) =>
        d.dimensions.registration === 'registered' &&
        d.dimensions.runtime === 'running' &&
        d.dimensions.transport === 'enabled',
    );
    if (eligible.length === 0) return null;
    const chosen = eligible[this.schedulerCursor % eligible.length] ?? null;
    this.schedulerCursor = (this.schedulerCursor + 1) % eligible.length;
    return chosen;
  }

  /**
   * Updates observed durable metrics from an actual SQLite store without mutating state.
   */
  public recordObservedMetrics(
    deviceId: string,
    generation: number,
    metrics: {
      readonly pendingOperationCount: number;
      readonly unknownOutcomeCount: number;
      readonly unresolvedConflictCount: number;
      readonly localRecordCount: number;
      readonly durableCheckpoint: string;
    },
  ): boolean {
    if (!this.isGenerationCurrent(deviceId, generation)) return false;
    const dev = this.devices.get(deviceId);
    if (!dev) return false;
    this.devices.set(deviceId, {
      ...dev,
      ...metrics,
      updatedAt: this.nowIso(),
    });
    return true;
  }

  /**
   * Releases all active runtimes cleanly on workspace/account switch without deleting durable state.
   */
  public suspendAllForScopeSwitch(): void {
    for (const [id, dev] of this.devices.entries()) {
      dev.transportGate.isolate();
      if (
        dev.dimensions.registration === 'registered' &&
        isRuntimeActiveState(dev.dimensions.runtime)
      ) {
        this.devices.set(id, {
          ...dev,
          executionGeneration: dev.executionGeneration + 1,
          dimensions: { ...dev.dimensions, runtime: 'stopped', synchronization: 'idle' },
          updatedAt: this.nowIso(),
        });
      }
    }
  }

  private requireDevice(deviceId: string): ManagedDeviceRecord {
    const dev = this.devices.get(deviceId);
    if (!dev) throw new Error(`Virtual device "${deviceId}" not found.`);
    return dev;
  }

  private emit(
    eventType: DeviceEventType,
    deviceId: string,
    executionGeneration: number,
    summary: string,
  ): void {
    const evt: DeviceLifecycleEvent = {
      eventId: globalThis.crypto.randomUUID(),
      eventType,
      workspaceId: this.scope.workspaceId,
      projectId: this.scope.projectId,
      deviceId,
      executionGeneration,
      correlationId: globalThis.crypto.randomUUID(),
      summary,
      occurredAt: this.nowIso(),
    };
    this.events.unshift(evt);
    if (this.events.length > 200) this.events.length = 200;
  }
}
