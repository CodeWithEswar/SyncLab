import { useReplicaPicker } from '../devices/ReplicaPicker';
import { useDeviceRegistry, type DeviceRegistryScopeOverride } from '../devices/registry';
import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { crossTabBus } from '../../lib/realtime/cross-tab-bus';
import { queryKeys } from '../../lib/realtime/query-keys';
import { realtimeHub } from '../../lib/realtime/realtime-hub';
import { useNavigate } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  Card,
  CopyableValue,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  JsonPreview,
  LoadingState,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ProjectAvatar,
  SystemStateIllustration,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Timestamp,
  Tooltip,
  WorkspaceAvatar,
  useToast,
} from '@synclab/ui';
import {
  generateBatchId,
  generateOperationId,
  generateRequestId,
  PROTOCOL_VERSION,
  type PushResponseV1,
} from '@synclab/protocol';
import { deriveDatabaseId } from '@synclab/storage-contracts';
import { useLocalDatabase } from '../../lib/sqlite/useLocalDatabase';
import { useAuth } from '../auth/providers/AuthProvider';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { avatarConfigToPreferences } from '../workspaces/useWorkspaceAvatarPreferences';
import { ApiClientError, apiRequest } from '../workspaces/workspace-api';
import {
  CreateAndPushDialog,
  type CreateAndPushInput,
  type LiveCollectionOption,
} from './CreateAndPushDialog';
import {
  fetchApiReadiness,
  getOrCreateBrowserDeviceUuid,
  outcomeBadgeTone,
  truncateSyncId,
  type LiveBootstrapResponse,
  type LiveChangeLogItem,
  type LiveOperationsResponse,
  type LivePullResponse,
  type LiveReceiptItem,
  type LiveRetentionDryRunResponse,
} from './sync-types';
import { SyncPipelineStrip } from './SyncPipelineStrip';

export interface PushSyncLiveViewProps {
  readonly apiBaseUrl: string;
  readonly workspace: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
    readonly avatarConfig?: Parameters<typeof avatarConfigToPreferences>[0];
  };
  readonly project: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  };
  readonly registryOverride?: DeviceRegistryScopeOverride;
  readonly hideProjectIdentity?: boolean;
  readonly onSwitchToSimulation: () => void;
}

