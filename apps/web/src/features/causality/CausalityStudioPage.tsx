import { DEVICE_COLORS } from './device-colors';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  DEFAULT_CLOCK_BOUNDS,
  HlcClockAnomalyError,
  compareLamportDisplayOrder,
  compareVectorClocksDetailed,
  createVectorClock,
  incrementVectorClock,
  observeHlc,
  observeLamport,
  observeVectorClock,
  tickHlc,
  tickLamport,
  type CausalRelationship,
  type HybridTimestamp,
  type VectorClock,
} from '@synclab/algorithms';
import { LocalReplicaEvidence } from '../devices/LocalReplicaEvidence';
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  FieldLabel,
  FormField,
  Icon,
  Input,
  KeyValueList,
  PanelBody,
  PanelHeader,
  SegmentedControl,
  Select,
  Skeleton,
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
import { ContextualHelpButton } from '../../components/help/ContextualHelpButton';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { queryKeys } from '../../lib/realtime/query-keys';

import { useAuth } from '../auth/providers/AuthProvider';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import { fetchProjectDeviceOptions, formatRelativeTime } from '../operation-studio/operations-api';
import { useProjectsQuery, useWorkspacesListQuery } from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import {
  CausalEventGraph,
  type CausalGraphEdge,
  type CausalGraphEvent,
  type CausalGraphLane,
} from './CausalEventGraph';
import { IsometricDeviceSvg, type IsometricDeviceKind } from './IsometricDeviceSvg';
import './causality.css';
import { fetchProjectCausality } from './causality-api';

type CausalityMode = 'project' | 'lab';
type CausalityTab = 'overview' | 'vector' | 'lamport' | 'hlc' | 'compare' | 'diagnostics';
type LabReplica = 'A' | 'B' | 'C';

const VALID_TABS: readonly CausalityTab[] = [
  'overview',
  'vector',
  'lamport',
  'hlc',
  'compare',
  'diagnostics',
];

const LAST_CAUSALITY_PROJECT_KEY = 'synclab.causality.lastProject.v1';
const LAB_REPLICAS: readonly {
  readonly id: LabReplica;
  readonly label: string;
  readonly role: string;
  readonly deviceKind: IsometricDeviceKind;
  readonly accent: 'blue' | 'emerald' | 'amber';
}[] = [
  { id: 'A', label: 'Field tablet', role: 'Replica A', deviceKind: 'tablet', accent: 'blue' },
  { id: 'B', label: 'Desktop', role: 'Replica B', deviceKind: 'desktop', accent: 'emerald' },
  { id: 'C', label: 'Mobile', role: 'Replica C', deviceKind: 'mobile', accent: 'amber' },
];

const REPLICA_SELECT_OPTIONS = LAB_REPLICAS.map((r) => ({
  value: r.id,
  label: `${r.id} · ${r.label.replace('Field tablet', 'Tablet')}`,
}));

interface PendingMessage {
  readonly id: string;
  readonly from: LabReplica;
  readonly to: LabReplica;
  readonly sendEventId: string;
  readonly vectorSnapshot: VectorClock;
  readonly seq: number;
}

interface VecLabState {
  readonly clocks: Readonly<Record<LabReplica, VectorClock>>;
  readonly events: readonly CausalGraphEvent[];
  readonly edges: readonly CausalGraphEdge[];
  readonly pendingMessages: readonly PendingMessage[];
  readonly nextSeq: number;
  readonly nextMsgId: number;
}

function createInitialVecLabState(): VecLabState {
  return {
    clocks: {
      A: createVectorClock(),
      B: createVectorClock(),
      C: createVectorClock(),
    },
    events: [],
    edges: [],
    pendingMessages: [],
    nextSeq: 1,
    nextMsgId: 1,
  };
}

interface LamportLabState {
  readonly clocks: Readonly<Record<LabReplica, bigint>>;
  readonly events: readonly CausalGraphEvent[];
  readonly edges: readonly CausalGraphEdge[];
  readonly nextSeq: number;
  readonly nextMsgId: number;
}

function createInitialLamportState(): LamportLabState {
  return {
    clocks: { A: 0n, B: 0n, C: 0n },
    events: [],
    edges: [],
    nextSeq: 1,
    nextMsgId: 1,
  };
}

function readLastProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_CAUSALITY_PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as { workspaceSlug?: unknown }).workspaceSlug === 'string' &&
      typeof (parsed as { projectSlug?: unknown }).projectSlug === 'string'
    ) {
      return {
        workspaceSlug: (parsed as { workspaceSlug: string }).workspaceSlug,
        projectSlug: (parsed as { projectSlug: string }).projectSlug,
      };
    }
  } catch {
    // Ignore storage access errors in restricted browsers.
  }
  return null;
}

function writeLastProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_CAUSALITY_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore storage errors.
  }
}

function formatVec(vc: VectorClock): string {
  return `[${(vc.get('A') ?? 0n).toString()}, ${(vc.get('B') ?? 0n).toString()}, ${(vc.get('C') ?? 0n).toString()}]`;
}

function formatCausalContextCompact(ctx: Record<string, unknown> | null): string {
  if (!ctx) return 'legacy / unknown';
  const lamport = typeof ctx['lamport'] === 'string' ? `L=${ctx['lamport']}` : null;
  const vec = ctx['vector'];
  if (vec && typeof vec === 'object' && !Array.isArray(vec)) {
    const entries = Object.entries(vec as Record<string, unknown>)
      .slice(0, 3)
      .map(([k, v]) => `${k.slice(0, 4)}:${String(v)}`);
    if (entries.length > 0) {
      return `{${entries.join(', ')}}`;
    }
    return lamport ? `${lamport} · {}` : '{}';
  }
  return lamport ?? 'v1 metadata';
}

function toneForRel(rel: CausalRelationship) {
  if (rel === 'concurrent') return 'warning' as const;
  if (rel === 'before' || rel === 'after') return 'success' as const;
  return 'neutral' as const;
}

function inferDeviceKind(deviceType: string | null | undefined, idx: number): IsometricDeviceKind {
  const lower = (deviceType ?? '').toLowerCase();
  if (lower.includes('mobile') || lower.includes('phone')) return 'mobile';
  if (lower.includes('tablet')) return 'tablet';
  if (lower.includes('server') || lower.includes('cloud')) return 'server';
  if (lower.includes('desktop') || lower.includes('web') || lower.includes('browser')) {
    return 'desktop';
  }
  const cycle: readonly IsometricDeviceKind[] = ['tablet', 'desktop', 'mobile', 'virtual'];
  return cycle[idx % cycle.length] ?? 'virtual';
}

function parseNonNegBigInt(raw: string): bigint {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return 0n;
  try {
    return BigInt(trimmed);
  } catch {
    return 0n;
  }
}

