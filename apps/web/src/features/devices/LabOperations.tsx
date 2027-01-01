import { useState } from 'react';
import { generateOperationId } from '@synclab/protocol';
import type { ManagedDeviceRecord } from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Timestamp,
  cn,
} from '@synclab/ui';
import { pullInventory } from './lab';
import type { useDeviceRegistry } from './registry';

function opStatusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'acknowledged') return 'success';
  if (status === 'claimed' || status === 'in_flight') return 'info';
  if (status === 'retry_wait' || status === 'outcome_unknown') return 'warning';
  if (status === 'dead_letter' || status === 'rejected' || status === 'conflict') return 'danger';
  return 'neutral';
}

export function LabOperations({
  registry,
  device,
  compact = false,
}: {
  registry: ReturnType<typeof useDeviceRegistry>;
  device: ManagedDeviceRecord;
  compact?: boolean;
}) {
  const [error, fail] = useState('');
  const data = registry.query.data;
  const id = device.identity.deviceId;
  const lab = data?.labs.get(id);
  if (!data || !lab || registry.query.isError) return null;

  const snapshot = lab.qEngine.getSnapshot();
  const isRunning = device.dimensions.runtime === 'running';
  const isIsolated = device.dimensions.transport === 'isolated';
  const enabled = registry.can('device:start') && isRunning && !lab.busy;
  const operations = lab.qStore.listOperations().slice(-30).reverse();

  async function execute(action: 'queue' | 'sync') {
    if (!enabled || !lab || !data || lab.busy) return;
    const live = () =>
      data.manager.getDevice(id)?.dimensions.runtime === 'running' &&
      data.manager.isGenerationCurrent(id, device.executionGeneration);
    if (!live()) return;
    lab.busy = true;
    registry.refresh();
    fail('');
    try {
      if (action === 'queue') {
        if (snapshot.totalOutbox >= device.config.maxQueuedOperations)
          throw new Error('Session queue capacity reached.');
        const operationId = generateOperationId();
        const result = await lab.mutEngine.execute(
          lab.context,
          {
            type: 'create',
            operationId,
            recordId: generateOperationId(),
            collectionId: lab.collectionId,
            payload: { product: 'Rice batch', qty: 100 },
            schemaVersion: 1,
          },
          {
            policy: { role: registry.role, authState: registry.cloud ? 'verified' : 'guest-local' },
          },
        );
        if (result.status !== 'committed')
          throw new Error(
            result.status === 'rejected' ? result.error.message : 'Mutation outcome unknown.',
          );
        const entry = lab.mutStore.getOutboxEntry(operationId);
        if (!entry) throw new Error('Committed outbox entry missing.');
        lab.qStore.seedFromOutboxEntry(entry);
      } else {
        const outcome = await device.transportGate.execute(async () => {
          const run = await lab.pushEngine.executePush({ ownerId: id, maxBatches: 3 });
          lab.runs = [run, ...lab.runs].slice(0, 20);
          if (!live() || device.transportGate.getMode() !== 'enabled')
            throw new Error('Runtime changed. Check receipts before retrying.');
          if (lab.qEngine.getSnapshot().outcomeUnknownCount)
            throw new Error('Delivery outcome unknown. Check receipts.');
          pullInventory(lab);
        });
        if (!outcome.ok) throw new Error(outcome.message);
      }
      await registry.persist();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Lab operation failed.');
    } finally {
      lab.busy = false;
      registry.refresh();
    }
  }

  const primaryMetrics = [
    {
      label: 'Pending',
      value: snapshot.countsByStatus.pending,
      tone: 'neutral' as const,
    },
    {
      label: 'Unknown',
      value: snapshot.outcomeUnknownCount,
      tone: snapshot.outcomeUnknownCount > 0 ? ('warning' as const) : ('neutral' as const),
    },
    {
      label: 'Receipts',
      value: lab.recStore.listReceipts().length,
      tone: 'neutral' as const,
    },
    {
      label: 'Change cursor',
      value: `#${lab.pullCursor}`,
      tone: 'neutral' as const,
    },
  ];

  const secondaryMetrics = [
    ['Lab records', lab.mutStore.listRecords(lab.collectionId).length],
    ['Claimed', snapshot.countsByStatus.claimed],
    ['In flight', snapshot.countsByStatus.in_flight],
    ['Leases', snapshot.activeLeaseCount],
    ['Dead letters', snapshot.deadLetterCount],
  ] as const;

  return (
    <Card className="grid w-full min-w-0 grid-cols-1 gap-3.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs sm:p-5">
      {/* Header row with title, info popover, and actions */}
      <div
        className={cn(
          'flex w-full min-w-0 gap-2.5',
          compact
            ? 'flex-col'
            : 'flex-col sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between',
        )}
      >
        <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start sm:gap-1.5">
          <h3 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
            Session queue · {device.config.displayName}
          </h3>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="compact"
                aria-label="Session queue details"
                className="size-6 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="info" size={13} />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 space-y-1.5 p-3 text-xs">
              <p className="font-semibold text-[var(--foreground)]">Inventory simulation</p>
              <p className="leading-relaxed text-[var(--foreground-muted)]">
                {data.store.available
                  ? 'Checkpoints persist in local IndexedDB.'
                  : 'Memory only — reloading clears this session.'}{' '}
                Project records and OPFS SQLite stay completely separate.
              </p>
            </PopoverContent>
          </Popover>
        </div>

        {registry.can('device:start') ? (
          <div
            className={cn(
              'grid w-full grid-cols-2 gap-2',
              !compact && 'sm:flex sm:w-auto sm:shrink-0 sm:items-center',
            )}
          >
            <Button
              size="sm"
              variant="outline"
              disabled={!enabled}
              className="w-full justify-center whitespace-nowrap sm:w-auto"
              onClick={() => void execute('queue')}
            >
              <Icon name="add" size={13} />
              Add record
            </Button>
            <Button
              size="sm"
              loading={lab.busy}
              disabled={!enabled || isIsolated}
              className="w-full justify-center whitespace-nowrap sm:w-auto"
              onClick={() => void execute('sync')}
            >
              <Icon name="syncArrows" size={13} />
              Sync now
            </Button>
          </div>
        ) : null}
      </div>

      {/* Actionable status notices */}
      {!isRunning ? (
        <Alert
          tone="info"
          title="Replica stopped"
          description="Start this replica in Devices to queue work."
        />
      ) : null}
      {isIsolated ? (
        <Alert
          tone="warning"
          title="Transport isolated"
          description="Restore transport in Devices to sync."
        />
      ) : null}
      {data.store.error ? (
        <Alert tone="danger" title="Checkpoint failed" description={data.store.error} />
      ) : null}
      {error ? <Alert tone="danger" title="Lab action failed" description={error} /> : null}

      {/* Primary KPI metrics */}
      <div className={cn('grid grid-cols-2 gap-2.5', !compact && 'sm:grid-cols-4')}>
        {primaryMetrics.map((m) => (
          <div
            key={m.label}
            className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 px-3 py-2.5"
          >
            <span className="truncate text-[0.6875rem] text-[var(--foreground-muted)]">
              {m.label}
            </span>
            <span
              className={cn(
                'font-mono text-lg font-bold tracking-tight tabular-nums',
                m.tone === 'warning'
                  ? 'text-[var(--warning-foreground)]'
                  : 'text-[var(--foreground)]',
              )}
            >
              {m.value}
            </span>
          </div>
        ))}
      </div>

      {/* Secondary telemetry bar */}
      <dl
        className={cn(
          'grid w-full min-w-0 grid-cols-2 gap-x-4 gap-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] px-3.5 py-2.5',
          !compact && 'sm:grid-cols-5',
        )}
      >
        {secondaryMetrics.map(([label, value], idx) => (
          <div
            key={label}
            className={cn(
              'flex min-w-0 items-center justify-between gap-2',
              !compact && 'sm:flex-col sm:items-start sm:gap-0.5',
              idx === secondaryMetrics.length - 1 &&
                (compact ? 'col-span-2' : 'col-span-2 sm:col-span-1'),
            )}
          >
            <dt className="truncate text-[0.6875rem] text-[var(--foreground-muted)]">{label}</dt>
            <dd className="font-mono text-xs font-semibold text-[var(--foreground)] tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>

      {lab.lastSync ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-[var(--foreground-muted)]">
          <Icon name="clock" size={12} />
          <span>Last refresh</span>
          <Timestamp value={lab.lastSync} mode="relative" className="text-[0.6875rem]" />
          <span aria-hidden="true">·</span>
          <Timestamp value={lab.lastSync} mode="local" className="text-[0.6875rem]" />
        </div>
      ) : null}

      {/* Recent operation list */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--foreground-muted)]">
            Queued operations
          </span>
          <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums">
            {operations.length}
          </span>
        </div>

        {operations.length === 0 ? (
          <div className="rounded-[var(--radius-panel)] border border-dashed border-[var(--border)] px-3.5 py-4 text-center text-xs text-[var(--foreground-muted)]">
            No operations queued for this replica yet.
          </div>
        ) : (
          <ul className="scrollbar-premium max-h-56 divide-y divide-[var(--border)]/70 overflow-y-auto rounded-[var(--radius-panel)] border border-[var(--border)] px-3">
            {operations.map((op) => (
              <li
                key={op.operationId}
                className="flex min-w-0 items-center justify-between gap-2.5 py-2"
              >
                <Badge
                  tone={opStatusTone(op.status)}
                  size="compact"
                  className="shrink-0 capitalize whitespace-nowrap"
                >
                  {op.status.replaceAll('_', ' ')}
                </Badge>
                <span className="min-w-0 flex-1 truncate text-right font-mono text-[0.6875rem] text-[var(--foreground-secondary)]">
                  {op.operationId}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
