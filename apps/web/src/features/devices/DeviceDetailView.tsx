import { Link } from 'react-router';
import type { ManagedDeviceRecord as Device } from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  CopyableValue,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Timestamp,
  Tooltip,
  cn,
} from '@synclab/ui';
import { DeviceActivity } from './DeviceActivity';
import { DeviceArtwork } from './DeviceArtwork';
import { LabOperations } from './LabOperations';
import type { Observation } from './ReplicaStorage';
import type { useDeviceRegistry } from './registry';

function shortId(value: string): string {
  return value.length <= 16 ? value : `${value.slice(0, 8)}…${value.slice(-4)}`;
}

function storageTone(status: Observation['status']): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'ready') return 'success';
  if (status === 'initializing' || status === 'locked') return 'warning';
  if (status === 'failed' || status === 'unavailable') return 'danger';
  return 'neutral';
}

export interface DeviceDetailViewProps {
  readonly registry: ReturnType<typeof useDeviceRegistry>;
  readonly device: Device;
  readonly storage: Observation;
  readonly activeTab: string;
  readonly onTabChange: (tab: string) => void;
  readonly error: string;
  readonly remaining: number;
  readonly onBack: () => void;
  readonly onToggleRuntime: () => void;
  readonly onStop: () => void;
  readonly onRestart: () => void;
  readonly onToggleTransport: () => void;
  readonly onEdit: () => void;
  readonly onDuplicate: () => void;
}

/**
 * Dedicated full-width device detail page inside Device Studio (URL `?device=<id>`).
 * Replaces the cramped slide-over drawer so identity, storage, queue, and activity
 * are immediately clear across desktop, tablet, and mobile.
 */
