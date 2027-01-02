import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  BUILTIN_DEVICE_TEMPLATES,
  type DeviceConfigurationV1,
  type ManagedDeviceRecord as Device,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  SearchInput,
  SegmentedControl,
  Select,
  Skeleton,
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
  cn,
} from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useProjectRealtimeScope } from '../../lib/realtime/useRealtimeSync';
import { useAuth } from '../auth/providers/AuthProvider';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import { useProjectsQuery, useWorkspacesListQuery } from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { DeviceActivity } from './DeviceActivity';
import { DeviceArtwork } from './DeviceArtwork';
import { DeviceDetailView } from './DeviceDetailView';
import { DeviceForm } from './DeviceForm';
import { ReplicaStorage, type Observation } from './ReplicaStorage';
import { defaults, profiles } from './profiles';
import { useDeviceRegistry } from './registry';

const LAST_DEVICES_PROJECT_KEY = 'synclab.devices.lastProject.v1';

interface SavedProjectRef {
  readonly workspaceSlug: string;
  readonly projectSlug: string;
}

function readLastDevicesProject(): SavedProjectRef | null {
  try {
    const raw = window.localStorage.getItem(LAST_DEVICES_PROJECT_KEY);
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

function writeLastDevicesProject(ref: SavedProjectRef): void {
  try {
    window.localStorage.setItem(LAST_DEVICES_PROJECT_KEY, JSON.stringify(ref));
  } catch {
    // Ignore storage quota errors.
  }
}

const STATUS_CHIPS: readonly {
  readonly value: 'all' | 'ready' | 'running' | 'paused' | 'isolated';
  readonly label: string;
}[] = [
  { value: 'all', label: 'All' },
  { value: 'running', label: 'Running' },
  { value: 'ready', label: 'Ready' },
  { value: 'paused', label: 'Paused' },
  { value: 'isolated', label: 'Isolated' },
];

const GRID_CLASS = 'grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4';
const BLANK_FILTERS = { Runtime: 'all', Profile: 'all', Transport: 'all', Storage: 'all' };
const FILTER_FIELDS = {
  Runtime: ['ready', 'running', 'paused', 'stopped'],
  Profile: profiles,
  Transport: ['enabled', 'isolated'],
  Storage: ['unopened', 'initializing', 'ready', 'unavailable', 'failed', 'locked'],
};

function isRunning(d: Device): boolean {
  return d.dimensions.runtime === 'running';
}

function isOpen(d: Device): boolean {
  return isRunning(d) || d.dimensions.runtime === 'paused';
}

function storageTone(status: Observation['status']): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status === 'ready') return 'success';
  if (status === 'initializing' || status === 'locked') return 'warning';
  if (status === 'failed' || status === 'unavailable') return 'danger';
  return 'neutral';
}

type Registry = ReturnType<typeof useDeviceRegistry>;

