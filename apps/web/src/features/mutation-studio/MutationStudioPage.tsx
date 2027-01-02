import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Accordion,
  Alert,
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  Badge,
  Button,
  Card,
  CodeBlock,
  CopyableValue,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  KeyValueList,
  LoadingState,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  SegmentedControl,
  Select,
  Sheet,
  SheetContent,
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
  useToast,
} from '@synclab/ui';
import {
  LocalMutationEngine,
  MemoryMutationStore,
  type FaultInjectionPoint,
  type MutationContext,
  type MutationResult,
  type OutboxEntry,
} from '@synclab/core';
import {
  PROTOCOL_VERSION,
  generateBatchId,
  generateOperationId,
  generateRequestId,
  type PushResponseV1,
} from '@synclab/protocol';
import type { LocalRecord } from '@synclab/storage-contracts';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { ContextualHelpButton } from '../../components/help/ContextualHelpButton';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { crossTabBus } from '../../lib/realtime/cross-tab-bus';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useAuth } from '../auth/providers/AuthProvider';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import {
  fetchProjectDeviceOptions,
  fetchProjectOperations,
  formatOperationStatusLabel,
  formatOperationTypeLabel,
  formatShortId,
  operationStatusTone,
} from '../operation-studio/operations-api';
import {
  CreateAndPushDialog,
  type CreateAndPushInput,
  type LiveCollectionOption,
} from '../sync-studio/CreateAndPushDialog';
import {
  useProjectsQuery,
  useWorkspacesListQuery,
} from '../workspaces/useWorkspaceQueries';
import {
  apiRequest,
  type ProjectDto,
  type WorkspaceSummaryDto,
} from '../workspaces/workspace-api';

type ExecutionMode = 'sandbox' | 'project';

const LAST_MUTATIONS_PROJECT_KEY = 'synclab.mutations.lastProject.v1';

function readLastMutationsProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_MUTATIONS_PROJECT_KEY);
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

function writeLastMutationsProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_MUTATIONS_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore storage quota errors.
  }
}

const SANDBOX_CONTEXT: MutationContext = {
  accountId: '00000000-0000-4000-8000-0000000000a0',
  workspaceId: '00000000-0000-4000-8000-0000000000a1',
  projectId: '00000000-0000-4000-8000-0000000000b1',
  deviceId: '00000000-0000-4000-8000-0000000000c1',
  isGuest: true,
};

const COLLECTION_ID = '00000000-0000-4000-8000-0000000000d1';

const FAULT_OPTIONS = [
  { value: 'none', label: 'No fault injection' },
  { value: 'before-outbox', label: 'Before outbox (verify rollback)' },
  { value: 'after-version', label: 'After version (verify rollback)' },
  { value: 'before-commit', label: 'Before commit (verify rollback)' },
  { value: 'after-commit-lost-response', label: 'After commit lost response (unknown outcome)' },
] as const;

function createSandboxBundle() {
  const store = new MemoryMutationStore(SANDBOX_CONTEXT, [
    {
      id: COLLECTION_ID,
      name: 'Inventory',
      slug: 'inventory',
      schemaDefinition: {
        required: ['product', 'quantity'],
        properties: {
          product: { type: 'string', minLength: 1, maxLength: 60 },
          quantity: { type: 'integer', minimum: 0 },
        },
      },
      schemaVersion: 1,
      conflictStrategy: 'manual',
      createdAt: '2026-12-28T00:00:00.000Z',
      updatedAt: '2026-12-28T00:00:00.000Z',
      archivedAt: null,
    },
  ]);
  return { store, engine: new LocalMutationEngine(store) };
}

/**
 * Mutations — unified entry point for atomic local sandbox mutations
 * (`@synclab/core` `LocalMutationEngine`, preserving `MUT-027`) and authorized
 * project mutations dispatched through canonical `POST /v1/sync/push`.
 */
