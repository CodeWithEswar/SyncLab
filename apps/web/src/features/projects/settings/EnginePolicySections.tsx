import { useEffect, useState } from 'react';
import {
  DEFAULT_ADAPTIVE_BATCH_POLICY,
  DEFAULT_CONSERVATIVE_POLICY,
  DEFAULT_DEVICE_RESOURCE_POLICY,
  DEFAULT_QUEUE_CAPACITY_POLICY,
} from '@synclab/core';
import { DEFAULT_PROTOCOL_LIMITS } from '@synclab/protocol';
import {
  LOCAL_SCHEMA_VERSION,
  detectBrowserStorageCapabilities,
  queryStorageQuota,
} from '@synclab/sqlite-adapter';
import {
  DEFAULT_LOCAL_RESOURCE_LIMITS,
  type BrowserStorageCapabilities,
  type StorageQuotaInfo,
} from '@synclab/storage-contracts';
import { Badge, Icon } from '@synclab/ui';
import { useDeviceRegistry } from '../../devices/registry';
import {
  PolicyList,
  PolicyRow,
  ProgressRing,
  SettingsSectionPanel,
  StudioLinkButton,
} from './SettingsPrimitives';
import { formatByteLimit, getSettingsSectionMeta } from './settings-registry';

export function SynchronizationSettingsSection({ projectBase }: { readonly projectBase: string }) {
  return (
    <SettingsSectionPanel
      meta={getSettingsSectionMeta('sync')}
      headerAction={
        <StudioLinkButton to={`${projectBase}/sync`} label="Push sync" icon="syncArrows" />
      }
    >
      <PolicyList>
        <PolicyRow
          label="Max batch operations"
          value={DEFAULT_PROTOCOL_LIMITS.maxBatchOperations.toLocaleString()}
        />
        <PolicyRow
          label="Max request body"
          value={formatByteLimit(DEFAULT_PROTOCOL_LIMITS.maxRequestBytes)}
        />
        <PolicyRow
          label="Max operation payload"
          value={formatByteLimit(DEFAULT_PROTOCOL_LIMITS.maxOperationBytes)}
        />
        <PolicyRow
          label="Max pull page size"
          value={DEFAULT_PROTOCOL_LIMITS.maxPullPageSize.toLocaleString()}
        />
        <PolicyRow
          label="Adaptive batch range"
          hint={`Starts at ${DEFAULT_ADAPTIVE_BATCH_POLICY.initialBatchSize} ops, target latency ${DEFAULT_ADAPTIVE_BATCH_POLICY.targetLatencyMs} ms`}
          value={`${DEFAULT_ADAPTIVE_BATCH_POLICY.minBatchSize}–${DEFAULT_ADAPTIVE_BATCH_POLICY.maxBatchSize} ops`}
        />
        <PolicyRow
          label="Adaptive backoff factor"
          hint={`Additive step +${DEFAULT_ADAPTIVE_BATCH_POLICY.additiveStep} after ${DEFAULT_ADAPTIVE_BATCH_POLICY.increaseStreakRequired} fast successes`}
          value={`${DEFAULT_ADAPTIVE_BATCH_POLICY.backoffFactor}×`}
        />
      </PolicyList>

      <div className="flex items-start gap-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 px-3.5 py-2.5 text-xs text-[var(--foreground-muted)]">
        <Icon name="info" size={14} className="mt-0.5 shrink-0 text-[var(--foreground-subtle)]" />
        <p>
          Read-only protocol defaults. Per-project synchronization overrides are not yet persisted
          in PostgreSQL.
        </p>
      </div>
    </SettingsSectionPanel>
  );
}

