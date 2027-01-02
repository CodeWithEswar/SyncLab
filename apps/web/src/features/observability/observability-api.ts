import type {
  AlertState,
  ComponentHealthStatus,
  DeclarativeAlertRule,
  MetricCollectorSnapshot,
  MetricDefinition,
} from '@synclab/core';
import type { SemanticTone } from '@synclab/ui';
import { apiRequest } from '../workspaces/workspace-api';
import type { ServiceAvailabilityStatus, StatusTimeRange } from '../status/status-api';

export interface ReadyCheckDetail {
  readonly status: 'ready' | 'not_configured' | 'unavailable';
  readonly required: boolean;
  readonly detail: string;
}

export interface ApiReadySnapshot {
  readonly status: 'ready' | 'not_ready';
  readonly service: string;
  readonly version: string;
  readonly timestamp: string;
  readonly checks: Readonly<Record<string, ReadyCheckDetail>>;
}

export interface ApiRuntimeStats {
  readonly uptimeSeconds: number;
  readonly totalRequests: number | null;
  readonly failedRequests: number | null;
  readonly errorRate: number | null;
  readonly p50LatencyMs: number | null;
  readonly p95LatencyMs: number | null;
  readonly sampleCount: number;
}

export interface ProjectMetricsResponse {
  readonly projectId: string;
  readonly registry: readonly MetricDefinition[];
  readonly collectorStatus: 'not-configured' | 'connected';
  readonly runtimeSource: string;
  readonly observedAt: string;
  readonly metricsSnapshot: MetricCollectorSnapshot;
  readonly apiRuntimeStats: ApiRuntimeStats;
}

export interface ProjectHealthComponent {
  readonly component: string;
  readonly displayName: string;
  readonly status: ComponentHealthStatus;
  readonly evidenceSource: string;
  readonly observedAt: string | null;
  readonly freshnessTtlMs: number;
  readonly reason: string;
  readonly latencyMs: number | null;
  readonly studioPath: string | null;
}

export interface ProjectHealthResponse {
  readonly projectId: string;
  readonly observedAt: string;
  readonly components: readonly ProjectHealthComponent[];
}

export interface UnifiedServiceItem {
  readonly id: string;
  readonly name: string;
  readonly group: 'server' | 'client' | 'integration';
  readonly status: ComponentHealthStatus;
  readonly evidenceSource: string;
  readonly observedAt: string | null;
  readonly freshnessTtlMs: number | null;
  readonly latencyMs: number | null;
  readonly uptimePercent: number | null;
  readonly reason: string;
  readonly studioPath: string | null;
  readonly studioLabel: string | null;
  readonly stale: boolean;
}

export interface StoredAlertRule extends DeclarativeAlertRule {
  readonly description: string;
  readonly builtin: boolean;
  readonly acknowledged: boolean;
}

export interface EvaluatedAlertRow {
  readonly rule: StoredAlertRule;
  readonly sampleValue: number | null;
  readonly sampleCount: number;
  readonly state: AlertState;
  readonly dataOrigin: 'live' | 'sample';
}

export const DEFAULT_OBSERVABILITY_RANGE: StatusTimeRange = '24h';

export const OBSERVABILITY_RANGES: readonly {
  readonly value: StatusTimeRange;
  readonly label: string;
  readonly shortLabel: string;
}[] = [
  { value: '24h', label: 'Last 24 hours', shortLabel: '24h' },
  { value: '7d', label: 'Last 7 days', shortLabel: '7d' },
  { value: '30d', label: 'Last 30 days', shortLabel: '30d' },
  { value: '90d', label: 'Last 90 days', shortLabel: '90d' },
];

export const SLO_TARGET_OPTIONS: readonly { readonly value: string; readonly label: string; readonly ratio: number }[] = [
  { value: '0.99', label: '99.0%', ratio: 0.99 },
  { value: '0.995', label: '99.5%', ratio: 0.995 },
  { value: '0.999', label: '99.9%', ratio: 0.999 },
  { value: '0.9999', label: '99.99%', ratio: 0.9999 },
];

