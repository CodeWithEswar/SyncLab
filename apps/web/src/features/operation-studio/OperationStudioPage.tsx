import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  planDeadLetterRecovery,
  projectOperationTrace,
  redactDiagnosticHeaders,
  redactDiagnosticPayload,
} from '@synclab/core';
import {
  Badge,
  Button,
  Card,
  DataTable,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  Select,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  cn,
  type DataColumn,
} from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useProjectRealtimeScope } from '../../lib/realtime/useRealtimeSync';
import { useAuth } from '../auth/providers/AuthProvider';
import {
  useProjectQuery,
  useProjectsQuery,
  useWorkspaceQuery,
  useWorkspacesListQuery,
} from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { LifecycleSimulatorSheet } from './LifecycleSimulatorSheet';
import { OperationCard, OperationCardSkeleton } from './OperationCard';
import { OperationDetailSheet } from './OperationDetailSheet';
import { OperationsFilterDrawer } from './OperationsFilterDrawer';
import { ProjectScopeSelector } from './ProjectScopeSelector';
import {
  DEFAULT_OPERATION_FILTERS,
  deriveServerOpStatus,
  fetchProjectCollectionOptions,
  fetchProjectDeviceOptions,
  fetchProjectOperationDetail,
  fetchProjectOperations,
  formatOperationStatusLabel,
  formatOperationTypeLabel,
  formatRelativeTime,
  formatShortId,
  normalizeOperationTab,
  operationStatusTone,
  type OperationFilterState,
  type OperationInspectorTab,
  type OperationSortOrder,
  type ProjectOperationSummary,
  type ServerOperationStatus,
} from './operations-api';

const LAST_PROJECT_STORAGE_KEY = 'synclab.operations.lastProject.v1';

interface SavedProjectRef {
  readonly workspaceSlug: string;
  readonly projectSlug: string;
}

