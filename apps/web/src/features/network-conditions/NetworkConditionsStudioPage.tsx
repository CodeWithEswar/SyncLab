import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router';
import {
  estimateFirstAttemptResponseRate,
  type FaultDecisionRecord,
  type NetworkConditionPolicy,
} from '@synclab/core';
import {
  AlertDialog,
  AlertDialogContent,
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
  KeyValueList,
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
import { ContextualHelpButton } from '../../components/help/ContextualHelpButton';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import {
  fetchProjectDeviceOptions,
  formatShortId,
} from '../operation-studio/operations-api';
import { queryKeys } from '../../lib/realtime/query-keys';
import { fetchPublicStatusSnapshot } from '../status/status-api';
import {
  useProjectsQuery,
  useWorkspacesListQuery,
} from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import {
  disableAllProjectNetworkPolicies,
  fetchProjectNetworkPolicies,
  mapPersistedPolicyToCore,
  saveProjectNetworkPolicy,
} from './network-api';
import { NetworkPolicySheet } from './NetworkPolicySheet';
import {
  TransportPathDiagram,
  type TransportProbeEvent,
} from './TransportPathDiagram';
import {
  LAB_DEFAULT_DEVICE_ID,
  buildPolicyFromPreset,
  networkPolicyStore,
} from './network-policy-store';

type NetworkMode = 'lab' | 'project';

const LAST_NETWORK_PROJECT_KEY = 'synclab.network.lastProject.v1';

function readLastNetworkProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_NETWORK_PROJECT_KEY);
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

function writeLastNetworkProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_NETWORK_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore storage quota errors.
  }
}

function outcomeTone(
  outcome: FaultDecisionRecord['outcome'],
): 'success' | 'warning' | 'danger' | 'info' {
  if (outcome === 'request_dispatched') return 'success';
  if (outcome === 'response_suppressed' || outcome === 'duplicate_dispatched') return 'warning';
  if (outcome === 'request_dropped' || outcome === 'blackout') return 'danger';
  return 'info';
}

const DIRECTION_FILTER_OPTIONS = [
  { value: 'all', label: 'All directions' },
  { value: 'outbound', label: 'Outbound' },
  { value: 'inbound', label: 'Inbound' },
] as const;

/**
 * Network Conditions — responsive, project-scoped simulated transport control center.
 *
 * Uses @synclab/core's NetworkFailureEngine via the shared `networkPolicyStore` so
 * configured policies remain isolated per deviceId and persist across studio navigation
 * during a session. Honestly surfaces that authoritative PostgreSQL policy persistence
 * is currently `not_enabled_live` on the API server (`NET-001`, `NET-002`, `NET-032`).
 */
