export type ServiceAvailabilityStatus =
  'operational' | 'degraded' | 'partial_outage' | 'major_outage' | 'maintenance' | 'unknown';

export type DailySegmentStatus = ServiceAvailabilityStatus | 'no_data';

export type OverallSystemStatus =
  'operational' | 'degraded' | 'partial_outage' | 'major_outage' | 'maintenance' | 'unknown';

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
