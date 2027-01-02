import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  Accordion,
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  CopyableValue,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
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
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useLocalDatabase } from '../../lib/sqlite/useLocalDatabase';
import { useAuth } from '../auth/providers/AuthProvider';
import { reportRuntimeEvent } from '../notifications/runtime-events';
import { useReplicaPicker } from '../devices/ReplicaPicker';
import type { DeviceRegistryScopeOverride } from '../devices/registry';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import { ProjectDetailsShell } from '../projects/ProjectDetailsShell';
import { avatarConfigToPreferences } from '../workspaces/useWorkspaceAvatarPreferences';
import {
  useProjectQuery,
  useProjectsQuery,
  useWorkspaceQuery,
  useWorkspacesListQuery,
} from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { EncryptionDialog, type EncryptionDialogMode } from './EncryptionDialog';
import { ExpandableTable } from './ExpandableTable';
import {
  computeUtilizationPercent,
  formatReadableBytes,
  parseLocalMigrationsSchema,
  requestPersistentStoragePermission,
} from './schema-parser';

const LAST_STORAGE_PROJECT_KEY = 'synclab.storage.lastProject.v1';

function readLastStorageProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_STORAGE_PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { workspaceSlug?: unknown; projectSlug?: unknown };
    if (
      typeof parsed.workspaceSlug === 'string' &&
      parsed.workspaceSlug &&
      typeof parsed.projectSlug === 'string' &&
      parsed.projectSlug
    ) {
      return { workspaceSlug: parsed.workspaceSlug, projectSlug: parsed.projectSlug };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastStorageProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_STORAGE_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore storage quota errors.
  }
}