function StandaloneAuthenticatedDevices() {
  const [searchParams, setSearchParams] = useSearchParams();
  const wsParam = searchParams.get('ws') ?? undefined;
  const projectParam = searchParams.get('project') ?? undefined;

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectedWsSlug, setSelectedWsSlug] = useState<string | null>(null);

  const activeWorkspace = useMemo(() => {
    if (wsParam) {
      const match = workspaces.find((ws) => ws.slug === wsParam);
      if (match) return match;
    }
    if (selectedWsSlug) {
      const match = workspaces.find((ws) => ws.slug === selectedWsSlug);
      if (match) return match;
    }
    const last = readLastDevicesProject();
    if (last) {
      const match = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (match) return match;
    }
    return workspaces[0] ?? null;
  }, [selectedWsSlug, workspaces, wsParam]);

  const projectsQuery = useProjectsQuery(activeWorkspace?.id);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const targetProject = useMemo(() => {
    if (projectParam) {
      const match = projects.find((p) => p.slug === projectParam);
      if (match) return match;
    }
    const last = readLastDevicesProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const match = projects.find((p) => p.slug === last.projectSlug);
      if (match) return match;
    }
    return projects.find((p) => p.status === 'active') ?? projects[0] ?? null;
  }, [activeWorkspace, projectParam, projects]);

  // Keep `/devices?ws=<ws>&project=<proj>` synchronized without leaving the sidebar route
  // or rendering ProjectStudioHost's double workspace/project hero chrome.
  useEffect(() => {
    if (!activeWorkspace || !targetProject) return;
    writeLastDevicesProject({
      workspaceSlug: activeWorkspace.slug,
      projectSlug: targetProject.slug,
    });
    if (wsParam !== activeWorkspace.slug || projectParam !== targetProject.slug) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('ws', activeWorkspace.slug);
          next.set('project', targetProject.slug);
          return next;
        },
        { replace: true },
      );
    }
  }, [activeWorkspace, projectParam, setSearchParams, targetProject, wsParam]);

  if (workspacesQuery.isLoading || (activeWorkspace && projectsQuery.isLoading)) {
    return (
      <PageLayout variant="wide">
        <div className="space-y-4">
          <Skeleton className="h-14 w-full rounded-[var(--radius-card)]" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-[var(--radius-card)]" />
            ))}
          </div>
          <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />
        </div>
      </PageLayout>
    );
  }

  if (!activeWorkspace || !targetProject) {
    return (
      <PageLayout variant="wide" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold">Device Studio</h1>
          <ProjectScopeSelector
            workspaces={workspaces}
            selectedWorkspace={activeWorkspace}
            projects={projects}
            selectedProject={targetProject}
            loading={false}
            onSelectWorkspace={(ws) => setSelectedWsSlug(ws.slug)}
            onSelectProject={(ws, proj) => {
              writeLastDevicesProject({ workspaceSlug: ws.slug, projectSlug: proj.slug });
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
            className="w-full sm:w-auto sm:min-w-[16rem] sm:max-w-[24rem]"
          />
        </div>
        <EmptyState
          titleAs="h2"
          icon="device"
          title="Select a project to manage devices"
          description="Device Studio registers and monitors devices scoped to an authorized workspace and project."
          primaryAction={
            activeWorkspace ? (
              <Button asChild size="sm" variant="primary">
                <Link to={`/w/${encodeURIComponent(activeWorkspace.slug)}/projects`}>
                  Create or select project
                </Link>
              </Button>
            ) : (
              <Button asChild size="sm" variant="primary">
                <Link to="/workspaces">Open workspaces</Link>
              </Button>
            )
          }
        />
      </PageLayout>
    );
  }

  return (
    <ProjectScopedDevices
      workspaceSlug={activeWorkspace.slug}
      projectSlug={targetProject.slug}
      cloud
    />
  );
}

function ProjectScopedDevices(override?: {
  readonly workspaceSlug?: string;
  readonly projectSlug?: string;
  readonly cloud?: boolean;
}) {
  const registry = useDeviceRegistry(override);
  const { query, accountId, workspaceId, projectId } = registry;
  if (query.isError) {
    return (
      <PageLayout variant="wide">
        <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
          <Alert tone="danger" title="Devices unavailable" description={query.error.message} />
          <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </Card>
      </PageLayout>
    );
  }
  if (!query.data || !accountId) {
    return (
      <PageLayout variant="wide">
        <div className="space-y-4">
          <Skeleton className="h-14 w-full rounded-[var(--radius-card)]" />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {[0, 1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-20 w-full rounded-[var(--radius-card)]" />
            ))}
          </div>
          <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />
        </div>
      </PageLayout>
    );
  }
  return (
    <Console
      key={`${accountId}:${workspaceId}:${projectId}`}
      registry={registry}
      data={query.data}
      accountId={accountId}
    />
  );
}

export default function DeviceStudioPage() {
  const { projectSlug } = useParams();
  const { accessMode } = useAuth();
  if (accessMode === 'authenticated' && !projectSlug) {
    return <StandaloneAuthenticatedDevices />;
  }
  return <ProjectScopedDevices />;
}