export function LocalStorageSettingsSection({ projectBase }: { readonly projectBase: string }) {
  const [capabilities, setCapabilities] = useState<BrowserStorageCapabilities | null>(null);
  const [quota, setQuota] = useState<StorageQuotaInfo | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([detectBrowserStorageCapabilities(), queryStorageQuota()])
      .then(([caps, info]) => {
        if (!active) return;
        setCapabilities(caps);
        setQuota(info);
      })
      .catch(() => {
        if (!active) return;
        setCapabilities(null);
        setQuota(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const hasQuota =
    quota !== null &&
    typeof quota.usageBytes === 'number' &&
    typeof quota.quotaBytes === 'number' &&
    quota.quotaBytes > 0;

  return (
    <SettingsSectionPanel
      meta={getSettingsSectionMeta('storage')}
      headerAction={
        <StudioLinkButton to={`${projectBase}/storage`} label="Local storage" icon="storage" />
      }
    >
      <PolicyList>
        <PolicyRow
          label="Local SQLite schema"
          value={`v${LOCAL_SCHEMA_VERSION}`}
          badge={
            <Badge tone="neutral" size="sm">
              Source
            </Badge>
          }
        />
        <PolicyRow
          label="OPFS available"
          value={capabilities ? (capabilities.opfs ? 'Supported' : 'Unsupported') : 'Checking…'}
          badge={
            capabilities ? (
              <Badge tone={capabilities.opfs ? 'success' : 'warning'} size="sm">
                {capabilities.opfs ? 'Ready' : 'Fallback'}
              </Badge>
            ) : null
          }
        />
        <PolicyRow
          label="Cross-origin isolated"
          hint="Required for SQLite WASM opfs-sahpool"
          value={capabilities ? (capabilities.crossOriginIsolated ? 'Yes' : 'No') : 'Checking…'}
        />
        <div className="flex min-w-0 items-center justify-between gap-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-[var(--foreground)]">Origin storage</p>
            <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
              Shared browser origin estimate
            </p>
          </div>
          {hasQuota && quota.usageBytes !== null && quota.quotaBytes !== null ? (
            <ProgressRing
              value={quota.usageBytes}
              max={quota.quotaBytes}
              label={`Browser origin storage usage: ${formatByteLimit(quota.usageBytes)} of ${formatByteLimit(quota.quotaBytes)}`}
              tooltip={`${formatByteLimit(quota.usageBytes)} used of ${formatByteLimit(quota.quotaBytes)} (${((quota.usageBytes / quota.quotaBytes) * 100).toFixed((quota.usageBytes / quota.quotaBytes) * 100 < 1 ? 2 : 1)}%) — shared browser origin estimate, not per project.`}
            />
          ) : (
            <span className="font-mono text-xs text-[var(--foreground-muted)]">Unavailable</span>
          )}
        </div>
        <PolicyRow
          label="Max open local databases"
          value={DEFAULT_LOCAL_RESOURCE_LIMITS.maxOpenDatabases.toLocaleString()}
        />
        <PolicyRow
          label="Max local payload"
          value={formatByteLimit(DEFAULT_LOCAL_RESOURCE_LIMITS.maxRecordPayloadBytes)}
        />
      </PolicyList>
    </SettingsSectionPanel>
  );
}

export function DevicesSettingsSection({ projectBase }: { readonly projectBase: string }) {
  const registry = useDeviceRegistry();
  const count = registry.query.data?.devices.length;
  const maxDevices = DEFAULT_DEVICE_RESOURCE_POLICY.maxRegisteredDevices;

  return (
    <SettingsSectionPanel
      meta={getSettingsSectionMeta('devices')}
      headerAction={
        <StudioLinkButton to={`${projectBase}/devices`} label="Devices" icon="device" />
      }
    >
      <PolicyList>
        <div className="flex min-w-0 items-center justify-between gap-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-[var(--foreground)]">
              Registered virtual devices
            </p>
            <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
              {registry.query.isLoading
                ? 'Loading device registry…'
                : registry.query.isError
                  ? 'Registry unavailable'
                  : `${count ?? 0} of ${maxDevices} quota used`}
            </p>
          </div>
          {registry.query.isLoading ? (
            <span className="font-mono text-xs text-[var(--foreground-muted)]">Loading…</span>
          ) : registry.query.isError ? (
            <span className="font-mono text-xs text-[var(--foreground-muted)]">Unavailable</span>
          ) : (
            <div className="flex shrink-0 items-center gap-2">
              {typeof count === 'number' && count >= maxDevices ? (
                <Badge tone="warning" size="sm">
                  At limit
                </Badge>
              ) : null}
              <ProgressRing
                value={count ?? 0}
                max={maxDevices}
                label={`Registered virtual devices: ${count ?? 0} of ${maxDevices}`}
                centerText={`${count ?? 0}/${maxDevices}`}
                tooltip={`${count ?? 0} of ${maxDevices} virtual devices registered (${Math.round(((count ?? 0) / maxDevices) * 100)}%).`}
              />
            </div>
          )}
        </div>
        <PolicyRow
          label="Default lab replicas"
          value={DEFAULT_DEVICE_RESOURCE_POLICY.defaultLabDevices.toLocaleString()}
        />
        <PolicyRow
          label="Max active runtimes"
          value={DEFAULT_DEVICE_RESOURCE_POLICY.maxActiveRuntimes.toLocaleString()}
        />
        <PolicyRow
          label="Max queued ops per device"
          value={DEFAULT_DEVICE_RESOURCE_POLICY.maxQueuedOperationsPerDevice.toLocaleString()}
        />
        <PolicyRow
          label="Max concurrent requests"
          value={`${DEFAULT_DEVICE_RESOURCE_POLICY.maxConcurrentRequestsPerDevice} / device`}
        />
      </PolicyList>

      <p className="text-xs text-[var(--foreground-muted)]">
        Manage individual device profiles, transport isolation, and lifecycle state inside Device
        Studio. Resource limits come from{' '}
        <span className="font-mono">DEFAULT_DEVICE_RESOURCE_POLICY</span>.
      </p>
    </SettingsSectionPanel>
  );
}

export function QueuesSettingsSection({ projectBase }: { readonly projectBase: string }) {
  return (
    <SettingsSectionPanel
      meta={getSettingsSectionMeta('queues')}
      headerAction={
        <StudioLinkButton to={`${projectBase}/queues`} label="Queues" icon="queueStack" />
      }
    >
      <PolicyList>
        <PolicyRow
          label="Max pending operations"
          value={DEFAULT_QUEUE_CAPACITY_POLICY.maxPendingOperations.toLocaleString()}
        />
        <PolicyRow
          label="Max pending bytes"
          value={formatByteLimit(DEFAULT_QUEUE_CAPACITY_POLICY.maxPendingBytes)}
        />
        <div className="flex min-w-0 items-center justify-between gap-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-[var(--foreground)]">
              Backpressure warning threshold
            </p>
            <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
              Alerts before queue hits capacity
            </p>
          </div>
          <ProgressRing
            value={Math.round(DEFAULT_QUEUE_CAPACITY_POLICY.warnRatio * 100)}
            max={100}
            label={`Backpressure warning threshold: ${Math.round(DEFAULT_QUEUE_CAPACITY_POLICY.warnRatio * 100)}%`}
            centerText={`${Math.round(DEFAULT_QUEUE_CAPACITY_POLICY.warnRatio * 100)}%`}
            tooltip={`Queue emits backpressure warnings at ${Math.round(DEFAULT_QUEUE_CAPACITY_POLICY.warnRatio * 100)}% of ${DEFAULT_QUEUE_CAPACITY_POLICY.maxPendingOperations.toLocaleString()} ops or ${formatByteLimit(DEFAULT_QUEUE_CAPACITY_POLICY.maxPendingBytes)}.`}
          />
        </div>
      </PolicyList>

      <p className="text-xs text-[var(--foreground-muted)]">
        Enforced by <span className="font-mono">PersistentQueueEngine</span> using{' '}
        <span className="font-mono">DEFAULT_QUEUE_CAPACITY_POLICY</span>. Per-project queue
        overrides are not yet configurable via PostgreSQL.
      </p>
    </SettingsSectionPanel>
  );
}

export function DataConflictsSettingsSection({ projectBase }: { readonly projectBase: string }) {
  return (
    <SettingsSectionPanel
      meta={getSettingsSectionMeta('data')}
      headerAction={
        <div className="flex flex-wrap items-center gap-2">
          <StudioLinkButton to={`${projectBase}/datasets`} label="Datasets" icon="layers" />
          <StudioLinkButton to={`${projectBase}/conflicts`} label="Conflicts" icon="conflict" />
        </div>
      }
    >
      <PolicyList>
        <PolicyRow
          label="Default resolution policy"
          value={DEFAULT_CONSERVATIVE_POLICY.policyId}
          badge={
            <Badge tone="neutral" size="sm">
              v{DEFAULT_CONSERVATIVE_POLICY.policyVersion}
            </Badge>
          }
        />
        <PolicyRow label="Default strategy" value={DEFAULT_CONSERVATIVE_POLICY.defaultStrategyId} />
        <PolicyRow
          label="Automatic resolution"
          value={DEFAULT_CONSERVATIVE_POLICY.automaticResolutionEnabled ? 'Enabled' : 'Disabled'}
        />
        <PolicyRow label="Deletion policy" value={DEFAULT_CONSERVATIVE_POLICY.deletionPolicy} />
        <PolicyRow
          label="LWW on domain-sensitive data"
          value={DEFAULT_CONSERVATIVE_POLICY.allowLwwOnDomainSensitive ? 'Allowed' : 'Blocked'}
        />
        <PolicyRow
          label="Negative inventory"
          value={DEFAULT_CONSERVATIVE_POLICY.allowNegativeInventory ? 'Allowed' : 'Blocked'}
        />
      </PolicyList>

      <div className="space-y-2">
        <p className="text-xs font-medium text-[var(--foreground)]">Allowed merge strategies</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {DEFAULT_CONSERVATIVE_POLICY.allowedStrategies.map((strategy) => (
            <div
              key={strategy}
              className="flex min-w-0 items-center justify-between gap-2 rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--sidebar)]/50 px-3 py-2 text-xs"
            >
              <span className="truncate font-mono text-[var(--foreground)]">{strategy}</span>
              <Icon name="check" size={13} className="shrink-0 text-[var(--success-foreground)]" />
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-start gap-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 px-3.5 py-2.5 text-xs text-[var(--foreground-muted)]">
        <Icon name="info" size={14} className="mt-0.5 shrink-0 text-[var(--foreground-subtle)]" />
        <p>
          Read-only conservative policy defaults. Live PostgreSQL conflict policy editing is not
          enabled in this environment yet (
          <span className="font-mono">GET /v1/projects/:id/conflicts</span> reports{' '}
          <span className="font-mono">not_enabled_live</span>).
        </p>
      </div>
    </SettingsSectionPanel>
  );
}
