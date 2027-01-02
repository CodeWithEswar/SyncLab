import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { NetworkConditionPolicy } from '@synclab/core';
import {
  Badge,
  Button,
  Card,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
  Timestamp,
  type SemanticTone,
  type SyncLabIconName,
} from '@synclab/ui';
import {
  SERVICE_STATUS_LABEL,
  type PublicServiceStatus,
  type PublicStatusSnapshot,
} from '../status/status-api';

export interface TransportProbeEvent {
  readonly id: string;
  readonly outcome: 'delivered' | 'blocked_blackout' | 'request_dropped' | 'response_suppressed' | 'failed';
  readonly message: string;
  readonly dispatchCount: number;
  readonly injectedDelayMs: number;
  readonly possiblyDispatched: boolean;
  readonly timestamp: string;
}

export interface TransportPathLinks {
  readonly devices: string;
  readonly storage: string;
  readonly queues: string;
  readonly sync: string;
  readonly operations: string;
  readonly data: string;
  readonly observability: string;
  readonly playground: string;
}

export interface TransportPathDiagramProps {
  readonly scopeKey: string;
  readonly mode: 'lab' | 'project';
  readonly workspaceName: string | null;
  readonly projectName: string | null;
  readonly deviceLabel: string;
  readonly deviceProfile: string | null;
  readonly deviceReplicaId: string | null;
  readonly deviceLoading?: boolean;
  readonly hasRegisteredDevice: boolean;
  readonly policy: NetworkConditionPolicy;
  readonly policyAppliedAt: string | null;
  readonly counters: {
    readonly dispatched: number;
    readonly requestDropped: number;
    readonly responseSuppressed: number;
    readonly duplicateCopies: number;
  };
  readonly statusSnapshot: PublicStatusSnapshot | null;
  readonly statusLoading?: boolean;
  readonly statusError?: boolean;
  readonly onRetryStatus?: () => void;
  readonly probing: boolean;
  readonly lastProbe: TransportProbeEvent | null;
  readonly lastProbeStatusText: string;
  readonly onRunProbe: () => void;
  readonly onConfigurePolicy: () => void;
  readonly onDisablePolicy: () => void;
  readonly onOpenFaultHistory: () => void;
  readonly onNavigate: (path: string) => void;
  readonly links: TransportPathLinks;
}

type NodeId = 'device' | 'gate' | 'api' | 'postgres';
type EdgeId = 'device-gate' | 'gate-api' | 'api-postgres';
type PopoverId = NodeId | EdgeId;

interface EdgeGeometry {
  readonly id: EdgeId;
  readonly d: string;
  readonly midX: number;
  readonly midY: number;
  readonly label: string;
  readonly sourceLabel: string;
  readonly targetLabel: string;
  readonly direction: string;
  readonly requestType: string;
}

interface BranchGeometry {
  readonly key: string;
  readonly d: string;
}

interface MainNodeDef {
  readonly id: NodeId;
  readonly title: string;
  readonly role: string;
  readonly icon: SyncLabIconName;
  readonly statusLabel: string;
  readonly statusTone: SemanticTone;
  readonly dotClass: string;
  readonly metric: string;
}

interface SubBranchDef {
  readonly id: string;
  readonly parentId: NodeId;
  readonly title: string;
  readonly icon: SyncLabIconName;
  readonly detail: string;
}

const HORIZONTAL_BREAKPOINT_PX = 760;

function statusDotClass(tone: SemanticTone): string {
  if (tone === 'success') return 'bg-[var(--success)]';
  if (tone === 'warning') return 'bg-[var(--warning)]';
  if (tone === 'danger') return 'bg-[var(--danger)]';
  if (tone === 'info') return 'bg-[var(--info)]';
  return 'bg-[var(--foreground-subtle)]';
}

function mapServiceTone(service: PublicServiceStatus | null, error: boolean): SemanticTone {
  if (error) return 'warning';
  if (!service) return 'neutral';
  if (service.stale) return 'warning';
  if (service.status === 'operational') return 'success';
  if (service.status === 'degraded' || service.status === 'maintenance') return 'warning';
  if (service.status === 'partial_outage' || service.status === 'major_outage') return 'danger';
  return 'neutral';
}