function ReplicaClocks({
  vector,
  lamport,
  onTick,
}: {
  readonly onTick: (id: LabReplica) => void;
} & (
  | { vector: VecLabState['clocks']; lamport?: never }
  | { vector?: never; lamport: LamportLabState['clocks'] }
)) {
  return (
    <div className="replica-clocks">
      {LAB_REPLICAS.map((r) => (
        <Card key={r.id} className="replica-card">
          <IsometricDeviceSvg kind={r.deviceKind} accent={r.accent} size={80} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2">
              <span className="text-xs font-bold" style={{ color: DEVICE_COLORS[r.accent] }}>
                {r.role}
              </span>
              <span className="text-xs text-[var(--foreground-muted)]">{r.label}</span>
            </div>
            <div className="mt-1 break-all font-mono text-xl font-bold tracking-tight tabular-nums">
              {vector ? (
                <>
                  <span className="sr-only">{formatVec(vector[r.id])}</span>
                  <span aria-hidden="true" className="text-[var(--foreground-muted)]">
                    [
                    {LAB_REPLICAS.map((source, index) => (
                      <span key={source.id}>
                        {index ? ', ' : ''}
                        <span style={{ color: DEVICE_COLORS[source.accent] }}>
                          {String(vector[r.id].get(source.id) ?? 0n)}
                        </span>
                      </span>
                    ))}
                    ]
                  </span>
                </>
              ) : (
                `L = ${lamport[r.id]}`
              )}
            </div>
          </div>
          <Button
            size="sm"
            title={vector ? `Local event (${r.id})` : `Tick ${r.id}`}
            variant="secondary"
            onClick={() => onTick(r.id)}
            aria-label={vector ? `Local event (${r.id})` : `Tick ${r.id}`}
          >
            <Icon name="add" size={14} />
            <span className="replica-action">{vector ? 'Local event' : 'Tick'}</span>
          </Button>
        </Card>
      ))}
    </div>
  );
}