export default function NetworkConditionsStudioPage() {
  const outlet = useOutletContext<ShellOutletContext | undefined>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();
  const { accessMode, getAccessToken, identity } = useAuth();
  const isAuth = accessMode === 'authenticated';
  const userId = isAuth ? identity?.userId : undefined;

  const apiBaseUrl = (
    outlet?.config.VITE_API_BASE_URL ??
    (import.meta.env['VITE_API_BASE_URL'] as string | undefined) ??
    'http://localhost:4000'
  ).replace(/\/+$/, '');

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectorWsSlug, setSelectorWsSlug] = useState<string | null>(null);
  const wsParam = searchParams.get('ws') ?? undefined;
  const projectParam = searchParams.get('project') ?? undefined;

  const activeWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (wsParam) {
      const m = workspaces.find((ws) => ws.slug === wsParam);
      if (m) return m;
    }
    const last = readLastNetworkProject();
    if (last) {
      const m = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [isAuth, workspaces, wsParam]);

  const selectorWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (selectorWsSlug) {
      const m = workspaces.find((ws) => ws.slug === selectorWsSlug);
      if (m) return m;
    }
    return activeWorkspace;
  }, [activeWorkspace, isAuth, selectorWsSlug, workspaces]);

  const projectsQuery = useProjectsQuery(isAuth ? activeWorkspace?.id : undefined);
  const selectorProjectsQuery = useProjectsQuery(isAuth ? selectorWorkspace?.id : undefined);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);
  const selectorProjects = useMemo(
    () => selectorProjectsQuery.data ?? [],
    [selectorProjectsQuery.data],
  );

  const activeProject: ProjectDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (projectParam) {
      const m = projects.find((p) => p.slug === projectParam);
      if (m) return m;
    }
    const last = readLastNetworkProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const m = projects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return projects[0] ?? null;
  }, [activeWorkspace, isAuth, projectParam, projects]);

  const [mode, setMode] = useState<NetworkMode>('lab');
  const activeMode: NetworkMode = mode === 'project' && !isAuth ? 'lab' : mode;

  // Real registered devices for the selected project
  const devicesQuery = useQuery({
    queryKey: ['project-devices-options', activeWorkspace?.id ?? '', activeProject?.id ?? ''],
    enabled:
      activeMode === 'project' &&
      isAuth &&
      Boolean(activeWorkspace?.id) &&
      Boolean(activeProject?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !activeWorkspace?.id || !activeProject?.id) return [];
      return fetchProjectDeviceOptions(apiBaseUrl, token, activeWorkspace.id, activeProject.id, signal);
    },
  });
  const devices = useMemo(() => devicesQuery.data ?? [], [devicesQuery.data]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(LAB_DEFAULT_DEVICE_ID);

  useEffect(() => {
    if (activeMode === 'lab') {
      setSelectedDeviceId(LAB_DEFAULT_DEVICE_ID);
      return;
    }
    if (devices.length === 0) {
      setSelectedDeviceId('');
      return;
    }
    if (!devices.some((d) => d.id === selectedDeviceId)) {
      const first = devices[0];
      if (first) setSelectedDeviceId(first.id);
    }
  }, [activeMode, devices, selectedDeviceId]);

  const effectiveDeviceId =
    activeMode === 'lab' ? LAB_DEFAULT_DEVICE_ID : selectedDeviceId || LAB_DEFAULT_DEVICE_ID;
  const activeDeviceLabel =
    activeMode === 'lab'
      ? 'Device Beta (lab)'
      : (devices.find((d) => d.id === selectedDeviceId)?.name ?? 'No device selected');

  // Subscribe cleanly to the shared runtime policy store
  const [storeVersion, setStoreVersion] = useState(0);
  useEffect(() => {
    return networkPolicyStore.subscribe(() => setStoreVersion((v) => v + 1));
  }, []);

  const policyRecord = useMemo(() => {
    void storeVersion;
    return networkPolicyStore.getRecord(effectiveDeviceId);
  }, [effectiveDeviceId, storeVersion]);

  const policy = useMemo(() => {
    void storeVersion;
    return networkPolicyStore.getOrDefaultPolicy(effectiveDeviceId);
  }, [effectiveDeviceId, storeVersion]);

  const decisions = useMemo(() => {
    void storeVersion;
    return networkPolicyStore.listDecisions(effectiveDeviceId, 200);
  }, [effectiveDeviceId, storeVersion]);

  const counters = useMemo(() => {
    void storeVersion;
    return networkPolicyStore.getCounters();
  }, [storeVersion]);

  const [activeTab, setActiveTab] = useState<'overview' | 'experiments' | 'history'>('overview');
  const [configOpen, setConfigOpen] = useState(false);
  const [emergencyOpen, setEmergencyOpen] = useState(false);
  const [inspectDecision, setInspectDecision] = useState<FaultDecisionRecord | null>(null);
  const [probing, setProbing] = useState(false);
  const [lastProbe, setLastProbe] = useState<TransportProbeEvent | null>(null);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [savePolicyError, setSavePolicyError] = useState<string | null>(null);
  const [demoRunning, setDemoRunning] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [directionFilter, setDirectionFilter] = useState<'all' | 'outbound' | 'inbound'>('all');

  const savedPoliciesQuery = useQuery({
    queryKey: queryKeys.network.policies(userId, activeWorkspace?.id, activeProject?.id),
    enabled:
      activeMode === 'project' &&
      isAuth &&
      Boolean(activeWorkspace?.id) &&
      Boolean(activeProject?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !activeWorkspace?.id || !activeProject?.id) return null;
      return fetchProjectNetworkPolicies(
        apiBaseUrl,
        token,
        activeWorkspace.id,
        activeProject.id,
        signal,
      );
    },
  });

  // Hydrate authoritative saved policies into the shared runtime store without
  // clobbering an explicit temporary local override.
  useEffect(() => {
    const data = savedPoliciesQuery.data;
    if (!data || data.storageStatus !== 'live') return;
    for (const dto of data.policies) {
      networkPolicyStore.hydrateSavedPolicy(mapPersistedPolicyToCore(dto), dto.updatedAt);
    }
  }, [savedPoliciesQuery.data]);

  const savedStorageStatus = savedPoliciesQuery.data?.storageStatus ?? null;

  const statusQuery = useQuery({
    queryKey: ['network-status-snapshot', apiBaseUrl],
    staleTime: 60_000,
    retry: false,
    queryFn: ({ signal }) => fetchPublicStatusSnapshot(apiBaseUrl, '24h', signal),
  });

  const activeDeviceOption = useMemo(
    () => devices.find((d) => d.id === selectedDeviceId) ?? null,
    [devices, selectedDeviceId],
  );
  const [demoState, setDemoState] = useState<{
    readonly requestCount: number;
    readonly logicalOps: number;
    readonly dbEffects: number;
    readonly lastStatus: string;
  }>({
    requestCount: 0,
    logicalOps: 0,
    dbEffects: 0,
    lastStatus: 'Ready to run isolated transport probe.',
  });

  const rates = useMemo(
    () =>
      estimateFirstAttemptResponseRate(
        policy.enabled && !policy.blackout ? policy.outbound.lossProbability : policy.blackout ? 1 : 0,
        policy.enabled && !policy.blackout ? policy.inbound.lossProbability : 0,
      ),
    [policy.blackout, policy.enabled, policy.inbound.lossProbability, policy.outbound.lossProbability],
  );

  const filteredDecisions = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return decisions.filter((d) => {
      if (directionFilter !== 'all' && d.direction !== directionFilter) return false;
      if (!q) return true;
      return (
        d.outcome.toLowerCase().includes(q) ||
        d.reason.toLowerCase().includes(q) ||
        d.correlationId.toLowerCase().includes(q) ||
        d.direction.toLowerCase().includes(q)
      );
    });
  }, [decisions, directionFilter, historySearch]);

  const handleModeChange = useCallback(
    (next: NetworkMode) => {
      if (next === activeMode) return;
      if (next === 'project' && !isAuth) {
        notify({
          title: 'Sign in required',
          description: 'Project mode requires an authenticated workspace session.',
          variant: 'info',
        });
        return;
      }
      setMode(next);
    },
    [activeMode, isAuth, notify],
  );

  const handleApplyPolicy = (next: NetworkConditionPolicy) => {
    setSavePolicyError(null);
    networkPolicyStore.applyPolicy(next);
    notify({
      title: next.blackout
        ? 'Blackout enabled (runtime)'
        : next.enabled
          ? 'Temporary policy applied'
          : 'Fault policy disabled (runtime)',
      description: `${next.name} applied to ${activeDeviceLabel} in browser runtime memory only.`,
      variant: next.blackout ? 'warning' : 'success',
    });
  };

  const handleSaveCloudPolicy = async (next: NetworkConditionPolicy) => {
    if (
      activeMode !== 'project' ||
      !isAuth ||
      !activeWorkspace?.id ||
      !activeProject?.id ||
      !selectedDeviceId
    ) {
      setSavePolicyError('Select an authorized project and registered device before saving.');
      return;
    }
    setSavingPolicy(true);
    setSavePolicyError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setSavePolicyError('Sign in to save policies to project storage.');
        return;
      }
      const res = await saveProjectNetworkPolicy(
        apiBaseUrl,
        token,
        activeWorkspace.id,
        activeProject.id,
        selectedDeviceId,
        next,
        policyRecord?.savedRevision ?? undefined,
      );
      networkPolicyStore.markSavedCloud(
        mapPersistedPolicyToCore(res.policy),
        res.policy.updatedAt,
      );
      void savedPoliciesQuery.refetch();
      setConfigOpen(false);
      notify({
        title: `Policy saved (v${res.policy.revision})`,
        description: `${res.policy.name} persisted for ${activeDeviceLabel} and applied to runtime.`,
        variant: 'success',
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to save network policy to PostgreSQL.';
      setSavePolicyError(message);
      if (message.toLowerCase().includes('revision') || message.toLowerCase().includes('concurrent')) {
        void savedPoliciesQuery.refetch();
      }
      notify({
        title: 'Save failed',
        description: message,
        variant: 'error',
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleToggleEnabled = () => {
    if (policy.enabled || policy.blackout) {
      networkPolicyStore.disablePolicy(effectiveDeviceId);
      notify({
        title: 'Fault policy disabled',
        description: `Normal simulated transport restored for ${activeDeviceLabel}. Pending operations preserved.`,
        variant: 'info',
      });
    } else {
      networkPolicyStore.applyPolicy({ ...policy, enabled: true });
      notify({
        title: 'Fault policy enabled',
        description: `${policy.name} active on ${activeDeviceLabel}.`,
        variant: 'success',
      });
    }
  };

  const handleRunProbe = async () => {
    if (probing) return;
    setProbing(true);
    try {
      const result = await networkPolicyStore.executeProbe(
        effectiveDeviceId,
        { op: 'update_inventory', delta: -1 },
        async () => ({ committed: true }),
      );
      const outcome: TransportProbeEvent['outcome'] = result.ok
        ? 'delivered'
        : result.reason === 'blackout'
          ? 'blocked_blackout'
          : result.reason === 'request_dropped'
            ? 'request_dropped'
            : result.reason === 'response_suppressed'
              ? 'response_suppressed'
              : 'failed';
      setLastProbe({
        id: `probe-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        outcome,
        message: result.ok ? 'Probe delivered.' : result.message,
        dispatchCount: result.dispatchCount,
        injectedDelayMs: result.ok ? result.injectedDelayMs : result.decisions.reduce((sum,d)=>sum+(['request_delayed','response_delayed'].includes(d.outcome)?d.injectedDelayMs:0),0),
        possiblyDispatched: result.ok ? false : result.possiblyDispatched,
        timestamp: new Date().toISOString(),
      });
      setDemoState((prev) => ({
        requestCount: prev.requestCount + result.dispatchCount,
        logicalOps: prev.logicalOps + 1,
        dbEffects: prev.dbEffects + (result.dispatchCount > 0 ? 1 : 0),
        lastStatus: result.ok
          ? `Delivered in ${result.dispatchCount} attempt(s) (simulated delay ${result.injectedDelayMs}ms).`
          : `${result.reason} (possiblyDispatched: ${String(result.possiblyDispatched)}) — ${result.message}`,
      }));
      notify({
        title: result.ok ? 'Probe delivered' : `Probe blocked (${result.reason})`,
        description: result.ok
          ? `${result.dispatchCount} attempt(s) · ${result.injectedDelayMs}ms simulated delay`
          : result.message,
        variant: result.ok ? 'success' : 'warning',
      });
    } finally {
      setProbing(false);
    }
  };

  const handleResponseLossDemo = async () => {
    if (demoRunning) return;
    setDemoRunning(true);
    try {
      const res = await networkPolicyStore.runResponseLossDemo(effectiveDeviceId);
      setDemoState({
        requestCount: res.requestCount,
        logicalOps: res.logicalOps,
        dbEffects: res.dbEffects,
        lastStatus: res.summary,
      });
      notify({
        title: 'Response-loss replay complete',
        description: '2 requests -> 1 logical op -> 1 authoritative effect.',
        variant: 'success',
      });
    } finally {
      setDemoRunning(false);
    }
  };

  const handleEmergencyDisableConfirm = () => {
    if (activeMode === 'project' && devices.length > 0) {
      networkPolicyStore.disableDevices(devices.map((d) => d.id));
    } else {
      networkPolicyStore.disablePolicy(effectiveDeviceId);
    }
    setEmergencyOpen(false);
    if (
      activeMode === 'project' &&
      isAuth &&
      activeWorkspace?.id &&
      activeProject?.id &&
      savedStorageStatus === 'live'
    ) {
      void (async () => {
        try {
          const token = await getAccessToken();
          if (!token) return;
          const res = await disableAllProjectNetworkPolicies(
            apiBaseUrl,
            token,
            activeWorkspace.id,
            activeProject.id,
          );
          void savedPoliciesQuery.refetch();
          notify({
            title: 'Emergency disable completed',
            description: `Stopped injected faults across runtime and disabled ${res.disabledCount} saved policy record(s) (NET-027).`,
            variant: 'info',
          });
        } catch (err) {
          notify({
            title: 'Runtime disabled; cloud update failed',
            description: err instanceof Error ? err.message : 'Unable to update saved policies.',
            variant: 'warning',
          });
        }
      })();
      return;
    }
    notify({
      title: 'Emergency disable completed',
      description: 'Injected runtime faults stopped and pending operations preserved (NET-027).',
      variant: 'info',
    });
  };

  const links = useMemo(() => {
    if (activeWorkspace && activeProject) {
      const base = `/w/${activeWorkspace.slug}/p/${activeProject.slug}`;
      const scopeQuery = `ws=${encodeURIComponent(activeWorkspace.slug)}&project=${encodeURIComponent(activeProject.slug)}`;
      return {
        playground: `/playground?${scopeQuery}`,
        sync: `${base}/sync`,
        queues: `${base}/queues`,
        devices: `${base}/devices`,
        storage: `${base}/storage`,
        data: `${base}/data`,
        observability: `${base}/observability`,
        operations: `/operations?${scopeQuery}`,
      };
    }
    return {
      playground: '/playground',
      sync: '/sync',
      queues: '/queues',
      devices: '/devices',
      storage: '/storage',
      data: '/datasets',
      observability: '/observability',
      operations: '/operations',
    };
  }, [activeProject, activeWorkspace]);

  const policyBadge = policy.blackout
    ? { tone: 'danger' as const, label: 'Blackout active' }
    : policy.enabled
      ? { tone: 'success' as const, label: 'Active' }
      : { tone: 'neutral' as const, label: 'Disabled' };

  const observedFailures = counters.requestDropped + counters.responseSuppressed;
  const hasObservations = counters.dispatched > 0 || observedFailures > 0 || decisions.length > 0;

  const boundaryPopover = (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          aria-label="Simulation boundary information"
          className="size-[2.625rem] min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0 sm:h-[2.625rem] sm:w-auto sm:gap-1.5 sm:px-3.5"
        >
          <Icon name="shield" size={15} className="text-[var(--foreground-muted)]" />
          <span className="hidden text-xs font-medium whitespace-nowrap sm:inline">
            Simulated transport
          </span>
          <Icon
            name="info"
            size={13}
            className="hidden text-[var(--foreground-subtle)] sm:inline"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-2.5 p-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info" size="compact">
            Browser runtime
          </Badge>
          <Badge tone="neutral" size="compact">
            NET-001 · NET-002 · NET-032
          </Badge>
        </div>
        <p className="leading-relaxed text-[var(--foreground-muted)]">
          Fault injection operates strictly inside application-level transport wrappers for the
          selected replica. Actual OS networking is never modified, and estimates assume independent
          request/response loss without retries.
        </p>
        <p className="leading-relaxed text-[var(--foreground-subtle)]">
          Authoritative PostgreSQL policy storage is currently not enabled live on the API server;
          active policies apply in the shared browser runtime store.
        </p>
      </PopoverContent>
    </Popover>
  );

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Network Conditions"
        actionsClassName="w-full sm:w-auto"
        actions={
          <div className="flex min-w-0 flex-nowrap items-center justify-end gap-2">
            {isAuth ? (
              <ProjectScopeSelector
                workspaces={workspaces}
                selectedWorkspace={selectorWorkspace}
                projects={selectorProjects}
                selectedProject={
                  selectorWorkspace?.id === activeWorkspace?.id ? activeProject : null
                }
                loading={workspacesQuery.isLoading || selectorProjectsQuery.isLoading}
                onSelectWorkspace={(ws) => setSelectorWsSlug(ws.slug)}
                onSelectProject={(ws, proj) => {
                  writeLastNetworkProject(ws.slug, proj.slug);
                  setSelectorWsSlug(ws.slug);
                  setMode('project');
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
              articleId="studio-playground"
              troubleshootingArticleId="troubleshoot-realtime"
              label="Network conditions help"
            />

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Network actions"
                  className="size-9 min-h-0 shrink-0 rounded-full p-0 sm:h-9 sm:w-auto sm:px-3"
                >
                  <Icon name="more" size={16} />
                  <span className="hidden text-xs sm:inline">Actions</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={() => setConfigOpen(true)}>
                  <Icon name="settings" size={14} />
                  Configure policy…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleRunProbe()}>
                  <Icon name="play" size={14} />
                  Run transport probe
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    handleApplyPolicy(buildPolicyFromPreset('ideal', effectiveDeviceId))
                  }
                >
                  <Icon name="refresh" size={14} />
                  Reset to Ideal
                </DropdownMenuItem>
                <DropdownMenuItem destructive onSelect={() => setEmergencyOpen(true)}>
                  <Icon name="alert" size={14} />
                  Emergency disable…
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void navigate(links.playground)}>
                  <Icon name="network" size={14} />
                  Open Network Playground
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(links.sync)}>
                  <Icon name="syncArrows" size={14} />
                  Open Synchronization
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(links.queues)}>
                  <Icon name="queue" size={14} />
                  Open Queues
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate(links.devices)}>
                  <Icon name="device" size={14} />
                  Open Devices
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {/* Mode & device context toolbar */}
      <Card className="flex min-w-0 flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-2.5 sm:flex-nowrap sm:p-3">
        <SegmentedControl<NetworkMode>
          aria-label="Network scope mode"
          value={activeMode}
          onValueChange={handleModeChange}
          className="order-1 w-fit shrink-0"
          options={[
            { value: 'lab', label: 'Lab' },
            { value: 'project', label: 'Project' },
          ]}
        />

        {activeMode === 'project' ? (
          <div className="order-3 w-full min-w-0 sm:order-2 sm:mr-auto sm:w-56">
            <Select
              aria-label="Select device"
              value={selectedDeviceId}
              onValueChange={setSelectedDeviceId}
              disabled={devicesQuery.isLoading || devices.length === 0}
              options={
                devices.length > 0
                  ? devices.map((d) => ({ value: d.id, label: d.name }))
                  : [
                      {
                        value: '',
                        label: devicesQuery.isLoading
                          ? 'Loading devices…'
                          : 'No registered devices',
                      },
                    ]
              }
            />
          </div>
        ) : (
          <div aria-hidden="true" className="hidden sm:order-2 sm:block sm:flex-1" />
        )}

        <Button
          size="sm"
          onClick={() => setConfigOpen(true)}
          className="order-2 shrink-0 whitespace-nowrap sm:order-3"
        >
          <Icon name="settings" size={14} />
          Configure
        </Button>
      </Card>

      {/* Compact active policy summary card */}
      <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2 sm:justify-start">
              <h2 className="min-w-0 truncate text-base font-semibold text-[var(--foreground)]">
                {policy.name}
              </h2>
              <Badge tone={policyBadge.tone} size="compact" className="shrink-0 whitespace-nowrap">
                {policyBadge.label}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-[var(--foreground-muted)] text-pretty">
              {activeDeviceLabel}
              {activeMode === 'project' && activeProject ? ` · ${activeProject.name}` : ''}
              {policyRecord ? (
                <>
                  {' · Applied '}
                  <Timestamp value={policyRecord.appliedAt} mode="relative" />
                </>
              ) : (
                ' · Default preview'
              )}
            </p>
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:items-center">
            <Button
              size="sm"
              variant="secondary"
              onClick={handleToggleEnabled}
              className="w-full whitespace-nowrap sm:w-auto"
            >
              {policy.enabled || policy.blackout ? 'Disable' : 'Enable'}
            </Button>
            <Button
              size="sm"
              loading={probing}
              loadingText="Probing…"
              onClick={() => void handleRunProbe()}
              className="w-full whitespace-nowrap sm:w-auto"
            >
              Run probe
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[var(--border)]/70 pt-3.5 sm:grid-cols-4">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Base latency</p>
            <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
              {policy.outbound.baseLatencyMs} ms
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Request loss</p>
            <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
              {Math.round(policy.outbound.lossProbability * 100)}%
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Response loss</p>
            <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
              {Math.round(policy.inbound.lossProbability * 100)}%
            </p>
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Bandwidth cap</p>
            <p className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
              {policy.outbound.bandwidthKbps ? `${policy.outbound.bandwidthKbps} kbps` : 'Unlimited'}
            </p>
          </div>
        </div>
      </Card>

      {/* 4 balanced metric cards — estimates separated honestly from observations */}
      <div className="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">Estimated delivery</span>
          <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {(rates.successRate * 100).toFixed(1)}%
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            First-attempt estimate
          </span>
        </Card>
        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">Estimated loss</span>
          <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {(rates.lossRate * 100).toFixed(1)}%
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            Excludes retries
          </span>
        </Card>
        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">
            Dispatched requests
          </span>
          <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {hasObservations ? counters.dispatched : '—'}
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            {hasObservations ? `${counters.duplicateCopies} duplicates` : 'Awaiting observations'}
          </span>
        </Card>
        <Card className="flex min-w-0 flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
          <span className="truncate text-xs text-[var(--foreground-muted)]">Observed failures</span>
          <span className="font-mono text-lg font-bold tracking-tight text-[var(--foreground)] tabular-nums sm:text-xl">
            {hasObservations ? observedFailures : '—'}
          </span>
          <span className="truncate text-[0.6875rem] text-[var(--foreground-subtle)]">
            {hasObservations
              ? `${counters.requestDropped} dropped · ${counters.responseSuppressed} suppressed`
              : 'Awaiting observations'}
          </span>
        </Card>
      </div>

      {/* Main content navigation with flush 42px boundary Popover */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as 'overview' | 'experiments' | 'history')}
        className="min-w-0 w-full space-y-4"
      >
        <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
          <div className="scrollbar-none min-w-0 flex-1 overflow-x-auto">
            <TabsList className="inline-flex h-[2.625rem] w-max flex-nowrap">
              <TabsTrigger value="overview" className="whitespace-nowrap">
                Overview
              </TabsTrigger>
              <TabsTrigger value="experiments" className="whitespace-nowrap">
                Experiments
              </TabsTrigger>
              <TabsTrigger value="history" className="whitespace-nowrap">
                Fault History ({decisions.length})
              </TabsTrigger>
            </TabsList>
          </div>
          {boundaryPopover}
        </div>

        <TabsContent value="overview" className="space-y-4">
          <TransportPathDiagram
            scopeKey={`${activeMode}:${activeWorkspace?.id ?? 'lab'}:${activeProject?.id ?? 'lab'}:${effectiveDeviceId}`}
            mode={activeMode}
            workspaceName={activeWorkspace?.name ?? null}
            projectName={activeProject?.name ?? null}
            deviceLabel={activeDeviceLabel}
            deviceProfile={activeMode === 'project' ? (activeDeviceOption?.deviceProfile ?? null) : 'Browser lab'}
            deviceReplicaId={activeMode === 'project' ? (activeDeviceOption?.replicaId ?? null) : null}
            deviceLoading={activeMode === 'project' && devicesQuery.isLoading}
            hasRegisteredDevice={activeMode === 'lab' || devices.length > 0}
            policy={policy}
            policyAppliedAt={policyRecord?.appliedAt ?? null}
            counters={counters}
            statusSnapshot={statusQuery.data ?? null}
            statusLoading={statusQuery.isLoading}
            statusError={statusQuery.isError}
            onRetryStatus={() => void statusQuery.refetch()}
            probing={probing}
            lastProbe={lastProbe}
            lastProbeStatusText={demoState.lastStatus}
            onRunProbe={() => void handleRunProbe()}
            onConfigurePolicy={() => setConfigOpen(true)}
            onDisablePolicy={() => {
              networkPolicyStore.disablePolicy(effectiveDeviceId);
              notify({
                title: 'Fault policy disabled',
                description: `Normal simulated transport restored for ${activeDeviceLabel}. Pending operations preserved.`,
                variant: 'info',
              });
            }}
            onOpenFaultHistory={() => setActiveTab('history')}
            onNavigate={(path) => void navigate(path)}
            links={links}
          />

          <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[var(--foreground)]">Policy details</h3>
              <Badge tone="neutral" size="compact">
                rev v{policy.revision}
              </Badge>
            </div>
            <div className="grid gap-x-8 gap-y-0 lg:grid-cols-2">
              <KeyValueList
                items={[
                  {
                    label: 'Scope',
                    value: activeMode === 'project' ? 'Project device' : 'Isolated lab',
                  },
                  { label: 'Seed', value: policy.seed, mono: true },
                  {
                    label: 'Outbound jitter',
                    value: `${policy.outbound.jitterMs} ms`,
                    mono: true,
                  },
                ]}
              />
              <KeyValueList
                items={[
                  {
                    label: 'Duplicate probability',
                    value: `${Math.round(policy.outbound.duplicateProbability * 100)}% (max +${policy.outbound.maxAdditionalCopies})`,
                    mono: true,
                  },
                  { label: 'Clock skew', value: `${policy.clockOffsetMs} ms`, mono: true },
                  {
                    label: 'Policy storage',
                    value:
                      policyRecord?.persistence === 'saved_cloud'
                        ? `Saved in PostgreSQL (v${policyRecord.savedRevision ?? policy.revision})`
                        : policyRecord?.persistence === 'unsaved_runtime_override'
                          ? `Unsaved override (cloud v${policyRecord.savedRevision ?? '?'})`
                          : activeMode === 'project' && savedStorageStatus === 'live'
                            ? 'Runtime only (not saved yet)'
                            : activeMode === 'project' && savedStorageStatus === 'not_enabled_live'
                              ? 'Runtime only (API not live)'
                              : 'Browser runtime (lab mode)',
                  },
                ]}
              />
            </div>
            <p className="border-t border-[var(--border)]/70 pt-3 text-[0.6875rem] leading-relaxed text-[var(--foreground-subtle)]">
              {activeMode === 'project' && savedStorageStatus === 'live'
                ? 'Saved policies persist per device in PostgreSQL with optimistic concurrency and audit events. Ordinary probes, packet animations, and draft edits stay strictly in browser runtime memory.'
                : 'Active policies stay scoped to this replica in browser runtime memory without touching OS networking or writing ordinary probes and animations to PostgreSQL.'}
            </p>
          </Card>
        </TabsContent>

        <TabsContent value="experiments" className="space-y-4">
          <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <h3 className="text-sm font-semibold text-[var(--foreground)]">
                  Response Loss After Authoritative Commit
                </h3>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Demonstrates NET-004, NET-005, and NET-007: suppressing a committed response and
                  replaying the same immutable operationId yields exactly one effect.
                </p>
              </div>
              <Button
                size="sm"
                loading={demoRunning}
                loadingText="Running…"
                onClick={() => void handleResponseLossDemo()}
                className="shrink-0 whitespace-nowrap"
              >
                Run response-loss replay demo
              </Button>
            </div>

            <KeyValueList
              items={[
                {
                  label: 'Transport requests dispatched',
                  value: String(demoState.requestCount),
                  mono: true,
                },
                {
                  label: 'Logical operations created',
                  value: String(demoState.logicalOps),
                  mono: true,
                },
                {
                  label: 'Authoritative DB effects',
                  value: String(demoState.dbEffects),
                  mono: true,
                },
                { label: 'Observed result', value: demoState.lastStatus },
              ]}
            />
          </Card>
        </TabsContent>

        <TabsContent value="history" className="space-y-3">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 sm:max-w-sm">
              <SearchInput
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                onClear={() => setHistorySearch('')}
                placeholder="Search outcome, correlation ID, or reason…"
                aria-label="Search fault history"
              />
            </div>
            <div className="w-full shrink-0 sm:w-44">
              <Select
                aria-label="Filter by direction"
                value={directionFilter}
                onValueChange={(v) => setDirectionFilter(v as 'all' | 'outbound' | 'inbound')}
                options={DIRECTION_FILTER_OPTIONS}
              />
            </div>
          </div>

          {filteredDecisions.length === 0 ? (
            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
              <EmptyState
                icon="network"
                title={decisions.length === 0 ? 'No fault decisions recorded' : 'No matching decisions'}
                description={
                  decisions.length === 0
                    ? 'Run a transport probe or experiment to inspect real engine decisions.'
                    : 'Adjust your search or direction filter.'
                }
              />
            </Card>
          ) : (
            <>
              {/* Mobile & tablet cards */}
              <div className="grid gap-2.5 lg:hidden">
                {filteredDecisions.map((d) => (
                  <Card
                    key={d.decisionId}
                    className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-[var(--foreground)]">
                          {d.direction} · copy #{d.copyIndex}
                        </p>
                        <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                          {formatShortId(d.correlationId)}
                        </p>
                      </div>
                      <Badge
                        tone={outcomeTone(d.outcome)}
                        size="compact"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {d.outcome}
                      </Badge>
                    </div>
                    <p className="text-xs text-[var(--foreground-muted)]">
                      {d.injectedDelayMs}ms delay · {d.reason}
                    </p>
                    <div className="flex justify-end">
                      <Button size="compact" variant="secondary" onClick={() => setInspectDecision(d)}>
                        Inspect
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>

              {/* Desktop single-frame Table */}
              <div className="hidden lg:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="whitespace-nowrap">Direction</TableHead>
                      <TableHead className="whitespace-nowrap">Outcome</TableHead>
                      <TableHead className="whitespace-nowrap">Delay</TableHead>
                      <TableHead className="whitespace-nowrap">Copy</TableHead>
                      <TableHead className="whitespace-nowrap">Reason</TableHead>
                      <TableHead className="whitespace-nowrap text-right">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredDecisions.map((d) => (
                      <TableRow key={d.decisionId}>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {d.direction}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge tone={outcomeTone(d.outcome)} size="compact">
                            {d.outcome}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                          {d.injectedDelayMs} ms
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                          {d.copyIndex}
                        </TableCell>
                        <TableCell className="text-xs text-[var(--foreground-muted)]">
                          {d.reason}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <Button
                            size="compact"
                            variant="outline"
                            onClick={() => setInspectDecision(d)}
                          >
                            Inspect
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
      </Tabs>

      <NetworkPolicySheet
        open={configOpen}
        onOpenChange={(next) => {
          setConfigOpen(next);
          if (!next) setSavePolicyError(null);
        }}
        mode={activeMode}
        deviceLabel={activeDeviceLabel}
        effectivePolicy={policy}
        canSaveCloud={activeMode === 'project' && isAuth && Boolean(activeProject?.id) && Boolean(selectedDeviceId)}
        saving={savingPolicy}
        saveError={savePolicyError}
        onApply={handleApplyPolicy}
        onSaveCloud={handleSaveCloudPolicy}
      />

      <Sheet
        open={inspectDecision !== null}
        onOpenChange={(open) => !open && setInspectDecision(null)}
      >
        <SheetContent
          side="right"
          title="Fault decision details"
          description="Actual decision emitted by @synclab/core NetworkFailureEngine."
          className="w-full max-w-lg"
        >
          {inspectDecision ? (
            <div className="min-w-0 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Badge tone={outcomeTone(inspectDecision.outcome)} size="compact">
                  {inspectDecision.outcome}
                </Badge>
                <CopyableValue
                  value={inspectDecision.correlationId}
                  displayValue={formatShortId(inspectDecision.correlationId)}
                  label="Copy correlation ID"
                />
              </div>
              <CodeBlock
                title="Decision record"
                language="json"
                code={JSON.stringify(inspectDecision, null, 2)}
                allowCopy
                allowWrapToggle
                allowDownload
                filename={`fault-${inspectDecision.decisionId.slice(0, 8)}.json`}
              />
            </div>
          ) : null}
        </SheetContent>
      </Sheet>

      <AlertDialog open={emergencyOpen} onOpenChange={setEmergencyOpen}>
        <AlertDialogContent
          title="Disable injected network faults?"
          description={
            activeMode === 'project' && devices.length > 0
              ? `Stops simulated transport faults for all ${devices.length} device(s) in ${activeProject?.name ?? 'this project'}. Queued operations and unrelated workspaces are never modified.`
              : `Stops simulated transport faults for ${activeDeviceLabel}. Queued operations remain preserved.`
          }
          confirmLabel="Disable faults"
          cancelLabel="Cancel"
          destructive
          onConfirm={handleEmergencyDisableConfirm}
        />
      </AlertDialog>
    </PageLayout>
  );
}