export default function MutationStudioPage() {
  const { config } = useOutletContext<ShellOutletContext>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { accessMode, identity, getAccessToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const isAuth = accessMode === 'authenticated';
  const apiBaseUrl = config.VITE_API_BASE_URL;
  const wsParam = searchParams.get('ws') ?? undefined;
  const projectParam = searchParams.get('project') ?? undefined;

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectedWsSlug, setSelectedWsSlug] = useState<string | null>(null);

  const activeWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (wsParam) {
      const m = workspaces.find((ws) => ws.slug === wsParam);
      if (m) return m;
    }
    const last = readLastMutationsProject();
    if (last) {
      const m = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [isAuth, workspaces, wsParam]);

  const projectsQuery = useProjectsQuery(isAuth ? activeWorkspace?.id : undefined);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const activeProject: ProjectDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (projectParam) {
      const m = projects.find((p) => p.slug === projectParam);
      if (m) return m;
    }
    const last = readLastMutationsProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const m = projects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return projects.find((p) => p.status === 'active') ?? projects[0] ?? null;
  }, [activeWorkspace, isAuth, projectParam, projects]);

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
    if (!isAuth || !activeWorkspace || !activeProject) return;
    writeLastMutationsProject(activeWorkspace.slug, activeProject.slug);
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
  }, [activeProject, activeWorkspace, isAuth, projectParam, setSearchParams, wsParam]);

  const [mode, setMode] = useState<ExecutionMode>('sandbox');
  const [sandboxSeed, setSandboxSeed] = useState(0);
  const { store, engine } = useMemo(() => {
    void sandboxSeed;
    return createSandboxBundle();
  }, [sandboxSeed]);

  const [tick, setTick] = useState(0);
  const [search, setSearch] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [faultDialogOpen, setFaultDialogOpen] = useState(false);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');

  // Sandbox create/edit/inspect state
  const [product, setProduct] = useState('Rice');
  const [quantity, setQuantity] = useState('100');
  const [fault, setFault] = useState<'none' | FaultInjectionPoint>('none');
  const [busy, setBusy] = useState(false);
  const [failedCount, setFailedCount] = useState(0);
  const [lastResult, setLastResult] = useState<MutationResult | null>(null);
  const [editing, setEditing] = useState<LocalRecord | null>(null);
  const [editQty, setEditQty] = useState('');
  const [inspectOutbox, setInspectOutbox] = useState<OutboxEntry | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Project-mode live queries
  const devicesQuery = useQuery({
    queryKey: ['mutations', 'devices', activeWorkspace?.id, activeProject?.id],
    enabled: Boolean(isAuth && mode === 'project' && activeWorkspace?.id && activeProject?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return fetchProjectDeviceOptions(
        apiBaseUrl,
        token,
        activeWorkspace?.id ?? '',
        activeProject?.id ?? '',
        signal,
      );
    },
    staleTime: 30_000,
  });

  const collectionsQuery = useQuery({
    queryKey: ['mutations', 'collections', activeWorkspace?.id, activeProject?.id],
    enabled: Boolean(isAuth && mode === 'project' && activeWorkspace?.id && activeProject?.id),
    queryFn: async () => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      const res = await apiRequest<{ collections: LiveCollectionOption[] }>(
        apiBaseUrl,
        `/v1/workspaces/${encodeURIComponent(activeWorkspace?.id ?? '')}/projects/${encodeURIComponent(activeProject?.id ?? '')}/collections?includeArchived=false&limit=100`,
        token,
      );
      return res.collections ?? [];
    },
    staleTime: 30_000,
  });

  const projectOpsQuery = useQuery({
    queryKey: queryKeys.sync.operations(identity?.userId, activeWorkspace?.id, activeProject?.id),
    enabled: Boolean(isAuth && mode === 'project' && activeWorkspace?.id && activeProject?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return fetchProjectOperations(
        apiBaseUrl,
        token,
        activeWorkspace?.id ?? '',
        activeProject?.id ?? '',
        { limit: 50, signal },
      );
    },
    staleTime: 15_000,
  });

  const devices = useMemo(() => devicesQuery.data ?? [], [devicesQuery.data]);
  useEffect(() => {
    if (devices.length === 0) {
      setSelectedDeviceId('');
      return;
    }
    if (!selectedDeviceId || !devices.some((d) => d.id === selectedDeviceId)) {
      setSelectedDeviceId(devices[0]?.id ?? '');
    }
  }, [devices, selectedDeviceId]);

  const liveCollections: readonly LiveCollectionOption[] = useMemo(
    () =>
      (collectionsQuery.data ?? []).map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        schemaVersion: c.schemaVersion,
        schemaDefinition: c.schemaDefinition ?? {},
        archivedAt: c.archivedAt ?? null,
      })),
    [collectionsQuery.data],
  );

  const records = useMemo(() => {
    void tick;
    const all = store.listRecords(COLLECTION_ID, { includeDeleted: showDeleted });
    const q = search.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        JSON.stringify(r.payload).toLowerCase().includes(q),
    );
  }, [search, showDeleted, store, tick]);

  const outbox = useMemo(() => {
    void tick;
    return store.listOutbox();
  }, [store, tick]);

  const projectOperations = useMemo(() => {
    const ops = projectOpsQuery.data?.operations ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return ops;
    return ops.filter(
      (op) =>
        op.operationId.toLowerCase().includes(q) ||
        op.recordId.toLowerCase().includes(q) ||
        (op.collectionName ?? '').toLowerCase().includes(q),
    );
  }, [projectOpsQuery.data?.operations, search]);

  const bump = () => setTick((t) => t + 1);

  const handleResetSandbox = useCallback(() => {
    setSandboxSeed((s) => s + 1);
    setTick(0);
    setFailedCount(0);
    setLastResult(null);
    setEditing(null);
    setInspectOutbox(null);
    setFormError(null);
    notify({ title: 'Sandbox reset', variant: 'info' });
  }, [notify]);

  const handleSwitchMode = useCallback(
    (next: ExecutionMode) => {
      if (next === mode) return;
      if (next === 'project' && !isAuth) {
        notify({
          title: 'Sign in required',
          description: 'Project mode requires an authenticated workspace session.',
          variant: 'info',
        });
        return;
      }
      setMode(next);
      setFormError(null);
      setCreateOpen(false);
    },
    [isAuth, mode, notify],
  );

  const handleCreateSandbox = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      const parsedQty = Number(quantity);
      const res = await engine.execute(
        SANDBOX_CONTEXT,
        {
          type: 'create',
          operationId: generateOperationId(),
          collectionId: COLLECTION_ID,
          recordId: generateOperationId(),
          payload: { product: product.trim(), quantity: parsedQty },
          schemaVersion: 1,
        },
        {
          policy: { role: 'editor', authState: 'guest-local' },
          ...(fault !== 'none' ? { faultInjection: fault } : {}),
        },
      );
      setLastResult(res);
      bump();
      if (res.status === 'committed') {
        setCreateOpen(false);
        notify({
          title: 'Committed locally. Pending sync.',
          description: `Local revision v${res.localRevision}`,
          variant: 'success',
        });
      } else if (res.status === 'unknown-outcome') {
        setFailedCount((c) => c + 1);
        setFormError(res.error.message);
        notify({
          title: 'Outcome unknown',
          description: 'Check Diagnostics to verify by operationId before retrying.',
          variant: 'warning',
        });
      } else {
        setFailedCount((c) => c + 1);
        setFormError(res.error.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateSandbox = async (record: LocalRecord) => {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = await engine.execute(
        SANDBOX_CONTEXT,
        {
          type: 'update',
          operationId: generateOperationId(),
          collectionId: COLLECTION_ID,
          recordId: record.id,
          expectedLocalRevision: record.localRevision,
          payload: { ...record.payload, quantity: Number(editQty) },
          schemaVersion: record.schemaVersion,
        },
        {
          policy: { role: 'editor', authState: 'guest-local' },
          ...(fault !== 'none' ? { faultInjection: fault } : {}),
        },
      );
      setLastResult(res);
      bump();
      if (res.status === 'committed') {
        setEditing(null);
        notify({ title: 'Updated locally. Pending sync.', variant: 'success' });
      } else {
        setFailedCount((c) => c + 1);
        setFormError(res.error.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSandbox = async (record: LocalRecord) => {
    if (busy) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = await engine.execute(
        SANDBOX_CONTEXT,
        {
          type: 'delete',
          operationId: generateOperationId(),
          collectionId: COLLECTION_ID,
          recordId: record.id,
          expectedLocalRevision: record.localRevision,
          schemaVersion: record.schemaVersion,
        },
        { policy: { role: 'editor', authState: 'guest-local' } },
      );
      setLastResult(res);
      bump();
      if (res.status === 'committed') {
        notify({ title: 'Deleted locally. Pending synchronization.', variant: 'info' });
      } else {
        setFailedCount((c) => c + 1);
        setFormError(res.error.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleProjectPush = async (input: CreateAndPushInput) => {
    if (!activeWorkspace || !activeProject) {
      throw new Error('Select a workspace and project first.');
    }
    if (!selectedDeviceId) {
      throw new Error('Register a device in Device Studio before pushing mutations.');
    }
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      const operationId = generateOperationId();
      const operation =
        input.type === 'delete'
          ? { type: 'delete' as const }
          : { type: input.type, payload: input.payload ?? {} };

      const res = await apiRequest<PushResponseV1>(apiBaseUrl, '/v1/sync/push', token, {
        method: 'POST',
        body: JSON.stringify({
          messageType: 'sync.push.request',
          protocolVersion: PROTOCOL_VERSION,
          requestId: generateRequestId(),
          batchId: generateBatchId(),
          workspaceId: activeWorkspace.id,
          projectId: activeProject.id,
          deviceId: selectedDeviceId,
          operations: [
            {
              protocolVersion: PROTOCOL_VERSION,
              operationId,
              workspaceId: activeWorkspace.id,
              projectId: activeProject.id,
              deviceId: selectedDeviceId,
              collectionId: input.collectionId,
              recordId: input.recordId,
              operation,
              baseRevision: input.type === 'create' ? null : (input.baseRevision ?? '1'),
              schemaVersion: input.schemaVersion,
              createdAt: new Date().toISOString(),
            },
          ],
        }),
      });

      const ack = res.results[0];
      if (!ack || ack.status === 'rejected' || ack.status === 'conflict' || ack.status === 'dependency_blocked') {
        const msg =
          ack && 'reason' in ack && typeof ack.reason === 'string'
            ? ack.reason
            : (ack?.status ?? 'rejected');
        throw new Error(`Push ${ack?.status ?? 'failed'}: ${msg}`);
      }

      setCreateOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.sync.operations(
            identity?.userId,
            activeWorkspace.id,
            activeProject.id,
          ),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.sync.receipts(
            identity?.userId,
            activeWorkspace.id,
            activeProject.id,
          ),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.sync.changeLog(
            identity?.userId,
            activeWorkspace.id,
            activeProject.id,
          ),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.projects.summary(
            identity?.userId,
            activeWorkspace.id,
            activeProject.id,
          ),
        }),
      ]);
      crossTabBus.publish({
        eventType: 'sync.receipt.committed',
        scope: 'project',
        entityType: 'operation',
        accountId: identity?.userId ?? '',
        workspaceId: activeWorkspace.id,
        projectId: activeProject.id,
        executionScope: 'live',
      });
      notify({
        title: ack.status === 'duplicate' ? 'Duplicate operation acknowledged' : 'Committed via Push Sync',
        description: `Operation ${formatShortId(operationId)}`,
        variant: 'success',
      });
    } finally {
      setBusy(false);
    }
  };

  const opCounts = projectOpsQuery.data?.counts;
  const openDatasetsPath =
    activeWorkspace && activeProject
      ? `/datasets?ws=${encodeURIComponent(activeWorkspace.slug)}&project=${encodeURIComponent(activeProject.slug)}`
      : '/datasets';
  const openOperationsPath =
    activeWorkspace && activeProject
      ? `/operations?ws=${encodeURIComponent(activeWorkspace.slug)}&project=${encodeURIComponent(activeProject.slug)}`
      : '/operations';
  const openSyncPath =
    activeWorkspace && activeProject
      ? `/sync?ws=${encodeURIComponent(activeWorkspace.slug)}&project=${encodeURIComponent(activeProject.slug)}`
      : '/sync';
  const openDevicesPath =
    activeWorkspace && activeProject
      ? `/devices?ws=${encodeURIComponent(activeWorkspace.slug)}&project=${encodeURIComponent(activeProject.slug)}`
      : '/devices';

  const modeSafetyPopover = (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label="Execution mode details"
          className="size-[2.625rem] min-h-0 shrink-0 rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:h-[2.625rem] sm:w-auto sm:gap-1.5 sm:px-3.5 sm:text-xs"
        >
          <Icon name={mode === 'sandbox' ? 'testTube' : 'database'} size={15} />
          <span className="hidden whitespace-nowrap sm:inline">
            {mode === 'sandbox' ? 'Sandbox · isolated' : 'Project · live push'}
          </span>
          <Icon name="info" size={13} className="hidden sm:inline" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(20rem,calc(100vw-2rem))] space-y-2 p-3.5 text-xs">
        <p className="font-semibold text-[var(--foreground)]">
          {mode === 'sandbox' ? 'Isolated in-memory sandbox' : 'Live project mutation mode'}
        </p>
        <p className="leading-relaxed text-[var(--foreground-muted)]">
          {mode === 'sandbox'
            ? 'Runs @synclab/core LocalMutationEngine against an isolated in-memory atomic store. Records do not survive reload and are never sent to Supabase cloud (MUT-027).'
            : 'Dispatches mutations through canonical POST /v1/sync/push into PostgreSQL (records, sync_operations, operation_receipts, change_log). Browser-worker SQLite record writes are not yet wired.'}
        </p>
      </PopoverContent>
    </Popover>
  );

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Mutations"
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
                  writeLastMutationsProject(ws.slug, proj.slug);
                  setSelectedWsSlug(ws.slug);
                  setSearchParams(
                    (prev) => {
                      const next = new URLSearchParams(prev);
                      next.set('ws', ws.slug);
                      next.set('project', proj.slug);
                      return next;
                    },
                    { replace: true },
                  );
                }}
                className="min-w-0 flex-1 sm:w-auto sm:min-w-[15rem] sm:max-w-[22rem]"
              />
            ) : null}
            <ContextualHelpButton
              articleId="studio-mutations"
              troubleshootingArticleId="troubleshoot-sync"
              label="Mutations help"
            />
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Mutation actions"
                  className="size-9 min-h-0 shrink-0 rounded-full p-0 sm:h-9 sm:w-auto sm:px-3"
                >
                  <Icon name="more" size={16} />
                  <span className="hidden text-xs sm:inline">Actions</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {mode === 'sandbox' ? (
                  <>
                    <DropdownMenuItem onSelect={() => setShowDeleted((s) => !s)}>
                      <Icon name="delete" size={14} />
                      {showDeleted ? 'Hide tombstones' : 'Show tombstones'}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setFaultDialogOpen(true)}>
                      <Icon name="chaos" size={14} />
                      Fault injection…
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={handleResetSandbox}>
                      <Icon name="refresh" size={14} />
                      Reset sandbox
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                ) : null}
                <DropdownMenuItem onSelect={() => void navigate(openDatasetsPath)}>
                  <Icon name="database" size={14} />
                  Open Data Foundation
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(openOperationsPath)}>
                  <Icon name="queue" size={14} />
                  Open Operation Inspector
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(openSyncPath)}>
                  <Icon name="syncArrows" size={14} />
                  Open Synchronization
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {/* 4 compact metric cards */}
      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">
            {mode === 'sandbox' ? 'Local records' : 'Operations'}
          </span>
          <p className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {mode === 'sandbox'
              ? records.length
              : opCounts
                ? opCounts.total
                : '—'}
          </p>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            {mode === 'sandbox' ? 'In-memory store' : 'Selected project'}
          </span>
        </Card>
        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">Pending sync</span>
          <p className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {mode === 'sandbox'
              ? outbox.length
              : opCounts
                ? opCounts.pending
                : '—'}
          </p>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            {mode === 'sandbox' ? 'Queued locally' : 'Awaiting ack'}
          </span>
        </Card>
        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">Acknowledged</span>
          <p className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {mode === 'sandbox'
              ? 0
              : opCounts
                ? opCounts.applied
                : '—'}
          </p>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            {mode === 'sandbox' ? 'Never cloud-synced' : 'Committed in PG'}
          </span>
        </Card>
        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">
            {mode === 'sandbox' ? 'Failed / rolled back' : 'Failed / conflicted'}
          </span>
          <p className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {mode === 'sandbox'
              ? failedCount
              : opCounts
                ? opCounts.rejected + opCounts.conflicted
                : '—'}
          </p>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            {mode === 'sandbox' ? 'Atomic safety checks' : 'Needs attention'}
          </span>
        </Card>
      </div>

      <Tabs defaultValue="records" className="min-w-0 w-full space-y-4">
        <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
          <div className="scrollbar-none min-w-0 flex-1 overflow-x-auto">
            <TabsList className="inline-flex h-[2.625rem] w-max flex-nowrap">
              <TabsTrigger value="records" className="whitespace-nowrap">
                Records
              </TabsTrigger>
              <TabsTrigger value="outbox" className="whitespace-nowrap">
                Outbox
              </TabsTrigger>
              <TabsTrigger value="diagnostics" className="whitespace-nowrap">
                Diagnostics
              </TabsTrigger>
            </TabsList>
          </div>
          {modeSafetyPopover}
        </div>

        {/* Compact mode + search + create toolbar */}
        <Card className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
            <SegmentedControl<ExecutionMode>
              aria-label="Execution mode"
              value={mode}
              onValueChange={handleSwitchMode}
              options={[
                { value: 'sandbox', label: 'Sandbox' },
                { value: 'project', label: 'Project' },
              ]}
            />
            {mode === 'project' ? (
              <div className="w-full min-w-[11rem] sm:w-52">
                <Select
                  aria-label="Select device"
                  value={selectedDeviceId}
                  onValueChange={setSelectedDeviceId}
                  disabled={devicesQuery.isLoading || devices.length === 0}
                  options={
                    devices.length > 0
                      ? devices.map((d) => ({ value: d.id, label: d.name }))
                      : [{ value: '', label: devicesQuery.isLoading ? 'Loading…' : 'No devices' }]
                  }
                />
              </div>
            ) : null}
            <SearchInput
              placeholder={mode === 'sandbox' ? 'Filter local records…' : 'Filter operations…'}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onClear={() => setSearch('')}
              className="w-full min-w-0 sm:max-w-xs"
            />
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {mode === 'sandbox' && fault !== 'none' ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setFaultDialogOpen(true)}
                className="whitespace-nowrap"
              >
                <Icon name="chaos" size={14} />
                Fault active
              </Button>
            ) : null}
            <Button
              size="sm"
              className="w-full whitespace-nowrap sm:w-auto"
              onClick={() => {
                setFormError(null);
                setCreateOpen(true);
              }}
            >
              <Icon name="add" size={14} />
              Create record
            </Button>
          </div>
        </Card>

        {mode === 'project' && !devicesQuery.isLoading && devices.length === 0 ? (
          <Alert
            tone="warning"
            title="No registered devices in this project"
            description="Register a device in Device Studio to attach ownership before pushing mutations."
            action={
              <Button size="sm" variant="outline" onClick={() => void navigate(openDevicesPath)}>
                Open Device Studio
              </Button>
            }
          />
        ) : null}

        {/* -------------------- RECORDS -------------------- */}
        <TabsContent value="records" className="space-y-3">
          {mode === 'sandbox' ? (
            records.length === 0 ? (
              <Card className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
                <EmptyState
                  icon="database"
                  title="No records yet"
                  description="Create a record to generate an atomic local mutation and pending outbox entry."
                />
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Icon name="add" size={14} />
                  Create record
                </Button>
              </Card>
            ) : (
              <>
                {/* Mobile record cards */}
                <div className="space-y-2.5 lg:hidden">
                  {records.map((rec) => (
                    <Card
                      key={rec.id}
                      className="space-y-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                            {String(rec.payload['product'] ?? 'Record')}
                          </p>
                          <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                            {rec.id.slice(0, 8)} · Inventory
                          </p>
                        </div>
                        <Badge tone={rec.deletedAt ? 'warning' : 'info'} size="compact">
                          {rec.deletedAt ? 'Tombstone' : 'Pending sync'}
                        </Badge>
                      </div>
                      <div className="grid grid-cols-3 gap-2 border-t border-[var(--border)]/60 pt-2 text-xs">
                        <div>
                          <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Qty</p>
                          <p className="font-mono font-medium text-[var(--foreground)]">
                            {String(rec.payload['quantity'] ?? '—')}
                          </p>
                        </div>
                        <div>
                          <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Local</p>
                          <p className="font-mono font-medium text-[var(--foreground)]">
                            v{rec.localRevision}
                          </p>
                        </div>
                        <div>
                          <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Server</p>
                          <p className="font-mono text-[var(--foreground-muted)]">
                            {rec.serverRevision === 0 ? 'unsynced' : `v${rec.serverRevision}`}
                          </p>
                        </div>
                      </div>
                      {!rec.deletedAt ? (
                        <div className="flex justify-end gap-2 border-t border-[var(--border)]/60 pt-2">
                          <Button
                            variant="outline"
                            size="compact"
                            onClick={() => {
                              setEditing(rec);
                              setEditQty(String(rec.payload['quantity'] ?? 0));
                            }}
                          >
                            Edit
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="compact">
                                Delete
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent
                              title="Delete record locally?"
                              description="Creates a durable tombstone and pending delete operation. Cloud deletion does not occur until synchronization runs."
                              confirmLabel="Delete locally"
                              loadingText="Deleting…"
                              destructive
                              onConfirm={() => void handleDeleteSandbox(rec)}
                            />
                          </AlertDialog>
                        </div>
                      ) : null}
                    </Card>
                  ))}
                </div>

                {/* Desktop table */}
                <div className="hidden lg:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Record</TableHead>
                        <TableHead>Collection</TableHead>
                        <TableHead>Local Rev</TableHead>
                        <TableHead>Server Rev</TableHead>
                        <TableHead>State</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {records.map((rec) => (
                        <TableRow key={rec.id}>
                          <TableCell>
                            <div className="min-w-0">
                              <p className="text-xs font-medium text-[var(--foreground)]">
                                {String(rec.payload['product'] ?? 'Record')} (
                                {String(rec.payload['quantity'] ?? '—')})
                              </p>
                              <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                                {rec.id.slice(0, 8)}
                              </p>
                            </div>
                          </TableCell>
                          <TableCell className="text-xs text-[var(--foreground-muted)]">
                            Inventory
                          </TableCell>
                          <TableCell className="font-mono text-xs">v{rec.localRevision}</TableCell>
                          <TableCell className="font-mono text-xs text-[var(--foreground-muted)]">
                            {rec.serverRevision === 0 ? 'unsynced' : `v${rec.serverRevision}`}
                          </TableCell>
                          <TableCell>
                            <Badge tone={rec.deletedAt ? 'warning' : 'info'} size="compact">
                              {rec.deletedAt ? 'Tombstone' : 'Pending sync'}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {!rec.deletedAt ? (
                              <div className="flex justify-end gap-1.5">
                                <Button
                                  variant="outline"
                                  size="compact"
                                  onClick={() => {
                                    setEditing(rec);
                                    setEditQty(String(rec.payload['quantity'] ?? 0));
                                  }}
                                >
                                  Edit
                                </Button>
                                <AlertDialog>
                                  <AlertDialogTrigger asChild>
                                    <Button variant="ghost" size="compact">
                                      Delete
                                    </Button>
                                  </AlertDialogTrigger>
                                  <AlertDialogContent
                                    title="Delete record locally?"
                                    description="Creates a durable tombstone and pending delete operation. Cloud deletion does not occur until synchronization runs."
                                    confirmLabel="Delete locally"
                                    loadingText="Deleting…"
                                    destructive
                                    onConfirm={() => void handleDeleteSandbox(rec)}
                                  />
                                </AlertDialog>
                              </div>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )
          ) : projectOpsQuery.isLoading ? (
            <LoadingState label="Loading project operations…" />
          ) : projectOpsQuery.isError ? (
            <Alert
              tone="danger"
              title="Unable to load project operations"
              description="Verify project access or switch back to Sandbox mode."
            />
          ) : projectOperations.length === 0 ? (
            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
              <EmptyState
                icon="database"
                title="No committed operations yet"
                description="Use Create record to push a real mutation through POST /v1/sync/push."
              />
            </Card>
          ) : (
            <>
              {/* Mobile operation cards */}
              <div className="space-y-2.5 lg:hidden">
                {projectOperations.map((op) => (
                  <Card
                    key={op.operationId}
                    onClick={() => void navigate(openOperationsPath)}
                    className="cursor-pointer space-y-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5 transition-colors hover:bg-[var(--surface-hover)]/50"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                          {formatOperationTypeLabel(op.operationType)}
                        </p>
                        <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                          {formatShortId(op.operationId)}
                        </p>
                      </div>
                      <Badge
                        tone={operationStatusTone(op.status)}
                        size="compact"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {formatOperationStatusLabel(op.status)}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 border-t border-[var(--border)]/60 pt-2 text-xs">
                      <div className="min-w-0">
                        <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                          Collection
                        </p>
                        <p className="truncate font-medium text-[var(--foreground)]">
                          {op.collectionName ?? formatShortId(op.collectionId)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Revision</p>
                        <p className="font-mono font-medium text-[var(--foreground)]">
                          {op.resultRevision !== null ? `v${op.resultRevision}` : '—'}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Received</p>
                        <p className="whitespace-nowrap text-[var(--foreground-muted)]">
                          <Timestamp value={op.receivedAt} mode="relative" />
                        </p>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Operation</TableHead>
                      <TableHead className="whitespace-nowrap">Collection</TableHead>
                      <TableHead className="whitespace-nowrap">Revision</TableHead>
                      <TableHead className="whitespace-nowrap">Status</TableHead>
                      <TableHead className="whitespace-nowrap text-right">Received</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {projectOperations.map((op) => (
                      <TableRow
                        key={op.operationId}
                        className="cursor-pointer hover:bg-[var(--surface-hover)]"
                        onClick={() => void navigate(openOperationsPath)}
                      >
                        <TableCell className="whitespace-nowrap">
                          <p className="text-xs font-medium text-[var(--foreground)]">
                            {formatOperationTypeLabel(op.operationType)}
                          </p>
                          <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                            {formatShortId(op.operationId)}
                          </p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-[var(--foreground-muted)]">
                          {op.collectionName ?? formatShortId(op.collectionId)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono text-xs">
                          {op.resultRevision !== null ? `v${op.resultRevision}` : '—'}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            tone={operationStatusTone(op.status)}
                            size="compact"
                            className="whitespace-nowrap"
                          >
                            {formatOperationStatusLabel(op.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <Timestamp value={op.receivedAt} mode="relative" />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </TabsContent>

        {/* -------------------- OUTBOX -------------------- */}
        <TabsContent value="outbox" className="space-y-3">
          {mode === 'project' ? (
            <Card className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
              <EmptyState
                icon="queue"
                title="Project outbox lives in Operation Inspector"
                description="Project-mode mutations push directly to POST /v1/sync/push and appear in the Operation & Queue Inspector."
              />
              <Button size="sm" variant="outline" onClick={() => void navigate(openOperationsPath)}>
                Open Operation Inspector
              </Button>
            </Card>
          ) : outbox.length === 0 ? (
            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
              <EmptyState
                icon="queue"
                title="Outbox is empty"
                description="Create, update, or delete a sandbox record to enqueue an immutable operation."
              />
            </Card>
          ) : (
            <>
              <div className="space-y-2.5 lg:hidden">
                {outbox.map((op) => (
                  <Card
                    key={op.operationId}
                    className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                        #{op.localSequence} · {op.operationType}
                      </span>
                      <Timestamp value={op.createdAt} mode="relative" />
                    </div>
                    <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                      {formatShortId(op.operationId)}
                    </p>
                    <div className="flex justify-end">
                      <Button variant="outline" size="compact" onClick={() => setInspectOutbox(op)}>
                        Inspect envelope
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Seq</TableHead>
                      <TableHead>Operation ID</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Predecessor</TableHead>
                      <TableHead>Created</TableHead>
                      <TableHead className="text-right">Inspect</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {outbox.map((op) => (
                      <TableRow key={op.operationId}>
                        <TableCell className="font-mono text-xs">{op.localSequence}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {op.operationId.slice(0, 8)}
                        </TableCell>
                        <TableCell className="font-mono text-xs">{op.operationType}</TableCell>
                        <TableCell className="font-mono text-xs text-[var(--foreground-subtle)]">
                          {op.predecessorOperationId ? op.predecessorOperationId.slice(0, 8) : '—'}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Timestamp value={op.createdAt} />
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="compact"
                            onClick={() => setInspectOutbox(op)}
                          >
                            Envelope
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </TabsContent>

        {/* -------------------- DIAGNOSTICS -------------------- */}
        <TabsContent value="diagnostics" className="space-y-3">
          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">
              Last transaction outcome
            </h2>
            {!lastResult ? (
              <EmptyState
                icon="activity"
                title="No transaction yet"
                description="Execute a local sandbox mutation to inspect its atomic outcome and SHA-256 fingerprint."
              />
            ) : (
              <div className="space-y-3">
                <Badge
                  tone={
                    lastResult.status === 'committed'
                      ? 'success'
                      : lastResult.status === 'unknown-outcome'
                        ? 'warning'
                        : 'danger'
                  }
                >
                  {lastResult.status}
                </Badge>
                <KeyValueList
                  items={[
                    { label: 'Operation ID', value: lastResult.operationId, mono: true },
                    ...(lastResult.status === 'committed'
                      ? [
                          {
                            label: 'Local revision',
                            value: `v${lastResult.localRevision}`,
                            mono: true,
                          },
                          {
                            label: 'Local sequence',
                            value: String(lastResult.localSequence),
                            mono: true,
                          },
                          {
                            label: 'SHA-256 fingerprint',
                            value: lastResult.fingerprint,
                            mono: true,
                          },
                        ]
                      : [
                          { label: 'Error code', value: lastResult.error.code, mono: true },
                          { label: 'Detail', value: lastResult.error.message },
                        ]),
                  ]}
                />
                {lastResult.status === 'unknown-outcome' ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const verified = engine.verifyOperationOutcome(lastResult.operationId);
                      notify({
                        title:
                          verified.state === 'committed'
                            ? 'Verified: operation committed!'
                            : `Verification result: ${verified.state}`,
                        variant: verified.state === 'committed' ? 'success' : 'warning',
                      });
                    }}
                  >
                    Verify outcome by operationId
                  </Button>
                ) : null}
              </div>
            )}
          </Card>

          <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <Accordion title="Persistence & integrity guarantees" variant="settings">
              <p className="pt-1 text-xs leading-relaxed text-[var(--foreground-muted)]">
                Sandbox mode uses the real <span className="font-mono">LocalMutationEngine</span>{' '}
                with atomic record + version + outbox transactions in temporary memory and never
                claims cloud synchronization (<span className="font-mono">MUT-027</span>). Project
                mode commits through <span className="font-mono">POST /v1/sync/push</span> into
                authoritative PostgreSQL tables and refreshes Operation Inspector, Synchronization,
                and Data Foundation caches automatically.
              </p>
            </Accordion>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Sandbox Create Dialog */}
      {mode === 'sandbox' ? (
        <Dialog open={createOpen} onOpenChange={(open) => !busy && setCreateOpen(open)}>
          <DialogContent
            title="Create record"
            description="Commits record, version history, and outbox operation atomically in the sandbox."
            className="w-[min(26rem,calc(100%-1.5rem))] p-4 sm:p-5"
            footer={
              <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  className="w-full sm:w-auto"
                  onClick={() => setCreateOpen(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="sandbox-create-record-form"
                  size="sm"
                  loading={busy}
                  loadingText="Creating…"
                  className="w-full sm:w-auto"
                >
                  Create record
                </Button>
              </div>
            }
          >
            <form
              id="sandbox-create-record-form"
              className="space-y-4"
              onSubmit={(e) => void handleCreateSandbox(e)}
            >
              <FormField>
                <FieldLabel htmlFor="mut-product" required>
                  Product
                </FieldLabel>
                <Input
                  id="mut-product"
                  value={product}
                  onChange={(e) => setProduct(e.target.value)}
                  maxLength={60}
                  disabled={busy}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="mut-qty" required>
                  Quantity
                </FieldLabel>
                <Input
                  id="mut-qty"
                  type="number"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  disabled={busy}
                />
              </FormField>
              {fault !== 'none' ? (
                <Alert
                  tone="warning"
                  title="Fault injection active"
                  description={`Selected stage: ${fault}. Change this in Actions → Fault injection.`}
                />
              ) : null}
              {formError ? <FieldError>{formError}</FieldError> : null}
            </form>
          </DialogContent>
        </Dialog>
      ) : (
        <CreateAndPushDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          collections={liveCollections}
          loadingCollections={collectionsQuery.isLoading}
          submitting={busy}
          onOpenDataFoundation={() => void navigate(openDatasetsPath)}
          onSubmit={handleProjectPush}
        />
      )}

      {/* Sandbox Fault Injection Dialog */}
      <Dialog open={faultDialogOpen} onOpenChange={setFaultDialogOpen}>
        <DialogContent
          title="Sandbox fault injection"
          description="Verify atomic rollback and unknown-outcome recovery strictly inside the isolated sandbox."
          className="w-[min(26rem,calc(100%-1.5rem))]"
          footer={
            <Button size="sm" onClick={() => setFaultDialogOpen(false)}>
              Done
            </Button>
          }
        >
          <FormField>
            <FieldLabel htmlFor="mut-fault">Injection stage</FieldLabel>
            <Select
              id="mut-fault"
              value={fault}
              onValueChange={(v) => setFault(v as 'none' | FaultInjectionPoint)}
              options={FAULT_OPTIONS}
            />
          </FormField>
        </DialogContent>
      </Dialog>

      {/* Sandbox Update Dialog */}
      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent
          title="Update record locally"
          description="Creates a new local revision and linked update operation atomically."
          className="w-[min(26rem,calc(100%-1.5rem))]"
        >
          {editing ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void handleUpdateSandbox(editing);
              }}
            >
              <FormField>
                <FieldLabel htmlFor="edit-qty" required>
                  New quantity
                </FieldLabel>
                <Input
                  id="edit-qty"
                  type="number"
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                  disabled={busy}
                />
              </FormField>
              {formError ? <FieldError>{formError}</FieldError> : null}
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" loading={busy} loadingText="Saving…">
                  Save update
                </Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Outbox Envelope Sheet with CodeBlock */}
      <Sheet open={inspectOutbox !== null} onOpenChange={(open) => !open && setInspectOutbox(null)}>
        <SheetContent
          title="Immutable Outbox Envelope"
          description="Canonical JSON payload persisted atomically with the local mutation."
          className="w-full sm:max-w-lg"
        >
          {inspectOutbox ? (
            <div className="space-y-4">
              <CopyableValue
                value={inspectOutbox.fingerprint}
                displayValue={`SHA-256: ${formatShortId(inspectOutbox.fingerprint)}`}
                label="Copy SHA-256 fingerprint"
                className="w-full max-w-full"
              />
              <CodeBlock
                code={JSON.stringify(
                  JSON.parse(inspectOutbox.canonicalEnvelope) as Record<string, unknown>,
                  null,
                  2,
                )}
                language="json"
                filename={`seq-${inspectOutbox.localSequence}.json`}
                showLineNumbers
                allowCopy
                allowWrapToggle
                allowExpand
                maxHeight={420}
              />
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </PageLayout>
  );
}
