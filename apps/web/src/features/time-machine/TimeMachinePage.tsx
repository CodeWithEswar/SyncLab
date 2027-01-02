import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  SIM_0028_EVENTS,
  SIM_0028_MANIFEST,
  createReplaySnapshot,
  forkExperiment,
  formatVirtualTime,
  reconstructStateAtSequence,
  verifySnapshotIntegrity,
  type ReplayEventV1,
  type ReplayManifestV1,
  type ReplaySnapshotV1,
  type ReplayVerificationStatus,
} from '@synclab/core';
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
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  FieldLabel,
  FormField,
  Icon,
  Input,
  SearchInput,
  SegmentedControl,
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
  Tooltip,
  cn,
  useToast,
} from '@synclab/ui';
import { ContextualHelpButton } from '../../components/help/ContextualHelpButton';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useAuth } from '../auth/providers/AuthProvider';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import { fetchProjectOperations, formatRelativeTime } from '../operation-studio/operations-api';
import { useProjectsQuery, useWorkspacesListQuery } from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { HistoricalTopology } from './HistoricalTopology';
import { ReplayTimeline } from './ReplayTimeline';
import {
  buildReplayFromOperations,
  fetchReplayExperiments,
  sourceKindLabel,
  type NormalizedReplayBundle,
} from './time-machine-api';

type TimeMachineMode = 'project' | 'lab';
type TimeMachineTab = 'overview' | 'events' | 'state' | 'snapshots' | 'forks';

const SPEED_OPTIONS = [
  { value: '0.25', label: '0.25×' },
  { value: '0.5', label: '0.5×' },
  { value: '1', label: '1×' },
  { value: '1.5', label: '1.5×' },
  { value: '2', label: '2×' },
  { value: '4', label: '4×' },
  { value: '8', label: '8×' },
];

const LAST_TM_PROJECT_KEY = 'synclab.timemachine.lastProject.v1';

const LAB_BUNDLE: NormalizedReplayBundle = {
  manifest: SIM_0028_MANIFEST,
  events: SIM_0028_EVENTS,
  eventMeta: new Map(),
  isLab: true,
  sourceKind: 'lab_fixture',
};

interface ForkRecord {
  readonly manifest: ReplayManifestV1;
  readonly sharedEventCount: number;
  readonly retryPolicy: string;
  readonly notes: string;
}

function readLastProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_TM_PROJECT_KEY);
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

function writeLastProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_TM_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore quota errors.
  }
}

function categoryTone(category: ReplayEventV1['category']): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  switch (category) {
    case 'response_lost':
      return 'danger';
    case 'local_mutation':
      return 'warning';
    case 'receipt_recovered':
    case 'sync_complete':
      return 'success';
    case 'dispatch':
      return 'info';
    default:
      return 'neutral';
  }
}