export function DeviceDetailView({
  registry,
  device,
  storage,
  activeTab,
  onTabChange,
  error,
  remaining,
  onBack,
  onToggleRuntime,
  onStop,
  onRestart,
  onToggleTransport,
  onEdit,
  onDuplicate,
}: DeviceDetailViewProps) {
  const { can } = registry;
  const id = device.identity.deviceId;
  const isRunning = device.dimensions.runtime === 'running';
  const isOpen = isRunning || device.dimensions.runtime === 'paused';
  const isolated = device.dimensions.transport === 'isolated';
  const toggleLabel = isRunning
    ? 'Pause'
    : device.dimensions.runtime === 'paused'
      ? 'Resume'
      : 'Start';
  const canToggleRuntime = can(isRunning ? 'device:pause' : 'device:start');

  const identityRows = [
    { label: 'Device ID', value: device.identity.deviceId, copyable: true },
    { label: 'Replica ID', value: device.identity.replicaId, copyable: true },
    { label: 'Incarnation', value: device.identity.incarnationId, copyable: true },
    { label: 'Generation', value: String(device.executionGeneration), copyable: false },
  ] as const;

  const storageRows = [
    { label: 'Persistence mode', value: storage.mode ?? '—' },
    { label: 'Schema version', value: storage.schema ? `v${storage.schema}` : '—' },
    { label: 'Local records', value: String(storage.records ?? '—') },
    { label: 'SQLite pending', value: String(storage.pending ?? '—') },
    { label: 'Receipts', value: String(storage.receipts ?? '—') },
    { label: 'Checkpoints', value: String(storage.checkpoints ?? '—') },
  ] as const;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      {/* Top navigation & quick management bar */}
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onBack}
          leadingIcon={<Icon name="arrowLeft" size={14} />}
          className="h-9 shrink-0 rounded-full px-3 text-xs whitespace-nowrap"
        >
          Back to devices
        </Button>

        <div className="flex shrink-0 items-center gap-1.5">
          {can('device:update') ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onEdit}
              className="hidden h-8 rounded-full px-3 text-xs whitespace-nowrap sm:inline-flex"
            >
              <Icon name="edit" size={13} />
              Edit
            </Button>
          ) : null}

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="sm"
                aria-label={'Actions for ' + device.config.displayName}
                className="size-8 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="more" size={15} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[13rem]">
              <DropdownMenuLabel>Runtime</DropdownMenuLabel>
              {isOpen && can('device:stop') ? (
                <DropdownMenuItem onSelect={onStop}>
                  <Icon name="close" size={14} />
                  Stop
                </DropdownMenuItem>
              ) : null}
              {isOpen && can('device:restart') ? (
                <DropdownMenuItem onSelect={onRestart}>
                  <Icon name="refresh" size={14} />
                  Restart
                </DropdownMenuItem>
              ) : null}
              {can('device:isolate') ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Connectivity</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={onToggleTransport}>
                    <Icon name={isolated ? 'network' : 'warning'} size={14} />
                    {isolated ? 'Restore transport' : 'Isolate transport'}
                  </DropdownMenuItem>
                </>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Management</DropdownMenuLabel>
              {can('device:update') ? (
                <DropdownMenuItem onSelect={onEdit}>
                  <Icon name="edit" size={14} />
                  Edit device
                </DropdownMenuItem>
              ) : null}
              {can('device:clone') && can('device:create') ? (
                <DropdownMenuItem disabled={!remaining} onSelect={onDuplicate}>
                  <Icon name="copy" size={14} />
                  Duplicate configuration
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Hero summary card */}
      <Card className="flex w-full min-w-0 flex-col gap-3.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:gap-5">
          <div className="flex h-24 w-full shrink-0 items-center justify-center rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/45 px-4 py-1.5 sm:h-28 sm:w-44 sm:py-2">
            <DeviceArtwork profile={device.config.profile} className="h-20 w-full sm:h-24" />
          </div>

          <div className="min-w-0 flex-1 space-y-2.5">
            <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
              <h2 className="min-w-0 truncate text-lg font-bold tracking-[-0.02em] text-[var(--foreground)] sm:text-xl">
                {device.config.displayName}
              </h2>
              <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium capitalize whitespace-nowrap text-[var(--foreground)]">
                <span
                  aria-hidden="true"
                  className={cn(
                    'size-2 shrink-0 rounded-full',
                    isRunning
                      ? 'bg-[var(--success)]'
                      : device.dimensions.runtime === 'paused'
                        ? 'bg-[var(--warning)]'
                        : 'bg-[var(--foreground-muted)]',
                  )}
                />
                {device.dimensions.runtime}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="neutral" size="compact" className="capitalize whitespace-nowrap">
                {device.config.profile}
              </Badge>
              <Badge
                tone={isolated ? 'warning' : 'neutral'}
                size="compact"
                className="capitalize whitespace-nowrap"
              >
                {device.dimensions.transport}
              </Badge>
              <Badge
                tone={storageTone(storage.status)}
                size="compact"
                className="capitalize whitespace-nowrap"
              >
                Storage: {storage.status}
              </Badge>
            </div>

            <div className="flex w-full flex-wrap items-center gap-1.5 pt-0.5 sm:w-auto">
              {(['storage', 'queues', 'sync'] as const).map((path) => (
                <Tooltip
                  key={path}
                  content={`Open ${path === 'sync' ? 'Push Sync' : path === 'queues' ? 'Queues' : 'Local storage'} for this replica`}
                >
                  <Button
                    variant="outline"
                    size="compact"
                    asChild
                    className="flex-1 justify-center rounded-full px-2.5 whitespace-nowrap sm:flex-none"
                  >
                    <Link to={`../${path}?replica=${id}`} relative="path">
                      <Icon
                        name={
                          path === 'sync' ? 'syncArrows' : path === 'queues' ? 'queue' : 'storage'
                        }
                        size={12}
                      />
                      {path === 'sync'
                        ? 'Push Sync'
                        : path === 'queues'
                          ? 'Queues'
                          : 'Local storage'}
                    </Link>
                  </Button>
                </Tooltip>
              ))}
            </div>
          </div>
        </div>

        <div className="grid w-full shrink-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-nowrap sm:items-center">
          {canToggleRuntime ? (
            <Button
              type="button"
              size="sm"
              variant={isRunning ? 'outline' : 'primary'}
              onClick={onToggleRuntime}
              className="w-full min-w-0 justify-center rounded-full px-3 text-xs whitespace-nowrap sm:w-auto"
            >
              <Icon name={isRunning ? 'pause' : 'play'} size={13} />
              {toggleLabel}
            </Button>
          ) : null}
          {can('device:isolate') ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onToggleTransport}
              className="w-full min-w-0 justify-center rounded-full px-3 text-xs whitespace-nowrap sm:w-auto"
            >
              <Icon name={isolated ? 'network' : 'warning'} size={13} />
              <span className="truncate">
                {isolated ? 'Restore transport' : 'Isolate transport'}
              </span>
            </Button>
          ) : null}
        </div>
      </Card>

      {error ? <Alert tone="danger" title="Action blocked" description={error} /> : null}
      {storage.error ? (
        <Alert title="Storage unavailable" tone="warning" description={storage.error} />
      ) : null}

      {/* Full-width detail tabs */}
      <Tabs value={activeTab} onValueChange={onTabChange}>
        <div className="scrollbar-none overflow-x-auto pb-1">
          <TabsList className="grid w-full grid-cols-3 sm:inline-flex sm:w-auto sm:flex-nowrap">
            <TabsTrigger value="overview" className="whitespace-nowrap">
              Overview
            </TabsTrigger>
            <TabsTrigger value="queue" className="whitespace-nowrap">
              Queue
            </TabsTrigger>
            <TabsTrigger value="activity" className="whitespace-nowrap">
              Activity
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="min-w-0">
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            <Card className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5">
              <h3 className="text-sm font-semibold text-[var(--foreground)]">
                Identity &amp; lifecycle
              </h3>
              <dl className="divide-y divide-[var(--border)] text-xs">
                {identityRows.map(({ label, value, copyable }) => (
                  <div
                    key={label}
                    className="flex min-w-0 items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <dt className="shrink-0 text-[var(--foreground-muted)]">{label}</dt>
                    <dd className="min-w-0 text-right font-mono text-[var(--foreground)]">
                      {copyable ? (
                        <CopyableValue
                          value={value}
                          displayValue={shortId(value)}
                          label={`Copy ${label}`}
                        />
                      ) : (
                        value
                      )}
                    </dd>
                  </div>
                ))}
                <div className="flex min-w-0 items-center justify-between gap-3 py-2.5 last:pb-0">
                  <dt className="shrink-0 text-[var(--foreground-muted)]">Registered</dt>
                  <dd className="min-w-0 text-right">
                    <Timestamp value={device.createdAt} mode="local" />
                  </dd>
                </div>
              </dl>
            </Card>

            <Card className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[var(--foreground)]">
                  Local SQLite &amp; storage
                </h3>
                <Badge
                  tone={storageTone(storage.status)}
                  size="compact"
                  className="capitalize whitespace-nowrap"
                >
                  {storage.status}
                </Badge>
              </div>
              <dl className="divide-y divide-[var(--border)] text-xs">
                {storageRows.map(({ label, value }) => (
                  <div
                    key={label}
                    className="flex min-w-0 items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                  >
                    <dt className="shrink-0 text-[var(--foreground-muted)]">{label}</dt>
                    <dd className="min-w-0 text-right font-mono font-semibold text-[var(--foreground)] tabular-nums">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="queue" className="min-w-0">
          <LabOperations key={id} registry={registry} device={device} />
        </TabsContent>

        <TabsContent value="activity" className="min-w-0">
          <DeviceActivity registry={registry} id={id} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