export function PushSyncLiveView({
  apiBaseUrl,
  workspace,
  project,
  registryOverride,
  hideProjectIdentity = false,
  onSwitchToSimulation,
}: PushSyncLiveViewProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { accessMode, identity, getAccessToken } = useAuth();
  const { notify } = useToast();

  const [syncing, setSyncing] = useState(false);
  const [lastPullCursor, setLastPullCursor] = useState<string | null>(null);
  const [lastPullCount, setLastPullCount] = useState<number | null>(null);
  const [lastBootstrap, setLastBootstrap] = useState<LiveBootstrapResponse['manifest'] | null>(
    null,
  );
  const [lastRetention, setLastRetention] = useState<LiveRetentionDryRunResponse | null>(null);
  const [inspectReceipt, setInspectReceipt] = useState<LiveReceiptItem | null>(null);
  const [inspectChange, setInspectChange] = useState<LiveChangeLogItem | null>(null);
  const [createPushOpen, setCreatePushOpen] = useState(false);
  const [activeTab, setActiveTab] = useState('overview');

  const isAuth = accessMode === 'authenticated';

  const browserDeviceId = useMemo(() => getOrCreateBrowserDeviceUuid(), []);

  // Verified live backend readiness (never infers from hardcoded flags or env leaks).
  const readinessQuery = useQuery({
    queryKey: queryKeys.monitoring.readiness(apiBaseUrl),
    queryFn: ({ signal }) => fetchApiReadiness(apiBaseUrl, signal),
    staleTime: 30_000,
  });

  const postgresReady = readinessQuery.data?.checks.postgres?.status === 'ready';
  const authReady = readinessQuery.data?.checks.auth?.status === 'ready';
  const dbReady = readinessQuery.data?.checks.database?.status === 'ready';

  const receiptsQuery = useQuery({
    queryKey: queryKeys.sync.receipts(identity?.userId, workspace.id, project.id),
    enabled: isAuth,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return apiRequest<{ receipts: readonly LiveReceiptItem[] }>(
        apiBaseUrl,
        `/v1/workspaces/${encodeURIComponent(workspace.id)}/projects/${encodeURIComponent(project.id)}/sync/receipts?limit=50`,
        token,
        { signal },
      );
    },
  });

  const changeLogQuery = useQuery({
    queryKey: queryKeys.sync.changeLog(identity?.userId, workspace.id, project.id),
    enabled: isAuth,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return apiRequest<{ entries: readonly LiveChangeLogItem[] }>(
        apiBaseUrl,
        `/v1/workspaces/${encodeURIComponent(workspace.id)}/projects/${encodeURIComponent(project.id)}/sync/change-log?afterSequence=0&limit=50`,
        token,
        { signal },
      );
    },
  });

  const opsQuery = useQuery({
    queryKey: queryKeys.sync.operations(identity?.userId, workspace.id, project.id),
    enabled: isAuth,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return apiRequest<LiveOperationsResponse>(
        apiBaseUrl,
        `/v1/projects/${encodeURIComponent(project.id)}/operations?workspaceId=${encodeURIComponent(workspace.id)}&limit=100`,
        token,
        { signal },
      );
    },
  });

  const collectionsQuery = useQuery({
    queryKey: queryKeys.collections.projectList(identity?.userId, workspace.id, project.id),
    enabled: isAuth && createPushOpen,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return apiRequest<{ collections: readonly LiveCollectionOption[] }>(
        apiBaseUrl,
        `/v1/workspaces/${encodeURIComponent(workspace.id)}/projects/${encodeURIComponent(project.id)}/collections`,
        token,
        { signal },
      );
    },
  });

  // Coalesced wake-up listener: when another device/tab commits a change_log row,
  // refresh authoritative change-log & receipts without bypassing the sync protocol.
  useEffect(() => {
    if (!isAuth) return undefined;
    return realtimeHub.onSyncWakeup((wsId, projId) => {
      if (wsId !== workspace.id || projId !== project.id) return;
      void queryClient.invalidateQueries({
        queryKey: queryKeys.sync.changeLog(identity?.userId, workspace.id, project.id),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.sync.receipts(identity?.userId, workspace.id, project.id),
      });
    });
  }, [identity?.userId, isAuth, project.id, queryClient, workspace.id]);

  // Shared browser OPFS SQLite Worker status (same scope as Local Storage & Queue Studio).
  const deviceRegistry = useDeviceRegistry(registryOverride);
  const replica = useReplicaPicker(registryOverride);
  const localScope = useMemo(
    () => ({
      accountId: isAuth && identity?.userId ? identity.userId : 'guest-local',
      workspaceId: workspace.id,
      projectId: project.id,
      deviceId: replica.deviceId,
      isGuest: !isAuth,
    }),
    [replica.deviceId, identity?.userId, isAuth, project.id, workspace.id],
  );
  const localDbId = useMemo(() => {
    try {
      return deriveDatabaseId(localScope);
    } catch {
      return 'invalid-scope';
    }
  }, [localScope]);
  const localDb = useLocalDatabase({
    databaseId: localDbId,
    scope: localScope,
    autoOpen: Boolean(replica.selected),
  });

  const receipts = receiptsQuery.data?.receipts ?? [];
  const changes = changeLogQuery.data?.entries ?? [];
  const operations = opsQuery.data?.operations ?? [];
  const opCounts = opsQuery.data?.counts;
  const highWaterSeq = changes.length > 0 ? (changes[changes.length - 1]?.sequence ?? '0') : '0';

  const refreshAll = async () => {
    await Promise.all([
      readinessQuery.refetch(),
      ...(isAuth ? [receiptsQuery.refetch(), changeLogQuery.refetch(), opsQuery.refetch()] : []),
    ]);
  };

  const handlePull = async () => {
    if (replica.lab) return;
    if (!isAuth || syncing) return;
    const targetDeviceId =
      replica.selected?.identity.deviceId ??
      deviceRegistry.query.data?.rows[0]?.id ??
      browserDeviceId;
    setSyncing(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required to pull changes.');
      const res = await apiRequest<LivePullResponse>(apiBaseUrl, '/v1/sync/pull', token, {
        method: 'POST',
        body: JSON.stringify({
          messageType: 'sync.pull.request',
          protocolVersion: 1,
          requestId: generateOperationId(),
          workspaceId: workspace.id,
          projectId: project.id,
          deviceId: targetDeviceId,
          streamId: 'default',
          cursor: lastPullCursor,
          limit: 50,
        }),
      });
      setLastPullCursor(res.nextCursor);
      setLastPullCount(res.changes.length);
      await queryClient.invalidateQueries({
        queryKey: ['sync-change-log', identity?.userId ?? 'anon', workspace.id, project.id],
      });
      notify({
        title: `Pulled ${res.changes.length} remote change(s)`,
        description: res.nextCursor
          ? 'Cursor updated from authoritative server change log.'
          : 'Project change log is empty or up to date.',
        variant: 'success',
      });
    } catch (err) {
      notify({
        title: 'Pull failed',
        description: err instanceof Error ? err.message : 'Unable to pull remote changes.',
        variant: 'error',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleSyncNow = async () => {
    if (replica.lab) return;
    if (!isAuth || syncing) return;
    await handlePull();
    await refreshAll();
  };

  const handleBootstrap = async () => {
    if (replica.lab) return;
    if (!isAuth || syncing) return;
    setSyncing(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required for snapshot bootstrap.');
      const res = await apiRequest<LiveBootstrapResponse>(apiBaseUrl, '/v1/sync/bootstrap', token, {
        method: 'POST',
        body: JSON.stringify({
          messageType: 'sync.snapshot.request',
          protocolVersion: 1,
          requestId: generateOperationId(),
          workspaceId: workspace.id,
          projectId: project.id,
          deviceId: browserDeviceId,
          streamId: 'default',
          limit: 50,
        }),
      });
      setLastBootstrap(res.manifest);
      setActiveTab('checkpoints');
      notify({
        title: 'Snapshot manifest loaded',
        description: `High-water seq #${res.manifest.highWaterSequence} · ${res.records.length} record(s) on page 1.`,
        variant: 'success',
      });
    } catch (err) {
      notify({
        title: 'Bootstrap failed',
        description: err instanceof Error ? err.message : 'Unable to read snapshot manifest.',
        variant: 'error',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleCreateAndPush = async (input: CreateAndPushInput) => {
    if (replica.lab) return;
    if (!isAuth || syncing) return;
    const registeredDeviceId =
      replica.selected?.identity.deviceId ?? deviceRegistry.query.data?.rows[0]?.id ?? null;
    if (!registeredDeviceId) {
      notify({
        title: 'Register a device first',
        description:
          'Open Device Studio and register a virtual device in this project before pushing live records.',
        variant: 'warning',
      });
      return;
    }
    setSyncing(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required to push records.');
      const operationId = generateOperationId();
      const operation =
        input.type === 'delete'
          ? { type: 'delete' as const }
          : {
              type: input.type,
              payload: input.payload ?? {},
            };
      const res = await apiRequest<PushResponseV1>(apiBaseUrl, '/v1/sync/push', token, {
        method: 'POST',
        body: JSON.stringify({
          messageType: 'sync.push.request',
          protocolVersion: PROTOCOL_VERSION,
          requestId: generateRequestId(),
          batchId: generateBatchId(),
          workspaceId: workspace.id,
          projectId: project.id,
          deviceId: registeredDeviceId,
          operations: [
            {
              protocolVersion: PROTOCOL_VERSION,
              operationId,
              workspaceId: workspace.id,
              projectId: project.id,
              deviceId: registeredDeviceId,
              collectionId: input.collectionId,
              recordId: input.recordId,
              operation,
              baseRevision: input.type === 'create' ? null : input.baseRevision,
              schemaVersion: input.schemaVersion,
              createdAt: new Date().toISOString(),
            },
          ],
        }),
      });

      const ack = res.results[0];
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.sync.receipts(identity?.userId, workspace.id, project.id),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.sync.changeLog(identity?.userId, workspace.id, project.id),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.sync.operations(identity?.userId, workspace.id, project.id),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.projects.summary(identity?.userId, workspace.id, project.id),
        }),
      ]);

      if (identity?.userId && ack) {
        if (ack.status === 'conflict') {
          crossTabBus.publish({
            eventType: 'conflict.detected',
            scope: 'project',
            entityType: 'conflict',
            accountId: identity.userId,
            workspaceId: workspace.id,
            projectId: project.id,
            entityId: ack.conflictId,
            executionScope: 'live',
          });
        } else if (ack.status === 'applied' || ack.status === 'rejected') {
          crossTabBus.publish({
            eventType: 'sync.receipt.committed',
            scope: 'project',
            entityType: 'receipt',
            accountId: identity.userId,
            workspaceId: workspace.id,
            projectId: project.id,
            entityId: ack.operationId,
            executionScope: 'live',
          });
        }
      }

      if (!ack) {
        notify({
          title: 'No acknowledgement returned',
          description: 'Refresh receipts to verify commit status.',
          variant: 'warning',
        });
      } else if (ack.status === 'applied') {
        setCreatePushOpen(false);
        setActiveTab('receipts');
        notify({
          title: `Committed v${ack.resultRevision}`,
          description: ack.changeLogSequence
            ? `Receipt persisted · change-log seq #${ack.changeLogSequence}`
            : 'Authoritative receipt persisted in PostgreSQL.',
          variant: 'success',
        });
      } else if (ack.status === 'duplicate') {
        setCreatePushOpen(false);
        notify({
          title: 'Duplicate delivery deduplicated',
          description: `Original revision v${ack.originalResultRevision} preserved.`,
          variant: 'info',
        });
      } else if (ack.status === 'conflict') {
        setCreatePushOpen(false);
        setActiveTab('receipts');
        notify({
          title: 'Conflict detected',
          description: `Server is at revision v${ack.serverRevision}.`,
          variant: 'warning',
        });
      } else if (ack.status === 'rejected') {
        notify({
          title: `Rejected: ${ack.errorCode}`,
          description: ack.message,
          variant: 'error',
        });
      } else {
        notify({
          title: `Push outcome: ${ack.status}`,
          description: 'Refresh receipts to inspect the server outcome.',
          variant: 'warning',
        });
      }
    } catch (err) {
      notify({
        title: 'Push failed',
        description: err instanceof Error ? err.message : 'Unable to push record to PostgreSQL.',
        variant: 'error',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleRetentionDryRun = async () => {
    if (!isAuth || syncing) return;
    setSyncing(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      const res = await apiRequest<LiveRetentionDryRunResponse>(
        apiBaseUrl,
        `/v1/workspaces/${encodeURIComponent(workspace.id)}/projects/${encodeURIComponent(project.id)}/sync/retention/dry-run`,
        token,
        { method: 'POST', body: JSON.stringify({}) },
      );
      setLastRetention(res);
      setActiveTab('idempotency');
      notify({
        title: 'Retention dry-run complete',
        description: `${res.totalReceipts} receipt(s) evaluated · auto-cleanup disabled.`,
        variant: 'info',
      });
    } catch (err) {
      notify({
        title: 'Dry-run failed',
        description: err instanceof Error ? err.message : 'Unable to evaluate retention.',
        variant: 'error',
      });
    } finally {
      setSyncing(false);
    }
  };

  const wsAvatar = avatarConfigToPreferences(workspace.avatarConfig);

  const anyErr = receiptsQuery.error ?? changeLogQuery.error ?? opsQuery.error;
  const errStatus = anyErr instanceof ApiClientError ? anyErr.status : null;
  const syncUnavailable = readinessQuery.isSuccess && !postgresReady;

  const statusTone = readinessQuery.isLoading
    ? 'neutral'
    : postgresReady
      ? 'success'
      : readinessQuery.isError
        ? 'danger'
        : 'warning';
  const statusLabel = readinessQuery.isLoading
    ? 'Checking API…'
    : postgresReady
      ? 'PostgreSQL ready'
      : readinessQuery.isError
        ? 'API unreachable'
        : 'Sync unavailable';

  if (replica.lab)
    return (
      <div className="w-full min-w-0 space-y-4">
        {replica.picker}
        {replica.panel}
      </div>
    );
  return (
    <div className="w-full min-w-0 space-y-4">
      {replica.picker}
      {/* Compact live status & action toolbar */}
      <Card className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between">
          <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:justify-start">
            <div className="flex min-w-0 items-center gap-2">
              {!hideProjectIdentity ? (
                <>
                  <WorkspaceAvatar
                    name={workspace.name}
                    seed={workspace.id}
                    size="xs"
                    {...(wsAvatar ? { palette: wsAvatar.palette, geometry: wsAvatar.geometry } : {})}
                  />
                  <span className="hidden truncate text-xs text-[var(--foreground-muted)] sm:inline">
                    {workspace.name}
                  </span>
                  <ProjectAvatar name={project.name} size="xs" />
                  <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {project.name}
                  </span>
                </>
              ) : (
                <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                  Live synchronization
                </span>
              )}
              <Badge
                tone={statusTone}
                size="compact"
                dot
                className="hidden shrink-0 whitespace-nowrap sm:inline-flex"
              >
                {statusLabel}
              </Badge>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <Tooltip content={statusLabel}>
                <span
                  role="img"
                  aria-label={statusLabel}
                  className={`size-2 shrink-0 rounded-full sm:hidden ${
                    statusTone === 'success'
                      ? 'bg-[var(--success)]'
                      : statusTone === 'warning'
                        ? 'bg-[var(--warning)]'
                        : statusTone === 'danger'
                          ? 'bg-[var(--danger)]'
                          : 'bg-[var(--foreground-muted)]'
                  }`}
                />
              </Tooltip>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="icon"
                    size="compact"
                    aria-label="Live sync runtime capabilities"
                    className="size-6 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                  >
                    <Icon name="info" size={13} />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-72 space-y-2.5 p-3.5 text-xs">
                  <p className="font-semibold text-[var(--foreground)]">Runtime capabilities</p>
                  <dl className="space-y-1.5 text-[0.6875rem]">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--foreground-muted)]">PostgreSQL pool</dt>
                      <dd className="font-mono text-[var(--foreground)]">
                        {postgresReady
                          ? 'ready'
                          : (readinessQuery.data?.checks.postgres?.status ?? 'unknown')}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--foreground-muted)]">Database</dt>
                      <dd className="font-mono text-[var(--foreground)]">
                        {dbReady
                          ? 'ready'
                          : (readinessQuery.data?.checks.database?.status ?? 'unknown')}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--foreground-muted)]">Auth verifier</dt>
                      <dd className="font-mono text-[var(--foreground)]">
                        {authReady
                          ? 'ready'
                          : (readinessQuery.data?.checks.auth?.status ?? 'unknown')}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[var(--foreground-muted)]">Browser OPFS</dt>
                      <dd className="font-mono text-[var(--foreground)]">{localDb.status}</dd>
                    </div>
                  </dl>
                  <p className="border-t border-[var(--border)] pt-2 text-[0.6875rem] leading-relaxed text-[var(--foreground-muted)]">
                    Live mode reads authoritative PostgreSQL tables via authenticated Fastify
                    routes. Fault injection is restricted to Simulation mode.
                  </p>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto sm:gap-1.5">
            <Tooltip content="Refresh live sync data">
              <Button
                type="button"
                variant="icon"
                size="sm"
                aria-label="Refresh live sync state"
                disabled={syncing}
                onClick={() => void refreshAll()}
                className="size-8 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0"
              >
                <Icon
                  name="refresh"
                  size={14}
                  {...(receiptsQuery.isFetching || changeLogQuery.isFetching
                    ? { className: 'animate-spin' }
                    : {})}
                />
              </Button>
            </Tooltip>
            <Button
              type="button"
              size="sm"
              disabled={replica.lab || !isAuth || !postgresReady || syncing}
              loading={syncing}
              loadingText="Synchronizing…"
              onClick={() => void handleSyncNow()}
              className="h-8 flex-1 rounded-full px-3 text-xs whitespace-nowrap sm:flex-none"
            >
              Sync now
            </Button>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label="More live sync actions"
                  className="h-8 rounded-full px-2.5 text-xs whitespace-nowrap"
                >
                  Actions
                  <Icon name="chevronDown" size={13} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[14rem]">
                <DropdownMenuItem
                  disabled={replica.lab || !isAuth || !postgresReady || syncing}
                  onSelect={() => setCreatePushOpen(true)}
                >
                  <Icon name="add" size={14} />
                  Create &amp; push record…
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={replica.lab || !isAuth || !postgresReady || syncing}
                  onSelect={() => void handlePull()}
                >
                  <Icon name="download" size={14} />
                  Pull changes
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={replica.lab || !isAuth || !postgresReady || syncing}
                  onSelect={() => void handleBootstrap()}
                >
                  <Icon name="database" size={14} />
                  Snapshot bootstrap
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={replica.lab || !isAuth || !postgresReady || syncing}
                  onSelect={() => void handleRetentionDryRun()}
                >
                  <Icon name="shield" size={14} />
                  Retention dry-run
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onSelect={() => void navigate(`/w/${workspace.slug}/p/${project.slug}/storage`)}
                >
                  <Icon name="storage" size={14} />
                  Open Local storage
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => void navigate(`/w/${workspace.slug}/p/${project.slug}/queues`)}
                >
                  <Icon name="queue" size={14} />
                  Open Queues
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => void navigate(`/w/${workspace.slug}/p/${project.slug}/conflicts`)}
                >
                  <Icon name="conflict" size={14} />
                  Open Conflicts
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onSwitchToSimulation}>
                  <Icon name="testTube" size={14} />
                  Switch to Simulation
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </Card>

      {/* Real actionable alerts only */}
      {!isAuth ? (
        <Alert
          tone="info"
          title="Sign in to inspect live project sync"
          description="Authenticated workspace members can inspect authoritative PostgreSQL receipts, change logs, and checkpoints. Use Simulation mode to test fault injection safely."
          action={
            <Button size="sm" variant="outline" onClick={onSwitchToSimulation}>
              Open Simulation
            </Button>
          }
        />
      ) : syncUnavailable ? (
        <Alert
          tone="warning"
          title="Live PostgreSQL sync endpoint unavailable"
          description="The connected API server reported postgres as not ready on /ready. Check API deployment health or switch to Simulation mode."
          action={
            <Button size="sm" variant="outline" onClick={() => void readinessQuery.refetch()}>
              Retry check
            </Button>
          }
        />
      ) : anyErr ? (
        <Alert
          tone={errStatus === 403 ? 'warning' : 'danger'}
          title={errStatus === 403 ? 'Sync inspection restricted' : 'Unable to load live sync data'}
          description={
            errStatus === 403
              ? 'Your workspace role does not grant sync receipt or change-log inspection permissions.'
              : anyErr instanceof Error
                ? anyErr.message
                : 'The API request failed.'
          }
          action={
            <Button size="sm" variant="outline" onClick={() => void refreshAll()}>
              Retry
            </Button>
          }
        />
      ) : null}

      {/* 4 compact KPI cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          {
            label: 'Pending ops',
            value: opCounts ? String(opCounts.pending) : isAuth ? '0' : '—',
            sub: opCounts ? `${opCounts.total} total cloud ops` : 'Project queue',
          },
          {
            label: 'Applied receipts',
            value: String(receipts.filter((r) => r.outcome === 'applied').length),
            sub: `${receipts.length} recorded`,
          },
          {
            label: 'Conflicts',
            value: String(
              opCounts?.conflicted ?? receipts.filter((r) => r.outcome === 'conflict').length,
            ),
            sub: 'Authoritative ledger',
          },
          {
            label: 'Change-log seq',
            value: `#${highWaterSeq}`,
            sub:
              lastPullCount !== null ? `Last pull: ${lastPullCount}` : `${changes.length} entries`,
          },
        ].map((kpi) => (
          <Card
            key={kpi.label}
            className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4"
          >
            <span className="text-xs text-[var(--foreground-muted)]">{kpi.label}</span>
            <span className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
              {kpi.value}
            </span>
            <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
              {kpi.sub}
            </span>
          </Card>
        ))}
      </div>

      {/* Single-line scrollable inspector tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="scrollbar-none overflow-x-auto pb-1">
          <TabsList className="inline-flex w-max min-w-full flex-nowrap sm:w-auto sm:min-w-0">
            <TabsTrigger value="overview" className="whitespace-nowrap">
              Overview
            </TabsTrigger>
            <TabsTrigger value="receipts" className="whitespace-nowrap">
              Receipts ({receipts.length})
            </TabsTrigger>
            <TabsTrigger value="change-log" className="whitespace-nowrap">
              Change Log ({changes.length})
            </TabsTrigger>
            <TabsTrigger value="operations" className="whitespace-nowrap">
              Operations ({operations.length})
            </TabsTrigger>
            <TabsTrigger value="checkpoints" className="whitespace-nowrap">
              Checkpoints
            </TabsTrigger>
            <TabsTrigger value="idempotency" className="whitespace-nowrap">
              Idempotency
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="space-y-4">
          <SyncPipelineStrip
            stages={[
              {
                id: 'local-sqlite',
                label: 'Local SQLite',
                detail:
                  localDb.status === 'ready'
                    ? 'OPFS ready'
                    : localDb.status === 'initializing'
                      ? 'Opening…'
                      : localDb.status,
                icon: 'storage',
                tone:
                  localDb.status === 'ready'
                    ? 'success'
                    : localDb.status === 'failed' || localDb.status === 'locked'
                      ? 'warning'
                      : 'neutral',
                onClick: () => void navigate(`/w/${workspace.slug}/p/${project.slug}/storage`),
              },
              {
                id: 'push-sync',
                label: 'Push Sync',
                detail: opCounts
                  ? `${opCounts.pending} pending op${opCounts.pending === 1 ? '' : 's'}`
                  : isAuth
                    ? 'No observations'
                    : 'Sign in required',
                icon: 'syncArrows',
                tone: opCounts && opCounts.pending > 0 ? 'info' : 'neutral',
                onClick: () => setActiveTab('operations'),
              },
              {
                id: 'authoritative-server',
                label: 'Authoritative server',
                detail: postgresReady
                  ? `${receipts.filter((r) => r.outcome === 'applied').length} applied receipt${receipts.filter((r) => r.outcome === 'applied').length === 1 ? '' : 's'}`
                  : statusLabel,
                icon: 'database',
                tone: postgresReady ? 'success' : readinessQuery.isError ? 'danger' : 'warning',
                onClick: () => setActiveTab('receipts'),
              },
              {
                id: 'pull-sync',
                label: 'Pull Sync',
                detail: `Seq #${highWaterSeq}`,
                icon: 'download',
                tone: changes.length > 0 ? 'success' : 'neutral',
                onClick: () => setActiveTab('change-log'),
              },
            ]}
          />
          {receiptsQuery.isLoading || changeLogQuery.isLoading ? (
            <LoadingState label="Loading live PostgreSQL sync state…" />
          ) : receipts.length === 0 && changes.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-8 text-center">
              <SystemStateIllustration kind="empty-operations" size="sm" />
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                No live sync commits yet
              </h2>
              <p className="max-w-md text-xs leading-relaxed text-[var(--foreground-muted)]">
                PostgreSQL sync routes are ready and verified. Push an operation from a connected
                device or client SDK to see authoritative receipts and change-log entries here.
              </p>
              <Button size="sm" variant="outline" className="mt-1" onClick={onSwitchToSimulation}>
                Try Simulation mode
              </Button>
            </Card>
          ) : (
            <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Recent committed receipts
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('receipts')}
                  className="shrink-0 text-xs font-medium text-[var(--interactive-foreground)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                  View all →
                </button>
              </div>
              <ul className="divide-y divide-[var(--border)] text-xs">
                {receipts.slice(0, 6).map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => setInspectReceipt(r)}
                      className="flex w-full min-w-0 flex-col gap-1.5 rounded-[var(--radius-navigation)] px-1.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:flex-row sm:items-center sm:justify-between sm:gap-3"
                    >
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <Badge
                          tone={outcomeBadgeTone(r.outcome)}
                          size="compact"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {r.outcome}
                        </Badge>
                        <span className="truncate font-mono text-[var(--foreground)]">
                          {truncateSyncId(r.operationId)}
                        </span>
                        {r.changeLogSequence ? (
                          <span className="shrink-0 font-mono text-[var(--foreground-muted)] tabular-nums">
                            seq #{r.changeLogSequence}
                          </span>
                        ) : null}
                      </div>
                      <Timestamp
                        value={r.committedAt}
                        mode="local"
                        className="shrink-0 text-[0.6875rem] text-[var(--foreground-muted)] sm:text-right"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="receipts">
          {receipts.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-8 text-center">
              <SystemStateIllustration kind="empty-operations" size="sm" />
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                No authoritative receipts yet
              </h2>
              <p className="max-w-md text-xs leading-relaxed text-[var(--foreground-muted)]">
                Persisted server receipts from public.operation_receipts will appear here after the
                first committed push.
              </p>
            </Card>
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {receipts.map((r) => (
                  <Card
                    key={r.id}
                    className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono font-medium text-[var(--foreground)]">
                        {truncateSyncId(r.operationId)}
                      </span>
                      <Badge
                        tone={outcomeBadgeTone(r.outcome)}
                        size="compact"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {r.outcome}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--foreground-muted)] tabular-nums">
                      <span className="font-mono">
                        {r.resultingRevision ? `v${r.resultingRevision}` : '—'} ·{' '}
                        {r.changeLogSequence ? `seq #${r.changeLogSequence}` : 'no seq'}
                      </span>
                      <Timestamp value={r.committedAt} mode="local" />
                    </div>
                    <div className="flex justify-end border-t border-[var(--border)]/70 pt-2">
                      <Button
                        size="compact"
                        variant="ghost"
                        onClick={() => setInspectReceipt(r)}
                      >
                        Inspect
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
              <div className="hidden sm:block">
                <ExpandableTable
                  title={`Authoritative receipts (${receipts.length})`}
                  description="Persisted server operation receipts from public.operation_receipts."
                >
                  <Table className="min-w-[40rem]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Operation ID</TableHead>
                        <TableHead className="whitespace-nowrap">Outcome</TableHead>
                        <TableHead className="whitespace-nowrap">Revision</TableHead>
                        <TableHead className="whitespace-nowrap">Seq</TableHead>
                        <TableHead className="whitespace-nowrap">Committed</TableHead>
                        <TableHead className="whitespace-nowrap text-right">Details</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {receipts.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {truncateSyncId(r.operationId)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              tone={outcomeBadgeTone(r.outcome)}
                              size="compact"
                              className="shrink-0 whitespace-nowrap"
                            >
                              {r.outcome}
                            </Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {r.resultingRevision ? `v${r.resultingRevision}` : '—'}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            {r.changeLogSequence ? `#${r.changeLogSequence}` : '—'}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Timestamp value={r.committedAt} mode="local" />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            <Button
                              size="compact"
                              variant="ghost"
                              className="h-7 rounded-full px-2.5 text-xs"
                              onClick={() => setInspectReceipt(r)}
                            >
                              Inspect
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="change-log">
          {changes.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-8 text-center">
              <SystemStateIllustration kind="empty-dataset" size="sm" />
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                No change-log entries yet
              </h2>
              <p className="max-w-md text-xs leading-relaxed text-[var(--foreground-muted)]">
                Ordered commit-safe entries from public.change_log will appear here as remote
                mutations commit.
              </p>
            </Card>
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {changes.map((c) => (
                  <Card
                    key={c.sequence}
                    className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[var(--foreground)] tabular-nums">
                        #{c.sequence} · {c.changeType}
                      </span>
                      <Badge tone="neutral" size="compact" className="shrink-0 font-mono">
                        v{c.recordRevision}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--foreground-muted)]">
                      <span className="truncate font-mono">{truncateSyncId(c.recordId)}</span>
                      <Timestamp value={c.committedAt} mode="local" />
                    </div>
                    <div className="flex justify-end border-t border-[var(--border)]/70 pt-2">
                      <Button
                        size="compact"
                        variant="ghost"
                        onClick={() => setInspectChange(c)}
                      >
                        Inspect
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
              <div className="hidden sm:block">
                <ExpandableTable
                  title={`Authoritative change log (${changes.length})`}
                  description="Ordered commit-safe entries from public.change_log."
                >
                  <Table className="min-w-[40rem]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Seq</TableHead>
                        <TableHead className="whitespace-nowrap">Type</TableHead>
                        <TableHead className="whitespace-nowrap">Record ID</TableHead>
                        <TableHead className="whitespace-nowrap">Rev</TableHead>
                        <TableHead className="whitespace-nowrap">Committed</TableHead>
                        <TableHead className="whitespace-nowrap text-right">Details</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {changes.map((c) => (
                        <TableRow key={c.sequence}>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            #{c.sequence}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {c.changeType}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {truncateSyncId(c.recordId)}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                            v{c.recordRevision}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Timestamp value={c.committedAt} mode="local" />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            <Button
                              size="compact"
                              variant="ghost"
                              className="h-7 rounded-full px-2.5 text-xs"
                              onClick={() => setInspectChange(c)}
                            >
                              Inspect
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="operations">
          {operations.length === 0 ? (
            <Card className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-8 text-center">
              <SystemStateIllustration kind="empty-operations" size="sm" />
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                No cloud operations recorded yet
              </h2>
              <p className="max-w-md text-xs leading-relaxed text-[var(--foreground-muted)]">
                Persisted metadata from public.sync_operations will appear here once operations are
                pushed to this project.
              </p>
            </Card>
          ) : (
            <>
              <div className="space-y-2.5 sm:hidden">
                {operations.map((op) => (
                  <Card
                    key={op.operationId}
                    className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold capitalize text-[var(--foreground)]">
                        {op.operationType}
                      </span>
                      <Badge
                        tone={outcomeBadgeTone(op.status)}
                        size="compact"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {op.status}
                      </Badge>
                    </div>
                    <p className="truncate font-mono text-[var(--foreground-muted)]">
                      {truncateSyncId(op.operationId)}
                    </p>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[var(--foreground-muted)]">
                      <span className="truncate">
                        {op.collectionName ?? op.collectionSlug ?? '—'}
                      </span>
                      <Timestamp value={op.receivedAt} mode="local" />
                    </div>
                  </Card>
                ))}
              </div>
              <div className="hidden sm:block">
                <ExpandableTable
                  title={`Cloud operations (${operations.length})`}
                  description="Persisted metadata from public.sync_operations (raw payloads omitted)."
                >
                  <Table className="min-w-[44rem]">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="whitespace-nowrap">Operation ID</TableHead>
                        <TableHead className="whitespace-nowrap">Collection</TableHead>
                        <TableHead className="whitespace-nowrap">Type</TableHead>
                        <TableHead className="whitespace-nowrap">Status</TableHead>
                        <TableHead className="whitespace-nowrap">Created</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {operations.map((op) => (
                        <TableRow key={op.operationId}>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {truncateSyncId(op.operationId)}
                          </TableCell>
                          <TableCell className="text-xs whitespace-nowrap">
                            {op.collectionName ?? op.collectionSlug ?? '—'}
                          </TableCell>
                          <TableCell className="font-mono text-xs whitespace-nowrap">
                            {op.operationType}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge
                              tone={outcomeBadgeTone(op.status)}
                              size="compact"
                              className="shrink-0 whitespace-nowrap"
                            >
                              {op.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Timestamp value={op.receivedAt} mode="local" />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ExpandableTable>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="checkpoints">
          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">
              Checkpoint &amp; snapshot state
            </h2>
            <dl className="divide-y divide-[var(--border)] text-xs sm:grid sm:grid-cols-3 sm:gap-4 sm:divide-y-0">
              <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0 sm:flex-col sm:items-start sm:justify-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Browser device ID</dt>
                <dd className="min-w-0">
                  <CopyableValue
                    value={browserDeviceId}
                    displayValue={truncateSyncId(browserDeviceId)}
                    label="Copy browser device ID"
                    className="max-w-full"
                  />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5 sm:flex-col sm:items-start sm:justify-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Server high-water seq</dt>
                <dd className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                  #{highWaterSeq}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0 sm:flex-col sm:items-start sm:justify-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Last snapshot manifest</dt>
                <dd className="min-w-0 truncate text-right font-mono text-xs text-[var(--foreground)] sm:text-left">
                  {lastBootstrap
                    ? `${truncateSyncId(lastBootstrap.snapshotId)} (seq #${lastBootstrap.highWaterSequence})`
                    : 'Not loaded'}
                </dd>
              </div>
            </dl>
          </Card>
        </TabsContent>

        <TabsContent value="idempotency">
          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-nowrap items-center justify-between gap-2">
              <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                Idempotency &amp; retention policy
              </h2>
              <Button
                size="compact"
                variant="outline"
                className="shrink-0 whitespace-nowrap"
                disabled={replica.lab || !isAuth || !postgresReady || syncing}
                onClick={() => void handleRetentionDryRun()}
              >
                Run dry-run
              </Button>
            </div>
            <dl className="divide-y divide-[var(--border)] text-xs sm:grid sm:grid-cols-3 sm:gap-4 sm:divide-y-0">
              <div className="flex items-center justify-between gap-3 py-2.5 first:pt-0 sm:flex-col sm:items-start sm:justify-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Canonical hash</dt>
                <dd className="font-mono text-[var(--foreground)]">jcs-sha256-v1</dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5 sm:flex-col sm:items-start sm:justify-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Uniqueness scope</dt>
                <dd className="min-w-0 truncate text-right font-mono text-[var(--foreground)] sm:text-left">
                  (workspace, project, op_id)
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2.5 last:pb-0 sm:flex-col sm:items-start sm:justify-start sm:gap-1 sm:py-0">
                <dt className="shrink-0 text-[var(--foreground-muted)]">Retention dry-run</dt>
                <dd className="font-mono text-[var(--foreground)] tabular-nums">
                  {lastRetention
                    ? `${lastRetention.totalReceipts} receipts · ${lastRetention.retentionDays}d`
                    : 'Not evaluated'}
                </dd>
              </div>
            </dl>
          </Card>
        </TabsContent>
      </Tabs>

      <CreateAndPushDialog
        open={createPushOpen}
        onOpenChange={setCreatePushOpen}
        collections={
          Array.isArray(collectionsQuery.data?.collections)
            ? collectionsQuery.data.collections
            : []
        }
        loadingCollections={collectionsQuery.isLoading}
        submitting={syncing}
        onOpenDataFoundation={() => void navigate(`/w/${workspace.slug}/p/${project.slug}/data`)}
        onSubmit={handleCreateAndPush}
      />

      <Dialog open={inspectReceipt !== null} onOpenChange={(o) => !o && setInspectReceipt(null)}>
        <DialogContent
          title="Authoritative Receipt"
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-xl"
        >
          {inspectReceipt ? (
            <div className="space-y-3">
              <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
                <CopyableValue
                  value={inspectReceipt.operationFingerprint}
                  displayValue={`SHA-256: ${truncateSyncId(inspectReceipt.operationFingerprint)}`}
                  label="Copy fingerprint"
                />
                <Badge
                  tone={outcomeBadgeTone(inspectReceipt.outcome)}
                  size="compact"
                  className="shrink-0 whitespace-nowrap"
                >
                  {inspectReceipt.outcome}
                </Badge>
              </div>
              <JsonPreview value={inspectReceipt as unknown as Record<string, unknown>} />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={inspectChange !== null} onOpenChange={(o) => !o && setInspectChange(null)}>
        <DialogContent
          title="Change Log Entry"
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-xl"
        >
          {inspectChange ? (
            <JsonPreview value={inspectChange as unknown as Record<string, unknown>} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