function formatCategory(category: string): string {
  return category.replace(/_/g, ' ');
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

export default function TimeMachinePage() {
  const outlet = useOutletContext<ShellOutletContext | undefined>();
  const navigate = useNavigate();
  const routeParams = useParams<{ workspaceSlug?: string; projectSlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();
  const { accessMode, identity, getAccessToken } = useAuth();
  const isAuth = accessMode === 'authenticated';
  const isProjectRoute = Boolean(routeParams.workspaceSlug && routeParams.projectSlug);

  const apiBaseUrl = (
    outlet?.config.VITE_API_BASE_URL ??
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
    'http://127.0.0.1:4000'
  ).replace(/\/$/, '');

  // Shared workspace & project scope
  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const lastSaved = useMemo(() => readLastProject(), []);

  const urlWsSlug = routeParams.workspaceSlug ?? searchParams.get('ws') ?? lastSaved?.workspaceSlug;
  const selectedWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (!isAuth || workspaces.length === 0) return null;
    if (urlWsSlug) {
      const found = workspaces.find((w) => w.slug === urlWsSlug || w.id === urlWsSlug);
      if (found) return found;
    }
    return workspaces[0] ?? null;
  }, [isAuth, workspaces, urlWsSlug]);

  const projectsQuery = useProjectsQuery(selectedWorkspace?.id);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const urlProjSlug =
    routeParams.projectSlug ?? searchParams.get('project') ?? lastSaved?.projectSlug;
  const selectedProject: ProjectDto | null = useMemo(() => {
    if (!selectedWorkspace || projects.length === 0) return null;
    if (urlProjSlug) {
      const found = projects.find((p) => p.slug === urlProjSlug || p.id === urlProjSlug);
      if (found) return found;
    }
    return projects[0] ?? null;
  }, [selectedWorkspace, projects, urlProjSlug]);

  // Sync resolved workspace & project into the URL on initial load so deep links match displayed scope.
  useEffect(() => {
    if (!isAuth || isProjectRoute || !selectedWorkspace || !selectedProject) return;
    const currentWs = searchParams.get('ws');
    const currentProj = searchParams.get('project');
    if (currentWs === selectedWorkspace.slug && currentProj === selectedProject.slug) return;
    writeLastProject(selectedWorkspace.slug, selectedProject.slug);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('ws', selectedWorkspace.slug);
        next.set('project', selectedProject.slug);
        return next;
      },
      { replace: true },
    );
  }, [isAuth, isProjectRoute, selectedWorkspace, selectedProject, searchParams, setSearchParams]);

  // Mode: default to Project when authenticated on a project route; Lab otherwise
  const [mode, setMode] = useState<TimeMachineMode>(() => (isAuth || isProjectRoute ? 'project' : 'lab'));
  const [activeTab, setActiveTab] = useState<TimeMachineTab>('overview');
  const [expanded, setExpanded] = useState(false);

  // Player state (strictly in-memory — never persisted on ticks!)
  const [sequence, setSequence] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [segmentProgress, setSegmentProgress] = useState(0);
  const [speed, setSpeed] = useState('1');
  const [stepMode, setStepMode] = useState(false);
  const [eventQuery, setEventQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Snapshot & verification state
  const [snapshots, setSnapshots] = useState<readonly ReplaySnapshotV1[]>([]);
  const [snapStatuses, setSnapStatuses] = useState<Record<string, ReplayVerificationStatus>>({});
  const [verifyingSnaps, setVerifyingSnaps] = useState(false);

  // Fork state
  const [forkDialogOpen, setForkDialogOpen] = useState(false);
  const [forkRetryPolicy, setForkRetryPolicy] = useState('exponential_full_jitter');
  const [forkNotes, setForkNotes] = useState('');
  const [forks, setForks] = useState<readonly ForkRecord[]>([]);
  const [lastFork, setLastFork] = useState<ForkRecord | null>(null);

  // Real project replay sources
  const sourcesQuery = useQuery({
    queryKey: queryKeys.replay.experiments(identity?.userId, selectedWorkspace?.id, selectedProject?.id),
    enabled: isAuth && Boolean(selectedWorkspace && selectedProject),
    staleTime: 20_000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !selectedWorkspace || !selectedProject) {
        return {
          projectId: '',
          experiments: [],
          recordedSources: [],
          storageStatus: 'not_enabled_live' as const,
        };
      }
      return fetchReplayExperiments(
        apiBaseUrl,
        token,
        selectedWorkspace.id,
        selectedProject.id,
        signal,
      );
    },
  });

  const opsQuery = useQuery({
    queryKey: queryKeys.sync.operations(identity?.userId, selectedWorkspace?.id, selectedProject?.id),
    enabled: isAuth && Boolean(selectedWorkspace && selectedProject),
    staleTime: 20_000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !selectedWorkspace || !selectedProject) return null;
      return fetchProjectOperations(apiBaseUrl, token, selectedWorkspace.id, selectedProject.id, {
        limit: 100,
        signal,
      });
    },
  });

  const projectBundle = useMemo(() => {
    if (!selectedProject || !opsQuery.data) return null;
    return buildReplayFromOperations(
      selectedProject.id,
      selectedProject.name,
      opsQuery.data.operations,
    );
  }, [selectedProject, opsQuery.data]);

  const activeBundle: NormalizedReplayBundle | null =
    mode === 'lab' ? LAB_BUNDLE : projectBundle;
  const events = useMemo(() => activeBundle?.events ?? [], [activeBundle]);
  const totalEvents = events.length;

  // Stop playback & reset boundary when scope/mode changes (TIME-017 isolation)
  const scopeKey = `${mode}:${selectedProject?.id ?? 'none'}:${activeBundle?.manifest.experimentId ?? 'empty'}`;
  const prevScopeRef = useRef(scopeKey);
  useEffect(() => {
    if (prevScopeRef.current !== scopeKey) {
      prevScopeRef.current = scopeKey;
      setPlaying(false);
      setSequence(1);
      setSnapshots([]);
      setSnapStatuses({});
      setForks([]);
      setLastFork(null);
    }
  }, [scopeKey]);

  // Build & SHA-256 verify snapshots for the active experiment
  useEffect(() => {
    if (!activeBundle || events.length === 0) {
      setSnapshots([]);
      setSnapStatuses({});
      return;
    }
    let cancelled = false;
    const indices = new Set<number>([0]);
    if (events.length >= 5) indices.add(Math.min(4, events.length - 1));
    if (events.length >= 10) indices.add(Math.floor(events.length / 2));

    const orderedIdx = Array.from(indices).sort((a, b) => a - b);

    void Promise.all(
      orderedIdx.map((idx) => {
        const ev = events[idx];
        if (!ev) return null;
        return createReplaySnapshot({
          snapshotId: `snap-${String(ev.sequence).padStart(2, '0')}`,
          experimentId: activeBundle.manifest.experimentId,
          sequence: ev.sequence,
          virtualTimeMs: ev.virtualTimeMs,
          state: ev.stateAfter,
        });
      }),
    ).then(async (rawList) => {
      const list = rawList.filter((s): s is ReplaySnapshotV1 => s !== null);
      if (cancelled) return;
      setSnapshots(list);

      const statuses: Record<string, ReplayVerificationStatus> = {};
      for (const snap of list) {
        statuses[snap.snapshotId] = await verifySnapshotIntegrity(snap);
      }
      if (!cancelled) setSnapStatuses(statuses);
    });

    return () => {
      cancelled = true;
    };
  }, [activeBundle, events]);

  // Overall snapshot badge status (only reports verified when ALL actually passed!)
  const overallVerification: ReplayVerificationStatus | 'pending' = useMemo(() => {
    if (snapshots.length === 0) return 'pending';
    const values = snapshots.map((s) => snapStatuses[s.snapshotId]);
    if (values.some((v) => !v)) return 'pending';
    if (values.some((v) => v === 'diverged')) return 'diverged';
    if (values.some((v) => v === 'incompatible')) return 'incompatible';
    if (values.every((v) => v === 'verified')) return 'verified';
    return 'inconclusive';
  }, [snapshots, snapStatuses]);

  // Deterministic playback scheduler honoring recorded virtual-time intervals & playback speed,
  // paired with a smooth requestAnimationFrame segment progress value (0..1) for the Play ring & playhead.
  useEffect(() => {
    if (!playing || totalEvents === 0) {
      setSegmentProgress(0);
      return;
    }
    if (sequence >= totalEvents) {
      setSegmentProgress(1);
      setPlaying(false);
      return;
    }
    const currEv = events[sequence - 1];
    const nextEv = events[sequence];
    const speedFactor = Math.max(0.25, Number(speed) || 1);

    let delayMs = 650 / speedFactor;
    if (!stepMode && currEv && nextEv) {
      const gap = nextEv.virtualTimeMs - currEv.virtualTimeMs;
      // Scale virtual interval while clamping so huge idle gaps stay watchable.
      delayMs = Math.max(120, Math.min(2000, gap / speedFactor));
    }

    const startTime = performance.now();
    let rafId = 0;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        document.documentElement.getAttribute('data-motion') === 'reduce');

    if (!reduced) {
      const tick = (now: number) => {
        const pct = Math.max(0, Math.min(1, (now - startTime) / delayMs));
        setSegmentProgress(pct);
        if (pct < 1) rafId = window.requestAnimationFrame(tick);
      };
      rafId = window.requestAnimationFrame(tick);
    }

    const timer = window.setTimeout(() => {
      setSegmentProgress(0);
      setSequence((curr) => {
        if (curr >= totalEvents) {
          setPlaying(false);
          return curr;
        }
        return curr + 1;
      });
    }, delayMs);

    return () => {
      window.clearTimeout(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [playing, sequence, totalEvents, events, speed, stepMode]);

  const seek = useCallback(
    (target: number) => {
      setPlaying(false);
      if (totalEvents === 0) return;
      setSequence(Math.max(1, Math.min(totalEvents, target)));
    },
    [totalEvents],
  );

  const togglePlay = useCallback(() => {
    if (totalEvents === 0) return;
    if (!playing && sequence >= totalEvents) {
      setSequence(1);
      setPlaying(true);
    } else {
      setPlaying((p) => !p);
    }
  }, [playing, sequence, totalEvents]);

  // Player-scoped keyboard shortcuts (ignoring inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableElement(e.target) || forkDialogOpen) return;
      if (e.key === ' ') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seek(sequence - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seek(sequence + 1);
      } else if (e.key === 'Home') {
        e.preventDefault();
        seek(1);
      } else if (e.key === 'End') {
        e.preventDefault();
        seek(totalEvents);
      } else if (e.key.toLowerCase() === 'f') {
        setExpanded((prev) => !prev);
      } else if (e.key === 'Escape' && expanded) {
        setExpanded(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, seek, sequence, totalEvents, expanded, forkDialogOpen]);

  const reconstructed = useMemo(
    () => reconstructStateAtSequence(events, snapshots, sequence),
    [events, snapshots, sequence],
  );

  const activeEvent = reconstructed.activeEvent ?? events[0] ?? null;
  const state = reconstructed.state ?? activeEvent?.stateAfter ?? null;
  const activeMeta = activeEvent ? activeBundle?.eventMeta.get(activeEvent.eventId) : undefined;

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (categoryFilter !== 'all' && ev.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        ev.source.toLowerCase().includes(q) ||
        ev.category.toLowerCase().includes(q) ||
        String(ev.sequence).includes(q)
      );
    });
  }, [events, eventQuery, categoryFilter]);

  const handleSelectWorkspace = (ws: WorkspaceSummaryDto) => {
    if (isProjectRoute) {
      navigate(`/w/${ws.slug}`);
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('ws', ws.slug);
        next.delete('project');
        return next;
      },
      { replace: true },
    );
  };

  const handleSelectProject = (ws: WorkspaceSummaryDto, proj: ProjectDto) => {
    writeLastProject(ws.slug, proj.slug);
    setMode('project');
    if (isProjectRoute) {
      navigate(`/w/${ws.slug}/p/${proj.slug}/time-machine`);
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('ws', ws.slug);
        next.set('project', proj.slug);
        return next;
      },
      { replace: true },
    );
  };

  const handleReverifySnapshots = async () => {
    if (snapshots.length === 0) return;
    setVerifyingSnaps(true);
    try {
      const next: Record<string, ReplayVerificationStatus> = {};
      for (const snap of snapshots) {
        next[snap.snapshotId] = await verifySnapshotIntegrity(snap);
      }
      setSnapStatuses(next);
      const ok = Object.values(next).every((v) => v === 'verified');
      notify({
        variant: ok ? 'success' : 'error',
        title: ok ? 'Snapshots verified' : 'Integrity mismatch detected',
        description: ok
          ? `All ${snapshots.length} snapshot SHA-256 digests match canonical state.`
          : 'One or more snapshots failed SHA-256 integrity verification.',
      });
    } finally {
      setVerifyingSnaps(false);
    }
  };

  const handleCreateFork = () => {
    if (!activeBundle || events.length === 0) return;
    const forkId = `${activeBundle.manifest.experimentId}-FORK-${sequence}`;
    const res = forkExperiment({
      parent: activeBundle.manifest,
      forkExperimentId: forkId,
      forkName: `Fork @ event ${sequence}`,
      forkBoundarySequence: sequence,
      events,
      createdAt: new Date().toISOString(),
    });
    const record: ForkRecord = {
      manifest: res.manifest,
      sharedEventCount: res.sharedEvents.length,
      retryPolicy: forkRetryPolicy,
      notes: forkNotes.trim(),
    };
    setForks((prev) => [record, ...prev.filter((f) => f.manifest.experimentId !== forkId)]);
    setLastFork(record);
    setForkDialogOpen(false);
    setForkNotes('');
    notify({
      variant: 'success',
      title: `Isolated fork created: ${forkId}`,
      description: `Parent ${activeBundle.manifest.experimentId} remains immutable.`,
    });
  };

  const handleExportJson = () => {
    if (!activeBundle) return;
    const blob = new Blob(
      [
        JSON.stringify(
          {
            manifest: activeBundle.manifest,
            events: activeBundle.events,
            snapshots,
            forks,
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `synclab-replay-${activeBundle.manifest.experimentId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const recordedSources = sourcesQuery.data?.recordedSources ?? [];

  return (
    <PageLayout variant={expanded ? 'full' : 'wide'} className="gap-4">
      <PageHeader
        title="Time Machine"
        actionsClassName="w-full sm:w-auto"
        actions={
          <div className="flex min-w-0 flex-nowrap items-center justify-end gap-2">
            {isAuth ? (
              <ProjectScopeSelector
                workspaces={workspaces}
                selectedWorkspace={selectedWorkspace}
                projects={projects}
                selectedProject={selectedProject}
                loading={workspacesQuery.isLoading || projectsQuery.isLoading}
                onSelectWorkspace={handleSelectWorkspace}
                onSelectProject={handleSelectProject}
                className="min-w-0 flex-1 sm:w-auto sm:min-w-[14rem] sm:max-w-[20rem]"
              />
            ) : null}

            <ContextualHelpButton articleId="workflow-idempotent-replay" />

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  aria-label="Time Machine actions"
                  className="h-9 w-9 shrink-0 gap-1.5 p-0 sm:w-auto sm:px-3"
                >
                  <Icon name="more" size={15} className="sm:hidden" />
                  <span className="hidden sm:inline">Actions</span>
                  <Icon name="chevronDown" size={14} className="hidden sm:inline" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>Replay tools</DropdownMenuLabel>
                <DropdownMenuItem
                  disabled={!activeBundle || events.length === 0}
                  onSelect={() => setForkDialogOpen(true)}
                >
                  <Icon name="conflict" size={14} className="mr-2" />
                  Fork experiment
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={snapshots.length === 0 || verifyingSnaps}
                  onSelect={() => void handleReverifySnapshots()}
                >
                  <Icon name="shield" size={14} className="mr-2" />
                  {verifyingSnaps ? 'Verifying…' : 'Verify snapshots'}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setExpanded((e) => !e)}>
                  <Icon name="expand" size={14} className="mr-2" />
                  {expanded ? 'Exit expanded player' : 'Expand player'}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={!activeBundle} onSelect={handleExportJson}>
                  <Icon name="download" size={14} className="mr-2" />
                  Export replay (JSON)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {/* Mode & source toolbar — balanced edge-to-edge on mobile with zero right-side gap */}
      <Card className="w-full min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3 sm:p-3.5">
        <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
          <div className="flex w-full min-w-0 items-center justify-between gap-2 sm:w-auto sm:justify-start sm:gap-2.5">
            <SegmentedControl
              aria-label="Time Machine mode"
              value={mode}
              onValueChange={(v) => setMode(v as TimeMachineMode)}
              options={[
                { value: 'project', label: 'Project' },
                { value: 'lab', label: 'Lab' },
              ]}
              className="w-fit shrink-0"
            />
            <Badge
              tone="neutral"
              size="compact"
              className="shrink-0 whitespace-nowrap"
            >
              Historical · read-only
            </Badge>
          </div>

          <div className="flex w-full shrink-0 items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <Badge
              tone={
                overallVerification === 'verified'
                  ? 'success'
                  : overallVerification === 'diverged'
                    ? 'danger'
                    : activeBundle
                      ? 'info'
                      : 'neutral'
              }
              size="compact"
              className="shrink-0 whitespace-nowrap"
            >
              {!activeBundle ? 'Read-only' : `Snapshot: ${overallVerification}`}
            </Badge>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Fork experiment"
              disabled={!activeBundle || events.length === 0}
              className="h-8 shrink-0 gap-1.5 whitespace-nowrap"
              onClick={() => setForkDialogOpen(true)}
            >
              <Icon name="conflict" size={13} />
              <span className="hidden sm:inline">Fork experiment</span>
              <span className="sm:hidden">Fork</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Project mode without recordings */}
      {mode === 'project' && (!isAuth || !selectedProject || (!opsQuery.isLoading && !projectBundle)) ? (
        <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-6">
          <EmptyState
            icon="replay"
            title={
              !isAuth
                ? 'Sign in to replay project runs'
                : !selectedProject
                  ? 'Select a project'
                  : 'No recorded events yet'
            }
            description={
              !isAuth
                ? 'Project mode replays recorded operations and experiments from your workspace. Open Lab mode to explore SIM-0028 offline.'
                : 'Push operations in Synchronization or run an experiment in Chaos Studio to replay real historical state here.'
            }
            primaryAction={
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setMode('lab')}
              >
                Open Lab (SIM-0028)
              </Button>
            }
            secondaryAction={
              isAuth && selectedWorkspace && selectedProject ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() =>
                    navigate(`/w/${selectedWorkspace.slug}/p/${selectedProject.slug}/chaos`)
                  }
                >
                  Open Chaos Studio
                </Button>
              ) : undefined
            }
          />
          {recordedSources.length > 0 ? (
            <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-4">
              <p className="text-xs font-semibold text-[var(--foreground)]">
                Other recorded sources in this project ({recordedSources.length})
              </p>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {recordedSources.slice(0, 6).map((src) => (
                  <div
                    key={`${src.sourceKind}:${src.sourceId}`}
                    className="flex flex-col gap-1 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone="neutral" size="sm">
                        {sourceKindLabel(src.sourceKind)}
                      </Badge>
                      <span className="text-[11px] text-[var(--foreground-muted)]">
                        {formatRelativeTime(src.createdAt)}
                      </span>
                    </div>
                    <p className="truncate font-medium text-[var(--foreground)]">{src.name}</p>
                    <p className="font-mono text-[11px] text-[var(--foreground-muted)]">
                      {src.status} · {src.eventCount} items
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
      ) : activeBundle && state ? (
        <>
          {/* Unified video-player replay card */}
          <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
            {/* Player header */}
            <div className="flex min-w-0 items-start justify-between gap-2.5">
              <div className="min-w-0 space-y-0.5">
                <h2 className="truncate text-sm font-semibold text-[var(--foreground)] sm:text-base">
                  {activeBundle.manifest.name}
                </h2>
                <p
                  className="truncate font-mono text-[11px] text-[var(--foreground-muted)]"
                  title={`${activeBundle.manifest.experimentId} · ${events.length} events`}
                >
                  {activeBundle.manifest.experimentId.length > 18
                    ? `${activeBundle.manifest.experimentId.slice(0, 14)}…`
                    : activeBundle.manifest.experimentId}{' '}
                  · {events.length} event{events.length === 1 ? '' : 's'} ·{' '}
                  {activeBundle.isLab
                    ? 'Lab fixture'
                    : sourceKindLabel(
                        activeBundle.sourceKind === 'lab_fixture'
                          ? 'sync_operations'
                          : activeBundle.sourceKind,
                      )}
                </p>
              </div>
              <Badge tone="info" size="compact" className="shrink-0 whitespace-nowrap font-mono tabular-nums">
                Event {sequence}/{events.length}
              </Badge>
            </div>

            {/* Dynamic SVG historical topology */}
            <HistoricalTopology
              isLab={activeBundle.isLab}
              state={state}
              activeEvent={activeEvent}
              eventMeta={activeMeta}
            />

            {/* Interactive event-aware timeline */}
            <ReplayTimeline
              events={events}
              snapshots={snapshots}
              sequence={sequence}
              segmentProgress={playing ? segmentProgress : 0}
              onSeek={seek}
            />

            {/* Centered video-style playback controls */}
            <div className="flex flex-col items-center justify-between gap-3 border-t border-[var(--border)] pt-3.5 sm:flex-row">
              {/* Left: Step mode toggle */}
              <div className="flex w-full items-center justify-between gap-2 sm:w-auto">
                <Button
                  type="button"
                  size="sm"
                  variant={stepMode ? 'primary' : 'secondary'}
                  aria-pressed={stepMode}
                  onClick={() => setStepMode((s) => !s)}
                  className="h-8 gap-1.5 text-xs"
                >
                  <Icon name="activity" size={13} />
                  {stepMode ? 'Step mode' : 'Virtual time'}
                </Button>

                <div className="flex items-center gap-1.5 sm:hidden">
                  <span className="text-[11px] text-[var(--foreground-muted)]">Speed</span>
                  <div className="w-20">
                    <Select
                      aria-label="Playback speed mobile"
                      value={speed}
                      onValueChange={setSpeed}
                      options={SPEED_OPTIONS}
                    />
                  </div>
                </div>
              </div>

              {/* Center: Distinct icon transport controls */}
              <div className="flex items-center justify-center gap-1.5">
                <Tooltip content="Jump to start (Home)">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label="Start"
                    disabled={sequence <= 1}
                    onClick={() => seek(1)}
                    className="size-9 min-h-0 rounded-full p-0"
                  >
                    <Icon name="skipStart" size={15} />
                  </Button>
                </Tooltip>

                <Tooltip content="Previous event (←)">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label="Previous"
                    disabled={sequence <= 1}
                    onClick={() => seek(sequence - 1)}
                    className="size-9 min-h-0 rounded-full p-0"
                  >
                    <Icon name="arrowLeft" size={16} />
                  </Button>
                </Tooltip>

                {/* Primary Play / Pause with live circular progress ring */}
                {(() => {
                  const radius = 24;
                  const circumference = 2 * Math.PI * radius;
                  const overallRatio =
                    totalEvents > 1 ? (sequence - 1 + (playing ? segmentProgress : 0)) / (totalEvents - 1) : 1;
                  const clamped = Math.max(0, Math.min(1, overallRatio));
                  const dashOffset = circumference * (1 - clamped);
                  const segOffset = circumference * (1 - (playing ? segmentProgress : clamped));
                  return (
                    <div className="relative inline-flex size-[54px] shrink-0 items-center justify-center">
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 54 54"
                        className="pointer-events-none absolute inset-0 size-[54px] -rotate-90"
                      >
                        <circle
                          cx="27"
                          cy="27"
                          r={radius}
                          fill="none"
                          stroke="var(--border)"
                          strokeWidth="2.5"
                        />
                        <circle
                          cx="27"
                          cy="27"
                          r={radius}
                          fill="none"
                          stroke={playing ? 'var(--interactive-outline)' : 'var(--foreground-muted)'}
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          strokeDasharray={circumference}
                          strokeDashoffset={playing ? segOffset : dashOffset}
                          opacity={playing ? 1 : 0.55}
                        />
                      </svg>
                      <Tooltip content={playing ? 'Pause (Space)' : sequence >= totalEvents ? 'Replay from start (Space)' : 'Play (Space)'}>
                        <Button
                          type="button"
                          size="sm"
                          aria-label={playing ? 'Pause' : 'Play'}
                          onClick={togglePlay}
                          className="size-10 min-h-0 rounded-full p-0 shadow-sm"
                        >
                          <Icon name={playing ? 'pause' : 'play'} size={17} />
                        </Button>
                      </Tooltip>
                    </div>
                  );
                })()}

                <Tooltip content="Next event (→)">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label="Next"
                    disabled={sequence >= totalEvents}
                    onClick={() => seek(sequence + 1)}
                    className="size-9 min-h-0 rounded-full p-0"
                  >
                    <Icon name="arrowRight" size={16} />
                  </Button>
                </Tooltip>

                <Tooltip content="Jump to end (End)">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label="End"
                    disabled={sequence >= totalEvents}
                    onClick={() => seek(totalEvents)}
                    className="size-9 min-h-0 rounded-full p-0"
                  >
                    <Icon name="skipEnd" size={15} />
                  </Button>
                </Tooltip>
              </div>

              {/* Right: Speed + expand (desktop) */}
              <div className="hidden items-center gap-2 sm:flex">
                <div className="w-24">
                  <Select
                    aria-label="Playback speed"
                    value={speed}
                    onValueChange={setSpeed}
                    options={SPEED_OPTIONS}
                  />
                </div>
                <Tooltip content={expanded ? 'Exit expanded (F)' : 'Expand player (F)'}>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label={expanded ? 'Exit expanded player' : 'Expand player'}
                    onClick={() => setExpanded((e) => !e)}
                    className="size-9 min-h-0 rounded-full p-0"
                  >
                    <Icon name="expand" size={14} />
                  </Button>
                </Tooltip>
              </div>
            </div>
          </Card>

          {lastFork ? (
            <Alert
              tone="success"
              title={`Isolated fork created: ${lastFork.manifest.experimentId}`}
              description={`Parent ${lastFork.manifest.parentExperimentId} remains immutable. Fork shares events 1..${lastFork.manifest.forkBoundarySequence} (${lastFork.retryPolicy}).`}
            />
          ) : null}

          {/* 5 Responsive Inspection Tabs */}
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as TimeMachineTab)}
            className="min-w-0 space-y-4"
          >
            <div className="scrollbar-none -mx-1 overflow-x-auto px-1 pb-1">
              <TabsList className="w-max min-w-full justify-start sm:w-auto sm:min-w-0">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="events">Events ({events.length})</TabsTrigger>
                <TabsTrigger value="state">Replica State</TabsTrigger>
                <TabsTrigger value="snapshots">Snapshots ({snapshots.length})</TabsTrigger>
                <TabsTrigger value="forks">Forks ({forks.length})</TabsTrigger>
              </TabsList>
            </div>

            {/* Tab 1: Overview */}
            <TabsContent value="overview" className="space-y-3">
              {activeEvent ? (
                <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone={categoryTone(activeEvent.category)} size="sm">
                        {formatCategory(activeEvent.category)}
                      </Badge>
                      <h2 className="text-sm font-semibold text-[var(--foreground)]">
                        {activeEvent.title}
                      </h2>
                    </div>
                    <span className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                      {formatVirtualTime(activeEvent.virtualTimeMs)}
                    </span>
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                    {activeEvent.description}
                  </p>
                  <div className="grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-3 text-xs sm:grid-cols-4">
                    <div>
                      <span className="block text-[11px] text-[var(--foreground-muted)]">
                        Snapshot restored
                      </span>
                      <span className="font-mono font-medium text-[var(--foreground)]">
                        {reconstructed.snapshotUsed?.snapshotId ?? 'none'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[var(--foreground-muted)]">
                        Applied forward
                      </span>
                      <span className="font-mono font-medium text-[var(--foreground)] tabular-nums">
                        {reconstructed.appliedEventCount} event
                        {reconstructed.appliedEventCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[var(--foreground-muted)]">
                        Source
                      </span>
                      <span className="font-mono font-medium text-[var(--foreground)]">
                        {activeEvent.source}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[11px] text-[var(--foreground-muted)]">
                        Boundary note
                      </span>
                      <span className="font-medium text-[var(--foreground)]">{state.note}</span>
                    </div>
                  </div>
                </Card>
              ) : null}
            </TabsContent>

            {/* Tab 2: Searchable Event Stream */}
            <TabsContent value="events" className="space-y-3">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <SearchInput
                    aria-label="Filter recorded events"
                    placeholder="Filter events by title, source, or sequence…"
                    value={eventQuery}
                    onChange={(e) => setEventQuery(e.target.value)}
                    onClear={() => setEventQuery('')}
                  />
                </div>
                <div className="w-full sm:w-48">
                  <Select
                    aria-label="Filter by event category"
                    value={categoryFilter}
                    onValueChange={setCategoryFilter}
                    options={[
                      { value: 'all', label: 'All categories' },
                      { value: 'experiment_init', label: 'Initialization' },
                      { value: 'local_mutation', label: 'Local mutation' },
                      { value: 'dispatch', label: 'Dispatch' },
                      { value: 'response_lost', label: 'Fault / lost ACK' },
                      { value: 'receipt_recovered', label: 'Receipt recovered' },
                      { value: 'sync_complete', label: 'Sync complete' },
                    ]}
                  />
                </div>
              </div>

              {/* Mobile event cards */}
              <div className="grid gap-2 md:hidden">
                {filteredEvents.map((ev) => (
                  <Card
                    key={ev.eventId}
                    className={cn(
                      'flex flex-col gap-2 rounded-[var(--radius-panel)] border p-3 text-xs',
                      ev.sequence === sequence
                        ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)]/15'
                        : 'border-[var(--border)] bg-[var(--card)]',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
                        #{ev.sequence} · {formatVirtualTime(ev.virtualTimeMs)}
                      </span>
                      <Badge tone={categoryTone(ev.category)} size="sm">
                        {formatCategory(ev.category)}
                      </Badge>
                    </div>
                    <p className="font-medium text-[var(--foreground)]">{ev.title}</p>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--foreground-muted)]">
                        Source: {ev.source}
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant={ev.sequence === sequence ? 'primary' : 'secondary'}
                        className="h-7 px-3 text-[11px]"
                        onClick={() => seek(ev.sequence)}
                      >
                        {ev.sequence === sequence ? 'Active' : 'Seek'}
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Seq</TableHead>
                      <TableHead>Virtual Time</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead>Event</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredEvents.map((ev) => (
                      <TableRow
                        key={ev.eventId}
                        className={
                          ev.sequence === sequence ? 'bg-[var(--selected-background)]/20' : ''
                        }
                      >
                        <TableCell className="font-mono text-xs tabular-nums">
                          {ev.sequence}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums">
                          {formatVirtualTime(ev.virtualTimeMs)}
                        </TableCell>
                        <TableCell>
                          <Badge tone={categoryTone(ev.category)} size="sm">
                            {formatCategory(ev.category)}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{ev.source}</TableCell>
                        <TableCell className="text-xs font-medium text-[var(--foreground)]">
                          {ev.title}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            size="sm"
                            variant={ev.sequence === sequence ? 'primary' : 'secondary'}
                            className="h-7 px-3 text-xs"
                            onClick={() => seek(ev.sequence)}
                          >
                            {ev.sequence === sequence ? 'Active' : 'Seek'}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </TabsContent>

            {/* Tab 3: Replica State */}
            <TabsContent value="state" className="space-y-3">
              <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Historical state at event #{sequence}
                </h2>
                <dl className="grid grid-cols-1 gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-3">
                  {(
                    activeBundle.isLab
                      ? [
                          ['Device Alpha inventory', String(state.alpha)],
                          ['Device Beta inventory', String(state.beta)],
                          ['Authoritative server', String(state.server)],
                          ['Pending outbox ops', String(state.pendingOps)],
                          ['Lost ACK pending', state.lostAckPending ? 'Yes' : 'No'],
                          ['Boundary note', state.note],
                          ['CRDT internal state', 'Not recorded'],
                          ['Network jitter policy', 'Not recorded'],
                        ]
                      : [
                          ['Cumulative applied ops', String(state.server)],
                          ['Pending ops at boundary', String(state.pendingOps)],
                          ['Flagged conflicts/rejects', String(state.beta)],
                          ['Operation ID', activeMeta?.operationId ?? 'Not recorded'],
                          ['Collection', activeMeta?.collectionName ?? 'Not recorded'],
                          ['Record ID', activeMeta?.recordId ?? 'Not recorded'],
                          ['Revision', activeMeta?.revision != null ? String(activeMeta.revision) : 'Not recorded'],
                          ['Origin device', activeMeta?.deviceId ?? 'Not recorded'],
                          ['Local SQLite snapshot', 'Not recorded'],
                        ]
                  ).map(([label, value]) => (
                    <div
                      key={label}
                      className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3"
                    >
                      <dt className="text-[11px] text-[var(--foreground-muted)]">{label}</dt>
                      <dd className="mt-1 font-mono font-medium text-[var(--foreground)] [overflow-wrap:anywhere]">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              </Card>
            </TabsContent>

            {/* Tab 4: Snapshots */}
            <TabsContent value="snapshots" className="space-y-3">
              <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
                <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                  Verified SHA-256 snapshots
                </h2>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  aria-label="Verify integrity"
                  loading={verifyingSnaps}
                  loadingText="Verifying…"
                  className="h-8 shrink-0 gap-1.5 whitespace-nowrap"
                  onClick={() => void handleReverifySnapshots()}
                >
                  <Icon name="shield" size={13} />
                  <span className="hidden sm:inline">Verify integrity</span>
                  <span className="sm:hidden">Verify</span>
                </Button>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {snapshots.map((snap) => {
                  const status = snapStatuses[snap.snapshotId] ?? 'inconclusive';
                  return (
                    <Card
                      key={snap.snapshotId}
                      className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-mono text-sm font-semibold text-[var(--foreground)]">
                            {snap.snapshotId}
                          </p>
                          <p className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                            Seq #{snap.sequence} · {formatVirtualTime(snap.virtualTimeMs)} · v
                            {snap.formatVersion}
                          </p>
                        </div>
                        <Badge
                          tone={
                            status === 'verified'
                              ? 'success'
                              : status === 'diverged'
                                ? 'danger'
                                : 'warning'
                          }
                          size="sm"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {status}
                        </Badge>
                      </div>

                      <CopyableValue
                        value={snap.checksumSha256}
                        displayValue={`${snap.checksumSha256.slice(0, 16)}…`}
                        label={`Copy SHA-256 for ${snap.snapshotId}`}
                        className="w-full justify-between rounded-full px-3 py-1 text-[11px]"
                      />

                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-8 whitespace-nowrap"
                          onClick={() => seek(snap.sequence)}
                        >
                          <span className="hidden sm:inline">Jump to boundary</span>
                          <span className="sm:hidden">Jump here</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-8 whitespace-nowrap"
                          onClick={() => {
                            seek(snap.sequence);
                            setForkDialogOpen(true);
                          }}
                        >
                          Fork here
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </TabsContent>

            {/* Tab 5: Forks */}
            <TabsContent value="forks" className="space-y-3">
              <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
                <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                  Isolated experiment forks
                </h2>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 shrink-0 gap-1.5 whitespace-nowrap"
                  onClick={() => setForkDialogOpen(true)}
                >
                  <Icon name="conflict" size={13} />
                  <span className="hidden sm:inline">Create fork at #{sequence}</span>
                  <span className="sm:hidden">Fork #{sequence}</span>
                </Button>
              </div>

              {forks.length === 0 ? (
                <EmptyState
                  icon="conflict"
                  title="No forks created in this session"
                  description="Create an isolated branch from any verified event boundary to compare alternative retry or network policies without touching parent history."
                />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {forks.map((fk) => (
                    <Card
                      key={fk.manifest.experimentId}
                      className="space-y-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate font-mono text-sm font-semibold text-[var(--foreground)]">
                          {fk.manifest.experimentId}
                        </p>
                        <Badge tone="info" size="sm">
                          boundary #{fk.manifest.forkBoundarySequence}
                        </Badge>
                      </div>
                      <p className="text-[var(--foreground-muted)]">
                        Parent: <code className="font-mono">{fk.manifest.parentExperimentId}</code>{' '}
                        (immutable) · Shared events: {fk.sharedEventCount}
                      </p>
                      <p className="text-[var(--foreground-muted)]">
                        Retry policy: <code className="font-mono">{fk.retryPolicy}</code>
                      </p>
                      {fk.notes ? (
                        <p className="text-[var(--foreground)]">{fk.notes}</p>
                      ) : null}
                    </Card>
                  ))}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </>
      ) : null}

      {/* Fork configuration Dialog */}
      <Dialog open={forkDialogOpen} onOpenChange={setForkDialogOpen}>
        <DialogContent
          title="Fork isolated experiment"
          description={`Creates a separate branch sharing events 1..${sequence}. Parent history and live project records are never modified.`}
        >
          <div className="space-y-4">
            <FormField>
              <FieldLabel htmlFor="tm-fork-retry">Alternative retry policy</FieldLabel>
              <Select
                id="tm-fork-retry"
                value={forkRetryPolicy}
                onValueChange={setForkRetryPolicy}
                options={[
                  { value: 'exponential_full_jitter', label: 'Exponential backoff (full jitter)' },
                  { value: 'equal_jitter', label: 'Equal jitter' },
                  { value: 'fixed_interval', label: 'Fixed 2s retry interval' },
                  { value: 'immediate_retry', label: 'Immediate retry (control)' },
                ]}
              />
            </FormField>

            <FormField>
              <FieldLabel htmlFor="tm-fork-notes">Hypothesis / notes (optional)</FieldLabel>
              <Input
                id="tm-fork-notes"
                placeholder="e.g., Verify receipt recovery under tighter retry cap"
                value={forkNotes}
                onChange={(e) => setForkNotes(e.target.value)}
              />
            </FormField>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setForkDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={handleCreateFork}>
                Create isolated fork
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
