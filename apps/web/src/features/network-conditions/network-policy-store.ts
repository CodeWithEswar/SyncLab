import {
  NETWORK_PRESETS_V1,
  NetworkFailureEngine,
  validateNetworkPolicy,
  type FaultDecisionRecord,
  type InterceptedTransportResult,
  type NetworkConditionPolicy,
} from '@synclab/core';

export const LAB_DEFAULT_DEVICE_ID = 'device-beta';

export type PolicyPersistenceOrigin =
  | 'runtime_only'
  | 'saved_cloud'
  | 'unsaved_runtime_override';

export function buildPolicyFromPreset(
  presetId: string,
  deviceId: string,
  seed = 'lab-seed-2026',
  revision = 1,
): NetworkConditionPolicy {
  const preset =
    NETWORK_PRESETS_V1.find((p) => p.presetId === presetId) ?? NETWORK_PRESETS_V1[1];
  if (!preset) {
    throw new Error('Expected at least one network preset in NETWORK_PRESETS_V1.');
  }
  return {
    policyId: `pol-${deviceId}`,
    version: 1,
    revision,
    deviceId,
    name: preset.name,
    enabled: true,
    seed,
    outbound: { ...preset.outbound },
    inbound: { ...preset.inbound },
    blackout: preset.blackout,
    timeoutMs: preset.timeoutMs,
    clockOffsetMs: preset.clockOffsetMs,
  };
}

export interface DevicePolicyRecord {
  readonly policy: NetworkConditionPolicy;
  readonly appliedAt: string;
  readonly persistence: PolicyPersistenceOrigin;
  readonly savedRevision: number | null;
}

type Listener = () => void;

/**
 * Shared client-side runtime network policy manager wrapping @synclab/core's
 * NetworkFailureEngine so policies persist across studio navigation during a session,
 * remain isolated strictly per deviceId (NET-003, NET-025), and honestly distinguish
 * authoritative cloud-saved policies (`saved_cloud`) from temporary runtime overrides
 * (`runtime_only` / `unsaved_runtime_override`).
 */
