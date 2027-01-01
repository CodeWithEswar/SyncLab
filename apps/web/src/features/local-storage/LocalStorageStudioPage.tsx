import { useReplicaPicker } from '../devices/ReplicaPicker';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Accordion,
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  CopyableValue,
  EmptyState,
  Icon,
  Input,
  LoadingState,
  Progress,
  ProjectAvatar,
  RecoveryState,
  Select,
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
  cn,
  useToast,
} from '@synclab/ui';
import {
  LOCAL_MIGRATIONS,
  LOCAL_SCHEMA_VERSION,
  detectBrowserStorageCapabilities,
  queryStorageQuota,
} from '@synclab/sqlite-adapter';
import {
  DEFAULT_LOCAL_RESOURCE_LIMITS,
  deriveDatabaseId,
  type BrowserStorageCapabilities,
  type StorageQuotaInfo,
  type TableRowsPage,
} from '@synclab/storage-contracts';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useLocalDatabase } from '../../lib/sqlite/useLocalDatabase';
import { useAuth } from '../auth/providers/AuthProvider';
import { ProjectDetailsShell } from '../projects/ProjectDetailsShell';
import { avatarConfigToPreferences } from '../workspaces/useWorkspaceAvatarPreferences';
import { useProjectQuery, useWorkspaceQuery } from '../workspaces/useWorkspaceQueries';
import { ExpandableTable } from './ExpandableTable';
import {
  computeUtilizationPercent,
  formatReadableBytes,
  parseLocalMigrationsSchema,
  requestPersistentStoragePermission,
} from './schema-parser';

function truncateMiddle(value: string, head = 12, tail = 6): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

/**
 * Local Storage Inspector — audits real browser storage capabilities, origin-wide
 * storage estimates, immutable scope-based database identity, and the authoritative
 * `LOCAL_MIGRATIONS` v19 SQLite DDL across 5 tabs.
 *
 * Honesty guarantees:
 * - Never reports OPFS as actively initialized when no browser SQLite WASM worker
 *   instance is running on this origin.
 * - Clearly separates expected source-code schema (`v19`) from installed browser DB state.
 * - Never fabricates live row counts, DB file sizes, migration timestamps, or encryption claims.
 * - Uses immutable `workspace.id` and `project.id` (not mutable slugs) for DB scoping.
 */