function Console({
  registry,
  data,
  accountId,
}: {
  registry: Registry;
  data: NonNullable<Registry['query']['data']>;
  accountId: string;
}) {
  const { manager, devices } = data;
  const { can, cloud, workspaceId, projectId } = registry;
  const { config } = useOutletContext<ShellOutletContext>();
  const navigate = useNavigate();
  const params = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const isInsideProjectShell = Boolean(params.workspaceSlug && params.projectSlug);

  // Keep authorized project devices synchronized across tabs/sessions via centralized realtime.
  useProjectRealtimeScope(
    config,
    cloud ? workspaceId : undefined,
    cloud ? projectId : undefined,
  );

  // Persist last active cloud project so standalone `/devices` restores it automatically.
  useEffect(() => {
    if (cloud && registry.workspaceSlug && registry.projectSlug) {
      writeLastDevicesProject({
        workspaceSlug: registry.workspaceSlug,
        projectSlug: registry.projectSlug,
      });
    }
  }, [cloud, registry.projectSlug, registry.workspaceSlug]);

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [wsOverrideSlug, setWsOverrideSlug] = useState<string | null>(null);
  const selectorWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (wsOverrideSlug) {
      const m = workspaces.find((w) => w.slug === wsOverrideSlug);
      if (m) return m;
    }
    if (registry.workspaceSlug) {
      const m = workspaces.find((w) => w.slug === registry.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [registry.workspaceSlug, workspaces, wsOverrideSlug]);
  const selectorProjectsQuery = useProjectsQuery(selectorWorkspace?.id);
  const selectorProjects = useMemo(
    () => selectorProjectsQuery.data ?? [],
    [selectorProjectsQuery.data],
  );
  const selectorProject: ProjectDto | null = useMemo(
    () => selectorProjects.find((p) => p.id === projectId) ?? null,
    [projectId, selectorProjects],
  );

  const handleSelectWorkspace = useCallback((ws: WorkspaceSummaryDto) => {
    setWsOverrideSlug(ws.slug);
  }, []);

  const handleSelectProject = useCallback(
    (ws: WorkspaceSummaryDto, proj: ProjectDto) => {
      writeLastDevicesProject({ workspaceSlug: ws.slug, projectSlug: proj.slug });
      setWsOverrideSlug(ws.slug);
      if (isInsideProjectShell) {
        void navigate(
          `/w/${encodeURIComponent(ws.slug)}/p/${encodeURIComponent(proj.slug)}/devices`,
        );
      } else {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set('ws', ws.slug);
            next.set('project', proj.slug);
            next.delete('device');
            return next;
          },
          { replace: true },
        );
      }
    },
    [isInsideProjectShell, navigate, setSearchParams],
  );
  const [tab, setTab] = useState('devices');
  const [inspectorTab, setInspectorTab] = useState('overview');
  const [form, setForm] = useState<{ initial: DeviceConfigurationV1; id?: string } | null>(null);
  const selected = searchParams.get('device') ?? '';
  const inspect = useCallback(
    (id: string) => {
      setSearchParams((old) => {
        const next = new URLSearchParams(old);
        if (id) next.set('device', id);
        else next.delete('device');
        return next;
      });
    },
    [setSearchParams],
  );
  const [search, find] = useState('');
  const [filters, filter] = useState(BLANK_FILTERS);
  const [sort, order] = useState('Name');
  const [error, fail] = useState('');
  const [count, show] = useState(8);
  const pref = 'synclab.devices.view.' + accountId;
  const [view, setView] = useState<'grid' | 'list'>(() => {
    try {
      return localStorage.getItem(pref) === 'list' ? 'list' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const [db, observe] = useState<Record<string, Observation>>({});
  const update = useCallback(
    (id: string, state: Observation) => observe((old) => ({ ...old, [id]: state })),
    [],
  );

  const storage = (d: Device): Observation =>
    isOpen(d) ? (db[d.identity.deviceId] ?? { status: 'initializing' }) : { status: 'unopened' };

  const active = devices.find((d) => d.identity.deviceId === selected);
  const policy = manager.getPolicy();
  const maxDevices = policy.maxRegisteredDevices;
  const remaining = Math.max(0, maxDevices - devices.length);
  const quotaPct =
    maxDevices > 0 ? Math.min(100, Math.round((devices.length / maxDevices) * 100)) : 0;
  const labPending = (d: Device) =>
    data.labs.get(d.identity.deviceId)?.qEngine.getSnapshot().countsByStatus.pending ?? 0;
  const lastSync = (d: Device) => data.labs.get(d.identity.deviceId)?.lastSync;
  const pending = devices.reduce((total, d) => total + labPending(d), 0);
  const runningCount = devices.filter(isRunning).length;
  const isolatedCount = devices.filter((d) => d.dimensions.transport === 'isolated').length;
  const activeFilterCount = Object.values(filters).filter((v) => v !== 'all').length;

  const matches = devices
    .filter(
      (d) =>
        [d.config.displayName, d.identity.deviceId, d.identity.replicaId, d.config.profile]
          .join(' ')
          .toLowerCase()
          .includes(search.trim().toLowerCase()) &&
        Object.entries({
          Runtime: d.dimensions.runtime,
          Profile: d.config.profile,
          Transport: d.dimensions.transport,
          Storage: storage(d).status,
        }).every(
          ([k, v]) =>
            filters[k as keyof typeof BLANK_FILTERS] === 'all' ||
            filters[k as keyof typeof BLANK_FILTERS] === v,
        ),
    )
    .sort((a, b) =>
      sort === 'Registered'
        ? Date.parse(b.createdAt) - Date.parse(a.createdAt)
        : sort === 'Last sync'
          ? (lastSync(b) ?? '').localeCompare(lastSync(a) ?? '')
          : sort === 'Pending'
            ? labPending(b) - labPending(a)
            : a.config.displayName.localeCompare(b.config.displayName),
    );

  function run(fn: () => void) {
    try {
      fail('');
      fn();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      registry.refresh();
    }
  }

  function renderActions(d: Device, compact = false) {
    const id = d.identity.deviceId;
    const isActive = isRunning(d);
    const label = isActive ? 'Pause' : d.dimensions.runtime === 'paused' ? 'Resume' : 'Start';
    const toggle = () => run(() => (isActive ? manager.pause(id) : manager.start(id)));
    const isolated = d.dimensions.transport === 'isolated';
    const allowed = can(isActive ? 'device:pause' : 'device:start');

    return (
      <div className="flex flex-nowrap items-center justify-between gap-1.5">
        {!compact ? (
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <Button
              size="sm"
              variant="ghost"
              className="h-8 rounded-full px-3 text-xs whitespace-nowrap"
              onClick={() => {
                setInspectorTab('overview');
                inspect(id);
              }}
            >
              Inspect
            </Button>
            {allowed ? (
              <Button
                variant={isActive ? 'outline' : 'secondary'}
                size="sm"
                className="h-8 rounded-full px-3 text-xs whitespace-nowrap"
                onClick={toggle}
              >
                {label}
              </Button>
            ) : null}
          </div>
        ) : null}

        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              variant="icon"
              size="compact"
              aria-label={'Actions for ' + d.config.displayName}
              className="size-8 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <Icon name="more" size={14} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[13.5rem]">
            <DropdownMenuLabel>Runtime</DropdownMenuLabel>
            <DropdownMenuItem
              onSelect={() => {
                setInspectorTab('overview');
                inspect(id);
              }}
            >
              <Icon name="device" size={14} />
              Inspect device &amp; queue
            </DropdownMenuItem>
            {compact && allowed ? (
              <DropdownMenuItem onSelect={toggle}>
                <Icon name={isActive ? 'pause' : 'play'} size={14} />
                {label}
              </DropdownMenuItem>
            ) : null}
            {isOpen(d) && can('device:stop') ? (
              <DropdownMenuItem
                onSelect={() =>
                  run(() => {
                    manager.stop(id);
                    update(id, { status: 'unopened' });
                  })
                }
              >
                <Icon name="close" size={14} />
                Stop
              </DropdownMenuItem>
            ) : null}
            {isOpen(d) && can('device:restart') ? (
              <DropdownMenuItem
                onSelect={() =>
                  run(() => {
                    manager.restart(id);
                    void registry.persist().catch(() => fail(data.store.error));
                  })
                }
              >
                <Icon name="refresh" size={14} />
                Restart
              </DropdownMenuItem>
            ) : null}

            <DropdownMenuSeparator />
            <DropdownMenuLabel>Connectivity</DropdownMenuLabel>
            {can('device:isolate') ? (
              <DropdownMenuItem
                onSelect={() =>
                  run(() => (isolated ? manager.enableTransport(id) : manager.isolateTransport(id)))
                }
              >
                <Icon name={isolated ? 'network' : 'warning'} size={14} />
                {isolated ? 'Restore transport' : 'Isolate transport'}
              </DropdownMenuItem>
            ) : null}

            <DropdownMenuSeparator />
            <DropdownMenuLabel>Management</DropdownMenuLabel>
            {can('device:update') ? (
              <DropdownMenuItem onSelect={() => setForm({ initial: d.config, id })}>
                <Icon name="edit" size={14} />
                Edit device
              </DropdownMenuItem>
            ) : null}
            {can('device:clone') && can('device:create') ? (
              <DropdownMenuItem
                disabled={!remaining}
                onSelect={() =>
                  setForm({
                    initial: {
                      ...d.config,
                      displayName: d.config.displayName.slice(0, 72) + ' (Clone)',
                    },
                  })
                }
              >
                <Icon name="copy" size={14} />
                Duplicate configuration
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    );
  }

  const renderStatus = (d: Device) => (
    <span className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium capitalize whitespace-nowrap text-[var(--foreground)]">
      <span
        aria-hidden="true"
        className={cn(
          'size-2 shrink-0 rounded-full',
          isRunning(d)
            ? 'bg-[var(--success)]'
            : d.dimensions.runtime === 'paused'
              ? 'bg-[var(--warning)]'
              : 'bg-[var(--foreground-muted)]',
        )}
      />
      {d.dimensions.runtime}
    </span>
  );

  if (selected) {
    return (
      <PageLayout variant="wide">
        <h1 className="sr-only">
          {active ? `${active.config.displayName} — Device details` : 'Device not found'}
        </h1>

        {devices.filter(isOpen).map((d) => (
          <ReplicaStorage
            key={d.identity.deviceId + d.executionGeneration}
            accountId={accountId}
            workspaceId={workspaceId}
            projectId={projectId}
            deviceId={d.identity.deviceId}
            isGuest={accountId === 'guest-local'}
            onChange={update}
          />
        ))}

        {active ? (
          <DeviceDetailView
            registry={registry}
            device={active}
            storage={storage(active)}
            activeTab={inspectorTab}
            onTabChange={setInspectorTab}
            error={error}
            remaining={remaining}
            onBack={() => inspect('')}
            onToggleRuntime={() =>
              run(() => (isRunning(active) ? manager.pause(selected) : manager.start(selected)))
            }
            onStop={() =>
              run(() => {
                manager.stop(selected);
                update(selected, { status: 'unopened' });
              })
            }
            onRestart={() =>
              run(() => {
                manager.restart(selected);
                void registry.persist().catch(() => fail(data.store.error));
              })
            }
            onToggleTransport={() =>
              run(() =>
                active.dimensions.transport === 'isolated'
                  ? manager.enableTransport(selected)
                  : manager.isolateTransport(selected),
              )
            }
            onEdit={() => setForm({ initial: active.config, id: selected })}
            onDuplicate={() =>
              setForm({
                initial: {
                  ...active.config,
                  displayName: active.config.displayName.slice(0, 72) + ' (Clone)',
                },
              })
            }
          />
        ) : (
          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5">
            <Alert
              tone="warning"
              title="Device not found"
              description="This device is no longer in the active registry."
            />
            <Button size="sm" variant="outline" onClick={() => inspect('')}>
              Back to devices
            </Button>
          </Card>
        )}

        {form ? (
          <DeviceForm
            initial={form.initial}
            id={form.id}
            remaining={remaining}
            save={registry.save}
            close={() => {
              setForm(null);
              setTab('devices');
            }}
          />
        ) : null}
      </PageLayout>
    );
  }

  return (
    <PageLayout variant="wide">
      {!isInsideProjectShell ? (
        <PageHeader
          title="Device Studio"
          {...(cloud
            ? {
                actionsClassName: 'w-full sm:w-auto',
                actions: (
                  <ProjectScopeSelector
                    workspaces={workspaces}
                    selectedWorkspace={selectorWorkspace}
                    projects={selectorProjects}
                    selectedProject={selectorProject}
                    loading={workspacesQuery.isLoading || selectorProjectsQuery.isLoading}
                    onSelectWorkspace={handleSelectWorkspace}
                    onSelectProject={handleSelectProject}
                    className="w-full sm:w-auto sm:min-w-[15rem] sm:max-w-[22rem]"
                  />
                ),
              }
            : {})}
        />
      ) : null}

      {devices.filter(isOpen).map((d) => (
        <ReplicaStorage
          key={d.identity.deviceId + d.executionGeneration}
          accountId={accountId}
          workspaceId={workspaceId}
          projectId={projectId}
          deviceId={d.identity.deviceId}
          isGuest={accountId === 'guest-local'}
          onChange={update}
        />
      ))}

      {/* Compact unified device management toolbar */}
      <Card className="flex flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3 sm:p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {cloud ? (
              <Badge tone="info" size="compact" dot className="shrink-0 whitespace-nowrap">
                Project registry
              </Badge>
            ) : (
              <Badge tone="neutral" size="compact" dot className="shrink-0 whitespace-nowrap">
                Local lab
              </Badge>
            )}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="icon"
                  size="compact"
                  aria-label="Runtime scope details"
                  className="size-6 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  <Icon name="info" size={13} />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-80 space-y-2 p-3.5 text-xs">
                <p className="font-semibold text-[var(--foreground)]">
                  Virtual device runtime scope
                </p>
                <p className="leading-relaxed text-[var(--foreground-muted)]">
                  Profiles represent logical SyncLab replicas, not OS emulators.{' '}
                  {cloud
                    ? 'Registrations persist in PostgreSQL.'
                    : 'Registrations stay isolated in this browser.'}{' '}
                  Runtime state is independent of simulated transport isolation. OPFS SQLite opens
                  when a device starts if supported by the browser.
                </p>
              </PopoverContent>
            </Popover>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {can('device:create') ? (
              <Button
                size="sm"
                aria-label="Register device"
                disabled={!remaining}
                className="h-9 min-w-9 shrink-0 rounded-full px-2.5 text-xs whitespace-nowrap min-[380px]:px-3.5 [&>span]:gap-1.5"
                onClick={() => setForm({ initial: defaults })}
              >
                <Icon name="add" size={14} />
                <span className="hidden min-[380px]:inline">
                  Register<span className="hidden sm:inline"> device</span>
                </span>
              </Button>
            ) : null}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="icon"
                  size="sm"
                  aria-label="Registry actions"
                  className="size-9 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                >
                  <Icon name="more" size={15} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[11rem]">
                <DropdownMenuItem onSelect={() => void registry.query.refetch()}>
                  <Icon name="refresh" size={14} />
                  Refresh registry
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setTab('activity')}>
                  <Icon name="clock" size={14} />
                  View activity
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {tab === 'devices' ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-nowrap sm:items-center">
            <div className="min-w-0 flex-1">
              <SearchInput
                aria-label="Search devices"
                placeholder="Search devices, profiles, or IDs…"
                value={search}
                onChange={(e) => find(e.target.value)}
                onClear={() => find('')}
              />
            </div>

            <div className="flex w-full shrink-0 flex-nowrap items-center gap-2 sm:w-auto">
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 shrink-0 rounded-full px-3 text-xs whitespace-nowrap"
                  >
                    Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="grid max-h-[75dvh] w-64 gap-3 overflow-auto p-3.5"
                >
                  {Object.entries(FILTER_FIELDS).map(([name, values]) => (
                    <label className="grid gap-1 text-xs font-medium" key={name}>
                      {name}
                      <Select
                        aria-label={name}
                        options={['all', ...values].map((value) => ({
                          value,
                          label: value[0]?.toUpperCase() + value.slice(1),
                        }))}
                        value={filters[name as keyof typeof BLANK_FILTERS]}
                        onValueChange={(v) => filter({ ...filters, [name]: v })}
                      />
                    </label>
                  ))}
                  {activeFilterCount > 0 ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="justify-center text-xs"
                      onClick={() => filter(BLANK_FILTERS)}
                    >
                      Clear filters
                    </Button>
                  ) : null}
                </PopoverContent>
              </Popover>

              <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
                <Select
                  aria-label="Sort devices"
                  options={['Name', 'Registered', 'Pending', 'Last sync'].map((value) => ({
                    value,
                    label: value,
                  }))}
                  value={sort}
                  onValueChange={order}
                />
              </div>

              <SegmentedControl
                aria-label="Device view"
                value={view}
                onValueChange={(v) => {
                  setView(v);
                  try {
                    localStorage.setItem(pref, v);
                  } catch {
                    fail('View preference could not be saved.');
                  }
                }}
                options={[
                  { value: 'grid', label: 'Grid', icon: 'apps' },
                  { value: 'list', label: 'List', icon: 'list' },
                ]}
                className="h-9 shrink-0 [&>button]:px-2.5"
              />
            </div>
          </div>
        ) : null}
      </Card>

      {error ? <Alert tone="danger" title="Action blocked" description={error} /> : null}
      {!remaining ? (
        <Alert
          tone="warning"
          title="Device quota reached"
          description="No more registrations available for this project."
        />
      ) : null}

      {/* 5 clean runtime metric cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Card className="col-span-2 flex flex-col gap-1.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:col-span-1">
          <div className="flex items-center justify-between gap-1 text-xs text-[var(--foreground-muted)]">
            <span className="truncate">Registered</span>
            <Icon name="device" size={14} className="shrink-0" />
          </div>
          <span className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {devices.length}
            <span className="text-sm font-normal text-[var(--foreground-muted)]">
              /{maxDevices}
            </span>
          </span>
          <Progress value={quotaPct} max={100} label="Registered device quota" />
        </Card>

        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-[var(--foreground-muted)]">
            <span className="truncate">Running</span>
            <Icon name="play" size={14} className="shrink-0" />
          </div>
          <span
            className={cn(
              'font-mono text-2xl font-bold tracking-tight tabular-nums',
              runningCount > 0 ? 'text-[var(--success-foreground)]' : 'text-[var(--foreground)]',
            )}
          >
            {runningCount}
          </span>
        </Card>

        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-[var(--foreground-muted)]">
            <span className="truncate">Isolated</span>
            <Icon name="warning" size={14} className="shrink-0" />
          </div>
          <span
            className={cn(
              'font-mono text-2xl font-bold tracking-tight tabular-nums',
              isolatedCount > 0 ? 'text-[var(--warning-foreground)]' : 'text-[var(--foreground)]',
            )}
          >
            {isolatedCount}
          </span>
        </Card>

        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-[var(--foreground-muted)]">
            <span className="truncate">Lab pending</span>
            <Icon name="queue" size={14} className="shrink-0" />
          </div>
          <span className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {pending}
          </span>
        </Card>

        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="flex items-center justify-between gap-1 text-xs text-[var(--foreground-muted)]">
            <span className="truncate">Lab records</span>
            <Icon name="database" size={14} className="shrink-0" />
          </div>
          <span className="font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {data.ledger.revisions.size}
          </span>
        </Card>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="scrollbar-none overflow-x-auto pb-1">
          <TabsList className="inline-flex flex-nowrap">
            {['Devices', 'Templates', 'Activity'].map((t) => (
              <TabsTrigger value={t.toLowerCase()} key={t} className="whitespace-nowrap">
                {t}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="devices" className="min-w-0 space-y-3">
          {/* Single-line quick status filter chips on mobile */}
          {devices.length > 0 ? (
            <div
              role="group"
              aria-label="Quick device status filters"
              className="scrollbar-none -mx-3.5 flex items-center gap-1.5 overflow-x-auto px-3.5 pb-0.5 sm:-mx-6 sm:px-6 md:hidden"
            >
              {STATUS_CHIPS.map((chip) => {
                const isIsolatedChip = chip.value === 'isolated';
                const selected = isIsolatedChip
                  ? filters.Transport === 'isolated'
                  : filters.Runtime === chip.value && filters.Transport === 'all';
                return (
                  <button
                    key={chip.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() =>
                      isIsolatedChip
                        ? filter({ ...filters, Runtime: 'all', Transport: 'isolated' })
                        : filter({ ...filters, Runtime: chip.value, Transport: 'all' })
                    }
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
          ) : null}

          {!matches.length ? (
            <Card className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
              <SystemStateIllustration
                kind={devices.length ? 'no-search-results' : 'empty-devices'}
                size="sm"
              />
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                {devices.length ? 'No matching devices.' : 'No registered devices.'}
              </h2>
              <p className="max-w-sm text-xs text-[var(--foreground-muted)]">
                {devices.length
                  ? 'Try adjusting your search query or clearing active filters.'
                  : cloud && registry.projectName
                    ? `Register a virtual replica in ${registry.projectName} to experiment with offline queues, transport isolation, and synchronization.`
                    : 'Register a virtual replica to experiment with offline queues, transport isolation, and synchronization.'}
              </p>
              {devices.length ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    find('');
                    filter(BLANK_FILTERS);
                  }}
                >
                  Clear filters
                </Button>
              ) : can('device:create') && remaining > 0 ? (
                <Button
                  size="sm"
                  variant="primary"
                  className="mt-1"
                  onClick={() => setForm({ initial: defaults })}
                  leadingIcon={<Icon name="add" size={14} />}
                >
                  Register first device
                </Button>
              ) : null}
            </Card>
          ) : view === 'grid' ? (
            <div className={GRID_CLASS}>
              {matches.slice(0, count).map((d) => {
                const st = storage(d);
                return (
                  <Card
                    key={d.identity.deviceId}
                    className="group relative flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--border-strong)]"
                  >
                    <div className="flex min-w-0 items-center justify-between gap-2">
                      <button
                        type="button"
                        className="min-w-0 flex-1 truncate text-left text-sm font-bold text-[var(--foreground)] after:absolute after:inset-0 focus-visible:outline-none"
                        onClick={() => {
                          setInspectorTab('overview');
                          inspect(d.identity.deviceId);
                        }}
                      >
                        {d.config.displayName}
                      </button>
                      {renderStatus(d)}
                    </div>

                    <div className="flex flex-col items-center justify-center rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/45 px-3 py-2.5">
                      <DeviceArtwork profile={d.config.profile} className="h-24 w-full" />
                      <span className="mt-1 text-[0.6875rem] font-medium capitalize text-[var(--foreground-muted)]">
                        {d.config.profile}
                      </span>
                    </div>

                    <dl className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-xs">
                      <dt className="text-[var(--foreground-muted)]">Transport</dt>
                      <dd className="text-right font-medium capitalize">
                        <Badge
                          tone={d.dimensions.transport === 'isolated' ? 'warning' : 'neutral'}
                          size="compact"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {d.dimensions.transport}
                        </Badge>
                      </dd>
                      <dt className="text-[var(--foreground-muted)]">Storage</dt>
                      <dd className="text-right">
                        <Badge
                          tone={storageTone(st.status)}
                          size="compact"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {st.status}
                        </Badge>
                      </dd>
                      <dt className="text-[var(--foreground-muted)]">Lab pending</dt>
                      <dd className="text-right font-mono font-semibold text-[var(--foreground)] tabular-nums">
                        {labPending(d)}
                      </dd>
                      <dt className="text-[var(--foreground-muted)]">Last sync</dt>
                      <dd className="truncate text-right font-mono text-[0.6875rem] text-[var(--foreground-secondary)] tabular-nums">
                        {lastSync(d) ? new Date(lastSync(d) ?? '').toLocaleTimeString() : '—'}
                      </dd>
                    </dl>

                    <div className="relative z-10 mt-auto border-t border-[var(--border)] pt-3">
                      {renderActions(d)}
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <ExpandableTable
              title={`Registered devices (${matches.length})`}
              description="Compare runtime, transport, storage readiness, and queued operations across replicas."
            >
              <Table className="min-w-[46rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap">Device</TableHead>
                    <TableHead className="whitespace-nowrap">Profile</TableHead>
                    <TableHead className="whitespace-nowrap">Runtime</TableHead>
                    <TableHead className="whitespace-nowrap">Transport</TableHead>
                    <TableHead className="whitespace-nowrap">Storage</TableHead>
                    <TableHead className="whitespace-nowrap">Lab pending</TableHead>
                    <TableHead className="whitespace-nowrap">Last sync</TableHead>
                    <TableHead className="whitespace-nowrap text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {matches.slice(0, count).map((d) => {
                    const st = storage(d);
                    return (
                      <TableRow key={d.identity.deviceId}>
                        <TableCell className="whitespace-nowrap">
                          <button
                            type="button"
                            className="flex max-w-[14rem] items-center gap-2.5 text-left font-medium text-[var(--foreground)] hover:underline"
                            onClick={() => {
                              setInspectorTab('overview');
                              inspect(d.identity.deviceId);
                            }}
                          >
                            <DeviceArtwork
                              profile={d.config.profile}
                              className="h-8 w-10 shrink-0"
                            />
                            <span className="truncate">{d.config.displayName}</span>
                          </button>
                        </TableCell>
                        <TableCell className="text-xs capitalize whitespace-nowrap">
                          {d.config.profile}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{renderStatus(d)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            tone={d.dimensions.transport === 'isolated' ? 'warning' : 'neutral'}
                            size="compact"
                            className="shrink-0 whitespace-nowrap"
                          >
                            {d.dimensions.transport}
                          </Badge>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            tone={storageTone(st.status)}
                            size="compact"
                            className="shrink-0 whitespace-nowrap"
                          >
                            {st.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                          {labPending(d)}
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap tabular-nums">
                          {lastSync(d) ? new Date(lastSync(d) ?? '').toLocaleString() : '—'}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-right">
                          <div className="inline-flex justify-end">{renderActions(d, true)}</div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </ExpandableTable>
          )}

          {matches.length > count ? (
            <div className="flex justify-center pt-1">
              <Button variant="outline" size="sm" onClick={() => show(count + 8)}>
                Show more ({matches.length - count} remaining)
              </Button>
            </div>
          ) : null}
        </TabsContent>

        <TabsContent value="templates">
          <div className={GRID_CLASS}>
            {BUILTIN_DEVICE_TEMPLATES.map((t) => (
              <Card
                key={t.templateId}
                className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm"
              >
                <div className="flex items-center justify-center rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/45 px-3 py-3">
                  <DeviceArtwork profile={t.profile} className="h-24 w-full" />
                </div>
                <div className="space-y-1">
                  <strong className="text-sm font-bold text-[var(--foreground)]">{t.name}</strong>
                  <p className="text-xs capitalize text-[var(--foreground-muted)]">
                    {t.profile} · {t.initialTransportMode} · Queue limit {t.maxQueuedOperations}
                  </p>
                </div>
                {can('device:create') ? (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={!remaining}
                    className="mt-auto w-full"
                    onClick={() =>
                      setForm({
                        initial: {
                          ...t,
                          configurationVersion: 1,
                          displayName: t.displayNamePattern,
                        },
                      })
                    }
                  >
                    Use template
                  </Button>
                ) : null}
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="activity">
          <DeviceActivity registry={registry} />
        </TabsContent>
      </Tabs>

      {form ? (
        <DeviceForm
          initial={form.initial}
          id={form.id}
          remaining={remaining}
          save={registry.save}
          close={() => {
            setForm(null);
            setTab('devices');
          }}
        />
      ) : null}
    </PageLayout>
  );
}
