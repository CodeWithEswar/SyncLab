export type ServiceAvailabilityStatus =
  'operational' | 'degraded' | 'partial_outage' | 'major_outage' | 'maintenance' | 'unknown';

export type DailySegmentStatus = ServiceAvailabilityStatus | 'no_data';
export type OverallSystemStatus = ServiceAvailabilityStatus;
export type IncidentKind = 'incident' | 'maintenance';
export type IncidentImpact = 'none' | 'minor' | 'major' | 'critical';
export type IncidentStatus =
  | 'investigating'
  | 'identified'
  | 'monitoring'
  | 'resolved'
  | 'scheduled'
  | 'in_progress'
  | 'completed'
  | 'cancelled';
export type StatusTimeRange = '24h' | '7d' | '30d' | '90d';

export interface DailyUptimeSegment {
  readonly dayUtc: string;
  readonly status: DailySegmentStatus;
  readonly availabilityPercent: number | null;
  readonly totalChecks: number;
  readonly failedChecks: number;
  readonly avgLatencyMs: number | null;
  readonly p95LatencyMs: number | null;
  readonly incidentCount: number;
}

export interface LatencyPoint {
  readonly timestamp: string;
  readonly latencyMs: number;
  readonly status: ServiceAvailabilityStatus;
}

export interface PublicServiceStatus {
  readonly id: string;
  readonly displayName: string;
  readonly group: 'Application' | 'Core platform';
  readonly description: string;
  readonly status: ServiceAvailabilityStatus;
  readonly stale: boolean;
  readonly lastCheckedAt: string | null;
  readonly lastHealthyAt: string | null;
  readonly latestLatencyMs: number | null;
  readonly uptimePercent: number | null;
  readonly totalChecksInRange: number;
  readonly days: readonly DailyUptimeSegment[];
}

export interface PublicIncidentUpdate {
  readonly id: string;
  readonly status: IncidentStatus;
  readonly message: string;
  readonly publishedAt: string;
}

export interface PublicIncidentSummary {
  readonly id: string;
  readonly kind: IncidentKind;
  readonly title: string;
  readonly status: IncidentStatus;
  readonly impact: IncidentImpact;
  readonly affectedServices: readonly string[];
  readonly startedAt: string;
  readonly resolvedAt: string | null;
  readonly scheduledStartAt: string | null;
  readonly scheduledEndAt: string | null;
  readonly latestUpdate: PublicIncidentUpdate | null;
  readonly updatedAt: string;
}

export interface PublicIncidentDetail extends PublicIncidentSummary {
  readonly postmortemMarkdown: string | null;
  readonly updates: readonly PublicIncidentUpdate[];
}

export interface PublicStatusSnapshot {
  readonly generatedAt: string;
  readonly range: StatusTimeRange;
  readonly overallStatus: OverallSystemStatus;
  readonly overallMessage: string;
  readonly hasMonitoringHistory: boolean;
  readonly monitoringCoverage: {
    readonly source: string;
    readonly regionScope: string;
    readonly checkIntervalSeconds: number;
    readonly sampledServices: number;
    readonly totalServices: number;
  };
  readonly metrics: {
    readonly apiAvailabilityPercent: number | null;
    readonly apiMedianLatencyMs: number | null;
    readonly apiP95LatencyMs: number | null;
    readonly dbLatestLatencyMs: number | null;
  };
  readonly services: readonly PublicServiceStatus[];
  readonly apiLatencySeries: readonly LatencyPoint[];
  readonly dbLatencySeries: readonly LatencyPoint[];
  readonly activeIncidents: readonly PublicIncidentSummary[];
  readonly scheduledMaintenance: readonly PublicIncidentSummary[];
  readonly incidentHistory: readonly PublicIncidentSummary[];
}

const SNAPSHOT_STORAGE_KEY = 'synclab.status.lastSnapshot.v1';

export function resolveStatusBaseUrl(apiBaseUrl: string): string {
  return apiBaseUrl.replace(/\/+$/, '');
}

export async function fetchPublicStatusSnapshot(
  apiBaseUrl: string,
  range: StatusTimeRange,
  signal?: AbortSignal,
): Promise<PublicStatusSnapshot> {
  const url = `${resolveStatusBaseUrl(apiBaseUrl)}/status/public?range=${encodeURIComponent(range)}`;
  const init: RequestInit = {
    method: 'GET',
    headers: { Accept: 'application/json' },
    ...(signal ? { signal } : {}),
  };
  const res = await fetch(url, init);
  if (!res.ok) {
    throw new Error(`Status API returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as PublicStatusSnapshot;
  saveLastKnownSnapshot(data);
  return data;
}

export async function fetchPublicIncidentDetail(
  apiBaseUrl: string,
  incidentId: string,
  signal?: AbortSignal,
): Promise<PublicIncidentDetail | null> {
  const url = `${resolveStatusBaseUrl(apiBaseUrl)}/status/incidents/${encodeURIComponent(incidentId)}`;
  const init: RequestInit = {
    method: 'GET',
    headers: { Accept: 'application/json' },
    ...(signal ? { signal } : {}),
  };
  const res = await fetch(url, init);
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Incident API returned HTTP ${res.status}`);
  }
  const data = (await res.json()) as { incident: PublicIncidentDetail };
  return data.incident;
}

export function saveLastKnownSnapshot(snapshot: PublicStatusSnapshot): void {
  try {
    localStorage.setItem(SNAPSHOT_STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function readLastKnownSnapshot(): PublicStatusSnapshot | null {
  try {
    const raw = localStorage.getItem(SNAPSHOT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PublicStatusSnapshot>;
    if (
      !parsed ||
      typeof parsed.generatedAt !== 'string' ||
      !Array.isArray(parsed.services) ||
      typeof parsed.overallStatus !== 'string'
    ) {
      return null;
    }
    return parsed as PublicStatusSnapshot;
  } catch {
    return null;
  }
}

export function formatUptime(value: number | null): string {
  if (value === null || Number.isNaN(value)) return 'No data yet';
  return `${value.toFixed(value === 100 ? 0 : 2)}%`;
}

export function formatLatency(value: number | null): string {
  if (value === null || Number.isNaN(value)) return '—';
  return `${Math.round(value)} ms`;
}

export function formatRelativeAge(iso: string | null, nowMs = Date.now()): string {
  if (!iso) return 'Never checked';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Unknown';
  const diffSec = Math.max(0, Math.round((nowMs - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  return `${Math.round(diffHr / 24)}d ago`;
}

export function formatIncidentDuration(startedAt: string, resolvedAt: string | null): string {
  const start = Date.parse(startedAt);
  const end = resolvedAt ? Date.parse(resolvedAt) : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—';
  const mins = Math.round((end - start) / 60_000);
  if (mins < 60) return `${Math.max(1, mins)} min`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

export const SERVICE_STATUS_LABEL: Readonly<Record<DailySegmentStatus, string>> = {
  operational: 'Operational',
  degraded: 'Degraded performance',
  partial_outage: 'Partial outage',
  major_outage: 'Major outage',
  maintenance: 'Under maintenance',
  unknown: 'Awaiting data',
  no_data: 'No data recorded',
};

export const INCIDENT_STATUS_LABEL: Readonly<Record<IncidentStatus, string>> = {
  investigating: 'Investigating',
  identified: 'Identified',
  monitoring: 'Monitoring',
  resolved: 'Resolved',
  scheduled: 'Scheduled',
  in_progress: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
};
