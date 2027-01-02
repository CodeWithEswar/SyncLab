import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router';
import {
  METRIC_REGISTRY,
  evaluateAlertRule,
  evaluateEventBasedSlo,
  summarizeHistograms,
  type MetricDefinition,
} from '@synclab/core';
import {
  AlertDialog,
  AlertDialogContent,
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
  formatByteSize,
  type DataColumn,
} from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import {
  clientMetricCollector,
  probeBrowserStorage,
  type BrowserStorageObservation,
} from '../../lib/observability/client-telemetry';
import { useRealtimeConnectionSnapshot } from '../../lib/realtime/useRealtimeSync';
import { useAuth } from '../auth/providers/AuthProvider';
import {
  fetchPublicStatusSnapshot,
  type PublicStatusSnapshot,
  type StatusTimeRange,
} from '../status/status-api';
import { useProjectQuery, useWorkspaceQuery } from '../workspaces/useWorkspaceQueries';
import {
  ErrorBudgetHistoryCard,
  LatencyCdfCard,
  LatencyTrendCard,
  MetricSparkline,
  ProbeOutcomesAreaCard,
  ServiceAvailabilityTimeline,
  ServiceSmallMultiples,
} from './ObservabilityCharts';
import {
  CreateAlertRuleDialog,
  MetricDetailSheet,
  ServiceDetailSheet,
  SloSimulatorSheet,
  TelemetrySettingsSheet,
  type InspectedMetric,
} from './ObservabilitySheets';
import {
  BUILTIN_ALERT_RULES,
  DEFAULT_OBSERVABILITY_RANGE,
  OBSERVABILITY_RANGES,
  fetchApiReadySnapshot,
  fetchProjectObservabilityHealth,
  fetchProjectObservabilityMetrics,
  formatCompactAge,
  formatHealthLabel,
  formatSloTarget,
  healthTone,
  statusToComponentHealth,
  type ApiReadySnapshot,
  type EvaluatedAlertRow,
  type ProjectHealthResponse,
  type ProjectMetricsResponse,
  type StoredAlertRule,
  type UnifiedServiceItem,
} from './observability-api';

const PREFS_STORAGE_KEY = 'synclab.observability.prefs.v1';
const CUSTOM_RULES_STORAGE_KEY = 'synclab.observability.alert-rules.v1';

interface SavedPrefs {
  readonly sloTargetRatio?: number;
  readonly autoRefresh?: boolean;
}

function readPrefs(): SavedPrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as SavedPrefs;
  } catch {
    return {};
  }
}

function writePrefs(prefs: SavedPrefs): void {
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors.
  }
}

function readCustomRules(): readonly StoredAlertRule[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_RULES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredAlertRule[]) : [];
  } catch {
    return [];
  }
}

function writeCustomRules(rules: readonly StoredAlertRule[]): void {
  try {
    window.localStorage.setItem(CUSTOM_RULES_STORAGE_KEY, JSON.stringify(rules));
  } catch {
    // Ignore storage quota errors.
  }
}

function studioPathForService(id: string): { path: string | null; label: string | null } {
  switch (id) {
    case 'web':
    case 'docs':
    case 'api':
    case 'auth':
    case 'database':
      return { path: '/status', label: 'Status page' };
    case 'collections':
      return { path: '/datasets', label: 'Datasets' };
    case 'browser-storage':
      return { path: '/storage', label: 'Local Storage' };
    case 'realtime-hub':
      return { path: '/overview', label: 'Overview' };
    case 'sync-engine':
      return { path: '/sync', label: 'Push Sync' };
    case 'postgresql-database':
      return { path: '/status', label: 'Status page' };
    case 'fastify-api':
      return { path: '/status', label: 'Status page' };
    default:
      return { path: null, label: null };
  }
}

function formatMetricObservation(
  def: MetricDefinition,
  server: ProjectMetricsResponse | null,
  clientSnap: ReturnType<typeof clientMetricCollector.snapshot>,
  realtimeReceivedEvents: number,
): { value: string; rawNumeric: number | null; sampleCount: number | null; source: 'server' | 'client' | 'none' } {
  if (def.name === 'synclab.realtime.events') {
    if (realtimeReceivedEvents > 0) {
      return {
        value: `${realtimeReceivedEvents} ${def.unit}`,
        rawNumeric: realtimeReceivedEvents,
        sampleCount: realtimeReceivedEvents,
        source: 'client',
      };
    }
    return { value: '—', rawNumeric: null, sampleCount: 0, source: 'none' };
  }

  const checkSnapshot = (
    snap: ReturnType<typeof clientMetricCollector.snapshot>,
    source: 'server' | 'client',
  ) => {
    if (def.type === 'counter') {
      const entries = Object.entries(snap.counters).filter(
        ([k]) => k === def.name || k.startsWith(`${def.name}{`),
      );
      if (entries.length === 0) return null;
      const sum = entries.reduce((acc, [, v]) => acc + v, 0);
      return {
        value: `${sum.toLocaleString()} ${def.unit}`,
        rawNumeric: sum,
        sampleCount: sum,
        source,
      };
    }
    if (def.type === 'gauge') {
      const entries = Object.entries(snap.gauges).filter(
        ([k]) => k === def.name || k.startsWith(`${def.name}{`),
      );
      if (entries.length === 0) return null;
      const sum = entries.reduce((acc, [, v]) => acc + v, 0);
      return {
        value: `${sum.toLocaleString()} ${def.unit}`,
        rawNumeric: sum,
        sampleCount: entries.length,
        source,
      };
    }
    const hists = Object.entries(snap.histograms)
      .filter(([k]) => k === def.name || k.startsWith(`${def.name}{`))
      .map(([, h]) => h);
    const summary = summarizeHistograms(hists);
    if (!summary) return null;
    const p95 = summary.p95;
    return {
      value: p95 !== null ? `p95 ${Math.round(p95)} ${def.unit}` : '—',
      rawNumeric: p95 !== null ? Math.round(p95) : null,
      sampleCount: summary.count,
      source,
    };
  };

  if (server) {
    const serverHit = checkSnapshot(server.metricsSnapshot, 'server');
    if (serverHit) return serverHit;
  }
  const clientHit = checkSnapshot(clientSnap, 'client');
  if (clientHit) return clientHit;

  return { value: '—', rawNumeric: null, sampleCount: 0, source: 'none' };
}