export const BUILTIN_ALERT_RULES: readonly StoredAlertRule[] = [
  {
    ruleId: 'alert-queue-backlog',
    metricName: 'synclab.queue.pending',
    op: 'gt',
    threshold: 100,
    minSamples: 1,
    severity: 'warning',
    description: 'Triggers when pending local outbox operations exceed 100 items.',
    builtin: true,
    acknowledged: false,
  },
  {
    ruleId: 'alert-api-push-latency',
    metricName: 'synclab.sync.push.duration',
    op: 'gt',
    threshold: 2000,
    minSamples: 1,
    severity: 'warning',
    description: 'Triggers when observed push batch p95 duration exceeds 2,000 ms.',
    builtin: true,
    acknowledged: false,
  },
  {
    ruleId: 'alert-api-latency',
    metricName: 'synclab.api.request.duration',
    op: 'gt',
    threshold: 1500,
    minSamples: 3,
    severity: 'critical',
    description: 'Triggers when observed API request p95 latency exceeds 1,500 ms.',
    builtin: true,
    acknowledged: false,
  },
];

export function statusToComponentHealth(status: ServiceAvailabilityStatus): ComponentHealthStatus {
  if (status === 'operational') return 'healthy';
  if (status === 'degraded' || status === 'partial_outage') return 'degraded';
  if (status === 'major_outage') return 'unavailable';
  if (status === 'maintenance') return 'initializing';
  return 'unknown';
}

export function healthTone(status: string): SemanticTone {
  if (status === 'healthy' || status === 'ready' || status === 'satisfied' || status === 'connected') {
    return 'success';
  }
  if (
    status === 'degraded' ||
    status === 'stale' ||
    status === 'acknowledged' ||
    status === 'reconnecting' ||
    status === 'pending'
  ) {
    return 'warning';
  }
  if (
    status === 'unavailable' ||
    status === 'not_ready' ||
    status === 'exhausted' ||
    status === 'firing' ||
    status === 'offline' ||
    status === 'unauthorized'
  ) {
    return 'danger';
  }
  if (status === 'not-configured' || status === 'not_configured' || status === 'no-data' || status === 'inactive') {
    return 'neutral';
  }
  return 'info';
}

export function formatHealthLabel(status: ComponentHealthStatus | AlertState | string): string {
  switch (status) {
    case 'healthy':
      return 'Healthy';
    case 'degraded':
      return 'Degraded';
    case 'unavailable':
      return 'Unavailable';
    case 'initializing':
      return 'Initializing';
    case 'stale':
      return 'Stale';
    case 'not-configured':
      return 'Not configured';
    case 'unknown':
      return 'Not observed';
    case 'no-data':
      return 'No data';
    case 'firing':
      return 'Firing';
    case 'acknowledged':
      return 'Acknowledged';
    case 'resolved':
      return 'Resolved';
    case 'inactive':
      return 'Inactive';
    case 'pending':
      return 'Pending';
    case 'satisfied':
      return 'Satisfied';
    case 'exhausted':
      return 'Exhausted';
    case 'insufficient_data':
      return 'Insufficient data';
    default:
      return status;
  }
}

export function formatCompactAge(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return 'Never observed';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Unknown';
  const diffSec = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (diffSec < 5) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

export async function fetchApiReadySnapshot(
  apiBaseUrl: string,
  signal?: AbortSignal,
): Promise<ApiReadySnapshot | null> {
  const base = apiBaseUrl.replace(/\/+$/, '');
  const init: RequestInit = {
    method: 'GET',
    cache: 'no-store',
    headers: { Accept: 'application/json' },
    ...(signal ? { signal } : {}),
  };
  const response = await fetch(`${base}/ready`, init);
  if (response.status !== 200 && response.status !== 503) {
    throw new Error(`Readiness probe returned HTTP ${response.status}`);
  }
  return (await response.json()) as ApiReadySnapshot;
}

export async function fetchProjectObservabilityMetrics(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  signal?: AbortSignal,
): Promise<ProjectMetricsResponse> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/observability/metrics?workspaceId=${encodeURIComponent(workspaceId)}`;
  return apiRequest<ProjectMetricsResponse>(apiBaseUrl, path, token, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
}

export function formatSloTarget(ratio: number): string {
  const pct = ratio * 100;
  if (Number.isInteger(pct)) return `${pct}%`;
  return `${Number(pct.toFixed(4)).toString()}%`;
}

export async function fetchProjectObservabilityHealth(
  apiBaseUrl: string,
  token: string,
  workspaceId: string,
  projectId: string,
  signal?: AbortSignal,
): Promise<ProjectHealthResponse> {
  const path = `/v1/projects/${encodeURIComponent(projectId)}/observability/health?workspaceId=${encodeURIComponent(workspaceId)}`;
  return apiRequest<ProjectHealthResponse>(apiBaseUrl, path, token, {
    method: 'GET',
    ...(signal ? { signal } : {}),
  });
}