function formatServiceStatus(
  service: PublicServiceStatus | null,
  loading: boolean,
  error: boolean,
): string {
  if (loading) return 'Checking…';
  if (error) return 'Unavailable';
  if (!service) return 'Not checked';
  if (service.stale) return `${SERVICE_STATUS_LABEL[service.status]} (stale)`;
  return SERVICE_STATUS_LABEL[service.status];
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return true;
  if (document.documentElement.dataset['motion'] === 'reduce') return true;
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function findService(
  snapshot: PublicStatusSnapshot | null,
  pattern: RegExp,
): PublicServiceStatus | null {
  if (!snapshot) return null;
  return (
    snapshot.services.find((s) => pattern.test(s.id) || pattern.test(s.displayName)) ?? null
  );
}

/**
 * Interactive, responsive SVG transport flow diagram for Network Conditions Studio.
 *
 * Uses native SVG connectors and dot-grid canvas underneath accessible HTML node cards
 * and @synclab/ui Popovers (one active popover at a time, resetting on scope changes).
 * Reflects actual device, policy, probe, and public status snapshot observations without
 * fabricating healthy states or idle traffic animations.
 */
export function TransportPathDiagram({
  scopeKey,
  mode,
  workspaceName,
  projectName,
  deviceLabel,
  deviceProfile,
  deviceReplicaId,
  deviceLoading = false,
  hasRegisteredDevice,
  policy,
  policyAppliedAt,
  counters,
  statusSnapshot,
  statusLoading = false,
  statusError = false,
  onRetryStatus,
  probing,
  lastProbe,
  lastProbeStatusText,
  onRunProbe,
  onConfigurePolicy,
  onDisablePolicy,
  onOpenFaultHistory,
  onNavigate,
  links,
}: TransportPathDiagramProps) {
  const uid = useId().replace(/:/g, '');
  const gridPatternId = `tp-grid-${uid}`;
  const arrowNormalId = `tp-arrow-normal-${uid}`;
  const arrowWarnId = `tp-arrow-warn-${uid}`;
  const arrowDangerId = `tp-arrow-danger-${uid}`;
  const arrowMutedId = `tp-arrow-muted-${uid}`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Partial<Record<NodeId, HTMLDivElement | null>>>({});
  const branchRefs = useRef<Partial<Record<string, HTMLDivElement | null>>>({});

  const [containerWidth, setContainerWidth] = useState(960);
  const [openPopover, setOpenPopover] = useState<PopoverId | null>(null);
  const [showInternals, setShowInternals] = useState(false);
  const [svgSize, setSvgSize] = useState({ width: 0, height: 0 });
  const [edges, setEdges] = useState<readonly EdgeGeometry[]>([]);
  const [branches, setBranches] = useState<readonly BranchGeometry[]>([]);
  const [pulseKey, setPulseKey] = useState<string | null>(null);

  const isHorizontal = containerWidth >= HORIZONTAL_BREAKPOINT_PX;

  // Close open popover when workspace, project, or device scope changes.
  useEffect(() => {
    setOpenPopover(null);
  }, [scopeKey]);

  // Trigger a single restrained traffic pulse strictly on real probe events.
  useEffect(() => {
    if (!lastProbe || prefersReducedMotion()) return;
    setPulseKey(lastProbe.id);
    const timer = window.setTimeout(() => {
      setPulseKey((current) => (current === lastProbe.id ? null : current));
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [lastProbe]);

  // Track real container width so App Shell sidebar collapse/expand flips layout cleanly.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const w = el.getBoundingClientRect().width;
      if (w > 0) setContainerWidth(w);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const apiService = useMemo(
    () => findService(statusSnapshot, /\b(api|fastify)\b/i),
    [statusSnapshot],
  );
  const dbService = useMemo(
    () => findService(statusSnapshot, /\b(postgres|postgresql|database|supabase|db)\b/i),
    [statusSnapshot],
  );

  const gateTone: SemanticTone = policy.blackout
    ? 'danger'
    : policy.enabled
      ? 'warning'
      : 'neutral';
  const gateStatusLabel = policy.blackout
    ? 'Blackout'
    : policy.enabled
      ? 'Intercepting'
      : 'Bypassed';

  const apiTone = mapServiceTone(apiService, statusError);
  const apiStatusLabel = formatServiceStatus(apiService, statusLoading, statusError);
  const dbTone = mapServiceTone(dbService, statusError);
  const dbStatusLabel = formatServiceStatus(dbService, statusLoading, statusError);

  const nodes: readonly MainNodeDef[] = useMemo(
    () => [
      {
        id: 'device',
        title: mode === 'project' && !hasRegisteredDevice ? 'No device' : deviceLabel,
        role: 'Device replica',
        icon: 'device',
        statusLabel:
          mode === 'lab'
            ? 'Local replica'
            : hasRegisteredDevice
              ? 'Registered'
              : 'Unregistered',
        statusTone: mode === 'lab' ? 'neutral' : hasRegisteredDevice ? 'success' : 'warning',
        dotClass: statusDotClass(
          mode === 'lab' ? 'neutral' : hasRegisteredDevice ? 'success' : 'warning',
        ),
        metric:
          mode === 'lab'
            ? 'Isolated lab'
            : hasRegisteredDevice
              ? deviceProfile ?? 'Replica'
              : 'Register a device',
      },
      {
        id: 'gate',
        title: 'Transport Gate',
        role: 'Network conditions',
        icon: policy.blackout ? 'networkOff' : 'network',
        statusLabel: gateStatusLabel,
        statusTone: gateTone,
        dotClass: statusDotClass(gateTone),
        metric: policy.blackout
          ? 'Dispatch blocked'
          : policy.enabled
            ? `${policy.name} · ${policy.outbound.baseLatencyMs} ms`
            : 'Pass-through',
      },
      {
        id: 'api',
        title: 'Fastify Sync API',
        role: 'Synchronization service',
        icon: 'syncArrows',
        statusLabel: apiStatusLabel,
        statusTone: apiTone,
        dotClass: statusDotClass(apiTone),
        metric:
          apiService?.latestLatencyMs != null
            ? `${Math.round(apiService.latestLatencyMs)} ms observed`
            : 'Protocol v1',
      },
      {
        id: 'postgres',
        title: 'PostgreSQL',
        role: 'Authoritative storage',
        icon: 'database',
        statusLabel: dbStatusLabel,
        statusTone: dbTone,
        dotClass: statusDotClass(dbTone),
        metric:
          dbService?.latestLatencyMs != null
            ? `${Math.round(dbService.latestLatencyMs)} ms observed`
            : 'Policy: runtime only',
      },
    ],
    [
      apiService?.latestLatencyMs,
      apiStatusLabel,
      apiTone,
      dbService?.latestLatencyMs,
      dbStatusLabel,
      dbTone,
      deviceLabel,
      deviceProfile,
      gateStatusLabel,
      gateTone,
      hasRegisteredDevice,
      mode,
      policy.blackout,
      policy.enabled,
      policy.name,
      policy.outbound.baseLatencyMs,
    ],
  );

  const replicaBranches: readonly SubBranchDef[] = useMemo(
    () => [
      {
        id: 'sqlite',
        parentId: 'device',
        title: 'Local SQLite',
        icon: 'storage',
        detail: 'Client persistence',
      },
      {
        id: 'outbox',
        parentId: 'device',
        title: 'Durable outbox',
        icon: 'queue',
        detail: 'Pending mutations',
      },
      {
        id: 'inbox',
        parentId: 'device',
        title: 'Durable inbox',
        icon: 'inbox',
        detail: 'Incoming changes',
      },
    ],
    [],
  );

  const dbBranches: readonly SubBranchDef[] = useMemo(
    () => [
      {
        id: 'receipts',
        parentId: 'postgres',
        title: 'Idempotency receipts',
        icon: 'check',
        detail: 'Replay dedup',
      },
      {
        id: 'changelog',
        parentId: 'postgres',
        title: 'Change log',
        icon: 'activity',
        detail: 'Ordered pull cursor',
      },
    ],
    [],
  );

  const edgeVisual = useMemo(() => {
    const blockedAtGate =
      lastProbe?.outcome === 'blocked_blackout' || lastProbe?.outcome === 'request_dropped';
    const suppressedAtApi = lastProbe?.outcome === 'response_suppressed';
    const degradedGate = policy.enabled && !policy.blackout;

    return {
      'device-gate': {
        stroke: policy.blackout
          ? 'var(--danger)'
          : degradedGate
            ? 'var(--warning)'
            : 'var(--border-strong, var(--border))',
        marker: policy.blackout
          ? arrowDangerId
          : degradedGate
            ? arrowWarnId
            : arrowNormalId,
        dashed: !policy.enabled,
        stateLabel: policy.blackout
          ? 'Blocked'
          : degradedGate
            ? 'Fault policy active'
            : 'Normal path',
      },
      'gate-api': {
        stroke: blockedAtGate
          ? 'var(--danger)'
          : suppressedAtApi
            ? 'var(--warning)'
            : 'var(--border-strong, var(--border))',
        marker: blockedAtGate
          ? arrowDangerId
          : suppressedAtApi
            ? arrowWarnId
            : arrowMutedId,
        dashed: blockedAtGate || !lastProbe,
        stateLabel: blockedAtGate
          ? 'Stopped at gate'
          : suppressedAtApi
            ? 'Response suppressed'
            : lastProbe?.outcome === 'delivered'
              ? 'Delivered'
              : 'Awaiting probe',
      },
      'api-postgres': {
        stroke:
          dbTone === 'danger'
            ? 'var(--danger)'
            : dbTone === 'success'
              ? 'var(--success)'
              : 'var(--border-strong, var(--border))',
        marker: dbTone === 'danger' ? arrowDangerId : arrowMutedId,
        dashed: dbTone === 'neutral',
        stateLabel:
          dbTone === 'success'
            ? 'Observed operational'
            : dbTone === 'danger'
              ? 'Outage observed'
              : 'Unchecked transaction path',
      },
    } as const;
  }, [
    arrowDangerId,
    arrowMutedId,
    arrowNormalId,
    arrowWarnId,
    dbTone,
    lastProbe,
    policy.blackout,
    policy.enabled,
  ]);

  // Measure real HTML card positions and draw exact SVG connectors underneath.
  const measureGeometry = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const baseRect = container.getBoundingClientRect();
    if (baseRect.width === 0 || baseRect.height === 0) return;

    const nextSvgSize = {
      width: Math.ceil(baseRect.width),
      height: Math.ceil(baseRect.height),
    };
    setSvgSize((prev) =>
      prev.width === nextSvgSize.width && prev.height === nextSvgSize.height
        ? prev
        : nextSvgSize,
    );

    const pairs: readonly {
      id: EdgeId;
      from: NodeId;
      to: NodeId;
      label: string;
      sourceLabel: string;
      targetLabel: string;
      direction: string;
      requestType: string;
    }[] = [
      {
        id: 'device-gate',
        from: 'device',
        to: 'gate',
        label: 'Push / Pull',
        sourceLabel: deviceLabel,
        targetLabel: 'Transport Gate',
        direction: 'Bidirectional (outbound & inbound)',
        requestType: 'Simulated sync envelope',
      },
      {
        id: 'gate-api',
        from: 'gate',
        to: 'api',
        label: 'Protocol req',
        sourceLabel: 'Transport Gate',
        targetLabel: 'Fastify Sync API',
        direction: 'Outbound → API',
        requestType: 'POST /v1/sync/push · GET /pull',
      },
      {
        id: 'api-postgres',
        from: 'api',
        to: 'postgres',
        label: 'DB tx',
        sourceLabel: 'Fastify Sync API',
        targetLabel: 'PostgreSQL',
        direction: 'Server transaction',
        requestType: 'Authoritative write & receipt',
      },
    ];

    const computedEdges: EdgeGeometry[] = [];
    for (const pair of pairs) {
      const fromEl = nodeRefs.current[pair.from];
      const toEl = nodeRefs.current[pair.to];
      if (!fromEl || !toEl) continue;
      const a = fromEl.getBoundingClientRect();
      const b = toEl.getBoundingClientRect();

      if (isHorizontal) {
        const x1 = a.right - baseRect.left;
        const y1 = a.top + a.height / 2 - baseRect.top;
        const x2 = b.left - baseRect.left - 3;
        const y2 = b.top + b.height / 2 - baseRect.top;
        const dx = Math.max(24, (x2 - x1) * 0.45);
        computedEdges.push({
          ...pair,
          d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
          midX: (x1 + x2) / 2,
          midY: (y1 + y2) / 2,
        });
      } else {
        const x1 = a.left + a.width / 2 - baseRect.left;
        const y1 = a.bottom - baseRect.top;
        const x2 = b.left + b.width / 2 - baseRect.left;
        const y2 = b.top - baseRect.top - 3;
        const dy = Math.max(18, (y2 - y1) * 0.45);
        computedEdges.push({
          ...pair,
          d: `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`,
          midX: (x1 + x2) / 2,
          midY: (y1 + y2) / 2,
        });
      }
    }
    setEdges(computedEdges);

    const computedBranches: BranchGeometry[] = [];
    if (showInternals) {
      const allSubs = [...replicaBranches, ...dbBranches];
      for (const sub of allSubs) {
        const parentEl = nodeRefs.current[sub.parentId];
        const childEl = branchRefs.current[sub.id];
        if (!parentEl || !childEl) continue;
        const p = parentEl.getBoundingClientRect();
        const c = childEl.getBoundingClientRect();
        const startX = p.left + Math.min(28, p.width / 2) - baseRect.left;
        const startY = p.bottom - baseRect.top;
        const endX = c.left - baseRect.left;
        const endY = c.top + c.height / 2 - baseRect.top;
        computedBranches.push({
          key: `${sub.parentId}-${sub.id}`,
          d: `M ${startX} ${startY} L ${startX} ${endY} Q ${startX} ${endY}, ${Math.min(endX, startX + 10)} ${endY} L ${endX} ${endY}`,
        });
      }
    }
    setBranches(computedBranches);
  }, [dbBranches, deviceLabel, isHorizontal, replicaBranches, showInternals]);

  useLayoutEffect(() => {
    measureGeometry();
    const raf = window.requestAnimationFrame(measureGeometry);
    return () => window.cancelAnimationFrame(raf);
  }, [measureGeometry, containerWidth, showInternals, deviceLoading, policy.name, policy.enabled, policy.blackout]);

  useEffect(() => {
    window.addEventListener('resize', measureGeometry);
    return () => window.removeEventListener('resize', measureGeometry);
  }, [measureGeometry]);

  const handleOpenChange = (id: PopoverId, nextOpen: boolean) => {
    setOpenPopover((prev) => (nextOpen ? id : prev === id ? null : prev));
  };

  const navigateFromPopover = (path: string) => {
    setOpenPopover(null);
    onNavigate(path);
  };

  const renderNodePopoverBody = (node: MainNodeDef) => {
    if (node.id === 'device') {
      return (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)]">
              <Icon name={node.icon} size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[var(--foreground)]">{node.title}</p>
              <p className="text-xs text-[var(--foreground-muted)]">{node.role}</p>
            </div>
            <Badge tone={node.statusTone} size="compact" className="shrink-0">
              {node.statusLabel}
            </Badge>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-[var(--border)]/70 pt-2.5 text-xs">
            <dt className="text-[var(--foreground-subtle)]">Scope</dt>
            <dd className="text-right text-[var(--foreground)]">
              {mode === 'lab' ? 'Isolated lab' : `${workspaceName ?? 'Workspace'} / ${projectName ?? 'Project'}`}
            </dd>
            <dt className="text-[var(--foreground-subtle)]">Platform</dt>
            <dd className="text-right text-[var(--foreground)]">{deviceProfile ?? 'Browser lab'}</dd>
            {deviceReplicaId ? (
              <>
                <dt className="text-[var(--foreground-subtle)]">Replica ID</dt>
                <dd className="truncate text-right font-mono text-[var(--foreground)]">
                  {deviceReplicaId.slice(0, 14)}
                </dd>
              </>
            ) : null}
          </dl>
          <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--border)]/70 pt-2.5">
            <Button
              size="compact"
              variant="secondary"
              className="w-full justify-center whitespace-nowrap"
              onClick={() => navigateFromPopover(links.devices)}
            >
              Devices
            </Button>
            <Button
              size="compact"
              variant="secondary"
              className="w-full justify-center whitespace-nowrap"
              onClick={() => navigateFromPopover(links.queues)}
            >
              Queues
            </Button>
            <Button
              size="compact"
              variant="secondary"
              className="col-span-2 w-full justify-center whitespace-nowrap"
              onClick={() => navigateFromPopover(links.storage)}
            >
              Local Storage
            </Button>
          </div>
        </div>
      );
    }

    if (node.id === 'gate') {
      return (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)]">
              <Icon name={node.icon} size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--foreground)]">Transport Gate</p>
              <p className="text-xs text-[var(--foreground-muted)]">{policy.name}</p>
            </div>
            <Badge tone={node.statusTone} size="compact" className="shrink-0">
              {node.statusLabel}
            </Badge>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-[var(--border)]/70 pt-2.5 text-xs">
            <dt className="text-[var(--foreground-subtle)]">Latency / jitter</dt>
            <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
              {policy.outbound.baseLatencyMs} ms / ±{policy.outbound.jitterMs} ms
            </dd>
            <dt className="text-[var(--foreground-subtle)]">Req / res loss</dt>
            <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
              {Math.round(policy.outbound.lossProbability * 100)}% /{' '}
              {Math.round(policy.inbound.lossProbability * 100)}%
            </dd>
            <dt className="text-[var(--foreground-subtle)]">Duplicates</dt>
            <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
              {Math.round(policy.outbound.duplicateProbability * 100)}% (max +{policy.outbound.maxAdditionalCopies})
            </dd>
            <dt className="text-[var(--foreground-subtle)]">Bandwidth</dt>
            <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
              {policy.outbound.bandwidthKbps ? `${policy.outbound.bandwidthKbps} kbps` : 'Unlimited'}
            </dd>
            <dt className="text-[var(--foreground-subtle)]">Clock skew</dt>
            <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
              {policy.clockOffsetMs} ms
            </dd>
            <dt className="text-[var(--foreground-subtle)]">Applied</dt>
            <dd className="text-right text-[var(--foreground)]">
              {policyAppliedAt ? (
                <Timestamp value={policyAppliedAt} mode="relative" />
              ) : (
                'Default preview'
              )}
            </dd>
          </dl>
          <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--border)]/70 pt-2.5">
            <Button
              size="compact"
              className="col-span-2 w-full justify-center whitespace-nowrap"
              onClick={() => {
                setOpenPopover(null);
                onConfigurePolicy();
              }}
            >
              Configure policy
            </Button>
            <Button
              size="compact"
              variant="secondary"
              className={
                policy.enabled || policy.blackout
                  ? 'w-full justify-center whitespace-nowrap'
                  : 'col-span-2 w-full justify-center whitespace-nowrap'
              }
              onClick={() => {
                setOpenPopover(null);
                onOpenFaultHistory();
              }}
            >
              Fault history
            </Button>
            {policy.enabled || policy.blackout ? (
              <Button
                size="compact"
                variant="secondary"
                className="w-full justify-center whitespace-nowrap"
                onClick={() => {
                  setOpenPopover(null);
                  onDisablePolicy();
                }}
              >
                Disable
              </Button>
            ) : null}
          </div>
        </div>
      );
    }

    if (node.id === 'api') {
      const failedCount = counters.requestDropped + counters.responseSuppressed;
      return (
        <div className="space-y-3">
          <div className="flex items-start gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)]">
              <Icon name={node.icon} size={15} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[var(--foreground)]">Fastify Sync API</p>
              <p className="text-xs text-[var(--foreground-muted)]">Synchronization service</p>
            </div>
            <Badge tone={node.statusTone} size="compact" className="shrink-0">
              {node.statusLabel}
            </Badge>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-[var(--border)]/70 pt-2.5 text-xs">
            <dt className="text-[var(--foreground-subtle)]">Protocol</dt>
            <dd className="text-right font-mono text-[var(--foreground)]">v1 (push / pull)</dd>
            <dt className="text-[var(--foreground-subtle)]">Observed latency</dt>
            <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
              {apiService?.latestLatencyMs != null
                ? `${Math.round(apiService.latestLatencyMs)} ms`
                : 'Not checked'}
            </dd>
            <dt className="text-[var(--foreground-subtle)]">Probe requests</dt>
            <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
              {counters.dispatched} dispatched · {failedCount} failed
            </dd>
            <dt className="text-[var(--foreground-subtle)]">Last checked</dt>
            <dd className="text-right text-[var(--foreground)]">
              {apiService?.lastCheckedAt ? (
                <Timestamp value={apiService.lastCheckedAt} mode="relative" />
              ) : (
                'Not observed'
              )}
            </dd>
          </dl>
          <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--border)]/70 pt-2.5">
            <Button
              size="compact"
              variant="secondary"
              className={
                statusError && onRetryStatus
                  ? 'w-full justify-center whitespace-nowrap'
                  : 'col-span-2 w-full justify-center whitespace-nowrap'
              }
              onClick={() => navigateFromPopover(links.sync)}
            >
              Synchronization
            </Button>
            <Button
              size="compact"
              variant="secondary"
              className="w-full justify-center whitespace-nowrap"
              onClick={() => navigateFromPopover(links.operations)}
            >
              Operations
            </Button>
            <Button
              size="compact"
              variant="secondary"
              className="w-full justify-center whitespace-nowrap"
              onClick={() => navigateFromPopover(links.observability)}
            >
              Observability
            </Button>
            {statusError && onRetryStatus ? (
              <Button
                size="compact"
                variant="secondary"
                className="w-full justify-center whitespace-nowrap"
                onClick={onRetryStatus}
              >
                Retry health
              </Button>
            ) : null}
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-3">
        <div className="flex items-start gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)]">
            <Icon name={node.icon} size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--foreground)]">PostgreSQL</p>
            <p className="text-xs text-[var(--foreground-muted)]">Authoritative storage</p>
          </div>
          <Badge tone={node.statusTone} size="compact" className="shrink-0">
            {node.statusLabel}
          </Badge>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-[var(--border)]/70 pt-2.5 text-xs">
          <dt className="text-[var(--foreground-subtle)]">Provider</dt>
          <dd className="text-right text-[var(--foreground)]">Supabase PostgreSQL</dd>
          <dt className="text-[var(--foreground-subtle)]">Policy store</dt>
          <dd className="text-right font-mono text-[var(--foreground)]">not_enabled_live</dd>
          <dt className="text-[var(--foreground-subtle)]">DB latency</dt>
          <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
            {dbService?.latestLatencyMs != null
              ? `${Math.round(dbService.latestLatencyMs)} ms`
              : statusSnapshot?.metrics.dbLatestLatencyMs != null
                ? `${Math.round(statusSnapshot.metrics.dbLatestLatencyMs)} ms`
                : 'Not checked'}
          </dd>
          <dt className="text-[var(--foreground-subtle)]">Last checked</dt>
          <dd className="text-right text-[var(--foreground)]">
            {dbService?.lastCheckedAt ? (
              <Timestamp value={dbService.lastCheckedAt} mode="relative" />
            ) : (
              'Not observed'
            )}
          </dd>
        </dl>
        <div className="grid grid-cols-2 gap-1.5 border-t border-[var(--border)]/70 pt-2.5">
          <Button
            size="compact"
            variant="secondary"
            className="w-full justify-center whitespace-nowrap"
            onClick={() => navigateFromPopover(links.data)}
          >
            Data Foundation
          </Button>
          <Button
            size="compact"
            variant="secondary"
            className="w-full justify-center whitespace-nowrap"
            onClick={() => navigateFromPopover(links.observability)}
          >
            Observability
          </Button>
        </div>
      </div>
    );
  };

  const renderEdgePopoverBody = (edge: EdgeGeometry) => {
    const visual = edgeVisual[edge.id];
    const configuredLatency =
      edge.id === 'device-gate' || edge.id === 'gate-api'
        ? policy.enabled && !policy.blackout
          ? `${policy.outbound.baseLatencyMs} ms (±${policy.outbound.jitterMs} ms)`
          : policy.blackout
            ? 'Blocked (blackout)'
            : '0 ms (disabled)'
        : 'Server transaction';

    const measuredLatency =
      edge.id === 'api-postgres' && dbService?.latestLatencyMs != null
        ? `${Math.round(dbService.latestLatencyMs)} ms`
        : edge.id === 'gate-api' && apiService?.latestLatencyMs != null
          ? `${Math.round(apiService.latestLatencyMs)} ms`
          : lastProbe && (edge.id === 'device-gate' || edge.id === 'gate-api')
            ? `${lastProbe.injectedDelayMs} ms (probe)`
            : 'Not measured';

    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-[var(--foreground)]">
            {edge.sourceLabel} → {edge.targetLabel}
          </p>
          <Badge tone="neutral" size="compact">
            {visual.stateLabel}
          </Badge>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-[var(--border)]/70 pt-2 text-xs">
          <dt className="text-[var(--foreground-subtle)]">Direction</dt>
          <dd className="text-right text-[var(--foreground)]">{edge.direction}</dd>
          <dt className="text-[var(--foreground-subtle)]">Request type</dt>
          <dd className="text-right font-mono text-[var(--foreground)]">{edge.requestType}</dd>
          <dt className="text-[var(--foreground-subtle)]">Configured</dt>
          <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
            {configuredLatency}
          </dd>
          <dt className="text-[var(--foreground-subtle)]">Measured</dt>
          <dd className="text-right font-mono text-[var(--foreground)] tabular-nums">
            {measuredLatency}
          </dd>
          <dt className="text-[var(--foreground-subtle)]">Latest outcome</dt>
          <dd className="text-right text-[var(--foreground)]">
            {lastProbe ? lastProbe.outcome.replace(/_/g, ' ') : 'No probe run'}
          </dd>
        </dl>
      </div>
    );
  };

  return (
    <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="text-sm font-semibold text-[var(--foreground)]">Transport path</h3>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)]/60 px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--foreground-muted)] whitespace-nowrap">
            <span aria-hidden="true" className={`size-1.5 rounded-full ${statusDotClass(gateTone)}`} />
            {mode === 'lab' ? 'Preview flow' : 'Project flow'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            size="compact"
            variant="ghost"
            onClick={() => setShowInternals((v) => !v)}
            aria-expanded={showInternals}
            className="whitespace-nowrap"
          >
            <Icon name={showInternals ? 'chevronUp' : 'hierarchy'} size={13} />
            {showInternals ? 'Hide internals' : 'Show internals'}
          </Button>
          <Button
            size="compact"
            variant="secondary"
            onClick={() => onNavigate(links.playground)}
            className="hidden whitespace-nowrap sm:inline-flex"
          >
            <Icon name="topology" size={13} />
            Playground
          </Button>
        </div>
      </div>

      {/* Interactive SVG-backed transport canvas */}
      {deviceLoading ? (
        <div className="grid gap-3 md:grid-cols-4" aria-label="Loading transport path">
          {[0, 1, 2, 3].map((idx) => (
            <Skeleton key={idx} className="h-24 w-full rounded-[var(--radius-panel)]" />
          ))}
        </div>
      ) : (
        <div
          ref={containerRef}
          className="relative min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--background)]/70 p-4 sm:p-5"
          role="region"
          aria-label={`Interactive transport path from ${deviceLabel} to PostgreSQL`}
        >
          {/* Decorative SVG dot-grid + connectors + real-event pulse underneath HTML node cards */}
          <svg
            aria-hidden="true"
            width={svgSize.width || '100%'}
            height={svgSize.height || '100%'}
            className="pointer-events-none absolute inset-0 z-0"
          >
            <defs>
              <pattern
                id={gridPatternId}
                width="20"
                height="20"
                patternUnits="userSpaceOnUse"
              >
                <circle cx="1.5" cy="1.5" r="1" fill="var(--border)" fillOpacity="0.65" />
              </pattern>
              {[
                { id: arrowNormalId, color: 'var(--border-strong, var(--foreground-muted))' },
                { id: arrowWarnId, color: 'var(--warning)' },
                { id: arrowDangerId, color: 'var(--danger)' },
                { id: arrowMutedId, color: 'var(--foreground-subtle)' },
              ].map((m) => (
                <marker
                  key={m.id}
                  id={m.id}
                  viewBox="0 0 10 10"
                  refX="8"
                  refY="5"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto-start-reverse"
                >
                  <path d="M 1 1 L 9 5 L 1 9 z" fill={m.color} />
                </marker>
              ))}
            </defs>

            <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />

            {branches.map((branch) => (
              <path
                key={branch.key}
                d={branch.d}
                fill="none"
                stroke="var(--border)"
                strokeWidth="1.25"
                strokeDasharray="3 3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {edges.map((edge) => {
              const visual = edgeVisual[edge.id];
              const shouldAnimatePulse =
                pulseKey !== null &&
                lastProbe !== null &&
                ((edge.id === 'device-gate' && true) ||
                  (edge.id === 'gate-api' &&
                    lastProbe.outcome !== 'blocked_blackout' &&
                    lastProbe.outcome !== 'request_dropped') ||
                  (edge.id === 'api-postgres' && lastProbe.outcome === 'delivered'));

              return (
                <g key={edge.id}>
                  <path
                    d={edge.d}
                    fill="none"
                    stroke={visual.stroke}
                    strokeWidth="1.75"
                    strokeDasharray={visual.dashed ? '5 4' : undefined}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    markerEnd={`url(#${visual.marker})`}
                  />
                  {shouldAnimatePulse ? (
                    <circle
                      r="3.5"
                      fill={
                        lastProbe.outcome === 'delivered'
                          ? 'var(--success)'
                          : lastProbe.outcome === 'response_suppressed'
                            ? 'var(--warning)'
                            : 'var(--danger)'
                      }
                    >
                      <animateMotion dur="0.9s" repeatCount="1" path={edge.d} fill="freeze" />
                    </circle>
                  ) : null}
                </g>
              );
            })}
          </svg>

          {/* Accessible HTML node cards aligned over SVG connectors */}
          <div
            className={
              isHorizontal
                ? 'relative z-10 grid grid-cols-4 items-start gap-10'
                : 'relative z-10 flex flex-col gap-10'
            }
          >
            {nodes.map((node) => {
              const nodeBranches =
                showInternals && node.id === 'device'
                  ? replicaBranches
                  : showInternals && node.id === 'postgres'
                    ? dbBranches
                    : [];

              return (
                <div key={node.id} className="flex min-w-0 flex-col gap-2.5">
                  <div
                    ref={(el) => {
                      nodeRefs.current[node.id] = el;
                    }}
                    className="min-w-0"
                  >
                    <Popover
                      open={openPopover === node.id}
                      onOpenChange={(nextOpen) => handleOpenChange(node.id, nextOpen)}
                    >
                      <PopoverTrigger asChild>
                        <button
                          type="button"
                          aria-label={`${node.title}, ${node.role}, status ${node.statusLabel}. Open details.`}
                          className={`group flex w-full min-w-0 cursor-pointer flex-col gap-2.5 rounded-[var(--radius-panel)] border bg-[var(--surface)] p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                            openPopover === node.id
                              ? 'border-[var(--border-interactive,var(--focus-ring))]'
                              : probing
                                ? 'border-[var(--warning)]/60'
                                : 'border-[var(--border)] hover:border-[var(--border-strong,var(--foreground-muted))] hover:bg-[var(--surface-elevated)]/40'
                          }`}
                        >
                          <div className="flex min-w-0 items-start justify-between gap-2">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)]">
                              <Icon name={node.icon} size={15} />
                            </span>
                            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--background)] px-2 py-0.5 text-[0.6875rem] font-medium text-[var(--foreground-muted)] whitespace-nowrap">
                              <span
                                aria-hidden="true"
                                className={`size-1.5 rounded-full ${node.dotClass}`}
                              />
                              {node.statusLabel}
                            </span>
                          </div>
                          <div className="min-w-0 space-y-0.5">
                            <p className="truncate text-[0.8125rem] font-semibold text-[var(--foreground)]">
                              {node.title}
                            </p>
                            <p className="truncate text-[0.6875rem] text-[var(--foreground-muted)]">
                              {node.role}
                            </p>
                          </div>
                          <p className="truncate border-t border-[var(--border)]/60 pt-2 font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                            {node.metric}
                          </p>
                        </button>
                      </PopoverTrigger>
                      <PopoverContent align="center" side="bottom" className="w-72 max-w-[calc(100vw-2rem)] p-3.5">
                        {renderNodePopoverBody(node)}
                      </PopoverContent>
                    </Popover>
                  </div>

                  {nodeBranches.length > 0 ? (
                    <div className="ml-6 flex min-w-0 flex-col gap-1.5" aria-label={`${node.title} logical internals`}>
                      {nodeBranches.map((sub) => (
                        <div
                          key={sub.id}
                          ref={(el) => {
                            branchRefs.current[sub.id] = el;
                          }}
                          className="flex min-w-0 items-center gap-2 rounded-[var(--radius-navigation)] border border-dashed border-[var(--border)] bg-[var(--surface)]/80 px-2.5 py-1.5"
                        >
                          <Icon name={sub.icon} size={13} className="shrink-0 text-[var(--foreground-muted)]" />
                          <div className="min-w-0">
                            <p className="truncate text-[0.6875rem] font-medium text-[var(--foreground)]">
                              {sub.title}
                            </p>
                            <p className="truncate text-[0.625rem] text-[var(--foreground-subtle)]">
                              {sub.detail}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Accessible edge-label trigger buttons positioned at exact SVG connector midpoints */}
          {edges.map((edge) => (
            <div
              key={`label-${edge.id}`}
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
              style={{ left: edge.midX, top: edge.midY }}
            >
              <Popover
                open={openPopover === edge.id}
                onOpenChange={(nextOpen) => handleOpenChange(edge.id, nextOpen)}
              >
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Inspect connection from ${edge.sourceLabel} to ${edge.targetLabel}`}
                    className={`cursor-pointer rounded-full border px-2 py-0.5 text-[0.625rem] font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                      openPopover === edge.id
                        ? 'border-[var(--border-interactive,var(--focus-ring))] bg-[var(--surface-elevated)] text-[var(--foreground)]'
                        : 'border-[var(--border)] bg-[var(--background)] text-[var(--foreground-muted)] hover:border-[var(--border-strong,var(--foreground-muted))] hover:text-[var(--foreground)]'
                    }`}
                  >
                    {edge.label}
                  </button>
                </PopoverTrigger>
                <PopoverContent align="center" side="bottom" className="w-72 max-w-[calc(100vw-2rem)] p-3">
                  {renderEdgePopoverBody(edge)}
                </PopoverContent>
              </Popover>
            </div>
          ))}
        </div>
      )}

      {/* Honest textual summary & quick probe action */}
      <div className="flex min-w-0 flex-col gap-2 border-t border-[var(--border)]/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 flex-1 text-xs leading-relaxed text-[var(--foreground-muted)] text-pretty">
          <span className="font-medium text-[var(--foreground)]">Last probe: </span>
          {lastProbeStatusText}
        </p>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {mode === 'project' && !hasRegisteredDevice ? (
            <Button size="compact" onClick={() => onNavigate(links.devices)} className="whitespace-nowrap">
              Register device
            </Button>
          ) : null}
          <Button
            size="compact"
            variant="secondary"
            loading={probing}
            loadingText="Probing…"
            onClick={onRunProbe}
            className="whitespace-nowrap"
          >
            <Icon name="play" size={12} />
            Test path
          </Button>
        </div>
      </div>
    </Card>
  );
}