function downloadDiagnosticsJson(payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `synclab-observability-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isMobile;
}

export default function ObservabilityPage() {
  const navigate = useNavigate();
  const isMobile = useIsMobileViewport();
  const { config, apiHealth } = useOutletContext<ShellOutletContext>();
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug?: string;
    projectSlug?: string;
  }>();
  const { accessMode, getAccessToken } = useAuth();
  const realtime = useRealtimeConnectionSnapshot();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const projectQuery = useProjectQuery(workspaceQuery.data?.id, projectSlug);
  const workspaceId = workspaceQuery.data?.id;
  const projectId = projectQuery.data?.id;
  const isProjectScope = Boolean(workspaceSlug && projectSlug);

  const [activeTab, setActiveTab] = useState('overview');
  const [range, setRange] = useState<StatusTimeRange>(DEFAULT_OBSERVABILITY_RANGE);
  const [sloTargetRatio, setSloTargetRatio] = useState<number>(() => {
    const saved = readPrefs().sloTargetRatio;
    return typeof saved === 'number' && saved > 0 && saved <= 1 ? saved : 0.995;
  });
  const [autoRefresh, setAutoRefresh] = useState<boolean>(() => readPrefs().autoRefresh ?? false);
  const [showSampleAlerts, setShowSampleAlerts] = useState(false);

  const [statusSnapshot, setStatusSnapshot] = useState<PublicStatusSnapshot | null>(null);
  const [readySnapshot, setReadySnapshot] = useState<ApiReadySnapshot | null>(null);
  const [projectMetrics, setProjectMetrics] = useState<ProjectMetricsResponse | null>(null);
  const [projectHealth, setProjectHealth] = useState<ProjectHealthResponse | null>(null);
  const [storageObs, setStorageObs] = useState<BrowserStorageObservation | null>(null);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [isManualRefreshing, setIsManualRefreshing] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);

  // Metric Explorer filters
  const [metricTypeFilter, setMetricTypeFilter] = useState<'all' | 'counter' | 'gauge' | 'histogram'>('all');
  const [metricDataFilter, setMetricDataFilter] = useState<'all' | 'observed' | 'missing'>('all');

  // Alert rules state
  const [rules, setRules] = useState<readonly StoredAlertRule[]>(() => [
    ...BUILTIN_ALERT_RULES,
    ...(typeof window !== 'undefined' ? readCustomRules() : []),
  ]);
  const [sampleAcked, setSampleAcked] = useState(false);
  const [rulePendingDelete, setRulePendingDelete] = useState<StoredAlertRule | null>(null);

  // Progressive disclosure sheets & dialogs
  const [sloSheetOpen, setSloSheetOpen] = useState(false);
  const [settingsSheetOpen, setSettingsSheetOpen] = useState(false);
  const [createAlertOpen, setCreateAlertOpen] = useState(false);
  const [selectedService, setSelectedService] = useState<UnifiedServiceItem | null>(null);
  const [selectedMetric, setSelectedMetric] = useState<InspectedMetric | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const refreshTelemetry = useCallback(async (options?: { readonly manual?: boolean }) => {
    const manual = options?.manual === true;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    if (manual) {
      setIsManualRefreshing(true);
    }

    try {
      const token =
        accessMode === 'authenticated' && workspaceId && projectId
          ? await getAccessToken().catch(() => null)
          : null;

      const [statusRes, readyRes, storageRes, metricsRes, healthRes] = await Promise.allSettled([
        fetchPublicStatusSnapshot(config.VITE_API_BASE_URL, range, controller.signal),
        fetchApiReadySnapshot(config.VITE_API_BASE_URL, controller.signal),
        probeBrowserStorage(),
        token && workspaceId && projectId
          ? fetchProjectObservabilityMetrics(
              config.VITE_API_BASE_URL,
              token,
              workspaceId,
              projectId,
              controller.signal,
            )
          : Promise.resolve(null),
        token && workspaceId && projectId
          ? fetchProjectObservabilityHealth(
              config.VITE_API_BASE_URL,
              token,
              workspaceId,
              projectId,
              controller.signal,
            )
          : Promise.resolve(null),
      ]);

      if (controller.signal.aborted) return;

      if (statusRes.status === 'fulfilled') setStatusSnapshot(statusRes.value);
      if (readyRes.status === 'fulfilled') setReadySnapshot(readyRes.value);
      if (storageRes.status === 'fulfilled') setStorageObs(storageRes.value);
      if (metricsRes.status === 'fulfilled' && metricsRes.value) setProjectMetrics(metricsRes.value);
      if (healthRes.status === 'fulfilled' && healthRes.value) setProjectHealth(healthRes.value);

      if (statusRes.status === 'rejected' && readyRes.status === 'rejected') {
        setProbeError('Live API monitoring endpoints could not be reached. Showing only locally available observations.');
      } else {
        setProbeError(null);
      }

      setLastUpdatedAt(new Date().toISOString());
    } finally {
      if (!controller.signal.aborted) {
        setIsInitialLoading(false);
        if (manual) setIsManualRefreshing(false);
      }
    }
  }, [accessMode, config.VITE_API_BASE_URL, getAccessToken, projectId, range, workspaceId]);

  useEffect(() => {
    void refreshTelemetry();
    return () => {
      abortRef.current?.abort();
    };
  }, [refreshTelemetry]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshTelemetry();
      }
    }, 60_000);
    return () => window.clearInterval(id);
  }, [autoRefresh, refreshTelemetry]);

  const handleSloTargetChange = (next: number) => {
    setSloTargetRatio(next);
    writePrefs({ sloTargetRatio: next, autoRefresh });
  };

  const handleAutoRefreshChange = (next: boolean) => {
    setAutoRefresh(next);
    writePrefs({ sloTargetRatio, autoRefresh: next });
  };

  const rangeMeta =
    OBSERVABILITY_RANGES.find((item) => item.value === range) ?? {
      value: '24h' as const,
      label: 'Last 24 hours',
      shortLabel: '24h',
    };

  const clientSnap = clientMetricCollector.snapshot();

  // Unified honest service health list (server + client + optional integrations)
  const services: readonly UnifiedServiceItem[] = useMemo(() => {
    const items: UnifiedServiceItem[] = [];

    if (projectHealth && projectHealth.components.length > 0) {
      for (const comp of projectHealth.components) {
        if (comp.component === 'otel-collector') continue;
        const link = studioPathForService(comp.component);
        items.push({
          id: comp.component,
          name: comp.displayName,
          group: 'server',
          status: comp.status,
          evidenceSource: comp.evidenceSource,
          observedAt: comp.observedAt,
          freshnessTtlMs: comp.freshnessTtlMs,
          latencyMs: comp.latencyMs,
          uptimePercent: null,
          reason: comp.reason,
          studioPath: comp.studioPath ?? link.path,
          studioLabel: link.label,
          stale: comp.status === 'stale',
        });
      }
    } else if (statusSnapshot && statusSnapshot.services.length > 0) {
      for (const svc of statusSnapshot.services) {
        const link = studioPathForService(svc.id);
        items.push({
          id: svc.id,
          name: svc.displayName,
          group: 'server',
          status: svc.stale ? 'stale' : statusToComponentHealth(svc.status),
          evidenceSource: statusSnapshot.monitoringCoverage.source,
          observedAt: svc.lastCheckedAt,
          freshnessTtlMs: statusSnapshot.monitoringCoverage.checkIntervalSeconds * 3 * 1000,
          latencyMs: svc.latestLatencyMs,
          uptimePercent: svc.uptimePercent,
          reason: svc.description,
          studioPath: link.path,
          studioLabel: link.label,
          stale: svc.stale,
        });
      }
    } else {
      items.push({
        id: 'fastify-api',
        name: 'Fastify API',
        group: 'server',
        status:
          apiHealth.state === 'reachable'
            ? 'healthy'
            : apiHealth.state === 'unreachable'
              ? 'unavailable'
              : apiHealth.state === 'checking'
                ? 'initializing'
                : 'unknown',
        evidenceSource: readySnapshot ? 'api_ready_probe' : 'api_health_probe',
        observedAt: apiHealth.checkedAt,
        freshnessTtlMs: 60_000,
        latencyMs: null,
        uptimePercent: null,
        reason:
          apiHealth.state === 'reachable'
            ? `API responded to /health (v${apiHealth.version ?? 'unknown'}).`
            : apiHealth.state === 'unreachable'
              ? 'API liveness probe failed or timed out.'
              : 'API health has not yet been verified.',
        studioPath: '/status',
        studioLabel: 'Status page',
        stale: false,
      });

      if (readySnapshot) {
        const dbCheck = readySnapshot.checks['database'];
        if (dbCheck) {
          items.push({
            id: 'postgresql-database',
            name: 'PostgreSQL Database',
            group: 'server',
            status:
              dbCheck.status === 'not_configured'
                ? 'not-configured'
                : dbCheck.detail.includes('verified')
                  ? 'healthy'
                  : 'unknown',
            evidenceSource: 'api_ready_probe',
            observedAt: readySnapshot.timestamp,
            freshnessTtlMs: 300_000,
            latencyMs: null,
            uptimePercent: null,
            reason: dbCheck.detail,
            studioPath: '/status',
            studioLabel: 'Status page',
            stale: false,
          });
        }
        const authCheck = readySnapshot.checks['auth'];
        if (authCheck) {
          items.push({
            id: 'auth',
            name: 'Authentication & Sessions',
            group: 'server',
            status: authCheck.status === 'not_configured' ? 'not-configured' : 'unknown',
            evidenceSource: 'api_ready_probe',
            observedAt: readySnapshot.timestamp,
            freshnessTtlMs: 300_000,
            latencyMs: null,
            uptimePercent: null,
            reason: authCheck.detail,
            studioPath: '/status',
            studioLabel: 'Status page',
            stale: false,
          });
        }
      }
    }

    // Real client-side Realtime event bus health
    items.push({
      id: 'realtime-hub',
      name: 'Realtime Event Delivery',
      group: 'client',
      status:
        realtime.state === 'connected'
          ? 'healthy'
          : realtime.state === 'reconnecting' || realtime.state === 'degraded'
            ? 'degraded'
            : realtime.state === 'offline' || realtime.state === 'unauthorized'
              ? 'unavailable'
              : realtime.activeSubscriptions > 0
                ? 'initializing'
                : 'unknown',
      evidenceSource: 'browser_realtime_store',
      observedAt: realtime.lastEventAt,
      freshnessTtlMs: null,
      latencyMs: null,
      uptimePercent: null,
      reason:
        realtime.activeSubscriptions > 0
          ? `${realtime.activeSubscriptions} active channel(s), ${realtime.receivedEvents} received, ${realtime.duplicatesDiscarded} duplicates discarded, ${realtime.droppedEvents} dropped.`
          : 'No active Realtime channel subscriptions in this tab yet.',
      studioPath: '/overview',
      studioLabel: 'Overview',
      stale: false,
    });

    // Real browser origin storage observation (strictly labeled as local browser storage)
    items.push({
      id: 'browser-storage',
      name: 'Browser Local Storage & OPFS',
      group: 'client',
      status: storageObs?.status ?? 'unknown',
      evidenceSource: 'navigator_storage_api',
      observedAt: storageObs?.observedAt ?? null,
      freshnessTtlMs: null,
      latencyMs: null,
      uptimePercent: null,
      reason: storageObs
        ? `${storageObs.reason}${
            storageObs.usedBytes !== null && storageObs.quotaBytes !== null
              ? ` (${formatByteSize(storageObs.usedBytes)} / ${formatByteSize(storageObs.quotaBytes)}, persistent: ${storageObs.persisted === null ? 'unknown' : storageObs.persisted ? 'yes' : 'no'}).`
              : ''
          }`
        : 'Browser origin storage estimate has not been read yet.',
      studioPath: '/storage',
      studioLabel: 'Local Storage',
      stale: false,
    });

    // Optional external OpenTelemetry Collector
    items.push({
      id: 'otel-collector',
      name: 'External OTel Collector',
      group: 'integration',
      status: 'not-configured',
      evidenceSource: 'environment_config',
      observedAt: null,
      freshnessTtlMs: 30_000,
      latencyMs: null,
      uptimePercent: null,
      reason:
        'Optional OpenTelemetry OTLP collector is not configured. SyncLab uses its built-in bounded local collector without requiring paid monitoring stacks.',
      studioPath: null,
      studioLabel: null,
      stale: false,
    });

    return items;
  }, [apiHealth, projectHealth, readySnapshot, realtime, statusSnapshot, storageObs]);

  // Real metric rows for the searchable Metric Explorer DataTable
  const metricRows = useMemo(() => {
    return METRIC_REGISTRY.map((def) => {
      const obs = formatMetricObservation(def, projectMetrics, clientSnap, realtime.receivedEvents);
      return {
        definition: def,
        observedValue: obs.value,
        rawNumeric: obs.rawNumeric,
        sampleCount: obs.sampleCount,
        source: obs.source,
      };
    });
  }, [clientSnap, projectMetrics, realtime.receivedEvents]);

  const filteredMetricRows = useMemo(() => {
    return metricRows.filter((row) => {
      if (metricTypeFilter !== 'all' && row.definition.type !== metricTypeFilter) return false;
      if (metricDataFilter === 'observed' && row.source === 'none') return false;
      if (metricDataFilter === 'missing' && row.source !== 'none') return false;
      return true;
    });
  }, [metricDataFilter, metricRows, metricTypeFilter]);

  // Honest SLO summary derived ONLY from actual observed counts in statusSnapshot
  const observedSlo = useMemo(() => {
    const apiSvc = statusSnapshot?.services.find((s) => s.id === 'api');
    if (!apiSvc || apiSvc.totalChecksInRange <= 0) return null;
    const failedChecks = apiSvc.days.reduce((sum, day) => sum + day.failedChecks, 0);
    return evaluateEventBasedSlo({
      eligibleEvents: apiSvc.totalChecksInRange,
      badEvents: failedChecks,
      targetRatio: sloTargetRatio,
    });
  }, [sloTargetRatio, statusSnapshot]);

  // Evaluate declarative alert rules against real observations (OBS-020)
  const evaluatedAlerts: readonly EvaluatedAlertRow[] = useMemo(() => {
    const byName = new Map(metricRows.map((r) => [r.definition.name, r]));
    const rows: EvaluatedAlertRow[] = rules.map((rule) => {
      const metric = byName.get(rule.metricName);
      const val = metric?.rawNumeric ?? null;
      const count = metric?.sampleCount ?? 0;
      return {
        rule,
        sampleValue: val,
        sampleCount: count,
        state: evaluateAlertRule(
          rule,
          { value: val, sampleCount: count },
          { acknowledged: rule.acknowledged },
        ),
        dataOrigin: 'live',
      };
    });

    if (showSampleAlerts) {
      const sampleRule: StoredAlertRule = {
        ruleId: 'sample-queue-backlog',
        metricName: 'synclab.queue.pending',
        op: 'gt',
        threshold: 100,
        minSamples: 1,
        severity: 'warning',
        description: 'Sample preview rule demonstrating firing → acknowledged transitions.',
        builtin: true,
        acknowledged: sampleAcked,
      };
      rows.push({
        rule: sampleRule,
        sampleValue: 140,
        sampleCount: 1,
        state: evaluateAlertRule(
          sampleRule,
          { value: 140, sampleCount: 1 },
          { previousState: 'firing', acknowledged: sampleAcked },
        ),
        dataOrigin: 'sample',
      });
    }

    return rows;
  }, [metricRows, rules, sampleAcked, showSampleAlerts]);

  const firingAlertCount = evaluatedAlerts.filter(
    (row) => row.dataOrigin === 'live' && (row.state === 'firing' || row.state === 'acknowledged'),
  ).length;
  const activeIncidentsCount = statusSnapshot ? statusSnapshot.activeIncidents.length : null;
  const observedReliability = statusSnapshot?.metrics.apiAvailabilityPercent ?? null;
  const observedP95Latency =
    projectMetrics?.apiRuntimeStats.p95LatencyMs ?? statusSnapshot?.metrics.apiP95LatencyMs ?? null;
  const observedMedianLatency =
    projectMetrics?.apiRuntimeStats.p50LatencyMs ??
    statusSnapshot?.metrics.apiMedianLatencyMs ??
    null;

  const connectionStatusBadge = useMemo(() => {
    if (isInitialLoading && !lastUpdatedAt) {
      return { label: 'Checking', tone: 'info' as const };
    }
    if (projectMetrics !== null) {
      return { label: 'Runtime metrics', tone: 'success' as const };
    }
    if (statusSnapshot !== null) {
      return { label: 'Probe history', tone: 'info' as const };
    }
    if (apiHealth.state === 'reachable') {
      return { label: 'API reachable', tone: 'success' as const };
    }
    if (apiHealth.state === 'unreachable') {
      return { label: 'API unreachable', tone: 'warning' as const };
    }
    return { label: 'Local only', tone: 'neutral' as const };
  }, [apiHealth.state, isInitialLoading, lastUpdatedAt, projectMetrics, statusSnapshot]);

  const metricColumns: readonly DataColumn<(typeof metricRows)[number]>[] = useMemo(
    () => [
      {
        label: 'Metric',
        value: (row) => row.definition.name,
        render: (row) => (
          <button
            type="button"
            className="text-left font-mono text-xs font-medium text-[var(--foreground)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            onClick={() => setSelectedMetric(row)}
          >
            {row.definition.name}
          </button>
        ),
      },
      {
        label: 'Type',
        value: (row) => row.definition.type,
        render: (row) => (
          <Badge size="compact" tone="neutral">
            {row.definition.type}
          </Badge>
        ),
      },
      {
        label: 'Observed',
        value: (row) => row.observedValue,
        render: (row) => (
          <span
            className={cn(
              'font-mono text-xs tabular-nums',
              row.source === 'none'
                ? 'text-[var(--foreground-muted)]'
                : 'font-semibold text-[var(--foreground)]',
            )}
          >
            {row.observedValue}
          </span>
        ),
      },
      {
        label: 'Owner',
        value: (row) => row.definition.owner,
        render: (row) => (
          <span className="text-xs text-[var(--foreground-secondary)]">{row.definition.owner}</span>
        ),
      },
      {
        label: 'Source',
        value: (row) => row.source,
        render: (row) => (
          <Badge size="compact" tone={row.source === 'none' ? 'neutral' : 'success'}>
            {row.source === 'server'
              ? 'Server'
              : row.source === 'client'
                ? 'Browser'
                : 'No data'}
          </Badge>
        ),
      },
    ],
    [],
  );

  const toggleRuleAck = (ruleId: string) => {
    if (ruleId === 'sample-queue-backlog') {
      setSampleAcked((prev) => !prev);
      return;
    }
    setRules((prev) => {
      const next = prev.map((r) => (r.ruleId === ruleId ? { ...r, acknowledged: !r.acknowledged } : r));
      writeCustomRules(next.filter((r) => !r.builtin));
      return next;
    });
  };

  const addCustomRule = (rule: StoredAlertRule) => {
    setRules((prev) => {
      const next = [...prev, rule];
      writeCustomRules(next.filter((r) => !r.builtin));
      return next;
    });
  };

  const confirmDeleteRule = () => {
    if (!rulePendingDelete) return;
    setRules((prev) => {
      const next = prev.filter((r) => r.ruleId !== rulePendingDelete.ruleId);
      writeCustomRules(next.filter((r) => !r.builtin));
      return next;
    });
    setRulePendingDelete(null);
  };

  const handleExport = () => {
    downloadDiagnosticsJson({
      exportedAt: new Date().toISOString(),
      scope: isProjectScope ? 'project' : 'platform',
      range,
      apiHealthState: apiHealth.state,
      observedSlo,
      services,
      metrics: metricRows.map((m) => ({
        name: m.definition.name,
        type: m.definition.type,
        unit: m.definition.unit,
        observedValue: m.observedValue,
        source: m.source,
      })),
      alerts: evaluatedAlerts.map((a) => ({
        ruleId: a.rule.ruleId,
        metricName: a.rule.metricName,
        state: a.state,
        dataOrigin: a.dataOrigin,
      })),
    });
  };

  const activeFilterCount =
    (metricTypeFilter !== 'all' ? 1 : 0) + (metricDataFilter !== 'all' ? 1 : 0);

  return (
    <PageLayout variant="wide" className="gap-4">
      <PageHeader
        title="Observability"
        actionsClassName="w-full sm:w-auto"
        actions={
          <div className="flex w-full min-w-0 flex-nowrap items-center justify-between gap-2 sm:w-auto sm:justify-end">
            <div className="min-w-0 flex-1 sm:w-36 sm:flex-none">
              <Select
                aria-label="Observation time range"
                value={range}
                onValueChange={(value) => setRange(value as StatusTimeRange)}
                options={OBSERVABILITY_RANGES.map((item) => ({
                  value: item.value,
                  label: item.label,
                }))}
                className="h-[var(--control-sm)] w-full text-xs"
              />
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Tooltip content="Refresh telemetry probes">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={isManualRefreshing}
                  leadingIcon={<Icon name="refresh" size={14} />}
                  onClick={() => void refreshTelemetry({ manual: true })}
                  aria-label="Refresh telemetry probes"
                >
                  <span className="hidden sm:inline">
                    {isManualRefreshing ? 'Refreshing…' : 'Refresh'}
                  </span>
                </Button>
              </Tooltip>

              <Tooltip content="Telemetry settings">
                <Button
                  size="sm"
                  variant="icon"
                  aria-label="Telemetry settings"
                  onClick={() => setSettingsSheetOpen(true)}
                >
                  <Icon name="settings" size={16} />
                </Button>
              </Tooltip>

              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <Button size="sm" variant="icon" aria-label="More observability actions">
                    <Icon name="more" size={16} />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setSloSheetOpen(true)}>
                    <Icon name="analytics" size={14} />
                    Open SLO simulator
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={handleExport}>
                    <Icon name="download" size={14} />
                    Export diagnostics JSON
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void navigate('/status')}>
                    <Icon name="externalLink" size={14} />
                    Public status page
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        }
      />

      {/* Compact status & freshness toolbar (matches Causality & CRDT studios) */}
      <div className="flex flex-col gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start">
          <div className="flex flex-wrap items-center gap-2">
            <Badge size="compact" tone={connectionStatusBadge.tone}>
              {connectionStatusBadge.label}
            </Badge>
            <Badge size="compact" tone="neutral">
              {isProjectScope ? 'Project scope' : 'Platform scope'}
            </Badge>
          </div>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                size="compact"
                variant="ghost"
                aria-label="About honest telemetry boundaries"
                className="shrink-0 text-[var(--foreground-muted)]"
              >
                <Icon name="info" size={14} />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(20rem,calc(100vw-2rem))] space-y-2 text-xs leading-relaxed">
              <p className="font-semibold text-[var(--foreground)]">
                Honest telemetry boundary (OBS-001, OBS-002, OBS-018)
              </p>
              <p>
                Every metric reflects actual server or browser observations. Missing data renders
                as <span className="font-mono">—</span> or <span className="font-mono">No data</span>,
                never fabricated zeros or healthy scores.
              </p>
              <p className="text-[var(--foreground-muted)]">
                The SLO simulator is isolated inside its own drawer and never alters live
                reliability figures. External OpenTelemetry stacks remain optional.
              </p>
            </PopoverContent>
          </Popover>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--foreground-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <Icon name="clock" size={12} />
            {lastUpdatedAt ? `Updated ${formatCompactAge(lastUpdatedAt)}` : 'Awaiting first probe'}
          </span>
          <span className="hidden sm:inline text-[var(--foreground-subtle)]">·</span>
          <span className="hidden sm:inline">OTel: not configured</span>
        </div>
      </div>

      {probeError ? (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[var(--radius-panel)] border border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-3 text-xs text-[var(--warning-foreground)]"
        >
          <Icon name="warning" size={15} className="mt-0.5 shrink-0" />
          <div className="min-w-0 flex-1">{probeError}</div>
        </div>
      ) : null}

      {/* 4 Primary Honest KPI Summary Cards */}
      <section
        aria-label="Key reliability metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--foreground-muted)]">
              Service reliability
            </span>
            <Badge size="compact" tone={observedReliability === null ? 'neutral' : healthTone(observedSlo?.status ?? 'healthy')}>
              {observedReliability === null ? 'No data' : `Target ${formatSloTarget(sloTargetRatio)}`}
            </Badge>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {observedReliability !== null ? `${observedReliability.toFixed(2)}%` : '—'}
          </p>
          <p className="mt-1 text-xs text-[var(--foreground-muted)]">
            {observedReliability !== null
              ? `${rangeMeta.label} observed API probes`
              : 'Awaiting monitoring history'}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--foreground-muted)]">
              Error budget remaining
            </span>
            {observedSlo ? (
              <Badge size="compact" tone={healthTone(observedSlo.status)}>
                {formatHealthLabel(observedSlo.status)}
              </Badge>
            ) : null}
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {observedSlo && observedSlo.consumedBudgetRatio !== null
              ? Number.isFinite(observedSlo.consumedBudgetRatio)
                ? `${((1 - observedSlo.consumedBudgetRatio) * 100).toFixed(1)}%`
                : 'Exhausted'
              : '—'}
          </p>
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-[var(--foreground-muted)]">
            <span className="truncate">
              {observedSlo
                ? `${observedSlo.remainingBadEvents} budget units left`
                : 'No eligible events observed'}
            </span>
            <button
              type="button"
              onClick={() => setSloSheetOpen(true)}
              className="shrink-0 font-medium text-[var(--interactive-foreground)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              Simulate
            </button>
          </div>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--foreground-muted)]">
              API latency (p95)
            </span>
            <Badge size="compact" tone="neutral">
              {projectMetrics?.apiRuntimeStats.p95LatencyMs !== null &&
              projectMetrics?.apiRuntimeStats.p95LatencyMs !== undefined
                ? 'Process'
                : statusSnapshot?.metrics.apiP95LatencyMs !== null &&
                    statusSnapshot?.metrics.apiP95LatencyMs !== undefined
                  ? rangeMeta.shortLabel
                  : 'No data'}
            </Badge>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {observedP95Latency !== null ? `${Math.round(observedP95Latency)} ms` : '—'}
          </p>
          <p className="mt-1 text-xs text-[var(--foreground-muted)]">
            {observedMedianLatency !== null
              ? `Median ${Math.round(observedMedianLatency)} ms`
              : 'Awaiting observations'}
          </p>
          <MetricSparkline
            values={(statusSnapshot?.apiLatencySeries ?? []).slice(-24).map((p) => p.latencyMs)}
            colorVar="var(--chart-1)"
            ariaLabel="Recent API latency trend"
          />
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--foreground-muted)]">
              Active incidents
            </span>
            {firingAlertCount > 0 ? (
              <Badge size="compact" tone="danger">
                {firingAlertCount} alert{firingAlertCount === 1 ? '' : 's'}
              </Badge>
            ) : null}
          </div>
          <p className="mt-2 font-mono text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {activeIncidentsCount !== null ? activeIncidentsCount : '—'}
          </p>
          <p className="mt-1 text-xs text-[var(--foreground-muted)]">
            {activeIncidentsCount !== null
              ? activeIncidentsCount === 0
                ? 'No active platform incidents'
                : 'Reported by monitoring service'
              : 'Status feed not polled'}
          </p>
        </Card>
      </section>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <div className="overflow-x-auto pb-1 scrollbar-none">
          <TabsList aria-label="Observability views" className="w-max min-w-full justify-start sm:w-auto sm:min-w-0">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="services">Services</TabsTrigger>
            <TabsTrigger value="metrics">Metric Explorer</TabsTrigger>
            <TabsTrigger value="alerts">Alerts</TabsTrigger>
          </TabsList>
        </div>

        {/* OVERVIEW TAB */}
        <TabsContent value="overview" className="space-y-5">
          {/* Full-width interactive latency area chart */}
          <LatencyTrendCard
            apiSeries={statusSnapshot?.apiLatencySeries ?? []}
            dbSeries={statusSnapshot?.dbLatencySeries ?? []}
            range={range}
            loading={isInitialLoading && !statusSnapshot}
            windowLabel={rangeMeta.label}
          />

          {/* Compact connected services grid */}
          <Card className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 pb-3">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Connected services
              </h2>
              <button
                type="button"
                onClick={() => setActiveTab('services')}
                className="cursor-pointer text-xs font-medium text-[var(--interactive-foreground)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              >
                View all →
              </button>
            </div>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {services.slice(0, 6).map((svc) => (
                <li key={svc.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedService(svc)}
                    className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--foreground)]">
                        {svc.name}
                      </p>
                      <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                        {svc.evidenceSource}
                      </p>
                    </div>
                    <Badge
                      size="compact"
                      tone={healthTone(svc.status)}
                      className="shrink-0 whitespace-nowrap"
                    >
                      {formatHealthLabel(svc.status)}
                    </Badge>
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          {/* Time-series breakdown row (no bar, pie, donut, or radial charts) */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            <ProbeOutcomesAreaCard
              services={statusSnapshot?.services ?? []}
              windowLabel={rangeMeta.label}
            />
            <ErrorBudgetHistoryCard
              services={statusSnapshot?.services ?? []}
              slo={observedSlo}
              targetRatio={sloTargetRatio}
              onSimulate={() => setSloSheetOpen(true)}
            />
            <div className="min-w-0 md:col-span-2 xl:col-span-1">
              <LatencyCdfCard
                apiSeries={statusSnapshot?.apiLatencySeries ?? []}
                dbSeries={statusSnapshot?.dbLatencySeries ?? []}
              />
            </div>
          </div>

          {/* Interactive service latency bar chart */}
          <ServiceSmallMultiples
            services={statusSnapshot?.services ?? []}
            apiSeries={statusSnapshot?.apiLatencySeries ?? []}
            dbSeries={statusSnapshot?.dbLatencySeries ?? []}
            windowLabel={rangeMeta.label}
          />

          {/* Segmented availability timeline */}
          <ServiceAvailabilityTimeline
            services={statusSnapshot?.services ?? []}
            windowLabel={rangeMeta.label}
          />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Card className="flex flex-col items-stretch gap-3.5 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="min-w-0 space-y-1">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">SLO simulator</h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Explore event-based error budgets without affecting live metrics.
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="w-full shrink-0 justify-center sm:w-auto"
                trailingIcon={<Icon name="arrowRight" size={14} />}
                onClick={() => setSloSheetOpen(true)}
              >
                Open simulator
              </Button>
            </Card>

            <Card className="flex flex-col items-stretch gap-3.5 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="min-w-0 space-y-1">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">Metric explorer</h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  {METRIC_REGISTRY.length} canonical metrics registered · bounded cardinality enforced.
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="w-full shrink-0 justify-center sm:w-auto"
                trailingIcon={<Icon name="arrowRight" size={14} />}
                onClick={() => setActiveTab('metrics')}
              >
                Explore metrics
              </Button>
            </Card>
          </div>
        </TabsContent>

        {/* SERVICES TAB */}
        <TabsContent value="services" className="space-y-4">
          <Card className="overflow-hidden p-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Component health matrix
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Freshness-aware observations across server, browser, and integrations.
                </p>
              </div>
              <Badge size="compact" tone="neutral" className="shrink-0 whitespace-nowrap">
                {services.length} components
              </Badge>
            </div>
            {isMobile ? (
              <ul className="divide-y divide-[var(--border)]">
                {services.map((svc) => (
                  <li key={svc.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedService(svc)}
                      className="flex w-full flex-col gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-[var(--foreground)]">
                            {svc.name}
                          </p>
                          <p className="truncate font-mono text-[11px] text-[var(--foreground-muted)] capitalize">
                            {svc.group} · {svc.evidenceSource}
                          </p>
                        </div>
                        <Badge
                          size="compact"
                          tone={healthTone(svc.status)}
                          className="shrink-0 whitespace-nowrap"
                        >
                          {formatHealthLabel(svc.status)}
                        </Badge>
                      </div>
                      <div className="flex items-center justify-between gap-3 text-[11px] text-[var(--foreground-muted)]">
                        <span className="font-mono tabular-nums text-[var(--foreground-secondary)]">
                          {svc.latencyMs !== null ? `${Math.round(svc.latencyMs)} ms` : '—'}
                        </span>
                        <span className="font-mono">{formatCompactAge(svc.observedAt)}</span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Service</TableHead>
                      <TableHead>Scope</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Latency</TableHead>
                      <TableHead>Evidence</TableHead>
                      <TableHead>Last observed</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {services.map((svc) => (
                      <TableRow
                        key={svc.id}
                        className="cursor-pointer hover:bg-[var(--surface-hover)]"
                        onClick={() => setSelectedService(svc)}
                      >
                        <TableCell>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedService(svc);
                            }}
                            className="text-left text-xs font-medium text-[var(--foreground)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                          >
                            {svc.name}
                          </button>
                        </TableCell>
                        <TableCell className="text-xs text-[var(--foreground-muted)] capitalize whitespace-nowrap">
                          {svc.group}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            size="compact"
                            tone={healthTone(svc.status)}
                            className="whitespace-nowrap"
                          >
                            {formatHealthLabel(svc.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums whitespace-nowrap">
                          {svc.latencyMs !== null ? `${Math.round(svc.latencyMs)} ms` : '—'}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-[var(--foreground-muted)] whitespace-nowrap">
                          {svc.evidenceSource}
                        </TableCell>
                        <TableCell className="font-mono text-xs text-[var(--foreground-muted)] whitespace-nowrap">
                          {formatCompactAge(svc.observedAt)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Card>
        </TabsContent>

        {/* METRIC EXPLORER TAB */}
        <TabsContent value="metrics" className="space-y-4">
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Canonical metric explorer
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Bounded cardinality registry (OBS-010). Click any metric to inspect boundaries and
                  approved attributes.
                </p>
              </div>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    leadingIcon={<Icon name="filter" size={14} />}
                  >
                    Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 space-y-4">
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                      Instrument type
                    </span>
                    <Select
                      aria-label="Filter metrics by type"
                      value={metricTypeFilter}
                      onValueChange={(v) =>
                        setMetricTypeFilter(v as 'all' | 'counter' | 'gauge' | 'histogram')
                      }
                      options={[
                        { value: 'all', label: 'All types' },
                        { value: 'counter', label: 'Counter' },
                        { value: 'gauge', label: 'Gauge' },
                        { value: 'histogram', label: 'Histogram' },
                      ]}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                      Data availability
                    </span>
                    <Select
                      aria-label="Filter metrics by data availability"
                      value={metricDataFilter}
                      onValueChange={(v) =>
                        setMetricDataFilter(v as 'all' | 'observed' | 'missing')
                      }
                      options={[
                        { value: 'all', label: 'All metrics' },
                        { value: 'observed', label: 'Observed only' },
                        { value: 'missing', label: 'Awaiting data' },
                      ]}
                    />
                  </div>
                  {activeFilterCount > 0 ? (
                    <Button
                      size="compact"
                      variant="ghost"
                      className="w-full"
                      onClick={() => {
                        setMetricTypeFilter('all');
                        setMetricDataFilter('all');
                      }}
                    >
                      Clear filters
                    </Button>
                  ) : null}
                </PopoverContent>
              </Popover>
            </div>

            <DataTable
              rows={filteredMetricRows}
              columns={metricColumns}
              caption="Canonical metrics registry"
              getKey={(row) => row.definition.name}
              pageSize={10}
            />
          </Card>
        </TabsContent>

        {/* ALERTS TAB */}
        <TabsContent value="alerts" className="space-y-4">
          {statusSnapshot && statusSnapshot.activeIncidents.length > 0 ? (
            <Card className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Active platform incidents
                </h2>
                <Badge size="compact" tone="danger">
                  {statusSnapshot.activeIncidents.length} active
                </Badge>
              </div>
              <ul className="divide-y divide-[var(--border)]">
                {statusSnapshot.activeIncidents.map((inc) => (
                  <li key={inc.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <div className="min-w-0">
                      <Link
                        to={`/status/incidents/${encodeURIComponent(inc.id)}`}
                        className="text-sm font-medium text-[var(--foreground)] hover:underline"
                      >
                        {inc.title}
                      </Link>
                      <p className="text-xs text-[var(--foreground-muted)]">
                        Started {formatCompactAge(inc.startedAt)} · Impact: {inc.impact}
                      </p>
                    </div>
                    <Badge size="compact" tone="warning">
                      {inc.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card className="overflow-hidden p-0">
            <div className="flex flex-col gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Declarative alert rules
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Missing telemetry evaluates to no-data; acknowledgement never resolves violations.
                </p>
              </div>
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0 sm:items-center">
                <Button
                  size="sm"
                  variant="outline"
                  className="justify-center whitespace-nowrap"
                  onClick={() => setShowSampleAlerts((prev) => !prev)}
                >
                  {showSampleAlerts ? 'Hide sample' : 'Preview sample'}
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  className="justify-center whitespace-nowrap"
                  leadingIcon={<Icon name="add" size={14} />}
                  onClick={() => setCreateAlertOpen(true)}
                >
                  New rule
                </Button>
              </div>
            </div>

            {evaluatedAlerts.length === 0 ? (
              <EmptyState
                icon="bell"
                title="No alert rules configured"
                description="Add a declarative threshold rule to evaluate live metrics with safe no-data handling."
                className="m-4 sm:m-5"
              />
            ) : isMobile ? (
              <ul className="divide-y divide-[var(--border)]">
                {evaluatedAlerts.map((entry) => (
                  <li key={entry.rule.ruleId} className="space-y-2 px-4 py-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 flex-1 break-all font-mono text-xs font-semibold text-[var(--foreground)]">
                        {entry.rule.ruleId}
                      </span>
                      <DropdownMenu modal={false}>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="compact"
                            variant="icon"
                            className="-mr-1 shrink-0"
                            aria-label={`Actions for ${entry.rule.ruleId}`}
                          >
                            <Icon name="more" size={14} />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => toggleRuleAck(entry.rule.ruleId)}>
                            <Icon name="check" size={14} />
                            {entry.rule.acknowledged ? 'Clear acknowledgement' : 'Acknowledge'}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => {
                              const match = metricRows.find(
                                (r) => r.definition.name === entry.rule.metricName,
                              );
                              if (match) setSelectedMetric(match);
                            }}
                          >
                            <Icon name="analytics" size={14} />
                            Inspect metric
                          </DropdownMenuItem>
                          {!entry.rule.builtin ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                destructive
                                onSelect={() => setRulePendingDelete(entry.rule)}
                              >
                                <Icon name="delete" size={14} />
                                Remove rule
                              </DropdownMenuItem>
                            </>
                          ) : null}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        size="compact"
                        tone={healthTone(entry.state)}
                        className="whitespace-nowrap"
                      >
                        {formatHealthLabel(entry.state)}
                      </Badge>
                      {entry.dataOrigin === 'sample' ? (
                        <Badge size="compact" tone="info" className="whitespace-nowrap">
                          Sample
                        </Badge>
                      ) : null}
                      <span className="ml-auto shrink-0 font-mono text-xs tabular-nums text-[var(--foreground)]">
                        <span className="mr-1 font-sans text-[11px] text-[var(--foreground-muted)]">
                          Observed:
                        </span>
                        {entry.sampleValue !== null ? entry.sampleValue : '—'}
                      </span>
                    </div>
                    <p className="break-words font-mono text-[11px] text-[var(--foreground-muted)]">
                      {entry.rule.metricName}{' '}
                      {entry.rule.op === 'gt' ? '>' : entry.rule.op === 'gte' ? '>=' : '<'}{' '}
                      {entry.rule.threshold}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Rule</TableHead>
                      <TableHead>Condition</TableHead>
                      <TableHead>Observed</TableHead>
                      <TableHead>State</TableHead>
                      <TableHead className="w-12">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {evaluatedAlerts.map((entry) => (
                      <TableRow key={entry.rule.ruleId}>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-medium text-[var(--foreground)]">
                              {entry.rule.ruleId}
                            </span>
                            {entry.dataOrigin === 'sample' ? (
                              <Badge size="compact" tone="info" className="whitespace-nowrap">
                                Sample
                              </Badge>
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="font-mono text-xs text-[var(--foreground-secondary)]">
                          {entry.rule.metricName}{' '}
                          {entry.rule.op === 'gt' ? '>' : entry.rule.op === 'gte' ? '>=' : '<'}{' '}
                          {entry.rule.threshold}
                        </TableCell>
                        <TableCell className="font-mono text-xs tabular-nums whitespace-nowrap">
                          {entry.sampleValue !== null ? entry.sampleValue : '—'}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            size="compact"
                            tone={healthTone(entry.state)}
                            className="whitespace-nowrap"
                          >
                            {formatHealthLabel(entry.state)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                              <Button
                                size="compact"
                                variant="icon"
                                aria-label={`Actions for ${entry.rule.ruleId}`}
                              >
                                <Icon name="more" size={14} />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onSelect={() => toggleRuleAck(entry.rule.ruleId)}>
                                <Icon name="check" size={14} />
                                {entry.rule.acknowledged ? 'Clear acknowledgement' : 'Acknowledge'}
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onSelect={() => {
                                  const match = metricRows.find(
                                    (r) => r.definition.name === entry.rule.metricName,
                                  );
                                  if (match) setSelectedMetric(match);
                                }}
                              >
                                <Icon name="analytics" size={14} />
                                Inspect metric
                              </DropdownMenuItem>
                              {!entry.rule.builtin ? (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    destructive
                                    onSelect={() => setRulePendingDelete(entry.rule)}
                                  >
                                    <Icon name="delete" size={14} />
                                    Remove rule
                                  </DropdownMenuItem>
                                </>
                              ) : null}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </Card>
        </TabsContent>
      </Tabs>

      {/* Progressive Disclosure Sheets & Dialogs */}
      <SloSimulatorSheet
        open={sloSheetOpen}
        onOpenChange={setSloSheetOpen}
        defaultTargetRatio={sloTargetRatio}
      />

      <TelemetrySettingsSheet
        open={settingsSheetOpen}
        onOpenChange={setSettingsSheetOpen}
        sloTargetRatio={sloTargetRatio}
        onSloTargetChange={handleSloTargetChange}
        autoRefresh={autoRefresh}
        onAutoRefreshChange={handleAutoRefreshChange}
        showSampleAlerts={showSampleAlerts}
        onShowSampleAlertsChange={setShowSampleAlerts}
        serverRejectedDimensions={projectMetrics?.metricsSnapshot.rejectedDimensions ?? 0}
        clientRejectedDimensions={clientSnap.rejectedDimensions}
        serverSeriesCount={projectMetrics?.metricsSnapshot.seriesCount ?? 0}
        serverMaxSeries={projectMetrics?.metricsSnapshot.maxSeries ?? 512}
      />

      <ServiceDetailSheet
        service={selectedService}
        onOpenChange={(open) => {
          if (!open) setSelectedService(null);
        }}
      />

      <MetricDetailSheet
        metric={selectedMetric}
        onOpenChange={(open) => {
          if (!open) setSelectedMetric(null);
        }}
      />

      <CreateAlertRuleDialog
        open={createAlertOpen}
        onOpenChange={setCreateAlertOpen}
        onCreate={addCustomRule}
      />

      <AlertDialog
        open={rulePendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) setRulePendingDelete(null);
        }}
      >
        <AlertDialogContent
          title="Remove alert rule?"
          description={
            rulePendingDelete
              ? `Remove declarative rule ${rulePendingDelete.ruleId} from this browser session?`
              : ''
          }
          confirmLabel="Remove rule"
          destructive
          onConfirm={confirmDeleteRule}
        />
      </AlertDialog>
    </PageLayout>
  );
}