export default function LocalStorageStudioPage() {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug?: string;
    projectSlug?: string;
  }>();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { accessMode, identity } = useAuth();

  const isProjectScoped = Boolean(workspaceSlug && projectSlug);
  const workspaceQuery = useWorkspaceQuery(isProjectScoped ? workspaceSlug : undefined);
  const projectQuery = useProjectQuery(
    isProjectScoped ? workspaceQuery.data?.id : undefined,
    isProjectScoped ? projectSlug : undefined,
  );
  const workspace = workspaceQuery.data;
  const project = projectQuery.data;

  const [capabilities, setCapabilities] = useState<BrowserStorageCapabilities | null>(null);
  const [quota, setQuota] = useState<StorageQuotaInfo | null>(null);
  const [probeError, setProbeError] = useState(false);
  const [checking, setChecking] = useState(true);
  const [requestingPersist, setRequestingPersist] = useState(false);

  const [tableSearch, setTableSearch] = useState('');
  const [selectedTableName, setSelectedTableName] = useState('local_records');
  const [schemaTableName, setSchemaTableName] = useState('local_records');
  const [expandedMigrationId, setExpandedMigrationId] = useState<string | null>(null);
  const [liveRowsPage, setLiveRowsPage] = useState<TableRowsPage | null>(null);
  const [loadingRows, setLoadingRows] = useState(false);
  const [checkingIntegrity, setCheckingIntegrity] = useState(false);

  const parsedTables = useMemo(() => parseLocalMigrationsSchema(LOCAL_MIGRATIONS), []);
  const filteredTables = useMemo(() => {
    const q = tableSearch.trim().toLowerCase();
    if (!q) return parsedTables;
    return parsedTables.filter(
      (t) => t.name.toLowerCase().includes(q) || t.category.toLowerCase().includes(q),
    );
  }, [parsedTables, tableSearch]);

  const selectedExplorerTable = useMemo(
    () =>
      filteredTables.find((t) => t.name === selectedTableName) ??
      parsedTables.find((t) => t.name === selectedTableName) ??
      filteredTables[0] ??
      parsedTables[0] ??
      null,
    [filteredTables, parsedTables, selectedTableName],
  );

  const selectedSchemaTable = useMemo(
    () => parsedTables.find((t) => t.name === schemaTableName) ?? parsedTables[0] ?? null,
    [parsedTables, schemaTableName],
  );

  const runProbe = useCallback(async () => {
    setChecking(true);
    try {
      const [caps, q] = await Promise.all([
        detectBrowserStorageCapabilities(),
        queryStorageQuota(),
      ]);
      setCapabilities(caps);
      setQuota(q);
      setProbeError(false);
    } catch {
      setProbeError(true);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runProbe();
  }, [runProbe]);

  const handleRequestPersist = useCallback(async () => {
    setRequestingPersist(true);
    try {
      const outcome = await requestPersistentStoragePermission();
      if (outcome === 'granted') {
        notify({
          title: 'Persistent storage granted',
          description: 'Browser marked origin storage as persistent.',
          variant: 'success',
        });
      } else if (outcome === 'unsupported') {
        notify({
          title: 'Not supported by browser',
          description: 'This browser does not expose navigator.storage.persist().',
          variant: 'info',
        });
      } else {
        notify({
          title: 'Persistent storage not granted',
          description: 'Browser denied or deferred persistent storage permission.',
          variant: 'warning',
        });
      }
      await runProbe();
    } finally {
      setRequestingPersist(false);
    }
  }, [notify, runProbe]);

  // Use immutable UUIDs (`workspace.id` / `project.id`) when project-scoped so renaming
  // a workspace or project never changes the derived database ID or orphans local data.
  const replica = useReplicaPicker();
  const scope = useMemo(() => {
    const isGuest = accessMode !== 'authenticated' || !identity?.userId;
    return {
      accountId: isGuest ? 'guest-local' : identity.userId,
      workspaceId:
        replica.selected?.identity.workspaceId ??
        (isProjectScoped
          ? (workspace?.id ?? (workspaceSlug ? `ws-${workspaceSlug}` : 'local-sandbox'))
          : 'local-sandbox'),
      projectId:
        replica.selected?.identity.projectId ??
        (isProjectScoped
          ? (project?.id ?? (projectSlug ? `proj-${projectSlug}` : 'default'))
          : 'default'),
      deviceId: replica.deviceId,
      isGuest,
    };
  }, [
    replica.deviceId,
    replica.selected?.identity.workspaceId,
    replica.selected?.identity.projectId,
    accessMode,
    identity?.userId,
    isProjectScoped,
    project?.id,
    projectSlug,
    workspace?.id,
    workspaceSlug,
  ]);

  const derivedId = useMemo(() => {
    try {
      return deriveDatabaseId(scope);
    } catch {
      return 'invalid-scope';
    }
  }, [scope]);

  const scopeResolved = !isProjectScoped || Boolean(workspace?.id && project?.id);

  const localDb = useLocalDatabase({
    databaseId: derivedId,
    scope,
    autoOpen: !replica.blocked && scopeResolved && derivedId !== 'invalid-scope',
    onOpened: () => {
      void runProbe();
    },
  });

  const isDbReady = localDb.status === 'ready';
  const appliedMigrationMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of localDb.schema?.migrations ?? []) {
      map.set(m.id, m.appliedAt);
    }
    return map;
  }, [localDb.schema]);

  const loadTableRowsFn = localDb.loadTableRows;
  const selectedExplorerName = selectedExplorerTable?.name ?? null;
  const selectedExplorerIsInternal = selectedExplorerTable?.isInternal ?? false;

  // Load bounded read-only rows for the selected non-restricted table when the Worker DB is ready.
  useEffect(() => {
    if (!isDbReady || !selectedExplorerName || selectedExplorerIsInternal) {
      setLiveRowsPage(null);
      setLoadingRows(false);
      return;
    }
    let cancelled = false;
    setLoadingRows(true);
    loadTableRowsFn(selectedExplorerName, 25, 0)
      .then((page) => {
        if (!cancelled) setLiveRowsPage(page);
      })
      .catch(() => {
        if (!cancelled) setLiveRowsPage(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingRows(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isDbReady, loadTableRowsFn, selectedExplorerIsInternal, selectedExplorerName]);

  const handleRunIntegrityCheck = useCallback(async () => {
    if (!isDbReady || checkingIntegrity) return;
    setCheckingIntegrity(true);
    try {
      const result = await localDb.runIntegrityCheck('quick');
      if (result?.ok) {
        notify({
          title: 'Integrity check passed',
          description: `PRAGMA quick_check: ok · ${result.foreignKeyIssues} FK issues`,
          variant: 'success',
        });
      } else if (result) {
        notify({
          title: 'Integrity check reported issues',
          description: `${result.detail} · ${result.foreignKeyIssues} FK issues`,
          variant: 'error',
        });
      }
    } catch (err) {
      notify({
        title: 'Integrity check failed',
        description: err instanceof Error ? err.message : 'Worker request failed.',
        variant: 'error',
      });
    } finally {
      setCheckingIntegrity(false);
    }
  }, [checkingIntegrity, isDbReady, localDb, notify]);

  const isOpfsCapable = Boolean(capabilities?.wasm && capabilities?.workers && capabilities?.opfs);
  const recommendedMode = isOpfsCapable ? 'opfs' : 'memory';
  const utilizationPct = computeUtilizationPercent(
    quota?.usageBytes ?? null,
    quota?.quotaBytes ?? null,
  );
  const availableBytes =
    quota?.quotaBytes != null && quota.usageBytes != null
      ? Math.max(0, quota.quotaBytes - quota.usageBytes)
      : null;

  const isQuotaExhausted =
    quota?.quotaBytes != null &&
    quota.quotaBytes > 0 &&
    quota.usageBytes !== null &&
    quota.usageBytes >= quota.quotaBytes;

  const totalIndexes = useMemo(
    () => parsedTables.reduce((sum, t) => sum + t.indexes.length, 0),
    [parsedTables],
  );
  const totalForeignKeys = useMemo(
    () => parsedTables.reduce((sum, t) => sum + t.foreignKeys.length, 0),
    [parsedTables],
  );

  const capabilityRows: readonly {
    readonly label: string;
    readonly supported: boolean | 'unknown';
    readonly note: string;
    readonly optional?: boolean;
  }[] = capabilities
    ? [
        {
          label: 'WebAssembly',
          supported: capabilities.wasm,
          note: 'Required for SQLite WASM execution.',
        },
        {
          label: 'Web Workers',
          supported: capabilities.workers,
          note: 'Keeps SQLite off the main UI thread (OFF-011).',
        },
        {
          label: 'OPFS (Origin Private File System)',
          supported: capabilities.opfs,
          note: 'Primary durable browser VFS target (opfs-sahpool). API support does not prove DB initialization.',
        },
        {
          label: 'Web Locks API',
          supported: capabilities.webLocks,
          note: 'Coordinates single-writer ownership across tabs (OFF-014).',
        },
        {
          label: 'IndexedDB',
          supported: capabilities.indexedDb,
          note: 'Available in browser (not wired as a SQLite fallback VFS).',
        },
        {
          label: 'BroadcastChannel',
          supported: capabilities.broadcastChannel,
          note: 'Notification channel only — never used as a durable lock.',
        },
        {
          label: 'Cross-Origin Isolated',
          supported: capabilities.crossOriginIsolated,
          optional: true,
          note: 'Not required by opfs-sahpool; preserves Google OAuth compatibility.',
        },
        {
          label: 'Persistent Storage Granted',
          supported: capabilities.persistentStorage,
          note: 'Best-effort eviction resistance; does not survive user data clears.',
        },
      ]
    : [];

  const wsAvatar = workspace ? avatarConfigToPreferences(workspace.avatarConfig) : null;

  const inspectorBody = (
    <div className="space-y-4">
      {replica.picker}
      {!checking && (probeError || recommendedMode === 'memory' || isQuotaExhausted) ? (
        <RecoveryState
          {...(!probeError && recommendedMode === 'memory'
            ? { title: 'Durable OPFS persistence unavailable' }
            : {})}
          scope="panel"
          variant={
            probeError
              ? 'storage-init'
              : recommendedMode === 'memory'
                ? 'unsupported-storage'
                : 'quota-exceeded'
          }
          primaryLabel="Check storage again"
          onPrimary={() => void runProbe()}
          secondaryAction={
            <Button variant="outline" onClick={() => void navigate('/recovery')}>
              Open Recovery Studio
            </Button>
          }
        />
      ) : null}

      <Tabs defaultValue="overview" className="min-w-0 space-y-4">
        <div className="overflow-x-auto pb-0.5">
          <TabsList className="w-max min-w-full sm:w-auto sm:min-w-0">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="explorer">Database explorer</TabsTrigger>
            <TabsTrigger value="schema">Local schema</TabsTrigger>
            <TabsTrigger value="migrations">Migrations</TabsTrigger>
            <TabsTrigger value="diagnostics">Diagnostics &amp; limits</TabsTrigger>
          </TabsList>
        </div>

        {/* -------------------- OVERVIEW -------------------- */}
        <TabsContent value="overview" className="space-y-4">
          {checking ? (
            <LoadingState label="Checking browser storage runtime…" />
          ) : (
            <>
              {/* Compact status toolbar (single balanced row on mobile, UI-031) */}
              <div className="flex flex-nowrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 sm:px-3.5">
                <div className="flex min-w-0 items-center gap-2">
                  <Badge
                    tone={
                      isDbReady
                        ? localDb.persistenceMode === 'opfs'
                          ? 'success'
                          : 'warning'
                        : localDb.status === 'initializing'
                          ? 'info'
                          : localDb.status === 'locked' || localDb.status === 'failed'
                            ? 'danger'
                            : isOpfsCapable
                              ? 'info'
                              : 'warning'
                    }
                    size="compact"
                    className="shrink-0 whitespace-nowrap"
                  >
                    {isDbReady
                      ? localDb.persistenceMode === 'opfs'
                        ? 'OPFS SQLite active'
                        : 'In-memory SQLite active'
                      : localDb.status === 'initializing'
                        ? 'Initializing SQLite…'
                        : localDb.status === 'locked'
                          ? 'Locked by another tab'
                          : localDb.status === 'failed'
                            ? 'Initialization failed'
                            : isOpfsCapable
                              ? 'OPFS capable · runtime inactive'
                              : 'Memory fallback only'}
                  </Badge>
                  <Badge tone="neutral" size="compact" className="hidden shrink-0 sm:inline-flex">
                    {scope.isGuest ? 'Guest namespace' : 'Account namespace'}
                  </Badge>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
                  {quota ? (
                    <span className="hidden text-[0.6875rem] text-[var(--foreground-subtle)] sm:inline">
                      Checked <Timestamp value={quota.checkedAt} mode="relative" />
                    </span>
                  ) : null}
                  {!isDbReady && isOpfsCapable ? (
                    <Button
                      size="sm"
                      variant="primary"
                      loading={localDb.status === 'initializing'}
                      loadingText="Recovering…"
                      className="h-8 rounded-full px-3 text-xs whitespace-nowrap"
                      onClick={() => void localDb.openDatabase(false)}
                    >
                      {localDb.status === 'failed' || localDb.status === 'locked'
                        ? 'Retry DB'
                        : 'Open DB'}
                    </Button>
                  ) : null}
                  <Tooltip content="Re-check capabilities, diagnostics, and storage estimate">
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label="Refresh storage diagnostics"
                      className="size-8 min-h-0 rounded-full p-0"
                      onClick={() => {
                        void runProbe();
                        if (isDbReady) void localDb.refreshDiagnostics();
                      }}
                    >
                      <Icon name="refresh" size={14} />
                    </Button>
                  </Tooltip>
                </div>
              </div>

              {/* 4 balanced metric cards */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[var(--foreground-muted)]">Persistence</span>
                    <Icon name="storage" size={15} className="text-[var(--foreground-subtle)]" />
                  </div>
                  <p className="text-base font-bold tracking-tight text-[var(--foreground)] sm:text-lg">
                    {isDbReady
                      ? localDb.persistenceMode === 'opfs'
                        ? 'OPFS'
                        : 'Memory'
                      : localDb.status === 'initializing'
                        ? 'Opening…'
                        : 'Not initialized'}
                  </p>
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {isDbReady
                      ? 'Active Worker handle'
                      : isOpfsCapable
                        ? 'OPFS capable'
                        : 'OPFS unavailable'}
                  </p>
                </Card>

                <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[var(--foreground-muted)]">
                      {isDbReady ? 'Installed schema' : 'Target schema'}
                    </span>
                    <Icon name="database" size={15} className="text-[var(--foreground-subtle)]" />
                  </div>
                  <p className="font-mono text-base font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-lg">
                    v{isDbReady ? (localDb.diagnostics?.schemaVersion ?? 0) : LOCAL_SCHEMA_VERSION}
                  </p>
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {isDbReady
                      ? `${localDb.schema?.tables.length ?? parsedTables.length} tables · ${localDb.schema?.migrations.length ?? 0} applied`
                      : `${parsedTables.length} tables · 0 applied`}
                  </p>
                </Card>

                <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[var(--foreground-muted)]">Origin usage</span>
                    <Icon name="activity" size={15} className="text-[var(--foreground-subtle)]" />
                  </div>
                  <p className="font-mono text-base font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-lg">
                    {formatReadableBytes(quota?.usageBytes ?? null)}
                  </p>
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {quota?.scope === 'origin' ? 'Origin-wide estimate' : 'Estimate unavailable'}
                  </p>
                </Card>

                <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-[var(--foreground-muted)]">Origin quota</span>
                    <Icon name="layers" size={15} className="text-[var(--foreground-subtle)]" />
                  </div>
                  <p className="font-mono text-base font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-lg">
                    {formatReadableBytes(quota?.quotaBytes ?? null)}
                  </p>
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {quota?.scope === 'origin' ? 'Browser reported' : 'API unavailable'}
                  </p>
                </Card>
              </div>

              {/* Storage utilization */}
              <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                <div className="space-y-1">
                  <div className="flex flex-nowrap items-center justify-between gap-2">
                    <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
                      Origin storage utilization
                    </h2>
                    {capabilities?.persistentStorage !== true ? (
                      <Button
                        size="sm"
                        variant="outline"
                        loading={requestingPersist}
                        className="h-7 shrink-0 px-2.5 text-xs whitespace-nowrap"
                        onClick={() => void handleRequestPersist()}
                      >
                        Request persistent
                      </Button>
                    ) : (
                      <Tooltip content="Browser granted best-effort persistent storage permission">
                        <Badge tone="success" size="compact" className="shrink-0 whitespace-nowrap">
                          Persistent
                        </Badge>
                      </Tooltip>
                    )}
                  </div>
                  <p className="text-xs text-pretty text-[var(--foreground-muted)]">
                    Estimate covers all storage on this browser origin, not per-database file size.
                  </p>
                </div>

                {utilizationPct !== null ? (
                  <div className="space-y-1.5">
                    <Progress value={utilizationPct} max={100} label="Origin storage utilization" />
                    <div className="flex flex-nowrap items-center justify-between gap-2 font-mono text-[0.6875rem] whitespace-nowrap text-[var(--foreground-muted)] tabular-nums">
                      <span className="truncate">
                        {formatReadableBytes(quota?.usageBytes ?? null)} used ({utilizationPct}%)
                      </span>
                      <span className="shrink-0">
                        {availableBytes !== null
                          ? `${formatReadableBytes(availableBytes)} available`
                          : 'Available unknown'}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Storage usage estimation is unavailable in this browser environment.
                  </p>
                )}
              </Card>

              {/* Compact Database identity */}
              <Card className="space-y-3.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                <div className="flex flex-nowrap items-center justify-between gap-2">
                  <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                    Database identity
                  </h2>
                  <Badge tone="neutral" size="compact" className="shrink-0 whitespace-nowrap">
                    {scope.isGuest ? 'Guest scope' : 'Account scope'}
                  </Badge>
                </div>

                {workspace || project ? (
                  <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/50 p-3">
                    {workspace ? (
                      <div className="flex min-w-0 items-center gap-2.5">
                        <WorkspaceAvatar
                          name={workspace.name}
                          seed={workspace.id}
                          size="sm"
                          {...(wsAvatar
                            ? {
                                palette: wsAvatar.palette,
                                geometry: wsAvatar.geometry,
                              }
                            : {})}
                        />
                        <div className="min-w-0">
                          <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                            Workspace
                          </p>
                          <p className="truncate text-xs font-semibold text-[var(--foreground)]">
                            {workspace.name}
                          </p>
                        </div>
                      </div>
                    ) : null}

                    {project ? (
                      <div className="flex min-w-0 items-center gap-2.5">
                        <ProjectAvatar name={project.name} size="sm" />
                        <div className="min-w-0">
                          <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                            Project
                          </p>
                          <p className="truncate text-xs font-semibold text-[var(--foreground)]">
                            {project.name}
                          </p>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-x-4 gap-y-3 lg:grid-cols-4">
                  <div className="col-span-2 min-w-0 space-y-1">
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Derived database ID
                    </p>
                    <CopyableValue
                      value={derivedId}
                      displayValue={truncateMiddle(derivedId, 14, 6)}
                      label="Copy derived database ID"
                      className="max-w-full"
                    />
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Device</p>
                    <p className="truncate font-mono text-xs text-[var(--foreground-secondary)]">
                      {scope.deviceId}
                    </p>
                  </div>

                  <div className="min-w-0 space-y-0.5">
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Scope keying</p>
                    <p className="truncate text-xs font-medium text-[var(--foreground-secondary)]">
                      {isProjectScoped && workspace?.id && project?.id
                        ? 'Immutable UUIDs'
                        : 'Sandbox'}
                    </p>
                  </div>

                  <div className="col-span-2 flex items-center gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 px-3 py-2 lg:col-span-4">
                    <Icon
                      name="lock"
                      size={14}
                      className="shrink-0 text-[var(--foreground-subtle)]"
                    />
                    <p className="min-w-0 text-xs text-[var(--foreground-muted)]">
                      <strong className="font-medium text-[var(--foreground-secondary)]">
                        Encryption at rest:
                      </strong>{' '}
                      Not implemented (browser-origin isolation only).
                    </p>
                  </div>
                </div>

                <Accordion title="Technical scope identifiers" variant="settings">
                  <div className="grid grid-cols-1 gap-2.5 pt-1 text-xs sm:grid-cols-2">
                    <div className="space-y-0.5">
                      <span className="text-[var(--foreground-subtle)]">Workspace ID</span>
                      <CopyableValue
                        value={scope.workspaceId}
                        displayValue={truncateMiddle(scope.workspaceId, 12, 8)}
                        label="Copy workspace ID"
                      />
                    </div>
                    <div className="space-y-0.5">
                      <span className="text-[var(--foreground-subtle)]">Project ID</span>
                      <CopyableValue
                        value={scope.projectId}
                        displayValue={truncateMiddle(scope.projectId, 12, 8)}
                        label="Copy project ID"
                      />
                    </div>
                  </div>
                </Accordion>
              </Card>

              <Alert
                tone={
                  localDb.status === 'failed' || localDb.status === 'locked'
                    ? 'warning'
                    : isDbReady
                      ? 'success'
                      : 'info'
                }
                title={
                  localDb.status === 'failed'
                    ? localDb.errorCode === 'SAH_POOL_EXHAUSTED'
                      ? 'Local database file pool is full'
                      : 'SQLite Worker failed to initialize'
                    : localDb.status === 'locked'
                      ? 'Database locked by another browser tab'
                      : isDbReady
                        ? 'Live browser SQLite active — offline authorization boundary applies'
                        : 'Browser SQLite runtime status & security boundary'
                }
                description={
                  localDb.errorMessage
                    ? `${localDb.errorCode ? `[${localDb.errorCode}] ` : ''}${localDb.errorMessage}`
                    : isDbReady
                      ? `Connected via dedicated Web Worker (${localDb.persistenceMode === 'opfs' ? (localDb.diagnostics?.vfsName ?? 'opfs-sahpool') : 'temporary in-memory'}) with Web Locks single-writer ownership${
                          localDb.diagnostics?.poolCapacity !== undefined
                            ? ` · SAH pool: ${localDb.diagnostics.occupiedFileSlots ?? 0}/${localDb.diagnostics.poolCapacity} slots used (${localDb.diagnostics.availableFileSlots ?? 0} free)`
                            : ''
                        }. Local data is never proof of current server authorization — cloud mutations are always revalidated server-side.`
                      : 'SQLite WASM persistence (opfs-sahpool) runs inside a dedicated Web Worker in OPFS-capable browsers. Local data is never proof of current server authorization — cloud mutations are always revalidated server-side.'
                }
                action={
                  localDb.status === 'failed' || localDb.status === 'initializing' ? (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={localDb.status === 'initializing'}
                      loadingText="Recovering local storage…"
                      onClick={() => void localDb.openDatabase(false)}
                    >
                      Retry initialization
                    </Button>
                  ) : undefined
                }
              />
            </>
          )}
        </TabsContent>

        {/* -------------------- DATABASE EXPLORER -------------------- */}
        <TabsContent value="explorer" className="space-y-4">
          {isDbReady ? null : (
            <Alert
              tone="info"
              title="Read-only schema explorer (runtime not initialized)"
              description={`Showing ${parsedTables.length} tables parsed directly from the v${LOCAL_SCHEMA_VERSION} SQLite migration registry. Live row browsing activates automatically once the browser SQLite WASM Worker opens.`}
            />
          )}

          <div className="grid gap-4 lg:grid-cols-[18.5rem_minmax(0,1fr)]">
            {/* Mobile selector */}
            <div className="space-y-2 lg:hidden">
              <Select
                aria-label="Select local table"
                value={selectedExplorerTable?.name ?? ''}
                onValueChange={setSelectedTableName}
                options={parsedTables.map((t) => ({
                  value: t.name,
                  label: `${t.name} (${t.columns.length} cols)`,
                }))}
              />
            </div>

            {/* Desktop table list */}
            <Card className="hidden flex-col gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 lg:flex lg:self-start">
              <Input
                type="search"
                value={tableSearch}
                onChange={(e) => setTableSearch(e.target.value)}
                placeholder="Filter tables..."
                aria-label="Filter local tables"
                className="h-8"
              />
              <div className="max-h-[28rem] space-y-0.5 overflow-y-auto pr-0.5">
                {filteredTables.map((tbl) => {
                  const active = selectedExplorerTable?.name === tbl.name;
                  return (
                    <button
                      key={tbl.name}
                      type="button"
                      title={tbl.name}
                      onClick={() => setSelectedTableName(tbl.name)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-[var(--radius-navigation)] px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                        active
                          ? 'bg-[var(--selected-background)] font-semibold text-[var(--interactive-foreground)]'
                          : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]',
                      )}
                    >
                      <span className="truncate font-mono">{tbl.name}</span>
                      <span className="shrink-0 font-mono text-[0.6875rem] opacity-75 tabular-nums">
                        {isDbReady &&
                        !tbl.isInternal &&
                        localDb.tableCounts?.[tbl.name] !== undefined
                          ? localDb.tableCounts[tbl.name]
                          : tbl.columns.length}
                      </span>
                    </button>
                  );
                })}
              </div>
            </Card>

            {/* Selected table details */}
            <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              {selectedExplorerTable ? (
                <>
                  <div className="space-y-1">
                    <div className="flex flex-nowrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <h2 className="truncate font-mono text-sm font-bold text-[var(--foreground)]">
                          {selectedExplorerTable.name}
                        </h2>
                        <Badge
                          tone="neutral"
                          size="compact"
                          className="hidden shrink-0 sm:inline-flex"
                        >
                          {selectedExplorerTable.category}
                        </Badge>
                        {selectedExplorerTable.isInternal ? (
                          <Badge
                            tone="warning"
                            size="compact"
                            className="hidden shrink-0 sm:inline-flex"
                          >
                            Internal restricted
                          </Badge>
                        ) : null}
                      </div>
                      <Badge
                        tone={isDbReady ? 'success' : 'neutral'}
                        size="compact"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {isDbReady && !selectedExplorerTable.isInternal
                          ? `${liveRowsPage?.totalCount ?? localDb.tableCounts?.[selectedExplorerTable.name] ?? 0} rows`
                          : 'Schema only'}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                      <p className="text-xs text-[var(--foreground-muted)]">
                        Added in v{selectedExplorerTable.introducedInVersion} ·{' '}
                        {selectedExplorerTable.columns.length}{' '}
                        {selectedExplorerTable.columns.length === 1 ? 'column' : 'columns'} ·{' '}
                        {selectedExplorerTable.indexes.length}{' '}
                        {selectedExplorerTable.indexes.length === 1 ? 'index' : 'indexes'}
                      </p>
                      <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
                        <Badge tone="neutral" size="compact">
                          {selectedExplorerTable.category}
                        </Badge>
                        {selectedExplorerTable.isInternal ? (
                          <Badge tone="warning" size="compact">
                            Internal restricted
                          </Badge>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  {selectedExplorerTable.isInternal ? (
                    <Alert
                      tone="warning"
                      title="Internal coordination table"
                      description="Excluded from unrestricted record browsing to avoid exposing concurrency lease or fencing internals."
                    />
                  ) : isDbReady ? (
                    loadingRows ? (
                      <LoadingState label="Querying local table rows…" />
                    ) : liveRowsPage && liveRowsPage.rows.length > 0 ? (
                      <ExpandableTable
                        title={`Live rows (${liveRowsPage.rows.length} of ${liveRowsPage.totalCount})`}
                        description={`${selectedExplorerTable.name} · read-only SQLite rows`}
                      >
                        <Table>
                          <TableHeader>
                            <TableRow>
                              {liveRowsPage.columns.map((col) => (
                                <TableHead
                                  key={col}
                                  className="font-mono text-xs whitespace-nowrap"
                                >
                                  {col}
                                </TableHead>
                              ))}
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {liveRowsPage.rows.map((row, idx) => (
                              <TableRow key={idx}>
                                {liveRowsPage.columns.map((col) => {
                                  const cell = row[col];
                                  return (
                                    <TableCell
                                      key={col}
                                      className="max-w-[16rem] truncate font-mono text-xs"
                                      title={cell === null ? 'NULL' : String(cell)}
                                    >
                                      {cell === null ? (
                                        <span className="italic text-[var(--foreground-subtle)]">
                                          NULL
                                        </span>
                                      ) : (
                                        String(cell)
                                      )}
                                    </TableCell>
                                  );
                                })}
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </ExpandableTable>
                    ) : (
                      <EmptyState
                        icon="database"
                        title="No rows stored yet"
                        description="This table is initialized in your browser SQLite database and currently contains 0 rows."
                      />
                    )
                  ) : (
                    <EmptyState
                      icon="database"
                      title="Browser SQLite runtime not initialized"
                      description="No local rows are available to inspect until this browser session initializes an active SQLite WASM database."
                    />
                  )}

                  <ExpandableTable
                    title={`Expected columns (${selectedExplorerTable.columns.length})`}
                    description={`${selectedExplorerTable.name} · v${selectedExplorerTable.introducedInVersion} schema definition`}
                  >
                    <Table className="min-w-[28rem]">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="whitespace-nowrap">Column</TableHead>
                          <TableHead className="whitespace-nowrap">Type</TableHead>
                          <TableHead className="whitespace-nowrap">Constraints</TableHead>
                          <TableHead className="whitespace-nowrap">Default</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedExplorerTable.columns.map((col) => (
                          <TableRow key={col.name}>
                            <TableCell className="font-mono text-xs whitespace-nowrap text-[var(--foreground)]">
                              {col.name}
                            </TableCell>
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {col.type}
                            </TableCell>
                            <TableCell className="whitespace-nowrap">
                              <div className="flex flex-nowrap items-center gap-1">
                                {col.primaryKey ? (
                                  <Badge
                                    tone="info"
                                    size="compact"
                                    className="shrink-0 whitespace-nowrap"
                                  >
                                    PK
                                  </Badge>
                                ) : null}
                                {col.unique ? (
                                  <Badge
                                    tone="neutral"
                                    size="compact"
                                    className="shrink-0 whitespace-nowrap"
                                  >
                                    UNIQUE
                                  </Badge>
                                ) : null}
                                {col.notNull ? (
                                  <Badge
                                    tone="neutral"
                                    size="compact"
                                    className="shrink-0 whitespace-nowrap"
                                  >
                                    NOT NULL
                                  </Badge>
                                ) : null}
                                {col.references ? (
                                  <Badge
                                    tone="neutral"
                                    size="compact"
                                    className="shrink-0 whitespace-nowrap"
                                  >
                                    FK
                                  </Badge>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="font-mono text-xs whitespace-nowrap text-[var(--foreground-muted)]">
                              {col.defaultValue ?? '—'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </ExpandableTable>
                </>
              ) : (
                <EmptyState
                  icon="search"
                  title="No matching tables"
                  description="Adjust your table filter query."
                />
              )}
            </Card>
          </div>
        </TabsContent>

        {/* -------------------- LOCAL SCHEMA -------------------- */}
        <TabsContent value="schema" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                {isDbReady
                  ? `Installed SQLite schema (v${localDb.diagnostics?.schemaVersion ?? LOCAL_SCHEMA_VERSION})`
                  : `Expected SQLite schema (v${LOCAL_SCHEMA_VERSION})`}
              </h2>
              <p className="text-xs text-[var(--foreground-muted)]">
                {isDbReady
                  ? `${parsedTables.length} tables · ${totalIndexes} indexes · ${totalForeignKeys} foreign keys · live in ${localDb.persistenceMode === 'opfs' ? 'OPFS' : 'in-memory'} SQLite.`
                  : `${parsedTables.length} tables · ${totalIndexes} indexes · ${totalForeignKeys} foreign keys (parsed from source migrations; browser DB not yet initialized).`}
              </p>
            </div>
            <div className="w-full sm:w-[16rem]">
              <Select
                aria-label="Select schema table"
                value={selectedSchemaTable?.name ?? ''}
                onValueChange={setSchemaTableName}
                options={parsedTables.map((t) => ({ value: t.name, label: t.name }))}
              />
            </div>
          </div>

          {selectedSchemaTable ? (
            <div className="space-y-3">
              <CodeBlock
                title={`${selectedSchemaTable.name} (DDL from v${selectedSchemaTable.introducedInVersion})`}
                language="sql"
                code={selectedSchemaTable.sql}
                showLineNumbers
                allowCopy
                allowExpand
              />
              {selectedSchemaTable.foreignKeys.length > 0 ? (
                <Card className="space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <h3 className="text-xs font-semibold text-[var(--foreground)]">Foreign keys</h3>
                  <ul className="space-y-1 font-mono text-xs text-[var(--foreground-secondary)]">
                    {selectedSchemaTable.foreignKeys.map((fk) => (
                      <li key={fk}>{fk}</li>
                    ))}
                  </ul>
                </Card>
              ) : null}
            </div>
          ) : null}
        </TabsContent>

        {/* -------------------- MIGRATIONS -------------------- */}
        <TabsContent value="migrations" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Migration registry ({LOCAL_MIGRATIONS.length} ordered migrations)
              </h2>
              <p className="text-xs text-[var(--foreground-muted)]">
                Target v{LOCAL_SCHEMA_VERSION} · Installed in browser:{' '}
                {isDbReady
                  ? `v${localDb.diagnostics?.schemaVersion ?? 0} (${localDb.schema?.migrations.length ?? 0} applied)`
                  : 'Not initialized (0 applied timestamps recorded).'}
              </p>
            </div>
          </div>

          <ExpandableTable
            title={`Migrations (${LOCAL_MIGRATIONS.length})`}
            description={`Ordered SQLite migration registry · target v${LOCAL_SCHEMA_VERSION}`}
          >
            <Table className="min-w-[34rem]">
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">Version</TableHead>
                  <TableHead className="whitespace-nowrap">Migration ID</TableHead>
                  <TableHead className="min-w-[10rem] whitespace-nowrap">Description</TableHead>
                  <TableHead className="whitespace-nowrap">Browser status</TableHead>
                  <TableHead className="whitespace-nowrap text-right">SQL</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {LOCAL_MIGRATIONS.map((mig) => {
                  const isExpanded = expandedMigrationId === mig.id;
                  const appliedAt = appliedMigrationMap.get(mig.id);
                  return (
                    <TableRow key={mig.id}>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        v{mig.version}
                      </TableCell>
                      <TableCell className="font-mono text-xs text-[var(--foreground)] whitespace-nowrap">
                        {mig.id}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">{mig.name}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {appliedAt ? (
                          <Tooltip content={`Applied ${appliedAt}`}>
                            <Badge
                              tone="success"
                              size="compact"
                              className="shrink-0 whitespace-nowrap"
                            >
                              Applied
                            </Badge>
                          </Tooltip>
                        ) : (
                          <Badge
                            tone="neutral"
                            size="compact"
                            className="shrink-0 whitespace-nowrap"
                          >
                            Defined only
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 shrink-0 rounded-full px-2.5 text-xs whitespace-nowrap"
                          onClick={() => setExpandedMigrationId(isExpanded ? null : mig.id)}
                        >
                          {isExpanded ? 'Hide' : 'View SQL'}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </ExpandableTable>

          {expandedMigrationId
            ? (() => {
                const mig = LOCAL_MIGRATIONS.find((m) => m.id === expandedMigrationId);
                if (!mig) return null;
                return (
                  <CodeBlock
                    title={`${mig.id} (v${mig.version})`}
                    language="sql"
                    code={mig.sql.trim()}
                    showLineNumbers
                    allowCopy
                    allowExpand
                  />
                );
              })()
            : null}

          <Alert
            tone="warning"
            title="Migration safety policy"
            description="Every migration executes inside an explicit transaction and rolls back on failure. SyncLab never automatically resets or deletes user records if a migration fails or encounters a newer unknown schema."
          />
        </TabsContent>

        {/* -------------------- DIAGNOSTICS & LIMITS -------------------- */}
        <TabsContent value="diagnostics" className="space-y-4">
          {checking ? (
            <LoadingState label="Probing runtime capabilities…" />
          ) : (
            <div className="space-y-4">
              {isDbReady && localDb.diagnostics?.poolCapacity !== undefined ? (
                <Card className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <h3 className="text-sm font-semibold text-[var(--foreground)]">
                        SQLite file pool (OPFS SAH Pool)
                      </h3>
                      <p className="text-xs text-[var(--foreground-muted)]">
                        File-handle allocation capacity — distinct from browser disk quota.
                      </p>
                    </div>
                    <Badge
                      tone={
                        localDb.diagnostics.poolHealthState === 'ok'
                          ? 'success'
                          : localDb.diagnostics.poolHealthState === 'high'
                            ? 'warning'
                            : 'danger'
                      }
                      size="compact"
                      className="shrink-0 capitalize"
                    >
                      {localDb.diagnostics.poolHealthState ?? 'ok'}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3">
                      <p className="text-[11px] text-[var(--foreground-muted)]">
                        Occupied / Capacity
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                        {localDb.diagnostics.occupiedFileSlots ?? 0} /{' '}
                        {localDb.diagnostics.poolCapacity}
                      </p>
                    </div>
                    <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3">
                      <p className="text-[11px] text-[var(--foreground-muted)]">Available slots</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                        {localDb.diagnostics.availableFileSlots ?? 0}
                      </p>
                    </div>
                    <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3">
                      <p className="text-[11px] text-[var(--foreground-muted)]">Utilization</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                        {localDb.diagnostics.poolUtilizationPct ?? 0}%
                      </p>
                    </div>
                    <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3">
                      <p className="text-[11px] text-[var(--foreground-muted)]">
                        Reserve / Max / Recoveries
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                        {localDb.diagnostics.poolSafetyReserve ?? 8} /{' '}
                        {localDb.diagnostics.poolMaxCapacity ?? 128} /{' '}
                        {localDb.diagnostics.poolRecoveryAttempts ?? 0}
                      </p>
                    </div>
                  </div>
                </Card>
              ) : null}

              {isDbReady ? (
                <Card className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="text-sm font-semibold text-[var(--foreground)]">
                      SQLite integrity check
                    </h3>
                    <p className="text-xs text-[var(--foreground-muted)]">
                      {localDb.lastIntegrityCheck
                        ? `Last check: ${localDb.lastIntegrityCheck.detail} · ${localDb.lastIntegrityCheck.foreignKeyIssues} FK issues (${new Date(localDb.lastIntegrityCheck.checkedAt).toLocaleTimeString()})`
                        : 'Run PRAGMA quick_check and foreign_key_check inside the background Worker.'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {localDb.lastIntegrityCheck ? (
                      <Badge
                        tone={localDb.lastIntegrityCheck.ok ? 'success' : 'danger'}
                        size="compact"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {localDb.lastIntegrityCheck.ok ? 'OK' : 'Issues'}
                      </Badge>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      loading={checkingIntegrity}
                      className="shrink-0 whitespace-nowrap"
                      onClick={() => void handleRunIntegrityCheck()}
                    >
                      Run integrity check
                    </Button>
                  </div>
                </Card>
              ) : null}

              <ExpandableTable
                title="Browser capabilities"
                description="Runtime API support and architectural role"
              >
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Browser capability</TableHead>
                      <TableHead className="whitespace-nowrap">Status</TableHead>
                      <TableHead className="min-w-[14rem] whitespace-nowrap">
                        Architectural role
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {capabilityRows.map((row) => (
                      <TableRow key={row.label}>
                        <TableCell className="font-medium text-[var(--foreground)] whitespace-nowrap">
                          {row.label}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            tone={
                              row.supported === true
                                ? 'success'
                                : row.supported === false
                                  ? row.optional
                                    ? 'neutral'
                                    : 'warning'
                                  : 'neutral'
                            }
                            size="compact"
                            className="shrink-0 whitespace-nowrap"
                          >
                            {row.supported === true
                              ? 'Supported'
                              : row.supported === false
                                ? row.optional
                                  ? 'Not required'
                                  : 'Unavailable'
                                : 'Unknown'}
                          </Badge>
                        </TableCell>
                        <TableCell className="min-w-[14rem] text-xs text-[var(--foreground-muted)]">
                          {row.note}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ExpandableTable>

              <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                <h3 className="text-sm font-semibold text-[var(--foreground)]">
                  Configured resource limits
                </h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div>
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Max open DB handles
                    </p>
                    <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                      {DEFAULT_LOCAL_RESOURCE_LIMITS.maxOpenDatabases}
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Max pending requests
                    </p>
                    <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                      {DEFAULT_LOCAL_RESOURCE_LIMITS.maxPendingRequests}
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Request timeout
                    </p>
                    <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                      {DEFAULT_LOCAL_RESOURCE_LIMITS.requestTimeoutMs / 1000}s
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Max record payload
                    </p>
                    <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                      {formatReadableBytes(DEFAULT_LOCAL_RESOURCE_LIMITS.maxRecordPayloadBytes)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Max query page limit
                    </p>
                    <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                      {DEFAULT_LOCAL_RESOURCE_LIMITS.maxQueryLimit}
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Max batch size
                    </p>
                    <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                      {DEFAULT_LOCAL_RESOURCE_LIMITS.maxBatchSize}
                    </p>
                  </div>
                </div>
              </Card>

              <Alert
                tone="warning"
                title="Corruption recovery & durability policy"
                description="If database corruption or an unknown newer schema version is detected, SyncLab halts writes and preserves the existing database file without auto-deleting user data (OFF-017, OFF-018)."
              />
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );

  if (isProjectScoped && workspace && project) {
    return (
      <ProjectDetailsShell
        workspace={workspace}
        project={project}
        active="storage"
        actions={
          <Tooltip content="Re-check browser storage capabilities and quota">
            <Button
              size="sm"
              variant="outline"
              loading={checking}
              aria-label="Re-check storage capabilities"
              onClick={() => void runProbe()}
              className="size-9 min-h-0 shrink-0 rounded-full p-0 sm:h-9 sm:w-auto sm:px-3.5"
            >
              <Icon name="refresh" size={14} />
              <span className="hidden sm:inline">Re-check</span>
            </Button>
          </Tooltip>
        }
      >
        {inspectorBody}
      </ProjectDetailsShell>
    );
  }

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Local Storage Studio"
        description="Honest browser storage capability audit, immutable database identity, and SQLite v19 migration schema explorer."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={isOpfsCapable ? 'info' : 'warning'} size="compact">
              {isOpfsCapable ? 'OPFS capable · not initialized' : 'Memory fallback only'}
            </Badge>
            <Badge tone="outline" size="compact">
              {scope.isGuest ? 'Guest namespace' : 'Account namespace'}
            </Badge>
          </div>
        }
        actions={
          <Button size="sm" variant="outline" loading={checking} onClick={() => void runProbe()}>
            <Icon name="refresh" size={14} />
            Re-check
          </Button>
        }
      />
      {inspectorBody}
    </PageLayout>
  );
}