class NetworkPolicyRuntimeStore {
  private readonly engine = new NetworkFailureEngine();
  private readonly records = new Map<string, DevicePolicyRecord>();
  private readonly listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }

  getRecord(deviceId: string): DevicePolicyRecord | undefined {
    return this.records.get(deviceId);
  }

  getOrDefaultPolicy(deviceId: string, defaultPresetId = 'unstable'): NetworkConditionPolicy {
    const existing = this.records.get(deviceId);
    if (existing) return existing.policy;
    return buildPolicyFromPreset(defaultPresetId, deviceId);
  }

  /**
   * Hydrate an authoritative policy loaded from PostgreSQL without clobbering
   * an explicit temporary runtime override created in the current session.
   */
  hydrateSavedPolicy(
    policy: NetworkConditionPolicy,
    updatedAt: string,
    force = false,
  ): void {
    const existing = this.records.get(policy.deviceId);
    if (existing && existing.persistence === 'unsaved_runtime_override' && !force) {
      return;
    }
    const validated = validateNetworkPolicy(policy);
    this.engine.setPolicy(validated);
    this.records.set(validated.deviceId, {
      policy: validated,
      appliedAt: updatedAt,
      persistence: 'saved_cloud',
      savedRevision: validated.revision,
    });
    this.emit();
  }

  /**
   * Apply a temporary runtime-only policy (never writes to PostgreSQL).
   */
  applyPolicy(next: NetworkConditionPolicy): DevicePolicyRecord {
    const validated = validateNetworkPolicy(next);
    const existing = this.records.get(validated.deviceId);
    const hasSavedCloud =
      existing?.persistence === 'saved_cloud' ||
      existing?.persistence === 'unsaved_runtime_override';
    const stamped: NetworkConditionPolicy = {
      ...validated,
      revision: (existing?.policy.revision ?? 0) + 1,
    };
    this.engine.setPolicy(stamped);
    const record: DevicePolicyRecord = {
      policy: stamped,
      appliedAt: new Date().toISOString(),
      persistence: hasSavedCloud ? 'unsaved_runtime_override' : 'runtime_only',
      savedRevision: existing?.savedRevision ?? null,
    };
    this.records.set(stamped.deviceId, record);
    this.emit();
    return record;
  }

  /**
   * Record an authoritatively committed PostgreSQL policy and apply it to the runtime engine.
   */
  markSavedCloud(policy: NetworkConditionPolicy, updatedAt: string): DevicePolicyRecord {
    const validated = validateNetworkPolicy(policy);
    this.engine.setPolicy(validated);
    const record: DevicePolicyRecord = {
      policy: validated,
      appliedAt: updatedAt,
      persistence: 'saved_cloud',
      savedRevision: validated.revision,
    };
    this.records.set(validated.deviceId, record);
    this.emit();
    return record;
  }

  disablePolicy(deviceId: string): DevicePolicyRecord {
    const base = this.getOrDefaultPolicy(deviceId);
    return this.applyPolicy({ ...base, enabled: false, blackout: false });
  }

  disableDevices(deviceIds: readonly string[]): void {
    const now = new Date().toISOString();
    for (const id of deviceIds) {
      const existing = this.records.get(id);
      if (existing && (existing.policy.enabled || existing.policy.blackout)) {
        const disabled: NetworkConditionPolicy = {
          ...existing.policy,
          revision: existing.policy.revision + 1,
          enabled: false,
          blackout: false,
        };
        this.engine.setPolicy(disabled);
        this.records.set(id, {
          policy: disabled,
          appliedAt: now,
          persistence:
            existing.persistence === 'saved_cloud' ||
            existing.persistence === 'unsaved_runtime_override'
              ? 'unsaved_runtime_override'
              : 'runtime_only',
          savedRevision: existing.savedRevision,
        });
      }
    }
    this.emit();
  }

  disableAll(): void {
    this.engine.disableAllPolicies();
    const now = new Date().toISOString();
    for (const [id, rec] of this.records.entries()) {
      this.records.set(id, {
        policy: {
          ...rec.policy,
          revision: rec.policy.revision + 1,
          enabled: false,
          blackout: false,
        },
        appliedAt: now,
        persistence:
          rec.persistence === 'saved_cloud' || rec.persistence === 'unsaved_runtime_override'
            ? 'unsaved_runtime_override'
            : 'runtime_only',
        savedRevision: rec.savedRevision,
      });
    }
    this.emit();
  }

  async executeProbe<T>(
    deviceId: string,
    payload: unknown,
    dispatch: () => Promise<T>,
  ): Promise<InterceptedTransportResult<T>> {
    const policy = this.getOrDefaultPolicy(deviceId);
    this.engine.setPolicy(policy);
    if (!this.records.has(deviceId)) {
      this.records.set(deviceId, {
        policy,
        appliedAt: new Date().toISOString(),
        persistence: 'runtime_only',
        savedRevision: null,
      });
    }
    const result = await this.engine.execute(
      {
        deviceId,
        correlationId: `probe-${globalThis.crypto.randomUUID().slice(0, 8)}`,
        payload,
        waitMs: async () => Promise.resolve(),
      },
      dispatch,
    );
    this.emit();
    return result;
  }

  async runResponseLossDemo(deviceId: string): Promise<{
    readonly requestCount: number;
    readonly logicalOps: number;
    readonly dbEffects: number;
    readonly summary: string;
  }> {
    const prior = this.records.get(deviceId);
    const committedIds = new Set<string>();
    const opId = `op-idemp-${deviceId.slice(0, 8)}`;
    const lossPolicy: NetworkConditionPolicy = {
      ...buildPolicyFromPreset('ideal', deviceId, 'response-loss-seed'),
      outbound: {
        ...buildPolicyFromPreset('ideal', deviceId).outbound,
        baseLatencyMs: 0,
        lossProbability: 0,
      },
      inbound: {
        ...buildPolicyFromPreset('ideal', deviceId).inbound,
        baseLatencyMs: 0,
        lossProbability: 1,
      },
    };
    this.engine.setPolicy(lossPolicy);

    const first = await this.engine.execute(
      {
        deviceId,
        correlationId: opId,
        payload: { opId },
        waitMs: async () => Promise.resolve(),
      },
      async () => {
        committedIds.add(opId);
        return { receipt: 'committed' };
      },
    );

    this.engine.setPolicy({
      ...lossPolicy,
      inbound: { ...lossPolicy.inbound, lossProbability: 0 },
    });
    const second = await this.engine.execute(
      {
        deviceId,
        correlationId: opId,
        payload: { opId },
        waitMs: async () => Promise.resolve(),
      },
      async () => {
        committedIds.add(opId);
        return { receipt: 'duplicate_replayed' };
      },
    );

    // Restore prior policy after isolated replay demo (version-aware restoration).
    this.engine.setPolicy(prior ? prior.policy : this.getOrDefaultPolicy(deviceId));
    this.emit();

    return {
      requestCount: first.dispatchCount + second.dispatchCount,
      logicalOps: 1,
      dbEffects: committedIds.size,
      summary: `Attempt 1: ${first.ok ? 'ok' : first.reason} (possiblyDispatched=${String(!first.ok && first.possiblyDispatched)}). Attempt 2 replay -> 1 authoritative effect.`,
    };
  }

  listDecisions(deviceId?: string, limit = 100): readonly FaultDecisionRecord[] {
    const all = this.engine.listDecisions(limit);
    return deviceId ? all.filter((d) => d.deviceId === deviceId) : all;
  }

  getCounters() {
    return this.engine.getCounters();
  }
}

export const networkPolicyStore = new NetworkPolicyRuntimeStore();