function readLastProjectRef(): SavedProjectRef | null {
  try {
    const raw = window.localStorage.getItem(LAST_PROJECT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedProjectRef>;
    if (
      typeof parsed.workspaceSlug === 'string' &&
      parsed.workspaceSlug.length > 0 &&
      typeof parsed.projectSlug === 'string' &&
      parsed.projectSlug.length > 0
    ) {
      return { workspaceSlug: parsed.workspaceSlug, projectSlug: parsed.projectSlug };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastProjectRef(ref: SavedProjectRef): void {
  try {
    window.localStorage.setItem(LAST_PROJECT_STORAGE_KEY, JSON.stringify(ref));
  } catch {
    // Ignore storage quota errors.
  }
}

const MOBILE_PAGE_SIZE = 10;

const STATUS_FILTER_CHIPS: readonly {
  readonly value: 'all' | ServerOperationStatus;
  readonly label: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'applied', label: 'Acknowledged' },
  { value: 'conflicted', label: 'Conflicted' },
  { value: 'rejected', label: 'Rejected' },
];

const VALID_SERVER_STATUSES = new Set<string>(['pending', 'applied', 'conflicted', 'rejected']);
const VALID_OP_TYPES = new Set<string>(['create', 'update', 'delete']);

function parseStatusParam(raw: string | null): 'all' | ServerOperationStatus {
  return raw && VALID_SERVER_STATUSES.has(raw) ? (raw as ServerOperationStatus) : 'all';
}

function parseTypeParam(raw: string | null): 'all' | 'create' | 'update' | 'delete' {
  return raw && VALID_OP_TYPES.has(raw) ? (raw as 'create' | 'update' | 'delete') : 'all';
}

function parseSortParam(raw: string | null): OperationSortOrder {
  return raw === 'oldest' ? 'oldest' : 'latest';
}

function downloadSanitizedJson(payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `synclab-operations-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function OperationStudioPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { config } = useOutletContext<ShellOutletContext>();
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug?: string;
    projectSlug?: string;
  }>();
  const { accessMode, identity, getAccessToken } = useAuth();
  const userId = accessMode === 'authenticated' ? identity?.userId : undefined;
  const isInsideProjectShell = Boolean(workspaceSlug && projectSlug);

  // Discover real accessible workspaces & projects.
  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectedWsSlugOverride, setSelectedWsSlugOverride] = useState<string | null>(null);

  const routeWorkspaceQuery = useWorkspaceQuery(workspaceSlug);
  const activeWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (workspaceSlug && routeWorkspaceQuery.data) return routeWorkspaceQuery.data;
    if (selectedWsSlugOverride) {
      const match = workspaces.find((ws) => ws.slug === selectedWsSlugOverride);
      if (match) return match;
    }
    const last = readLastProjectRef();
    if (last) {
      const match = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (match) return match;
    }
    return workspaces[0] ?? null;
  }, [routeWorkspaceQuery.data, selectedWsSlugOverride, workspaceSlug, workspaces]);

  const projectsQuery = useProjectsQuery(activeWorkspace?.id);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const routeProjectQuery = useProjectQuery(activeWorkspace?.id, projectSlug);

  const activeProject: ProjectDto | null = useMemo(() => {
    if (projectSlug && routeProjectQuery.data) return routeProjectQuery.data;
    if (isInsideProjectShell) return null;
    const last = readLastProjectRef();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const match = projects.find((p) => p.slug === last.projectSlug);
      if (match) return match;
    }
    return projects.find((p) => p.status === 'active') ?? projects[0] ?? null;
  }, [activeWorkspace, isInsideProjectShell, projectSlug, projects, routeProjectQuery.data]);

  const workspaceId = activeWorkspace?.id;
  const projectId = activeProject?.id;

  // Persist valid accessible selection so standalone `/operations` restores safely.
  useEffect(() => {
    if (activeWorkspace && activeProject) {
      writeLastProjectRef({
        workspaceSlug: activeWorkspace.slug,
        projectSlug: activeProject.slug,
      });
    }
  }, [activeProject, activeWorkspace]);

  // Ref-counted centralized project realtime subscription (zero duplicate sockets).
  useProjectRealtimeScope(config, workspaceId, projectId);

  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<'operations' | 'dlq' | 'traces'>('operations');
  const [searchText, setSearchText] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [mobileVisibleCount, setMobileVisibleCount] = useState(MOBILE_PAGE_SIZE);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [traceQuery, setTraceQuery] = useState('');

  // Canonical filter state backed by URL params so resizing or inspecting never resets filters.
  const statusFilter = parseStatusParam(searchParams.get('status'));
  const typeFilter = parseTypeParam(searchParams.get('type'));
  const deviceFilter = searchParams.get('device') ?? 'all';
  const collectionFilter = searchParams.get('collection') ?? 'all';
  const sortOrder = parseSortParam(searchParams.get('sort'));

  const filters: OperationFilterState = useMemo(
    () => ({
      status: statusFilter,
      type: typeFilter,
      deviceId: deviceFilter,
      collectionId: collectionFilter,
      sort: sortOrder,
    }),
    [collectionFilter, deviceFilter, sortOrder, statusFilter, typeFilter],
  );

  const commitFilters = useCallback(
    (next: Partial<OperationFilterState>) => {
      setMobileVisibleCount(MOBILE_PAGE_SIZE);
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next.status !== undefined) {
            if (next.status === 'all') params.delete('status');
            else params.set('status', next.status);
          }
          if (next.type !== undefined) {
            if (next.type === 'all') params.delete('type');
            else params.set('type', next.type);
          }
          if (next.deviceId !== undefined) {
            if (next.deviceId === 'all') params.delete('device');
            else params.set('device', next.deviceId);
          }
          if (next.collectionId !== undefined) {
            if (next.collectionId === 'all') params.delete('collection');
            else params.set('collection', next.collectionId);
          }
          if (next.sort !== undefined) {
            if (next.sort === 'latest') params.delete('sort');
            else params.set('sort', next.sort);
          }
          return params;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const resetFilters = useCallback(() => {
    commitFilters(DEFAULT_OPERATION_FILTERS);
  }, [commitFilters]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchText.trim()), 200);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  // Safe project switching: clear incompatible device/collection/operation params immediately.
  const scopeKey = `${workspaceId ?? ''}:${projectId ?? ''}`;
  const [lastScopeKey, setLastScopeKey] = useState(scopeKey);
  if (lastScopeKey !== scopeKey) {
    setLastScopeKey(scopeKey);
    setMobileVisibleCount(MOBILE_PAGE_SIZE);
  }

  const handleSelectWorkspace = useCallback(
    (ws: WorkspaceSummaryDto) => {
      setSelectedWsSlugOverride(ws.slug);
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('device');
          next.delete('collection');
          next.delete('op');
          next.delete('opTab');
          next.delete('expanded');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleSelectProject = useCallback(
    (ws: WorkspaceSummaryDto, proj: ProjectDto) => {
      writeLastProjectRef({ workspaceSlug: ws.slug, projectSlug: proj.slug });
      setSelectedWsSlugOverride(ws.slug);
      void navigate(
        `/w/${encodeURIComponent(ws.slug)}/p/${encodeURIComponent(proj.slug)}/operations`,
      );
    },
    [navigate],
  );

  // Project-scoped TanStack Queries (parallel, abortable, realtime-invalidated via `queryKeys.sync.operations`).
  const opsQuery = useQuery({
    queryKey: queryKeys.sync.operationList(userId, workspaceId, projectId, {
      status: statusFilter,
      search: debouncedSearch,
      limit: 100,
    }),
    enabled: Boolean(userId && workspaceId && projectId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !workspaceId || !projectId) {
        throw new Error('Authentication required.');
      }
      return fetchProjectOperations(config.VITE_API_BASE_URL, token, workspaceId, projectId, {
        ...(statusFilter !== 'all' ? { status: statusFilter } : {}),
        ...(debouncedSearch.length > 0 ? { search: debouncedSearch } : {}),
        limit: 100,
        signal,
      });
    },
  });

  const devicesQuery = useQuery({
    queryKey: [...queryKeys.devices.registry(userId, workspaceId, projectId), 'options'] as const,
    enabled: Boolean(userId && workspaceId && projectId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !workspaceId || !projectId) return [];
      return fetchProjectDeviceOptions(config.VITE_API_BASE_URL, token, workspaceId, projectId, signal);
    },
  });

  const collectionsQuery = useQuery({
    queryKey: [...queryKeys.collections.list(userId, workspaceId, projectId), 'options'] as const,
    enabled: Boolean(userId && workspaceId && projectId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !workspaceId || !projectId) return [];
      return fetchProjectCollectionOptions(
        config.VITE_API_BASE_URL,
        token,
        workspaceId,
        projectId,
        signal,
      );
    },
  });

  const urlOpId = searchParams.get('op');
  const selectedInitialTab = normalizeOperationTab(searchParams.get('opTab') ?? undefined);
  const inspectorExpanded = searchParams.get('expanded') === '1';

  const detailQuery = useQuery({
    queryKey: queryKeys.sync.operationDetail(userId, workspaceId, projectId, urlOpId ?? undefined),
    enabled: Boolean(userId && workspaceId && projectId && urlOpId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !workspaceId || !projectId || !urlOpId) {
        throw new Error('Authentication required.');
      }
      return fetchProjectOperationDetail(
        config.VITE_API_BASE_URL,
        token,
        workspaceId,
        projectId,
        urlOpId,
        signal,
      );
    },
  });

  const deviceOptions = useMemo(() => devicesQuery.data ?? [], [devicesQuery.data]);
  const collectionOptions = useMemo(() => collectionsQuery.data ?? [], [collectionsQuery.data]);
  const deviceNameById = useMemo(
    () => new Map(deviceOptions.map((d) => [d.id, d.name])),
    [deviceOptions],
  );

  const operations = useMemo(() => opsQuery.data?.operations ?? [], [opsQuery.data?.operations]);
  const counts = opsQuery.data?.counts ?? null;
  const storageStatus: 'live' | 'not_enabled_live' | 'unscoped' =
    !workspaceId || !projectId
      ? 'unscoped'
      : (opsQuery.data?.storageStatus ?? 'unscoped');

  const hasLiveCounts = storageStatus === 'live' && counts !== null;
  const isResolvingScope =
    accessMode === 'authenticated' &&
    (workspacesQuery.isLoading ||
      projectsQuery.isLoading ||
      (isInsideProjectShell && (routeWorkspaceQuery.isLoading || routeProjectQuery.isLoading)));

  const refreshAll = useCallback(async () => {
    if (!workspaceId || !projectId) return;
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.sync.operations(userId, workspaceId, projectId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.devices.registry(userId, workspaceId, projectId),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.collections.list(userId, workspaceId, projectId),
      }),
    ]);
  }, [projectId, queryClient, userId, workspaceId]);

  const filteredOperations = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    const list = operations.filter((op) => {
      if (typeFilter !== 'all' && op.operationType !== typeFilter) return false;
      if (deviceFilter !== 'all' && op.deviceId !== deviceFilter) return false;
      if (collectionFilter !== 'all' && op.collectionId !== collectionFilter) return false;
      if (q.length > 0) {
        const deviceLabel = op.deviceId ? (deviceNameById.get(op.deviceId) ?? '') : '';
        const hay = `${op.operationId} ${op.recordId} ${op.collectionName ?? ''} ${deviceLabel} ${op.deviceId ?? ''} ${op.errorCode ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (sortOrder === 'oldest') {
      return [...list].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
    }
    return list;
  }, [collectionFilter, deviceFilter, deviceNameById, operations, searchText, sortOrder, typeFilter]);

  const mobileOperations = useMemo(
    () => filteredOperations.slice(0, mobileVisibleCount),
    [filteredOperations, mobileVisibleCount],
  );
  const hasMoreMobile = filteredOperations.length > mobileVisibleCount;
  const advancedFilterCount =
    (typeFilter !== 'all' ? 1 : 0) +
    (deviceFilter !== 'all' ? 1 : 0) +
    (collectionFilter !== 'all' ? 1 : 0) +
    (sortOrder !== 'latest' ? 1 : 0);

  const deadLetterRows = useMemo(
    () =>
      filteredOperations.filter((op) => op.status === 'rejected' || op.status === 'conflicted'),
    [filteredOperations],
  );

  const traceMatches = useMemo(() => {
    const q = traceQuery.trim().toLowerCase();
    return operations
      .filter(
        (op) =>
          !q ||
          op.operationId.toLowerCase().includes(q) ||
          op.recordId.toLowerCase().includes(q),
      )
      .slice(0, 20)
      .map((op) => {
        const events = [
          {
            eventId: `srv-recv-${op.operationId}`,
            operationId: op.operationId,
            attemptId: null,
            batchId: null,
            correlationId: null,
            category: 'transport' as const,
            source: 'server' as const,
            message: `Received ${op.operationType} on server`,
            durability: 'durable' as const,
            observedAt: op.receivedAt,
            durationMs: null,
          },
          ...(op.processedAt
            ? [
                {
                  eventId: `srv-proc-${op.operationId}`,
                  operationId: op.operationId,
                  attemptId: null,
                  batchId: null,
                  correlationId: null,
                  category: (op.status === 'conflicted' ? 'conflict' : 'reconciliation') as
                    | 'conflict'
                    | 'reconciliation',
                  source: 'server' as const,
                  message: `Finalized as ${op.status}`,
                  durability: 'durable' as const,
                  observedAt: op.processedAt,
                  durationMs: null,
                },
              ]
            : []),
        ];
        return { op, projection: projectOperationTrace(op.operationId, events) };
      });
  }, [operations, traceQuery]);

  const handleExport = () => {
    downloadSanitizedJson({
      exportedAt: new Date().toISOString(),
      workspaceId: workspaceId ?? null,
      projectId: projectId ?? null,
      projectName: activeProject?.name ?? null,
      storageStatus,
      counts,
      sampleHeadersPolicy: redactDiagnosticHeaders({
        'content-type': 'application/json',
        'x-sync-protocol': 'sync/v1',
      }),
      operations: filteredOperations.map((op) =>
        redactDiagnosticPayload({
          operationId: op.operationId,
          operationType: op.operationType,
          collectionName: op.collectionName,
          deviceName: op.deviceId ? (deviceNameById.get(op.deviceId) ?? null) : null,
          status: op.status,
          baseRevision: op.baseRevision,
          resultRevision: op.resultRevision,
          receivedAt: op.receivedAt,
          processedAt: op.processedAt,
          errorCode: op.errorCode,
        }),
      ),
    });
  };

  const activeFilterCount =
    (statusFilter !== 'all' ? 1 : 0) +
    (typeFilter !== 'all' ? 1 : 0) +
    (deviceFilter !== 'all' ? 1 : 0) +
    (collectionFilter !== 'all' ? 1 : 0);

  // Single source of truth: derive open operation directly from URL search params
  // so closing never triggers a state/URL feedback loop or double-blink.
  const selectedOp = useMemo(
    () => (urlOpId ? (operations.find((op) => op.operationId === urlOpId) ?? null) : null),
    [operations, urlOpId],
  );

  const openDetail = useCallback(
    (op: ProjectOperationSummary, tab: OperationInspectorTab = 'overview') => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('op', op.operationId);
          if (tab !== 'overview') next.set('opTab', tab);
          else next.delete('opTab');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleInspectorTabChange = useCallback(
    (tab: OperationInspectorTab) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (tab !== 'overview') next.set('opTab', tab);
          else next.delete('opTab');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleInspectorExpandedChange = useCallback(
    (nextExpanded: boolean) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextExpanded) next.set('expanded', '1');
          else next.delete('expanded');
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const handleInspectorOpenChange = useCallback(
    (open: boolean) => {
      if (!open) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.delete('op');
            next.delete('opTab');
            next.delete('expanded');
            return next;
          },
          { replace: true },
        );
      }
    },
    [setSearchParams],
  );

  const columns: readonly DataColumn<ProjectOperationSummary>[] = useMemo(
    () => [
      {
        label: 'Operation',
        value: (op) => op.operationId,
        render: (op) => (
          <button
            type="button"
            onClick={() => openDetail(op)}
            className="min-w-0 text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
          >
            <div className="text-xs font-medium text-[var(--foreground)]">
              {formatOperationTypeLabel(op.operationType)}
            </div>
            <div className="whitespace-nowrap font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
              {formatShortId(op.operationId)}
              {op.collectionName ? ` · ${op.collectionName}` : ''}
            </div>
          </button>
        ),
      },
      {
        label: 'Device',
        value: (op) => (op.deviceId ? (deviceNameById.get(op.deviceId) ?? op.deviceId) : '—'),
        render: (op) => (
          <span className="truncate text-xs text-[var(--foreground-secondary)]">
            {op.deviceId ? (deviceNameById.get(op.deviceId) ?? formatShortId(op.deviceId)) : '—'}
          </span>
        ),
      },
      {
        label: 'Status',
        value: (op) => op.status,
        render: (op) => {
          const derived = deriveServerOpStatus(op);
          return (
            <Badge size="compact" tone={operationStatusTone(derived)}>
              {formatOperationStatusLabel(derived)}
            </Badge>
          );
        },
      },
      {
        label: 'Revision',
        value: (op) => op.resultRevision ?? op.baseRevision ?? -1,
        render: (op) => (
          <span className="whitespace-nowrap font-mono text-xs text-[var(--foreground-secondary)] tabular-nums">
            {op.baseRevision ?? '—'} → {op.resultRevision ?? '—'}
          </span>
        ),
      },
      {
        label: 'Received',
        value: (op) => op.receivedAt,
        render: (op) => (
          <span className="whitespace-nowrap font-mono text-xs text-[var(--foreground-muted)]">
            {formatRelativeTime(op.receivedAt)}
          </span>
        ),
      },
    ],
    [deviceNameById, openDetail],
  );

  const actionControls = (
    <div className="flex flex-nowrap items-center gap-1.5 sm:gap-2">
      <Tooltip content="Refresh operations">
        <Button
          size="sm"
          variant="outline"
          aria-label="Refresh operations"
          loading={opsQuery.isFetching}
          loadingText="Refreshing…"
          leadingIcon={<Icon name="refresh" size={14} />}
          className="w-[var(--control-sm)] shrink-0 px-0 sm:w-auto sm:px-3"
          onClick={() => void refreshAll()}
          disabled={!projectId}
        >
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </Tooltip>

      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="icon" aria-label="More inspector actions">
            <Icon name="more" size={16} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setSimulatorOpen(true)}>
            <Icon name="play" size={14} />
            Open lifecycle simulator
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={handleExport}>
            <Icon name="download" size={14} />
            Export sanitized diagnostics
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-4 sm:gap-5 sm:px-6 lg:px-8">
      {isInsideProjectShell ? (
        <div className="flex min-w-0 items-center justify-end gap-2 pt-3">
          <div className="shrink-0">{actionControls}</div>
        </div>
      ) : (
        <PageHeader
          title="Operation Inspector"
          actionsClassName="w-full sm:w-auto"
          actions={
            <div className="flex w-full min-w-0 flex-nowrap items-center gap-2 sm:w-auto">
              <ProjectScopeSelector
                workspaces={workspaces}
                selectedWorkspace={activeWorkspace}
                projects={projects}
                selectedProject={activeProject}
                loading={isResolvingScope}
                onSelectWorkspace={handleSelectWorkspace}
                onSelectProject={handleSelectProject}
                className="min-w-0 flex-1 sm:flex-none sm:min-w-[15rem] sm:max-w-[22rem]"
              />
              {actionControls}
            </div>
          }
        />
      )}

      {opsQuery.isError ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[var(--radius-panel)] border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 text-xs text-[var(--warning-foreground)]"
        >
          <Icon name="warning" size={15} className="mt-0.5 shrink-0" />
          <span>Could not load authoritative operations for this project.</span>
        </div>
      ) : null}

      {/* 4 Honest Clickable Queue Summary Cards */}
      <section
        aria-label="Queue summary metrics"
        className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4"
      >
        <button
          type="button"
          onClick={() => {
            setActiveTab('operations');
            commitFilters({ status: statusFilter === 'pending' ? 'all' : 'pending' });
          }}
          className={cn(
            'min-w-0 rounded-[var(--radius-card)] border bg-[var(--card)] p-3.5 text-left transition-colors hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:p-4',
            statusFilter === 'pending' && activeTab === 'operations'
              ? 'border-[var(--interactive-outline)]'
              : 'border-[var(--border)]',
          )}
        >
          <span className="text-xs font-medium text-[var(--foreground-muted)]">Pending</span>
          <p className="mt-1.5 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums sm:mt-2 sm:text-2xl">
            {hasLiveCounts ? counts.pending : '—'}
          </p>
          <p className="mt-1 truncate text-[0.6875rem] text-[var(--foreground-muted)] sm:text-xs">
            {hasLiveCounts ? 'Awaiting processing' : 'Awaiting observations'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('dlq')}
          className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3.5 text-left transition-colors hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:p-4"
        >
          <span className="text-xs font-medium text-[var(--foreground-muted)]">Conflicted</span>
          <p className="mt-1.5 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums sm:mt-2 sm:text-2xl">
            {hasLiveCounts ? counts.conflicted : '—'}
          </p>
          <p className="mt-1 truncate text-[0.6875rem] text-[var(--foreground-muted)] sm:text-xs">
            {hasLiveCounts ? 'Requires resolution' : 'Awaiting observations'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveTab('operations');
            commitFilters({ status: statusFilter === 'applied' ? 'all' : 'applied' });
          }}
          className={cn(
            'min-w-0 rounded-[var(--radius-card)] border bg-[var(--card)] p-3.5 text-left transition-colors hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:p-4',
            statusFilter === 'applied' && activeTab === 'operations'
              ? 'border-[var(--interactive-outline)]'
              : 'border-[var(--border)]',
          )}
        >
          <span className="text-xs font-medium text-[var(--foreground-muted)]">Acknowledged</span>
          <p className="mt-1.5 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums sm:mt-2 sm:text-2xl">
            {hasLiveCounts ? counts.applied : '—'}
          </p>
          <p className="mt-1 truncate text-[0.6875rem] text-[var(--foreground-muted)] sm:text-xs">
            {hasLiveCounts ? 'Committed authoritatively' : 'Awaiting observations'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('dlq')}
          className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3.5 text-left transition-colors hover:border-[var(--border-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:p-4"
        >
          <span className="text-xs font-medium text-[var(--foreground-muted)]">Dead letter</span>
          <p className="mt-1.5 font-mono text-xl font-bold text-[var(--foreground)] tabular-nums sm:mt-2 sm:text-2xl">
            {hasLiveCounts ? counts.rejected : '—'}
          </p>
          <p className="mt-1 truncate text-[0.6875rem] text-[var(--foreground-muted)] sm:text-xs">
            {hasLiveCounts ? 'Rejected operations' : 'Awaiting observations'}
          </p>
        </button>
      </section>

      <Tabs
        value={activeTab}
        onValueChange={(value) => setActiveTab(value as 'operations' | 'dlq' | 'traces')}
        className="min-w-0 space-y-4"
      >
        <TabsList
          aria-label="Operation Inspector sections"
          className="grid w-full grid-cols-3 sm:inline-flex sm:w-auto"
        >
          <TabsTrigger value="operations" className="whitespace-nowrap px-2 text-xs sm:px-3 sm:text-[0.8125rem]">
            Operations
          </TabsTrigger>
          <TabsTrigger value="dlq" className="whitespace-nowrap px-2 text-xs sm:px-3 sm:text-[0.8125rem]">
            Dead letters
          </TabsTrigger>
          <TabsTrigger value="traces" className="whitespace-nowrap px-2 text-xs sm:px-3 sm:text-[0.8125rem]">
            Traces
          </TabsTrigger>
        </TabsList>

        {/* OPERATIONS TAB — single source of truth, single SearchInput & EmptyState */}
        <TabsContent value="operations" className="min-w-0">
          <div className="min-w-0 space-y-3 md:rounded-[var(--radius-card)] md:border md:border-[var(--border)] md:bg-[var(--card)] md:p-5">
            {/* Toolbar: full-width search + icon filter drawer trigger (mobile) / Popover Filters (desktop) */}
            <div className="flex min-w-0 items-center gap-2">
              <div className="min-w-0 flex-1">
                <SearchInput
                  aria-label="Search operations"
                  placeholder="Search operations…"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  onClear={() => setSearchText('')}
                />
              </div>

              <Button
                size="sm"
                variant="outline"
                aria-label={`Open advanced filters${advancedFilterCount > 0 ? ` (${advancedFilterCount} active)` : ''}`}
                onClick={() => setFilterDrawerOpen(true)}
                className="relative h-9 w-9 shrink-0 rounded-full px-0 md:hidden"
              >
                <Icon name="filter" size={15} />
                {advancedFilterCount > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 grid size-4 place-items-center rounded-full bg-[var(--primary)] font-mono text-[0.625rem] font-bold text-[var(--primary-foreground)]"
                  >
                    {advancedFilterCount}
                  </span>
                ) : null}
              </Button>

              <div className="hidden shrink-0 md:block">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 whitespace-nowrap"
                      leadingIcon={<Icon name="filter" size={14} />}
                    >
                      Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 space-y-4">
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                        Status
                      </span>
                      <Select
                        aria-label="Filter operations by status"
                        value={statusFilter}
                        onValueChange={(v) =>
                          commitFilters({ status: v as 'all' | ServerOperationStatus })
                        }
                        options={[
                          { value: 'all', label: 'All statuses' },
                          { value: 'pending', label: 'Pending' },
                          { value: 'applied', label: 'Acknowledged' },
                          { value: 'conflicted', label: 'Conflicted' },
                          { value: 'rejected', label: 'Rejected' },
                        ]}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                        Operation type
                      </span>
                      <Select
                        aria-label="Filter operations by type"
                        value={typeFilter}
                        onValueChange={(v) =>
                          commitFilters({ type: v as 'all' | 'create' | 'update' | 'delete' })
                        }
                        options={[
                          { value: 'all', label: 'All types' },
                          { value: 'create', label: 'Record creation' },
                          { value: 'update', label: 'Record update' },
                          { value: 'delete', label: 'Record deletion' },
                        ]}
                      />
                    </div>
                    {deviceOptions.length > 0 ? (
                      <div className="space-y-1.5">
                        <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                          Device
                        </span>
                        <Select
                          aria-label="Filter operations by device"
                          value={deviceFilter}
                          onValueChange={(v) => commitFilters({ deviceId: v })}
                          options={[
                            { value: 'all', label: 'All devices' },
                            ...deviceOptions.map((d) => ({ value: d.id, label: d.name })),
                          ]}
                        />
                      </div>
                    ) : null}
                    {collectionOptions.length > 0 ? (
                      <div className="space-y-1.5">
                        <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                          Collection
                        </span>
                        <Select
                          aria-label="Filter operations by collection"
                          value={collectionFilter}
                          onValueChange={(v) => commitFilters({ collectionId: v })}
                          options={[
                            { value: 'all', label: 'All collections' },
                            ...collectionOptions.map((c) => ({ value: c.id, label: c.name })),
                          ]}
                        />
                      </div>
                    ) : null}
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                        Sort by
                      </span>
                      <Select
                        aria-label="Sort operations"
                        value={sortOrder}
                        onValueChange={(v) => commitFilters({ sort: v as OperationSortOrder })}
                        options={[
                          { value: 'latest', label: 'Latest first' },
                          { value: 'oldest', label: 'Oldest first' },
                        ]}
                      />
                    </div>
                    {activeFilterCount > 0 || sortOrder !== 'latest' ? (
                      <Button
                        size="compact"
                        variant="ghost"
                        className="w-full"
                        onClick={resetFilters}
                      >
                        Clear filters
                      </Button>
                    ) : null}
                  </PopoverContent>
                </Popover>
              </div>
            </div>

            {/* Single-line horizontally scrollable status chips (mobile only) */}
            <div
              role="group"
              aria-label="Quick status filters"
              className="scrollbar-none -mx-3.5 flex items-center gap-1.5 overflow-x-auto px-3.5 pb-0.5 sm:-mx-6 sm:px-6 md:hidden"
            >
              {STATUS_FILTER_CHIPS.map((chip) => {
                const selected = statusFilter === chip.value;
                return (
                  <button
                    key={chip.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => commitFilters({ status: chip.value })}
                    className={cn(
                      'inline-flex h-8 shrink-0 cursor-pointer items-center rounded-full border px-3 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                      selected
                        ? 'border-[var(--foreground)] bg-[var(--foreground)] text-[var(--background)]'
                        : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--foreground)]',
                    )}
                  >
                    {chip.label}
                  </button>
                );
              })}
            </div>

            {/* Mobile result count + sort trigger */}
            {activeProject && storageStatus === 'live' ? (
              <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-[var(--foreground-muted)] md:hidden">
                <span className="tabular-nums">
                  {filteredOperations.length} operation{filteredOperations.length === 1 ? '' : 's'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    commitFilters({ sort: sortOrder === 'latest' ? 'oldest' : 'latest' })
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-[var(--radius-navigation)] px-1.5 py-0.5 text-xs font-medium text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Icon name="sort" size={13} />
                  <span>{sortOrder === 'latest' ? 'Latest first' : 'Oldest first'}</span>
                </button>
              </div>
            ) : null}

            {/* Shared Empty / Loading / Responsive Results */}
            {!activeProject || storageStatus !== 'live' ? (
              <EmptyState
                titleAs="h2"
                icon="queueStack"
                title={
                  !activeProject
                    ? 'Select a project to inspect live operations'
                    : 'PostgreSQL operations unavailable'
                }
                description={
                  !activeProject
                    ? 'Choose an accessible project above to inspect project-scoped operations, devices, receipts, and traces.'
                    : 'Authoritative PostgreSQL storage is not enabled in this runtime.'
                }
                primaryAction={
                  activeWorkspace && !activeProject ? (
                    <Button asChild size="sm" variant="primary">
                      <Link to={`/w/${encodeURIComponent(activeWorkspace.slug)}/projects`}>
                        Create or select project
                      </Link>
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setSimulatorOpen(true)}>
                      Open lifecycle simulator
                    </Button>
                  )
                }
              />
            ) : filteredOperations.length === 0 && !opsQuery.isFetching ? (
              <EmptyState
                titleAs="h2"
                icon="inbox"
                title={
                  searchText || activeFilterCount > 0
                    ? 'No matching operations'
                    : 'No operations recorded'
                }
                description={
                  searchText || activeFilterCount > 0
                    ? 'Adjust your search or clear active filters to view operations.'
                    : `Push mutations inside ${activeProject.name} to inspect envelopes, receipts, and traces.`
                }
                {...(searchText || activeFilterCount > 0
                  ? {
                      primaryAction: (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSearchText('');
                            resetFilters();
                          }}
                        >
                          Reset filters
                        </Button>
                      ),
                    }
                  : {})}
              />
            ) : (
              <>
                <div className="hidden min-w-0 md:block">
                  <DataTable
                    rows={filteredOperations}
                    columns={columns}
                    caption="Authoritative project operations"
                    getKey={(op) => op.operationId}
                    loading={opsQuery.isFetching && filteredOperations.length === 0}
                    pageSize={10}
                    searchable={false}
                  />
                </div>

                <div className="min-w-0 space-y-3 md:hidden">
                  {opsQuery.isFetching && filteredOperations.length === 0 ? (
                    <OperationCardSkeleton count={3} />
                  ) : (
                    <>
                      <div className="space-y-2.5">
                        {mobileOperations.map((op) => (
                          <OperationCard
                            key={op.operationId}
                            operation={op}
                            deviceName={
                              op.deviceId ? (deviceNameById.get(op.deviceId) ?? null) : null
                            }
                            onSelect={(selected) => openDetail(selected)}
                          />
                        ))}
                      </div>
                      {hasMoreMobile ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="w-full"
                          onClick={() => setMobileVisibleCount((c) => c + MOBILE_PAGE_SIZE)}
                        >
                          Load more ({filteredOperations.length - mobileOperations.length} remaining)
                        </Button>
                      ) : null}
                    </>
                  )}
                </div>
              </>
            )}
          </div>
        </TabsContent>

        {/* DEAD LETTERS TAB */}
        <TabsContent value="dlq" className="min-w-0 space-y-4">
          <Card className="min-w-0 space-y-4 p-4 sm:p-5">
            {deadLetterRows.length === 0 ? (
              <EmptyState
                titleAs="h2"
                icon="success"
                title={
                  hasLiveCounts
                    ? 'No dead-letter or conflicted operations'
                    : 'Awaiting live observations'
                }
                description="Rejected and conflicted operations for the selected project appear here with read-only recovery plans (OPS-010–OPS-012)."
              />
            ) : (
              <ul className="space-y-2">
                {deadLetterRows.map((op) => {
                  const plan = planDeadLetterRecovery({
                    operationId: op.operationId,
                    failureKind: op.status === 'conflicted' ? 'conflict' : 'invalid_payload',
                    authorized: true,
                    hasReceiptLookup: false,
                  });
                  return (
                    <li key={op.operationId}>
                      <button
                        type="button"
                        onClick={() => openDetail(op, 'recovery')}
                        className="flex w-full min-w-0 cursor-pointer flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[var(--foreground)]">
                              {formatOperationTypeLabel(op.operationType)}
                            </span>
                            <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
                              {formatShortId(op.operationId)}
                            </span>
                            <Badge size="compact" tone={operationStatusTone(op.status)}>
                              {formatOperationStatusLabel(op.status)}
                            </Badge>
                          </div>
                          <p className="text-xs text-[var(--foreground-muted)]">{plan.notice}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge size="compact" tone="neutral">
                            {plan.generatesNewOperationId ? 'New linked op' : 'Same opId'}
                          </Badge>
                          <Icon
                            name="arrowRight"
                            size={15}
                            className="shrink-0 text-[var(--foreground-muted)]"
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </TabsContent>

        {/* TRACES TAB */}
        <TabsContent value="traces" className="min-w-0 space-y-4">
          <Card className="min-w-0 space-y-4 p-4 sm:p-5">
            <SearchInput
              aria-label="Search traces by operation ID"
              placeholder="Filter traces by operation or record ID…"
              value={traceQuery}
              onChange={(e) => setTraceQuery(e.target.value)}
              onClear={() => setTraceQuery('')}
            />
            {traceMatches.length === 0 ? (
              <EmptyState
                titleAs="h2"
                icon="activity"
                title="No recorded traces"
                description="Trace projections are derived strictly from recorded durable events. Missing spans are never fabricated (OPS-021)."
              />
            ) : (
              <ul className="space-y-2">
                {traceMatches.map(({ op, projection }) => {
                  const deviceLabel = op.deviceId
                    ? (deviceNameById.get(op.deviceId) ?? formatShortId(op.deviceId))
                    : null;
                  const collectionLabel = op.collectionName ?? op.collectionSlug ?? null;
                  const isComplete = projection.completeness === 'complete-for-recorded-boundary';
                  return (
                    <li key={op.operationId}>
                      <button
                        type="button"
                        onClick={() => openDetail(op, 'traces')}
                        className="flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 text-left transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span
                            aria-hidden="true"
                            className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground-secondary)]"
                          >
                            <Icon name="activity" size={14} />
                          </span>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                                {formatOperationTypeLabel(op.operationType)}
                              </p>
                              <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
                                {formatShortId(op.operationId)}
                              </span>
                            </div>
                            <p className="truncate text-xs text-[var(--foreground-muted)]">
                              {[
                                collectionLabel,
                                deviceLabel,
                                `${projection.eventCount} step${projection.eventCount === 1 ? '' : 's'}`,
                                formatRelativeTime(op.receivedAt),
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge
                            size="compact"
                            tone={isComplete ? 'success' : 'warning'}
                            className="hidden sm:inline-flex"
                          >
                            {isComplete ? 'Complete trace' : 'Server trace only'}
                          </Badge>
                          <Icon
                            name="arrowRight"
                            size={15}
                            className="shrink-0 text-[var(--foreground-muted)]"
                          />
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      {/* Isolated Educational Simulator Launcher */}
      <Card className="flex min-w-0 flex-col items-stretch gap-3.5 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">
              Operation lifecycle simulator
            </h2>
            <Badge size="compact" tone="info">
              Simulation
            </Badge>
          </div>
          <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
            Explore idempotency and lost acknowledgement recovery without touching live data.
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="w-full shrink-0 justify-center sm:w-auto"
          trailingIcon={<Icon name="arrowRight" size={14} />}
          onClick={() => setSimulatorOpen(true)}
        >
          Open simulator
        </Button>
      </Card>

      <OperationDetailSheet
        operation={selectedOp}
        detail={detailQuery.data ?? null}
        projectName={activeProject?.name ?? null}
        projectActive={activeProject?.status !== 'archived'}
        deviceName={
          selectedOp?.deviceId ? (deviceNameById.get(selectedOp.deviceId) ?? null) : null
        }
        workspaceSlug={activeWorkspace?.slug}
        projectSlug={activeProject?.slug}
        loading={detailQuery.isFetching}
        error={
          detailQuery.isError
            ? 'Detailed receipt and payload snapshot could not be loaded.'
            : null
        }
        activeTabOverride={selectedInitialTab}
        onTabChange={handleInspectorTabChange}
        expanded={inspectorExpanded}
        onExpandedChange={handleInspectorExpandedChange}
        canPlanRecovery={accessMode === 'authenticated'}
        storageAvailable={storageStatus === 'live'}
        onRefresh={() => void detailQuery.refetch()}
        onOpenChange={handleInspectorOpenChange}
      />

      <OperationsFilterDrawer
        open={filterDrawerOpen}
        onOpenChange={setFilterDrawerOpen}
        projectName={activeProject?.name ?? null}
        filters={filters}
        deviceOptions={deviceOptions}
        collectionOptions={collectionOptions}
        onApply={commitFilters}
        onReset={resetFilters}
      />

      <LifecycleSimulatorSheet open={simulatorOpen} onOpenChange={setSimulatorOpen} />
    </PageLayout>
  );
}