function truncateMiddle(value: string, head = 12, tail = 6): string {
  if (value.length <= head + tail + 1) return value;
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

type StorageHealthTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

interface HealthRowItem {
  readonly label: string;
  readonly value: string;
  readonly tone: StorageHealthTone;
  readonly detail?: string;
  readonly action?: {
    readonly label: string;
    readonly onClick: () => void;
  };
}

/**
 * Local Storage — audits real browser storage capabilities, per-database SQLite
 * runtime diagnostics, OPFS SAH pool capacity, origin-wide storage estimates,
 * immutable scope-based database identity, and the v19 migration registry across
 * 4 focused tabs (`Overview`, `Explorer`, `Schema`, `Diagnostics`).
 *
 * Honesty guarantees:
 * - Never shows `Recovering…` during routine initialization.
 * - Never reports `0 applied` migrations or `0` records before the DB is opened.
 * - Separates browser origin storage quota from OPFS SAH pool file-handle capacity.
 * - Uses immutable `workspace.id` and `project.id` for DB scoping.
 */
export default function LocalStorageStudioPage() {
  const { workspaceSlug: routeWsSlug, projectSlug: routeProjectSlug } = useParams<{
    workspaceSlug?: string;
    projectSlug?: string;
  }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { config } = useOutletContext<ShellOutletContext>();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { accessMode, identity, getAccessToken } = useAuth();

  const isAuth = accessMode === 'authenticated';
  const isRouteProjectScoped = Boolean(routeWsSlug && routeProjectSlug);
  const wsParam = isRouteProjectScoped ? routeWsSlug : (searchParams.get('ws') ?? undefined);
  const projectParam = isRouteProjectScoped
    ? routeProjectSlug
    : (searchParams.get('project') ?? undefined);

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectedWsSlug, setSelectedWsSlug] = useState<string | null>(null);

  const routeWorkspaceQuery = useWorkspaceQuery(isRouteProjectScoped ? routeWsSlug : undefined);
  const activeWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (isRouteProjectScoped && routeWorkspaceQuery.data) return routeWorkspaceQuery.data;
    if (wsParam) {
      const m = workspaces.find((ws) => ws.slug === wsParam);
      if (m) return m;
    }
    const last = readLastStorageProject();
    if (last) {
      const m = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [isAuth, isRouteProjectScoped, routeWorkspaceQuery.data, workspaces, wsParam]);

  const routeProjectQuery = useProjectQuery(
    isRouteProjectScoped ? activeWorkspace?.id : undefined,
    isRouteProjectScoped ? routeProjectSlug : undefined,
  );
  const projectsQuery = useProjectsQuery(isAuth ? activeWorkspace?.id : undefined);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const activeProject: ProjectDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (isRouteProjectScoped && routeProjectQuery.data) return routeProjectQuery.data;
    if (projectParam) {
      const m = projects.find((p) => p.slug === projectParam);
      if (m) return m;
    }
    const last = readLastStorageProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const m = projects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return projects.find((p) => p.status === 'active') ?? projects[0] ?? null;
  }, [
    activeWorkspace,
    isAuth,
    isRouteProjectScoped,
    projectParam,
    projects,
    routeProjectQuery.data,
  ]);

  const selectorWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (selectedWsSlug) {
      const m = workspaces.find((ws) => ws.slug === selectedWsSlug);
      if (m) return m;
    }
    return activeWorkspace;
  }, [activeWorkspace, selectedWsSlug, workspaces]);

  const selectorProjectsQuery = useProjectsQuery(isAuth ? selectorWorkspace?.id : undefined);
  const selectorProjects = useMemo(
    () => selectorProjectsQuery.data ?? [],
    [selectorProjectsQuery.data],
  );

  useEffect(() => {
    if (!isAuth || isRouteProjectScoped || !activeWorkspace || !activeProject) return;
    writeLastStorageProject(activeWorkspace.slug, activeProject.slug);
    if (wsParam !== activeWorkspace.slug || projectParam !== activeProject.slug) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('ws', activeWorkspace.slug);
          next.set('project', activeProject.slug);
          return next;
        },
        { replace: true },
      );
    }
  }, [
    activeProject,
    activeWorkspace,
    isAuth,
    isRouteProjectScoped,
    projectParam,
    setSearchParams,
    wsParam,
  ]);

  const isProjectScoped = Boolean(isAuth && activeWorkspace && activeProject);
  const workspace = activeWorkspace ?? undefined;
  const project = activeProject ?? undefined;
  const workspaceSlug = workspace?.slug;
  const projectSlug = project?.slug;

  const replicaOverride: DeviceRegistryScopeOverride | undefined = useMemo(
    () =>
      isProjectScoped && workspaceSlug && projectSlug
        ? { workspaceSlug, projectSlug, cloud: true }
        : undefined,
    [isProjectScoped, projectSlug, workspaceSlug],
  );

  const [activeTab, setActiveTab] = useState('overview');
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
  const [encryptionDialogMode, setEncryptionDialogMode] = useState<EncryptionDialogMode | null>(
    null,
  );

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
  const replica = useReplicaPicker(replicaOverride);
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
  const isDbInitializing = localDb.status === 'initializing';
  const isDbError = localDb.status === 'failed' || localDb.status === 'locked';

  // Emit sanitized operational runtime events into canonical notification pipeline
  // (deduplicated with cooldown; never runs for guest/unauthenticated sandbox).
  const prevDbStatusRef = useRef(localDb.status);
  useEffect(() => {
    const prev = prevDbStatusRef.current;
    prevDbStatusRef.current = localDb.status;
    if (!isAuth || !activeWorkspace?.id || !activeProject?.id) return;

    if (localDb.status === 'failed' && prev !== 'failed') {
      const eventType =
        localDb.errorCode === 'SAH_POOL_EXHAUSTED'
          ? 'storage.pool_exhausted'
          : 'storage.initialization_failed';
      void reportRuntimeEvent(config.VITE_API_BASE_URL, getAccessToken, {
        eventType,
        workspaceId: activeWorkspace.id,
        projectId: activeProject.id,
        component: 'sqlite-worker',
        ...(localDb.errorCode ? { errorCode: localDb.errorCode } : {}),
        deviceName: scope.deviceId,
      });
    } else if (localDb.status === 'ready' && (prev === 'failed' || prev === 'locked')) {
      void reportRuntimeEvent(config.VITE_API_BASE_URL, getAccessToken, {
        eventType: 'storage.recovery_completed',
        workspaceId: activeWorkspace.id,
        projectId: activeProject.id,
        component: 'sqlite-worker',
        deviceName: scope.deviceId,
      });
    }
  }, [
    activeProject?.id,
    activeWorkspace?.id,
    config.VITE_API_BASE_URL,
    getAccessToken,
    isAuth,
    localDb.errorCode,
    localDb.status,
    scope.deviceId,
  ]);

  const appliedMigrationMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of localDb.schema?.migrations ?? []) {
      map.set(m.id, m.appliedAt);
    }
    return map;
  }, [localDb.schema]);

  const loadTableRowsFn = localDb.loadTableRows;
  const encryptionState = localDb.encryption?.state ?? null;
  const selectedExplorerName = selectedExplorerTable?.name ?? null;
  const selectedExplorerIsInternal = selectedExplorerTable?.isInternal ?? false;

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
  }, [
    encryptionState,
    isDbReady,
    loadTableRowsFn,
    selectedExplorerIsInternal,
    selectedExplorerName,
  ]);

  const handleRefreshAll = useCallback(() => {
    void runProbe();
    if (isDbReady) void localDb.refreshDiagnostics();
  }, [isDbReady, localDb, runProbe]);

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

  const hasPoolDiagnostics = isDbReady && localDb.diagnostics?.poolCapacity !== undefined;
  const poolHealthTone: StorageHealthTone = !hasPoolDiagnostics
    ? isOpfsCapable
      ? 'neutral'
      : 'warning'
    : localDb.diagnostics?.poolHealthState === 'ok'
      ? 'success'
      : localDb.diagnostics?.poolHealthState === 'high'
        ? 'warning'
        : 'danger';

  const totalIndexes = useMemo(
    () => parsedTables.reduce((sum, t) => sum + t.indexes.length, 0),
    [parsedTables],
  );
  const totalForeignKeys = useMemo(
    () => parsedTables.reduce((sum, t) => sum + t.foreignKeys.length, 0),
    [parsedTables],
  );

  const installedSchemaVersion = localDb.diagnostics?.schemaVersion ?? localDb.schema?.schemaVersion;
  const appliedCount = localDb.schema?.migrations.length ?? 0;

  const healthRows: readonly HealthRowItem[] = useMemo(
    () => [
      {
        label: 'SQLite worker',
        value: isDbReady
          ? 'Running'
          : isDbInitializing
            ? 'Starting…'
            : localDb.status === 'failed'
              ? 'Error'
              : localDb.status === 'unsupported'
                ? 'Unsupported'
                : 'Inactive',
        tone: isDbReady
          ? 'success'
          : isDbInitializing
            ? 'info'
            : localDb.status === 'failed'
              ? 'danger'
              : localDb.status === 'unsupported'
                ? 'warning'
                : 'neutral',
      },
      {
        label: 'Database connection',
        value: isDbReady
          ? localDb.persistenceMode === 'opfs'
            ? 'Open (OPFS)'
            : 'Open (Memory)'
          : isDbInitializing
            ? 'Opening…'
            : localDb.status === 'locked'
              ? 'Locked'
              : localDb.status === 'failed'
                ? 'Failed'
                : 'Closed',
        tone: isDbReady
          ? localDb.persistenceMode === 'opfs'
            ? 'success'
            : 'warning'
          : isDbInitializing
            ? 'info'
            : isDbError
              ? 'danger'
              : 'neutral',
      },
      {
        label: 'Schema migrations',
        value: isDbReady
          ? installedSchemaVersion === LOCAL_SCHEMA_VERSION
            ? 'Up to date'
            : `v${installedSchemaVersion ?? 0} of v${LOCAL_SCHEMA_VERSION}`
          : isDbInitializing
            ? 'Inspecting…'
            : 'Not opened',
        tone: isDbReady
          ? installedSchemaVersion === LOCAL_SCHEMA_VERSION
            ? 'success'
            : 'warning'
          : isDbInitializing
            ? 'info'
            : 'neutral',
      },
      {
        label: 'Local persistence',
        value: isDbReady
          ? localDb.persistenceMode === 'opfs'
            ? 'OPFS durable'
            : 'In-memory'
          : isOpfsCapable
            ? 'OPFS capable'
            : 'Unavailable',
        tone: isDbReady
          ? localDb.persistenceMode === 'opfs'
            ? 'success'
            : 'warning'
          : isOpfsCapable
            ? 'info'
            : 'warning',
      },
      {
        label: 'Last integrity check',
        value: localDb.lastIntegrityCheck
          ? localDb.lastIntegrityCheck.ok
            ? 'Passed'
            : 'Issues found'
          : 'Not run',
        tone: localDb.lastIntegrityCheck
          ? localDb.lastIntegrityCheck.ok
            ? 'success'
            : 'danger'
          : 'neutral',
        ...(localDb.lastIntegrityCheck
          ? {
              detail: `${localDb.lastIntegrityCheck.foreignKeyIssues} FK issues · ${new Date(localDb.lastIntegrityCheck.checkedAt).toLocaleTimeString()}`,
            }
          : {}),
      },
      {
        label: 'Encryption at rest',
        value: !isDbReady
          ? isDbInitializing
            ? 'Inspecting…'
            : 'Not opened'
          : encryptionState === 'unlocked'
            ? 'Encrypted'
            : encryptionState === 'locked'
              ? 'Locked'
              : encryptionState === 'unavailable'
                ? 'Unavailable'
                : 'Unencrypted',
        tone: !isDbReady
          ? isDbInitializing
            ? 'info'
            : 'neutral'
          : encryptionState === 'unlocked'
            ? 'success'
            : encryptionState === 'locked' || encryptionState === 'disabled'
              ? 'warning'
              : 'neutral',
        detail: !isDbReady
          ? 'AES-256-GCM payload encryption available'
          : encryptionState === 'unlocked'
            ? 'AES-256-GCM payloads · metadata unencrypted'
            : encryptionState === 'locked'
              ? 'AES-256-GCM payloads · key cleared'
              : encryptionState === 'unavailable'
                ? 'Web Crypto API unavailable on this origin'
                : 'AES-256-GCM ready to enable',
        ...(isDbReady && encryptionState === 'disabled'
          ? {
              action: {
                label: 'Enable',
                onClick: () => setEncryptionDialogMode('enable'),
              },
            }
          : isDbReady && encryptionState === 'locked'
            ? {
                action: {
                  label: 'Unlock',
                  onClick: () => setEncryptionDialogMode('unlock'),
                },
              }
            : isDbReady && encryptionState === 'unlocked'
              ? {
                  action: {
                    label: 'Lock',
                    onClick: () => {
                      void localDb.lockEncryption().then(() => {
                        notify({
                          title: 'Database locked',
                          description: 'Encryption key cleared from Worker memory.',
                          variant: 'info',
                        });
                      });
                    },
                  },
                }
              : {}),
      },
    ],
    [
      encryptionState,
      installedSchemaVersion,
      isDbError,
      isDbInitializing,
      isDbReady,
      isOpfsCapable,
      localDb,
      notify,
    ],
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

  const primaryStatusLabel = isDbReady
    ? localDb.persistenceMode === 'opfs'
      ? 'Database ready'
      : 'In-memory active'
    : isDbInitializing
      ? 'Initializing SQLite…'
      : localDb.status === 'locked'
        ? 'Locked by another tab'
        : localDb.status === 'failed'
          ? 'Initialization failed'
          : isOpfsCapable
            ? 'Not initialized'
            : 'OPFS unavailable';

  const primaryStatusTone: StorageHealthTone = isDbReady
    ? localDb.persistenceMode === 'opfs'
      ? 'success'
      : 'warning'
    : isDbInitializing
      ? 'info'
      : isDbError
        ? 'danger'
        : isOpfsCapable
          ? 'neutral'
          : 'warning';

  const headerManageControls = (
    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
      <Tooltip content="Refresh capabilities, diagnostics, and quota">
        <Button
          size="sm"
          variant="outline"
          loading={checking}
          aria-label="Refresh storage diagnostics"
          onClick={handleRefreshAll}
          className="size-9 min-h-0 shrink-0 rounded-full p-0"
        >
          <Icon name="refresh" size={14} />
        </Button>
      </Tooltip>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="secondary"
            aria-label="Manage local storage"
            className="h-9 shrink-0 rounded-full px-3 text-xs whitespace-nowrap"
          >
            <Icon name="settings" size={14} />
            <span className="hidden sm:inline">Manage</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem onSelect={handleRefreshAll}>
            <Icon name="refresh" size={14} />
            Refresh observations
          </DropdownMenuItem>
          {capabilities?.persistentStorage !== true ? (
            <DropdownMenuItem
              disabled={requestingPersist}
              onSelect={() => void handleRequestPersist()}
            >
              <Icon name="shield" size={14} />
              {requestingPersist ? 'Requesting persistence…' : 'Request persistent storage'}
            </DropdownMenuItem>
          ) : null}
          {isDbReady ? (
            <DropdownMenuItem
              disabled={checkingIntegrity}
              onSelect={() => void handleRunIntegrityCheck()}
            >
              <Icon name="check" size={14} />
              {checkingIntegrity ? 'Checking integrity…' : 'Run quick integrity check'}
            </DropdownMenuItem>
          ) : null}
          {isDbReady && encryptionState === 'disabled' ? (
            <DropdownMenuItem onSelect={() => setEncryptionDialogMode('enable')}>
              <Icon name="lock" size={14} />
              Enable payload encryption…
            </DropdownMenuItem>
          ) : null}
          {isDbReady && encryptionState === 'locked' ? (
            <DropdownMenuItem onSelect={() => setEncryptionDialogMode('unlock')}>
              <Icon name="lock" size={14} />
              Unlock database…
            </DropdownMenuItem>
          ) : null}
          {isDbReady && encryptionState === 'unlocked' ? (
            <>
              <DropdownMenuItem
                onSelect={() => {
                  void localDb.lockEncryption().then(() => {
                    notify({
                      title: 'Database locked',
                      description: 'Encryption key cleared from Worker memory.',
                      variant: 'info',
                    });
                  });
                }}
              >
                <Icon name="lock" size={14} />
                Lock database
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setEncryptionDialogMode('rotate')}>
                <Icon name="settings" size={14} />
                Rotate passphrase…
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setEncryptionDialogMode('disable')}>
                <Icon name="warning" size={14} />
                Disable encryption…
              </DropdownMenuItem>
            </>
          ) : null}
          {!isDbReady && isOpfsCapable && !isDbInitializing ? (
            <DropdownMenuItem onSelect={() => void localDb.openDatabase(false)}>
              <Icon name={isDbError ? 'recovery' : 'database'} size={14} />
              {isDbError ? 'Retry initialization' : 'Open database'}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setActiveTab('diagnostics')}>
            <Icon name="analytics" size={14} />
            View diagnostics
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => void navigate('/recovery')}>
            <Icon name="recovery" size={14} />
            Open Recovery Studio
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <EncryptionDialog
        mode={encryptionDialogMode}
        onOpenChange={(open) => {
          if (!open) setEncryptionDialogMode(null);
        }}
        onEnable={async (passphrase) => {
          await localDb.enableEncryption(passphrase);
          notify({
            title: 'Payload encryption enabled',
            description: 'AES-256-GCM encryption applied to record and outbox payloads.',
            variant: 'success',
          });
        }}
        onUnlock={async (passphrase) => {
          await localDb.unlockEncryption(passphrase);
          notify({
            title: 'Database unlocked',
            description: 'Decryption key active in Worker memory.',
            variant: 'success',
          });
        }}
        onRotate={async (currentPassphrase, newPassphrase) => {
          await localDb.rotateEncryptionPassphrase(currentPassphrase, newPassphrase);
          notify({
            title: 'Passphrase updated',
            description: 'Database encryption key re-wrapped with a fresh salt.',
            variant: 'success',
          });
        }}
        onDisable={async (passphrase) => {
          await localDb.disableEncryption(passphrase);
          notify({
            title: 'Payload encryption disabled',
            description: 'Stored payload columns decrypted back to plaintext.',
            variant: 'info',
          });
        }}
      />
    </div>
  );

  const inspectorBody = (
    <div className="min-w-0 w-full space-y-4">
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

      <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0 w-full space-y-4">
        <div className="scrollbar-none overflow-x-auto pb-0.5">
          <TabsList className="inline-flex w-max flex-nowrap">
            <TabsTrigger value="overview" className="whitespace-nowrap">
              Overview
            </TabsTrigger>
            <TabsTrigger value="explorer" className="whitespace-nowrap">
              Explorer
            </TabsTrigger>
            <TabsTrigger value="schema" className="whitespace-nowrap">
              Schema
            </TabsTrigger>
            <TabsTrigger value="diagnostics" className="whitespace-nowrap">
              Diagnostics
            </TabsTrigger>
          </TabsList>
        </div>

        {/* -------------------- OVERVIEW -------------------- */}
        <TabsContent value="overview" className="space-y-4">
          {checking ? (
            <LoadingState label="Checking browser storage runtime…" />
          ) : (
            <>
              {/* Authoritative lifecycle strip (single source of truth, zero duplicate refresh) */}
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Badge
                    tone={primaryStatusTone}
                    size="compact"
                    className="shrink-0 whitespace-nowrap"
                  >
                    {isDbInitializing ? (
                      <Icon name="loading" size={12} className="mr-1 animate-spin" />
                    ) : null}
                    {primaryStatusLabel}
                  </Badge>
                  <Badge tone="neutral" size="compact" className="shrink-0 whitespace-nowrap">
                    {isDbReady
                      ? localDb.persistenceMode === 'opfs'
                        ? 'SQLite · OPFS'
                        : 'SQLite · Memory'
                      : scope.isGuest
                        ? 'Guest namespace'
                        : 'Account namespace'}
                  </Badge>
                  {isDbReady ? (
                    <Badge tone="neutral" size="compact" className="hidden shrink-0 sm:inline-flex">
                      {scope.isGuest ? 'Guest namespace' : 'Account namespace'}
                    </Badge>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {quota ? (
                    <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      Checked <Timestamp value={quota.checkedAt} mode="relative" />
                    </span>
                  ) : null}
                  {!isDbReady && isOpfsCapable && !isDbInitializing ? (
                    <Button
                      size="sm"
                      variant={isDbError ? 'destructive' : 'primary'}
                      className="h-8 rounded-full px-3 text-xs whitespace-nowrap"
                      onClick={() => void localDb.openDatabase(false)}
                    >
                      {isDbError ? 'Retry DB' : 'Open DB'}
                    </Button>
                  ) : null}
                </div>
              </div>

              {/* Actionable failure / lock alert only when intervention is needed */}
              {isDbError ? (
                <Alert
                  tone="warning"
                  title={
                    localDb.status === 'locked'
                      ? 'Database locked by another browser tab'
                      : localDb.errorCode === 'SAH_POOL_EXHAUSTED'
                        ? 'Local database file pool is full'
                        : 'SQLite worker failed to initialize'
                  }
                  description={
                    localDb.errorMessage
                      ? `${localDb.errorCode ? `[${localDb.errorCode}] ` : ''}${localDb.errorMessage}`
                      : 'Existing local data has been preserved. Retry opening once the competing tab or transient error clears.'
                  }
                  action={
                    <Button
                      size="sm"
                      variant="outline"
                      loading={isDbInitializing}
                      loadingText="Recovering…"
                      onClick={() => void localDb.openDatabase(false)}
                    >
                      Retry initialization
                    </Button>
                  }
                />
              ) : null}

              {/* 4 KPI cards prioritizing selected database / replica */}
              <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
                <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-[var(--foreground-muted)]">
                      Database size
                    </span>
                    <Icon name="storage" size={15} className="text-[var(--foreground-subtle)]" />
                  </div>
                  <p className="font-mono text-base font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-lg">
                    {isDbReady && localDb.diagnostics?.databaseSizeBytes !== undefined
                      ? formatReadableBytes(localDb.diagnostics.databaseSizeBytes)
                      : isDbReady
                        ? 'Unavailable'
                        : '—'}
                  </p>
                  <p className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {isDbReady
                      ? localDb.diagnostics?.pageCount && localDb.diagnostics?.pageSize
                        ? `${localDb.diagnostics.pageCount} pages · ${formatReadableBytes(localDb.diagnostics.pageSize)}`
                        : 'Selected replica'
                      : isDbInitializing
                        ? 'Opening…'
                        : 'Not initialized'}
                  </p>
                </Card>

                <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-[var(--foreground-muted)]">
                      Local records
                    </span>
                    <Icon name="database" size={15} className="text-[var(--foreground-subtle)]" />
                  </div>
                  <p className="font-mono text-base font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-lg">
                    {isDbReady ? (localDb.diagnostics?.recordCount ?? 0).toLocaleString() : '—'}
                  </p>
                  <p className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {isDbReady
                      ? 'Selected project'
                      : isDbInitializing
                        ? 'Inspecting…'
                        : 'Not initialized'}
                  </p>
                </Card>

                <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-[var(--foreground-muted)]">
                      Pending operations
                    </span>
                    <Icon name="queue" size={15} className="text-[var(--foreground-subtle)]" />
                  </div>
                  <p className="font-mono text-base font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-lg">
                    {isDbReady
                      ? (localDb.diagnostics?.pendingOperations ?? 0).toLocaleString()
                      : '—'}
                  </p>
                  <p className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {isDbReady
                      ? 'Durable outbox'
                      : isDbInitializing
                        ? 'Inspecting…'
                        : 'Not initialized'}
                  </p>
                </Card>

                <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-[var(--foreground-muted)]">
                      Schema version
                    </span>
                    <Icon name="layers" size={15} className="text-[var(--foreground-subtle)]" />
                  </div>
                  <p className="font-mono text-base font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-lg">
                    v{isDbReady ? (installedSchemaVersion ?? 0) : LOCAL_SCHEMA_VERSION}
                  </p>
                  <p className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {isDbReady
                      ? `${appliedCount} applied · ${localDb.schema?.tables.length ?? parsedTables.length} tables`
                      : isDbInitializing
                        ? 'Inspecting…'
                        : `${parsedTables.length} tables defined`}
                  </p>
                </Card>
              </div>

              {/* Separate Browser Origin Storage vs OPFS File Pool */}
              <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
                <Card className="flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                  <div className="space-y-1">
                    <div className="flex flex-nowrap items-center justify-between gap-2">
                      <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
                        Browser storage
                      </h2>
                      {capabilities?.persistentStorage === true ? (
                        <Tooltip content="Browser granted best-effort persistent storage permission">
                          <Badge tone="success" size="compact" className="shrink-0 whitespace-nowrap">
                            Persistent
                          </Badge>
                        </Tooltip>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          loading={requestingPersist}
                          className="h-7 shrink-0 px-2.5 text-xs whitespace-nowrap"
                          onClick={() => void handleRequestPersist()}
                        >
                          Request persistent
                        </Button>
                      )}
                    </div>
                    <p className="text-xs text-[var(--foreground-muted)]">
                      Origin-wide estimate across all local site data, not this database file alone.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-mono text-xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
                        {formatReadableBytes(quota?.usageBytes ?? null)}
                      </span>
                      <span className="font-mono text-xs text-[var(--foreground-subtle)] tabular-nums">
                        {quota?.quotaBytes != null
                          ? `${formatReadableBytes(quota.quotaBytes)} quota`
                          : 'Quota unavailable'}
                      </span>
                    </div>
                    {utilizationPct !== null ? (
                      <div className="space-y-1.5">
                        <Progress
                          value={utilizationPct}
                          max={100}
                          label="Origin storage utilization"
                        />
                        <div className="flex flex-nowrap items-center justify-between gap-2 font-mono text-[0.6875rem] whitespace-nowrap text-[var(--foreground-muted)] tabular-nums">
                          <span>{utilizationPct}% used</span>
                          <span>
                            {availableBytes !== null
                              ? `${formatReadableBytes(availableBytes)} available`
                              : 'Available unknown'}
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--foreground-subtle)]">
                        Storage usage estimation is unavailable in this browser environment.
                      </p>
                    )}
                  </div>
                </Card>

                <Card className="flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                  <div className="space-y-1">
                    <div className="flex flex-nowrap items-center justify-between gap-2">
                      <h2 className="min-w-0 truncate text-sm font-semibold text-[var(--foreground)]">
                        OPFS file pool
                      </h2>
                      <Badge
                        tone={poolHealthTone}
                        size="compact"
                        className="shrink-0 whitespace-nowrap capitalize"
                      >
                        {hasPoolDiagnostics
                          ? (localDb.diagnostics?.poolHealthState ?? 'ok')
                          : isOpfsCapable
                            ? isDbInitializing
                              ? 'Opening…'
                              : 'Inactive'
                            : 'Unavailable'}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--foreground-muted)]">
                      File-handle allocation slots for OPFS SAH Pool, independent of origin disk
                      quota.
                    </p>
                  </div>

                  {hasPoolDiagnostics ? (
                    <div className="space-y-2">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="font-mono text-xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
                          {localDb.diagnostics?.occupiedFileSlots ?? 0} /{' '}
                          {localDb.diagnostics?.poolCapacity}
                        </span>
                        <span className="font-mono text-xs text-[var(--foreground-subtle)] tabular-nums">
                          {localDb.diagnostics?.availableFileSlots ?? 0} slots free
                        </span>
                      </div>
                      <Progress
                        value={localDb.diagnostics?.poolUtilizationPct ?? 0}
                        max={100}
                        label="OPFS file pool utilization"
                      />
                      <div className="flex flex-nowrap items-center justify-between gap-2 font-mono text-[0.6875rem] whitespace-nowrap text-[var(--foreground-muted)] tabular-nums">
                        <span>{localDb.diagnostics?.poolUtilizationPct ?? 0}% allocated</span>
                        <span>
                          Reserve {localDb.diagnostics?.poolSafetyReserve ?? 8} · Max{' '}
                          {localDb.diagnostics?.poolMaxCapacity ?? 128}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 px-3 py-3">
                      <p className="font-mono text-base font-bold text-[var(--foreground)] tabular-nums">
                        —
                      </p>
                      <p className="mt-1 text-xs text-[var(--foreground-muted)]">
                        {isOpfsCapable
                          ? isDbInitializing
                            ? 'Reading OPFS SAH pool slot telemetry…'
                            : 'Open the local SQLite database to inspect live SAH pool slot capacity.'
                          : 'OPFS synchronous access handles are unavailable in this browser.'}
                      </p>
                    </div>
                  )}
                </Card>
              </div>

              {/* Database health summary */}
              <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                <div className="flex flex-nowrap items-center justify-between gap-2">
                  <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                    Database health
                  </h2>
                  {isDbReady ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={checkingIntegrity}
                      loadingText="Checking…"
                      className="h-7 shrink-0 rounded-full px-2.5 text-xs whitespace-nowrap"
                      onClick={() => void handleRunIntegrityCheck()}
                    >
                      Quick check
                    </Button>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-x-6 divide-y divide-[var(--border)]/60 sm:grid-cols-2 sm:divide-y-0">
                  {healthRows.map((row) => (
                    <div
                      key={row.label}
                      className="flex min-h-[3.25rem] items-center justify-between gap-3 py-2 sm:border-b sm:border-[var(--border)]/60"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs text-[var(--foreground-secondary)]">
                          {row.label}
                        </p>
                        {row.detail ? (
                          <p className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
                            {row.detail}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {row.action ? (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 rounded-full px-2 text-[0.6875rem] whitespace-nowrap"
                            onClick={row.action.onClick}
                          >
                            {row.action.label}
                          </Button>
                        ) : null}
                        <Badge
                          tone={row.tone}
                          size="compact"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {row.value}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              {/* Compact collapsible Database identity */}
              <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                <div className="flex flex-nowrap items-center justify-between gap-2">
                  <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                    Database identity
                  </h2>
                  <Badge tone="neutral" size="compact" className="shrink-0 whitespace-nowrap">
                    {scope.isGuest ? 'Guest scope' : 'Account scope'}
                  </Badge>
                </div>

                {workspace || project ? (
                  <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/50 p-3 sm:grid-cols-2">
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

                <Accordion title="Technical database identifiers" variant="settings">
                  <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="min-w-0 space-y-1 sm:col-span-2">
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
                      <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                        Scope keying
                      </p>
                      <p className="truncate text-xs font-medium text-[var(--foreground-secondary)]">
                        {isProjectScoped && workspace?.id && project?.id
                          ? 'Immutable UUIDs'
                          : 'Sandbox'}
                      </p>
                    </div>
                    <div className="min-w-0 space-y-1 sm:col-span-2">
                      <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                        Workspace ID
                      </p>
                      <CopyableValue
                        value={scope.workspaceId}
                        displayValue={truncateMiddle(scope.workspaceId, 12, 8)}
                        label="Copy workspace ID"
                      />
                    </div>
                    <div className="min-w-0 space-y-1 sm:col-span-2">
                      <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Project ID</p>
                      <CopyableValue
                        value={scope.projectId}
                        displayValue={truncateMiddle(scope.projectId, 12, 8)}
                        label="Copy project ID"
                      />
                    </div>
                  </div>
                </Accordion>
              </Card>
            </>
          )}
        </TabsContent>

        {/* -------------------- EXPLORER -------------------- */}
        <TabsContent value="explorer" className="space-y-4">
          {isDbReady ? null : (
            <Alert
              tone="info"
              title="Read-only schema explorer (runtime not initialized)"
              description={`Showing ${parsedTables.length} tables parsed directly from the v${LOCAL_SCHEMA_VERSION} SQLite migration registry. Live row browsing activates once the browser SQLite WASM Worker opens.`}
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
                  label: `${t.name} (${
                    isDbReady && !t.isInternal && localDb.tableCounts?.[t.name] !== undefined
                      ? `${localDb.tableCounts[t.name]} rows`
                      : `${t.columns.length} cols`
                  })`,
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
                      description="Excluded from unrestricted record browsing to avoid exposing concurrency lease, fencing, or key-wrapping internals."
                    />
                  ) : isDbReady ? (
                    <>
                      {encryptionState === 'locked' &&
                      (selectedExplorerTable.name === 'local_records' ||
                        selectedExplorerTable.name === 'local_record_versions' ||
                        selectedExplorerTable.name === 'local_outbox') ? (
                        <Alert
                          tone="warning"
                          title="Encrypted payloads are locked"
                          description="Enter your passphrase to decrypt payload columns inside the background SQLite Worker."
                          action={
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setEncryptionDialogMode('unlock')}
                            >
                              Unlock
                            </Button>
                          }
                        />
                      ) : null}
                      {loadingRows ? (
                      <LoadingState label="Querying local table rows…" />
                    ) : liveRowsPage && liveRowsPage.rows.length > 0 ? (
                      <>
                        {/* Mobile record cards */}
                        <div className="space-y-2.5 sm:hidden">
                          <p className="text-xs font-semibold text-[var(--foreground)]">
                            Live rows ({liveRowsPage.rows.length} of {liveRowsPage.totalCount})
                          </p>
                          {liveRowsPage.rows.map((row, idx) => {
                            const primaryCol = liveRowsPage.columns[0];
                            const primaryVal = primaryCol ? row[primaryCol] : null;
                            const secondaryCols = liveRowsPage.columns.slice(1, 5);
                            return (
                              <div
                                key={idx}
                                className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 p-3"
                              >
                                {primaryCol ? (
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[0.6875rem] font-mono text-[var(--foreground-subtle)]">
                                      {primaryCol}
                                    </span>
                                    <span
                                      className="max-w-[14rem] truncate font-mono text-xs font-semibold text-[var(--foreground)]"
                                      title={primaryVal === null ? 'NULL' : String(primaryVal)}
                                    >
                                      {primaryVal === null ? 'NULL' : String(primaryVal)}
                                    </span>
                                  </div>
                                ) : null}
                                {secondaryCols.length > 0 ? (
                                  <dl className="grid grid-cols-1 gap-1.5 border-t border-[var(--border)]/60 pt-2">
                                    {secondaryCols.map((col) => {
                                      const cell = row[col];
                                      return (
                                        <div
                                          key={col}
                                          className="flex items-baseline justify-between gap-2 text-xs"
                                        >
                                          <dt className="shrink-0 font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                                            {col}
                                          </dt>
                                          <dd
                                            className="min-w-0 truncate font-mono text-[var(--foreground-secondary)]"
                                            title={cell === null ? 'NULL' : String(cell)}
                                          >
                                            {cell === null ? (
                                              <span className="italic text-[var(--foreground-subtle)]">
                                                NULL
                                              </span>
                                            ) : (
                                              String(cell)
                                            )}
                                          </dd>
                                        </div>
                                      );
                                    })}
                                  </dl>
                                ) : null}
                              </div>
                            );
                          })}
                        </div>

                        {/* Desktop table */}
                        <div className="hidden sm:block">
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
                        </div>
                      </>
                    ) : (
                      <EmptyState
                        icon="database"
                        title="No rows stored yet"
                        description="This table is initialized in your browser SQLite database and currently contains 0 rows."
                      />
                    )}
                    </>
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

        {/* -------------------- SCHEMA (includes Migration History) -------------------- */}
        <TabsContent value="schema" className="space-y-4">
          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  {isDbReady
                    ? `Installed SQLite schema (v${installedSchemaVersion ?? LOCAL_SCHEMA_VERSION})`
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
              <div className="border-t border-[var(--border)]/60 pt-2">
                <Accordion
                  title={`${selectedSchemaTable.name} DDL (v${selectedSchemaTable.introducedInVersion})`}
                  variant="settings"
                >
                <div className="space-y-3 pt-1">
                  <CodeBlock
                    title={`${selectedSchemaTable.name} (DDL from v${selectedSchemaTable.introducedInVersion})`}
                    language="sql"
                    code={selectedSchemaTable.sql}
                    showLineNumbers
                    allowCopy
                    allowExpand
                  />
                  {selectedSchemaTable.foreignKeys.length > 0 ? (
                    <div className="space-y-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 p-3">
                      <h3 className="text-xs font-semibold text-[var(--foreground)]">
                        Foreign keys
                      </h3>
                      <ul className="space-y-1 font-mono text-xs text-[var(--foreground-secondary)]">
                        {selectedSchemaTable.foreignKeys.map((fk) => (
                          <li key={fk}>{fk}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
                </Accordion>
              </div>
            ) : null}
          </Card>

          {/* Migration history folded inside Schema (single card, no double border or duplicate heading) */}
          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            {/* Mobile migration cards */}
            <div className="space-y-2.5 sm:hidden">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Migration history ({LOCAL_MIGRATIONS.length})
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Target v{LOCAL_SCHEMA_VERSION} · Installed in browser:{' '}
                  {isDbReady
                    ? `v${installedSchemaVersion ?? 0} (${appliedCount} applied)`
                    : isDbInitializing
                      ? 'Inspecting…'
                      : 'Not initialized.'}
                </p>
              </div>
              {LOCAL_MIGRATIONS.map((mig) => {
                const isExpanded = expandedMigrationId === mig.id;
                const appliedAt = appliedMigrationMap.get(mig.id);
                return (
                  <div
                    key={mig.id}
                    className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                          v{mig.version} · {mig.id}
                        </p>
                        <p className="text-xs text-[var(--foreground-muted)]">{mig.name}</p>
                      </div>
                      {appliedAt ? (
                        <Badge tone="success" size="compact" className="shrink-0">
                          Applied
                        </Badge>
                      ) : (
                        <Badge tone="neutral" size="compact" className="shrink-0">
                          {isDbInitializing ? 'Inspecting…' : 'Defined only'}
                        </Badge>
                      )}
                    </div>
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 rounded-full px-2.5 text-xs"
                        onClick={() => setExpandedMigrationId(isExpanded ? null : mig.id)}
                      >
                        {isExpanded ? 'Hide SQL' : 'View SQL'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop migration table (single heading inside ExpandableTable) */}
            <div className="hidden sm:block">
              <ExpandableTable
                title={`Migration history (${LOCAL_MIGRATIONS.length})`}
                description={`Target v${LOCAL_SCHEMA_VERSION} · Installed in browser: ${
                  isDbReady
                    ? `v${installedSchemaVersion ?? 0} (${appliedCount} applied)`
                    : isDbInitializing
                      ? 'Inspecting…'
                      : 'Not initialized'
                }`}
                headerActions={
                  <span className="mr-1 text-xs text-[var(--foreground-muted)]">
                    Target v{LOCAL_SCHEMA_VERSION} ·{' '}
                    {isDbReady
                      ? `v${installedSchemaVersion ?? 0} (${appliedCount} applied)`
                      : isDbInitializing
                        ? 'Inspecting…'
                        : 'Not initialized'}
                  </span>
                }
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
                          <TableCell className="font-mono text-xs whitespace-nowrap text-[var(--foreground)]">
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
                                {isDbInitializing ? 'Inspecting…' : 'Defined only'}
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
            </div>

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
          </Card>

          <Alert
            tone="warning"
            title="Migration safety policy"
            description="Every migration executes inside an explicit transaction and rolls back on failure. SyncLab never automatically resets or deletes user records if a migration fails or encounters a newer unknown schema."
          />
        </TabsContent>

        {/* -------------------- DIAGNOSTICS -------------------- */}
        <TabsContent value="diagnostics" className="space-y-4">
          {checking ? (
            <LoadingState label="Probing runtime capabilities…" />
          ) : (
            <div className="space-y-4">
              {hasPoolDiagnostics ? (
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
                      tone={poolHealthTone}
                      size="compact"
                      className="shrink-0 capitalize"
                    >
                      {localDb.diagnostics?.poolHealthState ?? 'ok'}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3">
                      <p className="text-[11px] text-[var(--foreground-muted)]">
                        Occupied / Capacity
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                        {localDb.diagnostics?.occupiedFileSlots ?? 0} /{' '}
                        {localDb.diagnostics?.poolCapacity}
                      </p>
                    </div>
                    <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3">
                      <p className="text-[11px] text-[var(--foreground-muted)]">Available slots</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                        {localDb.diagnostics?.availableFileSlots ?? 0}
                      </p>
                    </div>
                    <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3">
                      <p className="text-[11px] text-[var(--foreground-muted)]">Utilization</p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                        {localDb.diagnostics?.poolUtilizationPct ?? 0}%
                      </p>
                    </div>
                    <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3">
                      <p className="text-[11px] text-[var(--foreground-muted)]">
                        Reserve / Max / Recoveries
                      </p>
                      <p className="mt-0.5 font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
                        {localDb.diagnostics?.poolSafetyReserve ?? 8} /{' '}
                        {localDb.diagnostics?.poolMaxCapacity ?? 128} /{' '}
                        {localDb.diagnostics?.poolRecoveryAttempts ?? 0}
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
                      loadingText="Checking…"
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
                        <TableCell className="font-medium whitespace-nowrap text-[var(--foreground)]">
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
      <EncryptionDialog
        mode={encryptionDialogMode}
        onOpenChange={(open) => {
          if (!open) setEncryptionDialogMode(null);
        }}
        onEnable={async (passphrase) => {
          await localDb.enableEncryption(passphrase);
          notify({
            title: 'Payload encryption enabled',
            description: 'AES-256-GCM encryption applied to record and outbox payloads.',
            variant: 'success',
          });
        }}
        onUnlock={async (passphrase) => {
          await localDb.unlockEncryption(passphrase);
          notify({
            title: 'Database unlocked',
            description: 'Decryption key active in Worker memory.',
            variant: 'success',
          });
        }}
        onRotate={async (currentPassphrase, newPassphrase) => {
          await localDb.rotateEncryptionPassphrase(currentPassphrase, newPassphrase);
          notify({
            title: 'Passphrase updated',
            description: 'Database encryption key re-wrapped with a fresh salt.',
            variant: 'success',
          });
        }}
        onDisable={async (passphrase) => {
          await localDb.disableEncryption(passphrase);
          notify({
            title: 'Payload encryption disabled',
            description: 'Stored payload columns decrypted back to plaintext.',
            variant: 'info',
          });
        }}
      />
    </div>
  );

  if (isRouteProjectScoped && workspace && project) {
    return (
      <ProjectDetailsShell
        workspace={workspace}
        project={project}
        active="storage"
        actions={headerManageControls}
      >
        {inspectorBody}
      </ProjectDetailsShell>
    );
  }

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Local Storage"
        actionsClassName="w-full sm:w-auto"
        actions={
          <div className="flex w-full items-center gap-2 sm:w-auto">
            {isAuth ? (
              <ProjectScopeSelector
                workspaces={workspaces}
                selectedWorkspace={selectorWorkspace}
                projects={selectorProjects}
                selectedProject={
                  selectorWorkspace?.id === activeWorkspace?.id ? activeProject : null
                }
                loading={workspacesQuery.isLoading || selectorProjectsQuery.isLoading}
                onSelectWorkspace={(ws) => setSelectedWsSlug(ws.slug)}
                onSelectProject={(ws, proj) => {
                  writeLastStorageProject(ws.slug, proj.slug);
                  setSelectedWsSlug(ws.slug);
                  setSearchParams(
                    (prev) => {
                      const next = new URLSearchParams(prev);
                      next.set('ws', ws.slug);
                      next.set('project', proj.slug);
                      next.delete('replica');
                      return next;
                    },
                    { replace: true },
                  );
                }}
                className="min-w-0 flex-1 sm:w-auto sm:min-w-[15rem] sm:max-w-[22rem]"
              />
            ) : null}
            {headerManageControls}
          </div>
        }
      />
      {inspectorBody}
    </PageLayout>
  );
}