export default function CausalityStudioPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const routeParams = useParams<{ workspaceSlug?: string; projectSlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const outlet = useOutletContext<ShellOutletContext | undefined>();
  const { status: authStatus, identity, getAccessToken } = useAuth();
  const isAuth = authStatus === 'authenticated';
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

  const [overviewMode, setOverviewMode] = useState<CausalityMode>(() =>
    isProjectRoute || isAuth ? 'project' : 'lab',
  );

  // Deep-linked tab state
  const tabParam = searchParams.get('tab') as CausalityTab | null;
  const [activeTab, setActiveTab] = useState<CausalityTab>(() =>
    tabParam && VALID_TABS.includes(tabParam) ? tabParam : isProjectRoute ? 'overview' : 'vector',
  );

  // Only the overview can show project evidence. Clock tools always use isolated state.
  const studioMode = activeTab === 'overview' ? overviewMode : 'lab';
  const handleTabChange = (nextTab: string) => {
    if (!VALID_TABS.includes(nextTab as CausalityTab)) return;
    const t = nextTab as CausalityTab;
    setActiveTab(t);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('tab', t);
        return next;
      },
      { replace: true },
    );
  };

  const changeMode = (mode: CausalityMode) => {
    if (mode === studioMode) return;
    setOverviewMode(mode);
    handleTabChange(mode === 'project' ? 'overview' : 'vector');
  };

  // Sync resolved workspace & project into URL on initial load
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

  // Contextual dialogs
  const [safetyDialogOpen, setSafetyDialogOpen] = useState(false);

  // Project-scoped queries
  const causalityQuery = useQuery({
    queryKey: queryKeys.causality.snapshot(
      identity?.userId,
      selectedWorkspace?.id,
      selectedProject?.id,
    ),
    enabled: studioMode === 'project' && isAuth && Boolean(selectedWorkspace && selectedProject),
    staleTime: 15_000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !selectedWorkspace || !selectedProject) {
        return null;
      }
      return fetchProjectCausality(
        apiBaseUrl,
        token,
        selectedWorkspace.id,
        selectedProject.id,
        60,
        signal,
      );
    },
  });

  const devicesQuery = useQuery({
    queryKey: ['causality-devices', identity?.userId, selectedWorkspace?.id, selectedProject?.id],
    enabled: studioMode === 'project' && isAuth && Boolean(selectedWorkspace && selectedProject),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !selectedWorkspace || !selectedProject) return [];
      return fetchProjectDeviceOptions(
        apiBaseUrl,
        token,
        selectedWorkspace.id,
        selectedProject.id,
        signal,
      );
    },
  });

  // Scope selectors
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
        next.delete('replica');
        return next;
      },
      { replace: true },
    );
  };

  const handleSelectProject = (ws: WorkspaceSummaryDto, proj: ProjectDto) => {
    writeLastProject(ws.slug, proj.slug);
    setOverviewMode('project');
    setActiveTab('overview');
    if (isProjectRoute) {
      navigate(`/w/${ws.slug}/p/${proj.slug}/causality`);
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('ws', ws.slug);
        next.set('project', proj.slug);
        next.delete('replica');
        next.set('tab', 'overview');
        return next;
      },
      { replace: true },
    );
  };

  const handleNavigateStudioTarget = useCallback(
    (target: 'operations' | 'conflicts' | 'devices' | 'storage') => {
      const base =
        selectedWorkspace && selectedProject
          ? `/w/${selectedWorkspace.slug}/p/${selectedProject.slug}`
          : '';
      const pathMap = {
        operations: `${base}/operations`,
        conflicts: `${base}/conflicts`,
        devices: `${base}/devices`,
        storage: `${base}/storage`,
      } as const;
      navigate(pathMap[target]);
    },
    [navigate, selectedWorkspace, selectedProject],
  );

  // =========================================================================
  // 1. VECTOR CLOCK LAB (single atomic state object — zero StrictMode double-log,
  //    correct send-event clock increment!)
  // =========================================================================
  const [vecLab, setVecLab] = useState<VecLabState>(() => createInitialVecLabState());
  const [vecSender, setVecSender] = useState<LabReplica>('A');
  const [vecReceiver, setVecReceiver] = useState<LabReplica>('B');
  const [scenarioVersion, setScenarioVersion] = useState(0);
  const [selectedGraphEventId, setSelectedGraphEventId] = useState<string | null>(null);

  const handleVecLocalEvent = (r: LabReplica) => {
    setVecLab((prev) => {
      const before = prev.clocks[r];
      const nextVec = incrementVectorClock(before, r);
      const evId = `vec-ev-${prev.nextSeq}`;
      const ev: CausalGraphEvent = {
        id: evId,
        laneId: r,
        seq: prev.nextSeq,
        kind: 'local',
        title: `Device ${r}: local event`,
        clockText: formatVec(nextVec),
        prevClockText: formatVec(before),
        clockVersion: 1,
        algorithm: 'vector',
        timestamp: new Date().toISOString(),
        detailNote: `Incremented component ${r} via incrementVectorClock().`,
      };
      return {
        ...prev,
        clocks: { ...prev.clocks, [r]: nextVec },
        events: [...prev.events, ev],
        nextSeq: prev.nextSeq + 1,
      };
    });
  };

  const handleVecSendMessage = (delivery: 'delivered' | 'pending' | 'dropped') => {
    if (vecSender === vecReceiver) return;
    setVecLab((prev) => {
      const msgId = `msg-${prev.nextMsgId}`;
      const sendSeq = prev.nextSeq;
      const sendBefore = prev.clocks[vecSender];
      // Conventional vector clock send semantics: sender ALWAYS advances before sending.
      const afterSend = incrementVectorClock(sendBefore, vecSender);
      const sendEvId = `vec-ev-${sendSeq}`;
      const sendEvent: CausalGraphEvent = {
        id: sendEvId,
        laneId: vecSender,
        seq: sendSeq,
        kind: 'send',
        title: `Send ${vecSender} → ${vecReceiver}`,
        clockText: formatVec(afterSend),
        prevClockText: formatVec(sendBefore),
        clockVersion: 1,
        algorithm: 'vector',
        messageId: msgId,
        deliveryStatus: delivery,
        timestamp: new Date().toISOString(),
        detailNote:
          delivery === 'delivered'
            ? 'Sender clock incremented and context delivered.'
            : delivery === 'pending'
              ? 'Sender clock incremented; message queued in transit without a receive event.'
              : 'Sender clock incremented; message dropped in transit — receiver clock unchanged.',
      };

      if (delivery !== 'delivered') {
        const edge: CausalGraphEdge = {
          id: `edge-${msgId}`,
          fromEventId: sendEvId,
          toEventId: null,
          fromLaneId: vecSender,
          toLaneId: vecReceiver,
          status: delivery,
          label: msgId,
        };
        const pendingItem: PendingMessage | null =
          delivery === 'pending'
            ? {
                id: msgId,
                from: vecSender,
                to: vecReceiver,
                sendEventId: sendEvId,
                vectorSnapshot: afterSend,
                seq: sendSeq,
              }
            : null;
        return {
          ...prev,
          clocks: { ...prev.clocks, [vecSender]: afterSend },
          events: [...prev.events, sendEvent],
          edges: [...prev.edges, edge],
          pendingMessages: pendingItem
            ? [...prev.pendingMessages, pendingItem]
            : prev.pendingMessages,
          nextSeq: sendSeq + 1,
          nextMsgId: prev.nextMsgId + 1,
        };
      }

      const recvBefore = prev.clocks[vecReceiver];
      const afterRecv = observeVectorClock(recvBefore, afterSend, vecReceiver);
      const recvSeq = sendSeq + 1;
      const recvEvId = `vec-ev-${recvSeq}`;
      const recvEvent: CausalGraphEvent = {
        id: recvEvId,
        laneId: vecReceiver,
        seq: recvSeq,
        kind: 'receive',
        title: `Receive ${vecSender} → ${vecReceiver}`,
        clockText: formatVec(afterRecv),
        prevClockText: formatVec(recvBefore),
        clockVersion: 1,
        algorithm: 'vector',
        messageId: msgId,
        deliveryStatus: 'delivered',
        predecessors: [sendEvId],
        timestamp: new Date().toISOString(),
        detailNote: 'Merged sender causal context component-wise and incremented receiver.',
      };
      const edge: CausalGraphEdge = {
        id: `edge-${msgId}`,
        fromEventId: sendEvId,
        toEventId: recvEvId,
        fromLaneId: vecSender,
        toLaneId: vecReceiver,
        status: 'delivered',
        label: msgId,
      };
      return {
        ...prev,
        clocks: {
          ...prev.clocks,
          [vecSender]: afterSend,
          [vecReceiver]: afterRecv,
        },
        events: [...prev.events, sendEvent, recvEvent],
        edges: [...prev.edges, edge],
        nextSeq: recvSeq + 1,
        nextMsgId: prev.nextMsgId + 1,
      };
    });
  };

  const handleDeliverPending = (msgId: string) => {
    setVecLab((prev) => {
      const pending = prev.pendingMessages.find((m) => m.id === msgId);
      if (!pending) return prev;
      const recvBefore = prev.clocks[pending.to];
      const afterRecv = observeVectorClock(recvBefore, pending.vectorSnapshot, pending.to);
      const recvSeq = prev.nextSeq;
      const recvEvId = `vec-ev-${recvSeq}`;
      const recvEvent: CausalGraphEvent = {
        id: recvEvId,
        laneId: pending.to,
        seq: recvSeq,
        kind: 'receive',
        title: `Deliver ${pending.from} → ${pending.to}`,
        clockText: formatVec(afterRecv),
        prevClockText: formatVec(recvBefore),
        clockVersion: 1,
        algorithm: 'vector',
        messageId: pending.id,
        deliveryStatus: 'delivered',
        predecessors: [pending.sendEventId],
        timestamp: new Date().toISOString(),
        detailNote: 'Delayed message delivered and merged into receiver vector clock.',
      };
      return {
        ...prev,
        clocks: { ...prev.clocks, [pending.to]: afterRecv },
        events: prev.events
          .map((ev) =>
            ev.id === pending.sendEventId ? { ...ev, deliveryStatus: 'delivered' as const } : ev,
          )
          .concat(recvEvent),
        edges: prev.edges.map((ed) =>
          ed.id === `edge-${pending.id}`
            ? { ...ed, toEventId: recvEvId, status: 'delivered' as const }
            : ed,
        ),
        pendingMessages: prev.pendingMessages.filter((m) => m.id !== msgId),
        nextSeq: recvSeq + 1,
      };
    });
  };

  const handleApplyScenario = (preset: 'concurrent' | 'chain' | 'exchange') => {
    const base = createInitialVecLabState();
    let clocks = { ...base.clocks };
    const events: CausalGraphEvent[] = [];
    const edges: CausalGraphEdge[] = [];
    let seq = 1;
    let msgNum = 1;

    const addLocal = (r: LabReplica, label: string) => {
      const before = clocks[r];
      const next = incrementVectorClock(before, r);
      clocks = { ...clocks, [r]: next };
      const id = `vec-ev-${seq}`;
      events.push({
        id,
        laneId: r,
        seq: seq++,
        kind: 'local',
        title: label,
        clockText: formatVec(next),
        prevClockText: formatVec(before),
        clockVersion: 1,
        algorithm: 'vector',
      });
    };

    const addSendRecv = (from: LabReplica, to: LabReplica) => {
      const msgId = `msg-${msgNum++}`;
      const sb = clocks[from];
      const sa = incrementVectorClock(sb, from);
      const sendId = `vec-ev-${seq}`;
      events.push({
        id: sendId,
        laneId: from,
        seq: seq++,
        kind: 'send',
        title: `Send ${from} → ${to}`,
        clockText: formatVec(sa),
        prevClockText: formatVec(sb),
        clockVersion: 1,
        algorithm: 'vector',
        messageId: msgId,
        deliveryStatus: 'delivered',
      });
      const rb = clocks[to];
      const ra = observeVectorClock(rb, sa, to);
      const recvId = `vec-ev-${seq}`;
      events.push({
        id: recvId,
        laneId: to,
        seq: seq++,
        kind: 'receive',
        title: `Receive ${from} → ${to}`,
        clockText: formatVec(ra),
        prevClockText: formatVec(rb),
        clockVersion: 1,
        algorithm: 'vector',
        messageId: msgId,
        deliveryStatus: 'delivered',
        predecessors: [sendId],
      });
      edges.push({
        id: `edge-${msgId}`,
        fromEventId: sendId,
        toEventId: recvId,
        fromLaneId: from,
        toLaneId: to,
        status: 'delivered',
        label: msgId,
      });
      clocks = { ...clocks, [from]: sa, [to]: ra };
    };

    if (preset === 'concurrent') {
      addLocal('A', 'Offline edit (A)');
      addLocal('B', 'Offline edit (B)');
      addLocal('C', 'Offline edit (C)');
    } else if (preset === 'chain') {
      addLocal('A', 'Create item (A)');
      addSendRecv('A', 'B');
      addSendRecv('B', 'C');
    } else {
      addLocal('A', 'Local write (A)');
      addSendRecv('A', 'B');
      addSendRecv('B', 'A');
    }

    setScenarioVersion((version) => version + 1);
    setVecLab({
      clocks,
      events,
      edges,
      pendingMessages: [],
      nextSeq: seq,
      nextMsgId: msgNum,
    });
    setSelectedGraphEventId(null);
  };

  const handleResetVec = () => {
    setVecLab(createInitialVecLabState());
    setSelectedGraphEventId(null);
  };

  const pairwise = useMemo(
    () => [
      {
        label: 'Device A vs Device B',
        left: formatVec(vecLab.clocks.A),
        right: formatVec(vecLab.clocks.B),
        rel: compareVectorClocksDetailed(vecLab.clocks.A, vecLab.clocks.B).relationship,
      },
      {
        label: 'Device A vs Device C',
        left: formatVec(vecLab.clocks.A),
        right: formatVec(vecLab.clocks.C),
        rel: compareVectorClocksDetailed(vecLab.clocks.A, vecLab.clocks.C).relationship,
      },
      {
        label: 'Device B vs Device C',
        left: formatVec(vecLab.clocks.B),
        right: formatVec(vecLab.clocks.C),
        rel: compareVectorClocksDetailed(vecLab.clocks.B, vecLab.clocks.C).relationship,
      },
    ],
    [vecLab.clocks],
  );

  const labConcurrentCount = useMemo(
    () => pairwise.filter((p) => p.rel === 'concurrent').length,
    [pairwise],
  );

  // =========================================================================
  // 2. INTERACTIVE CAUSAL COMPARATOR
  // =========================================================================
  const [cmpA, setCmpA] = useState<[string, string, string]>(['2', '0', '1']);
  const [cmpB, setCmpB] = useState<[string, string, string]>(['0', '3', '1']);

  const comparison = useMemo(() => {
    const va = createVectorClock({
      A: parseNonNegBigInt(cmpA[0]),
      B: parseNonNegBigInt(cmpA[1]),
      C: parseNonNegBigInt(cmpA[2]),
    });
    const vb = createVectorClock({
      A: parseNonNegBigInt(cmpB[0]),
      B: parseNonNegBigInt(cmpB[1]),
      C: parseNonNegBigInt(cmpB[2]),
    });
    return compareVectorClocksDetailed(va, vb);
  }, [cmpA, cmpB]);

  // =========================================================================
  // 3. LAMPORT CLOCK LAB
  // =========================================================================
  const [lamportLab, setLamportLab] = useState<LamportLabState>(() => createInitialLamportState());

  const handleLamportTick = (r: LabReplica) => {
    setLamportLab((prev) => {
      const res = tickLamport(prev.clocks[r]);
      const ev: CausalGraphEvent = {
        id: `lamp-ev-${prev.nextSeq}`,
        laneId: r,
        seq: prev.nextSeq,
        kind: 'local',
        title: `Tick ${r}`,
        clockText: `L=${res.next.toString()}`,
        prevClockText: `L=${res.previous.toString()}`,
        clockVersion: 1,
        algorithm: 'lamport',
        detailNote: res.formula,
      };
      return {
        ...prev,
        clocks: { ...prev.clocks, [r]: res.next },
        events: [...prev.events, ev],
        nextSeq: prev.nextSeq + 1,
      };
    });
  };

  const handleLamportSend = (from: LabReplica, to: LabReplica) => {
    setLamportLab((prev) => {
      const msgId = `lmsg-${prev.nextMsgId}`;
      const sendRes = tickLamport(prev.clocks[from]);
      const recvRes = observeLamport(prev.clocks[to], sendRes.next);
      const sendId = `lamp-ev-${prev.nextSeq}`;
      const recvId = `lamp-ev-${prev.nextSeq + 1}`;
      const sendEv: CausalGraphEvent = {
        id: sendId,
        laneId: from,
        seq: prev.nextSeq,
        kind: 'send',
        title: `Send ${from} → ${to}`,
        clockText: `L=${sendRes.next.toString()}`,
        prevClockText: `L=${sendRes.previous.toString()}`,
        clockVersion: 1,
        algorithm: 'lamport',
        messageId: msgId,
        deliveryStatus: 'delivered',
        detailNote: sendRes.formula,
      };
      const recvEv: CausalGraphEvent = {
        id: recvId,
        laneId: to,
        seq: prev.nextSeq + 1,
        kind: 'receive',
        title: `Receive ${from} → ${to}`,
        clockText: `L=${recvRes.next.toString()}`,
        prevClockText: `L=${recvRes.previous.toString()}`,
        clockVersion: 1,
        algorithm: 'lamport',
        messageId: msgId,
        deliveryStatus: 'delivered',
        predecessors: [sendId],
        detailNote: recvRes.formula,
      };
      const edge: CausalGraphEdge = {
        id: `ledge-${msgId}`,
        fromEventId: sendId,
        toEventId: recvId,
        fromLaneId: from,
        toLaneId: to,
        status: 'delivered',
        label: msgId,
      };
      return {
        ...prev,
        clocks: { ...prev.clocks, [from]: sendRes.next, [to]: recvRes.next },
        events: [...prev.events, sendEv, recvEv],
        edges: [...prev.edges, edge],
        nextSeq: prev.nextSeq + 2,
        nextMsgId: prev.nextMsgId + 1,
      };
    });
  };

  const lamportDisplayOrder = useMemo(() => {
    const items = LAB_REPLICAS.map((r) => ({ replicaId: r.id, counter: lamportLab.clocks[r.id] }));
    return [...items].sort(compareLamportDisplayOrder);
  }, [lamportLab.clocks]);

  // =========================================================================
  // 4. HYBRID LOGICAL CLOCK LAB
  // =========================================================================
  const [hlcState, setHlcState] = useState<HybridTimestamp>({
    physical: 1_730_000_000_000n,
    logical: 0n,
  });
  const [synthPhysical, setSynthPhysical] = useState('1730000000000');
  const [remotePhysical, setRemotePhysical] = useState('1730000000500');
  const [remoteLogical, setRemoteLogical] = useState('2');
  const [hlcFormula, setHlcFormula] = useState<string>('Ready — adjust synthetic physical time.');
  const [hlcError, setHlcError] = useState<string | null>(null);

  const handleHlcTick = () => {
    setHlcError(null);
    try {
      const nowMs = parseNonNegBigInt(synthPhysical);
      const res = tickHlc(hlcState, nowMs);
      setHlcState(res.next);
      setHlcFormula(
        `Local (${res.rule}${res.physicalClockRegressed ? ', physical clock regressed' : ''}): (${res.next.physical.toString()}, ${res.next.logical.toString()})`,
      );
    } catch (err) {
      setHlcError(err instanceof Error ? err.message : 'Invalid HLC input.');
    }
  };

  const handleHlcObserve = () => {
    setHlcError(null);
    try {
      const nowMs = parseNonNegBigInt(synthPhysical);
      const rem: HybridTimestamp = {
        physical: parseNonNegBigInt(remotePhysical),
        logical: parseNonNegBigInt(remoteLogical),
      };
      const res = observeHlc(hlcState, rem, nowMs);
      setHlcState(res.next);
      setHlcFormula(
        `Receive (${res.rule}): (${res.next.physical.toString()}, ${res.next.logical.toString()})`,
      );
    } catch (err) {
      setHlcError(
        err instanceof HlcClockAnomalyError
          ? `${err.code}: ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Invalid remote HLC.',
      );
    }
  };

  // =========================================================================
  // 5. DERIVED GRAPH DATA (Lab & Project modes)
  // =========================================================================
  const labLanes: readonly CausalGraphLane[] = useMemo(
    () =>
      LAB_REPLICAS.map((r) => ({
        id: r.id,
        label: r.label,
        subtitle: r.role,
        deviceKind: r.deviceKind,
        accent: r.accent,
        currentClockText: formatVec(vecLab.clocks[r.id]),
      })),
    [vecLab.clocks],
  );

  const lamportLanes: readonly CausalGraphLane[] = useMemo(
    () =>
      LAB_REPLICAS.map((r) => ({
        id: r.id,
        label: r.label,
        subtitle: r.role,
        deviceKind: r.deviceKind,
        accent: r.accent,
        currentClockText: `L=${lamportLab.clocks[r.id].toString()}`,
      })),
    [lamportLab.clocks],
  );

  const projectGraph = useMemo(() => {
    const data = causalityQuery.data;
    const devices = devicesQuery.data ?? [];
    if (!data) {
      return {
        lanes: [] as CausalGraphLane[],
        events: [] as CausalGraphEvent[],
        edges: [] as CausalGraphEdge[],
      };
    }

    const deviceNameById = new Map(devices.map((d) => [d.id, d.name]));
    const deviceTypeById = new Map(devices.map((d) => [d.id, d.deviceProfile]));
    const laneMap = new Map<string, CausalGraphLane>();

    // Populate from registered replicas
    data.replicas.forEach((rep, idx) => {
      const name = rep.deviceName ?? deviceNameById.get(rep.deviceId) ?? rep.replicaId;
      laneMap.set(rep.replicaId, {
        id: rep.replicaId,
        label: name,
        subtitle: rep.status,
        deviceKind: inferDeviceKind(rep.deviceType ?? deviceTypeById.get(rep.deviceId), idx),
        accent: rep.status === 'active' ? 'blue' : 'neutral',
      });
    });

    // Also include device/replica IDs observed in real operations
    const opsChrono = [...data.operations].reverse();
    opsChrono.forEach((op, idx) => {
      const laneKey = op.replicaId ?? op.deviceId ?? 'unknown-replica';
      if (!laneMap.has(laneKey)) {
        const name = (op.deviceId ? deviceNameById.get(op.deviceId) : null) ?? laneKey.slice(0, 10);
        laneMap.set(laneKey, {
          id: laneKey,
          label: name,
          subtitle: op.replicaId ? 'observed' : 'device',
          deviceKind: inferDeviceKind(op.deviceId ? deviceTypeById.get(op.deviceId) : null, idx),
          accent: 'emerald',
        });
      }
    });

    const events: CausalGraphEvent[] = opsChrono.map((op, i) => {
      const laneId = op.replicaId ?? op.deviceId ?? 'unknown-replica';
      const isConflict = op.status === 'conflicted';
      const rejected = op.status === 'rejected';
      const isPending = op.status === 'pending';
      return {
        id: op.operationId,
        laneId,
        seq: i + 1,
        kind: isConflict ? 'conflict' : rejected ? 'rejected' : isPending ? 'mutation' : 'commit',
        title: `${op.operationType} · ${op.collectionName ?? 'record'}`,
        clockText: formatCausalContextCompact(op.causalContext),
        clockVersion: op.clockVersion,
        operationId: op.operationId,
        recordId: op.recordId,
        algorithm: 'project',
        timestamp: op.receivedAt,
        ...(isPending ? { deliveryStatus: 'pending' as const } : {}),
        detailNote: op.errorCode
          ? `Error: ${op.errorCode}`
          : op.clockVersion === null
            ? 'Legacy operation without causal clock metadata (CLK-024).'
            : `Base rev ${op.baseRevision ?? '—'} → Result rev ${op.resultRevision ?? '—'}.`,
      };
    });

    return { lanes: Array.from(laneMap.values()), events, edges: [] as CausalGraphEdge[] };
  }, [causalityQuery.data, devicesQuery.data]);

  const openConflictCount = useMemo(
    () => (causalityQuery.data?.conflicts ?? []).filter((c) => c.status === 'open').length,
    [causalityQuery.data],
  );

  const lastObservedAt = causalityQuery.data?.operations[0]?.receivedAt ?? null;
  const projectDataUnavailable =
    isAuth && causalityQuery.data?.storageStatus === 'not_enabled_live';

  const activeModeLabel = studioMode === 'project' ? 'Project inspection' : 'Isolated lab';

  return (
    <PageLayout variant="full" className="gap-3">
      <PageHeader
        title="Causality Studio"
        className="causality-heading"
        actionsClassName={isAuth ? 'w-full sm:w-auto' : 'w-auto'}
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

            <ContextualHelpButton
              articleId="algo-crdt"
              troubleshootingArticleId="workflow-concurrent-conflict"
            />

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="sm" variant="secondary" aria-label="Causality actions">
                  <Icon name="more" size={16} />
                  <span className="hidden sm:inline">Actions</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={() => setSafetyDialogOpen(true)}>
                  <Icon name="shield" size={14} />
                  Isolation &amp; clock version
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleTabChange('diagnostics')}>
                  <Icon name="speed" size={14} />
                  Time model &amp; bounds
                </DropdownMenuItem>
                {studioMode === 'project' && isAuth && selectedProject ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      void queryClient.invalidateQueries({
                        queryKey: queryKeys.causality.snapshot(
                          identity?.userId,
                          selectedWorkspace?.id,
                          selectedProject.id,
                        ),
                      });
                    }}
                  >
                    <Icon name="refresh" size={14} />
                    Refresh observations
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => handleNavigateStudioTarget('conflicts')}>
                  <Icon name="conflict" size={14} />
                  Open Conflicts Studio
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleNavigateStudioTarget('operations')}>
                  <Icon name="queue" size={14} />
                  Open Operations Studio
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleNavigateStudioTarget('storage')}>
                  <Icon name="storage" size={14} />
                  Open Local Storage
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      <Tabs className="min-w-0" value={activeTab} onValueChange={handleTabChange}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <SegmentedControl<CausalityMode>
            aria-label="Causality operating mode"
            value={studioMode}
            onValueChange={changeMode}
            options={[
              { value: 'project', label: 'Project' },
              { value: 'lab', label: 'Lab' },
            ]}
          />
          <button
            type="button"
            onClick={() => setSafetyDialogOpen(true)}
            className="ml-auto inline-flex min-h-8 items-center gap-1.5 rounded-full text-xs text-[var(--foreground-muted)] hover:text-[var(--foreground)] xl:order-last"
          >
            <Icon name="shield" size={14} />
            <span className="hidden sm:inline">{activeModeLabel} · </span>
            <span className="font-mono">Clock v1</span>
          </button>
          <TabsList aria-label="Clock tools" variant="underline" className="xl:w-auto xl:border-0">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="vector">Vector Clock</TabsTrigger>
            <TabsTrigger value="lamport">Lamport</TabsTrigger>
            <TabsTrigger value="hlc">Hybrid Logical Clock</TabsTrigger>
            <TabsTrigger value="compare">Causal Comparator</TabsTrigger>
            <TabsTrigger value="diagnostics">Time Model &amp; Bounds</TabsTrigger>
          </TabsList>
        </div>

        {/* OVERVIEW TAB */}
        <TabsContent value="overview" className="space-y-4">
          {studioMode === 'project' ? (
            !isAuth ? (
              <EmptyState
                icon="lock"
                title="Sign in to inspect project causality"
                description="Sign in to inspect registered replicas, operation causal metadata, and conflicts from your authorized projects, or switch to Lab mode."
                primaryAction={
                  <Button size="sm" onClick={() => changeMode('lab')}>
                    Open isolated Lab
                  </Button>
                }
              />
            ) : !selectedWorkspace || !selectedProject ? (
              <EmptyState
                icon="folder"
                title="Select a workspace and project"
                description="Choose an authorized project from the header selector to inspect real device clocks and causal operation metadata."
              />
            ) : causalityQuery.isError ? (
              <Alert
                tone="warning"
                title="Couldn’t load project observations"
                description="Check your connection and project access, then refresh observations from Actions."
              />
            ) : causalityQuery.isLoading ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-24 rounded-[var(--radius-card)]" />
                ))}
              </div>
            ) : (
              <>
                {projectDataUnavailable ? (
                  <Alert
                    tone="warning"
                    title="Live causality storage is unavailable"
                    description="Authoritative PostgreSQL storage is not enabled in this runtime. Switch to Lab mode to experiment with deterministic clock transitions."
                    action={
                      <Button size="sm" variant="secondary" onClick={() => changeMode('lab')}>
                        Open Lab
                      </Button>
                    }
                  />
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Card className="p-4">
                    <p className="text-xs text-[var(--foreground-muted)]">Observed replicas</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                      {projectDataUnavailable ? '—' : String(projectGraph.lanes.length)}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                      {devicesQuery.data ? `${devicesQuery.data.length} registered devices` : '—'}
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[var(--foreground-muted)]">Recorded events</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                      {projectDataUnavailable ? '—' : String(projectGraph.events.length)}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                      Recent operations log
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[var(--foreground-muted)]">Open conflicts</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                      {projectDataUnavailable ? '—' : String(openConflictCount)}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                      Managed in Conflicts Studio
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[var(--foreground-muted)]">Last observed update</p>
                    <p className="mt-1 truncate text-base font-bold text-[var(--foreground)]">
                      {lastObservedAt ? formatRelativeTime(lastObservedAt) : '—'}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                      Project observation
                    </p>
                  </Card>
                </div>

                <CausalEventGraph
                  key={selectedProject?.id}
                  lanes={projectGraph.lanes}
                  project
                  events={projectGraph.events}
                  edges={projectGraph.edges}
                  axisLabel="Recorded event sequence"
                  onNavigateTarget={handleNavigateStudioTarget}
                  emptyTitle="No recorded project causal events"
                  emptyDescription="Create records in Mutation Studio and synchronize them to inspect real operation causal metadata here."
                />

                {causalityQuery.data && identity && (
                  <LocalReplicaEvidence
                    accountId={identity.userId}
                    workspaceId={selectedWorkspace.id}
                    projectId={selectedProject.id}
                    workspaceSlug={selectedWorkspace.slug}
                    projectSlug={selectedProject.slug}
                    table="local_replica_clocks"
                  />
                )}
              </>
            )
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Card className="p-4">
                  <p className="text-xs text-[var(--foreground-muted)]">Lab replicas</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                    {LAB_REPLICAS.length}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                    Isolated in-memory
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs text-[var(--foreground-muted)]">Vector events</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                    {vecLab.events.length}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                    {vecLab.pendingMessages.length} pending in transit
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs text-[var(--foreground-muted)]">Concurrent pairs</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                    {labConcurrentCount}
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                    Vector comparison
                  </p>
                </Card>
                <Card className="p-4">
                  <p className="text-xs text-[var(--foreground-muted)]">Clock compatibility</p>
                  <p className="mt-1 font-mono text-lg font-bold text-[var(--foreground)]">
                    clockVersion: 1
                  </p>
                  <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                    Sparse BigInt maps
                  </p>
                </Card>
              </div>

              <CausalEventGraph
                lanes={labLanes}
                events={vecLab.events}
                edges={vecLab.edges}
                axisLabel="Logical event progression"
                selectedEventId={selectedGraphEventId}
                onSelectEvent={setSelectedGraphEventId}
              />
            </>
          )}
        </TabsContent>

        {/* VECTOR CLOCK TAB */}
        <TabsContent value="vector" className="space-y-4">
          <ReplicaClocks vector={vecLab.clocks} onTick={handleVecLocalEvent} />

          {/* Interactive SVG Causal Event Graph */}
          <CausalEventGraph
            key={scenarioVersion}
            lanes={labLanes}
            events={vecLab.events}
            edges={vecLab.edges}
            axisLabel="Logical event progression"
            selectedEventId={selectedGraphEventId}
            onSelectEvent={setSelectedGraphEventId}
            emptyAction={
              <Button size="sm" onClick={() => handleApplyScenario('chain')}>
                <Icon name="play" size={14} />
                Run 3-device chain
              </Button>
            }
          />

          {/* Compact message exchange & scenario presets */}
          <ContentPanel>
            <PanelHeader className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-xs font-semibold text-[var(--foreground)]">Messages</span>
              <div className="grid grid-cols-3 gap-1 sm:flex sm:items-center">
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-8 justify-center px-2.5 text-xs"
                  onClick={() => handleApplyScenario('concurrent')}
                >
                  Concurrent
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-8 justify-center px-2.5 text-xs"
                  onClick={() => handleApplyScenario('chain')}
                >
                  Chain
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  className="h-8 justify-center px-2.5 text-xs"
                  onClick={() => handleApplyScenario('exchange')}
                >
                  Exchange
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2 sm:w-auto sm:min-w-[20rem]">
                <FormField className="min-w-0">
                  <FieldLabel htmlFor="vec-sender">From</FieldLabel>
                  <Select
                    id="vec-sender"
                    value={vecSender}
                    onValueChange={(v) => setVecSender(v as LabReplica)}
                    options={REPLICA_SELECT_OPTIONS}
                  />
                </FormField>
                <Icon
                  name="arrowRight"
                  size={15}
                  className="mb-2.5 shrink-0 text-[var(--foreground-muted)]"
                />
                <FormField className="min-w-0">
                  <FieldLabel htmlFor="vec-receiver">To</FieldLabel>
                  <Select
                    id="vec-receiver"
                    value={vecReceiver}
                    onValueChange={(v) => setVecReceiver(v as LabReplica)}
                    options={REPLICA_SELECT_OPTIONS}
                  />
                </FormField>
              </div>

              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                <Button
                  size="sm"
                  aria-label="Send message"
                  className="h-9 justify-center sm:w-auto"
                  onClick={() => handleVecSendMessage('delivered')}
                  disabled={vecSender === vecReceiver}
                >
                  <Icon name="arrowRight" size={14} />
                  Send
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Queue pending"
                  className="h-9 justify-center sm:w-auto"
                  onClick={() => handleVecSendMessage('pending')}
                  disabled={vecSender === vecReceiver}
                >
                  <Icon name="clock" size={14} />
                  Queue
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Drop message"
                  className="h-9 justify-center sm:w-auto"
                  onClick={() => handleVecSendMessage('dropped')}
                  disabled={vecSender === vecReceiver}
                >
                  <Icon name="close" size={14} />
                  Drop
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Reset lab"
                  className="h-9 justify-center sm:w-auto"
                  onClick={handleResetVec}
                >
                  <Icon name="refresh" size={14} />
                  Reset
                </Button>
              </div>
            </PanelBody>
          </ContentPanel>

          {/* Pending in-transit messages (deliver individually) */}
          {vecLab.pendingMessages.length > 0 ? (
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-semibold text-[var(--foreground)]">
                  Pending in-transit messages ({vecLab.pendingMessages.length})
                </span>
              </PanelHeader>
              <PanelBody className="space-y-2">
                {vecLab.pendingMessages.map((pm) => (
                  <div
                    key={pm.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 px-3 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="warning" size="sm">
                        pending
                      </Badge>
                      <span className="font-mono font-medium text-[var(--foreground)]">
                        {pm.from} → {pm.to}
                      </span>
                      <span className="font-mono text-[var(--foreground-muted)]">
                        {formatVec(pm.vectorSnapshot)}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => handleDeliverPending(pm.id)}
                    >
                      Deliver {pm.id}
                    </Button>
                  </div>
                ))}
              </PanelBody>
            </ContentPanel>
          ) : null}

          {/* Pairwise relationship matrix (desktop Table + mobile Cards) */}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Pair</TableHead>
                  <TableHead>Left Vector</TableHead>
                  <TableHead>Right Vector</TableHead>
                  <TableHead>Relationship</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pairwise.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="text-xs font-medium">{row.label}</TableCell>
                    <TableCell className="font-mono text-xs">{row.left}</TableCell>
                    <TableCell className="font-mono text-xs">{row.right}</TableCell>
                    <TableCell>
                      <Badge tone={toneForRel(row.rel)}>{row.rel}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="grid gap-2 md:hidden">
            {pairwise.map((row) => (
              <Card key={row.label} className="flex items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--foreground)]">{row.label}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-[var(--foreground-muted)]">
                    {row.left} vs {row.right}
                  </p>
                </div>
                <Badge tone={toneForRel(row.rel)} size="sm">
                  {row.rel}
                </Badge>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* LAMPORT TAB */}
        <TabsContent value="lamport" className="space-y-4">
          <Alert
            tone="warning"
            title="Lamport ordering limitation (CLK-003)"
            description="If A causally precedes B then L(A) < L(B), but L(A) < L(B) does NOT prove A caused B. Use Vector Clocks to detect concurrency."
          />

          <ReplicaClocks lamport={lamportLab.clocks} onTick={handleLamportTick} />

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => handleLamportSend('A', 'B')}>
              Send A → B
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleLamportSend('B', 'A')}>
              Send B → A
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleLamportSend('B', 'C')}>
              Send B → C
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setLamportLab(createInitialLamportState())}
            >
              Reset Lamport
            </Button>
          </div>

          <CausalEventGraph
            lanes={lamportLanes}
            events={lamportLab.events}
            edges={lamportLab.edges}
            axisLabel="Logical event progression"
          />

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-semibold text-[var(--foreground)]">
                Deterministic display order (tie-break by replica ID — never causal proof)
              </span>
            </PanelHeader>
            <PanelBody className="flex flex-wrap items-center gap-2">
              {lamportDisplayOrder.map((item, idx) => (
                <Badge key={item.replicaId} tone="neutral">
                  {idx + 1}. Device {item.replicaId} (L={item.counter.toString()})
                </Badge>
              ))}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        {/* HYBRID LOGICAL CLOCK TAB */}
        <TabsContent value="hlc" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-semibold text-[var(--foreground)]">
                Hybrid Logical Clock Laboratory (injected deterministic physical time)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <FormField>
                  <FieldLabel htmlFor="hlc-phys">Synthetic physical now (ms)</FieldLabel>
                  <Input
                    id="hlc-phys"
                    value={synthPhysical}
                    onChange={(e) => setSynthPhysical(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="hlc-rem-phys">Remote physical (ms)</FieldLabel>
                  <Input
                    id="hlc-rem-phys"
                    value={remotePhysical}
                    onChange={(e) => setRemotePhysical(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="hlc-rem-log">Remote logical</FieldLabel>
                  <Input
                    id="hlc-rem-log"
                    value={remoteLogical}
                    onChange={(e) => setRemoteLogical(e.target.value)}
                  />
                </FormField>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={handleHlcTick}>
                  Local HLC event
                </Button>
                <Button size="sm" variant="outline" onClick={handleHlcObserve}>
                  Observe remote HLC
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setSynthPhysical((p) => String((parseNonNegBigInt(p) - 60_000n).toString()))
                  }
                >
                  Simulate -60s regression
                </Button>
              </div>
              <KeyValueList
                items={[
                  { label: 'Current physical', value: hlcState.physical.toString(), mono: true },
                  { label: 'Current logical', value: hlcState.logical.toString(), mono: true },
                  { label: 'Last transition', value: hlcFormula, mono: true },
                ]}
              />
              {hlcError ? (
                <Alert tone="danger" title="HLC anomaly rejected" description={hlcError} />
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        {/* CAUSAL COMPARATOR TAB */}
        <TabsContent value="compare" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-semibold text-[var(--foreground)]">
                Interactive Vector Comparison (compatible causal domain)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCmpA(['2', '0', '0']);
                    setCmpB(['3', '1', '0']);
                  }}
                >
                  Before example
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCmpA(['2', '0', '1']);
                    setCmpB(['0', '3', '1']);
                  }}
                >
                  Concurrent example
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCmpA(['2', '3', '1']);
                    setCmpB(['2', '3', '1']);
                  }}
                >
                  Equal example
                </Button>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="grid grid-cols-3 gap-2">
                  {LAB_REPLICAS.map((r, i) => (
                    <FormField key={`a-${r.id}`}>
                      <FieldLabel htmlFor={`cmp-a-${r.id}`}>A[{r.id}]</FieldLabel>
                      <Input
                        id={`cmp-a-${r.id}`}
                        type="number"
                        min="0"
                        value={cmpA[i]}
                        onChange={(e) => {
                          const next: [string, string, string] = [...cmpA];
                          next[i] = e.target.value;
                          setCmpA(next);
                        }}
                      />
                    </FormField>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {LAB_REPLICAS.map((r, i) => (
                    <FormField key={`b-${r.id}`}>
                      <FieldLabel htmlFor={`cmp-b-${r.id}`}>B[{r.id}]</FieldLabel>
                      <Input
                        id={`cmp-b-${r.id}`}
                        type="number"
                        min="0"
                        value={cmpB[i]}
                        onChange={(e) => {
                          const next: [string, string, string] = [...cmpB];
                          next[i] = e.target.value;
                          setCmpB(next);
                        }}
                      />
                    </FormField>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-[var(--foreground-muted)]">Relationship:</span>
                <Badge tone={toneForRel(comparison.relationship)}>{comparison.relationship}</Badge>
                <span className="font-mono text-xs text-[var(--foreground-muted)]">
                  Merged: {formatVec(comparison.merged)}
                </span>
              </div>
            </PanelBody>
          </ContentPanel>

          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Replica</TableHead>
                  <TableHead>Event A</TableHead>
                  <TableHead>Relation</TableHead>
                  <TableHead>Event B</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {comparison.components.map((c) => (
                  <TableRow key={c.replicaId}>
                    <TableCell className="text-xs font-medium">Replica {c.replicaId}</TableCell>
                    <TableCell className="font-mono text-xs">{c.a.toString()}</TableCell>
                    <TableCell className="font-mono text-xs">{c.relation}</TableCell>
                    <TableCell className="font-mono text-xs">{c.b.toString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="grid gap-2 md:hidden">
            {comparison.components.map((c) => (
              <Card key={c.replicaId} className="flex items-center justify-between p-3 text-xs">
                <span className="font-medium text-[var(--foreground)]">Replica {c.replicaId}</span>
                <span className="font-mono text-[var(--foreground-muted)]">
                  {c.a.toString()} {c.relation} {c.b.toString()}
                </span>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* TIME MODEL & BOUNDS TAB */}
        <TabsContent value="diagnostics">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-semibold text-[var(--foreground)]">
                Distinct time dimensions &amp; security bounds (CLK-018, CLK-021)
              </span>
            </PanelHeader>
            <PanelBody>
              <KeyValueList
                items={[
                  { label: 'Clock schema version', value: 'clockVersion: 1', mono: true },
                  {
                    label: 'Max replicas per vector',
                    value: String(DEFAULT_CLOCK_BOUNDS.maxReplicas),
                    mono: true,
                  },
                  {
                    label: 'Max serialized bytes',
                    value: String(DEFAULT_CLOCK_BOUNDS.maxSerializedBytes),
                    mono: true,
                  },
                  {
                    label: 'Max future HLC skew',
                    value: `${DEFAULT_CLOCK_BOUNDS.maxFutureSkewMs.toString()} ms`,
                    mono: true,
                  },
                  {
                    label: 'Max HLC logical counter',
                    value: DEFAULT_CLOCK_BOUNDS.maxHlcLogical.toString(),
                    mono: true,
                  },
                  {
                    label: 'Authoritative server revision',
                    value: 'Independent of logical clocks (DB sequence)',
                  },
                  {
                    label: 'Sync pull checkpoint',
                    value: 'Independent commit-safe change_log cursor',
                  },
                  {
                    label: 'Legacy records',
                    value: 'Represented explicitly as unknown (never fabricated zero)',
                  },
                ]}
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>

      {/* Contextual Isolation & Clock Version Dialog (moved out of header clutter) */}
      <Dialog open={safetyDialogOpen} onOpenChange={setSafetyDialogOpen}>
        <DialogContent title="Clock isolation & guarantees" className="max-h-[85dvh]">
          <div className="space-y-4 text-xs leading-relaxed text-[var(--foreground-secondary)]">
            <div className="space-y-2">
              <p className={cn('font-medium text-[var(--foreground)]')}>
                Production separation (CLK-028, CLK-030)
              </p>
              <p>
                Lab mode runs isolated in-memory replicas via{' '}
                <code className="font-mono">@synclab/algorithms</code> and never modifies SQLite or
                PostgreSQL state. Project mode is read-only — conflict resolution runs in Conflicts
                Studio.
              </p>
            </div>
            <dl className="grid grid-cols-2 gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3">
              <div className="min-w-0">
                <dt className="text-[11px] text-[var(--foreground-muted)]">Schema</dt>
                <dd className="mt-0.5 truncate font-mono font-medium text-[var(--foreground)]">
                  clockVersion: 1
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] text-[var(--foreground-muted)]">Mode</dt>
                <dd className="mt-0.5 truncate font-medium text-[var(--foreground)]">
                  {activeModeLabel}
                </dd>
              </div>
              <div className="col-span-2 min-w-0 border-t border-[var(--border)] pt-2.5">
                <dt className="text-[11px] text-[var(--foreground-muted)]">Legacy NULL clocks</dt>
                <dd className="mt-0.5 font-medium text-[var(--foreground)]">
                  Preserved as unknown (CLK-024)
                </dd>
              </div>
            </dl>
          </div>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
