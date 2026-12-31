import type {
  DailyUptimeSegment,
  OverallSystemStatus,
  PublicServiceStatus,
  ServiceAvailabilityStatus,
  StatusTimeRange,
} from './types.js';

export const STATUS_SEVERITY_RANK: Readonly<Record<ServiceAvailabilityStatus, number>> = {
  operational: 0,
  maintenance: 1,
  unknown: 2,
  degraded: 3,
  partial_outage: 4,
  major_outage: 5,
};

export function rangeToDays(range: StatusTimeRange): number {
  switch (range) {
    case '24h':
      return 1;
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
  }
}

export function rangeToHours(range: StatusTimeRange): number {
  switch (range) {
    case '24h':
      return 24;
    case '7d':
      return 24 * 7;
    case '30d':
      return 24 * 30;
    case '90d':
      return 24 * 90;
  }
}

export function computePercentile(values: readonly number[], percentile: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sorted.length) - 1),
  );
  const val = sorted[idx];
  return typeof val === 'number' ? Math.round(val) : null;
}

export function pickWorstStatus(
  a: ServiceAvailabilityStatus,
  b: ServiceAvailabilityStatus,
): ServiceAvailabilityStatus {
  return STATUS_SEVERITY_RANK[a] >= STATUS_SEVERITY_RANK[b] ? a : b;
}

/**
 * Generates an exact 90-day UTC window filling unmonitored days explicitly as `no_data`
 * (never fabricating 100% uptime for periods before monitoring began).
 */
export function buildDailyWindow(
  rollupsByDay: ReadonlyMap<
    string,
    {
      readonly totalChecks: number;
      readonly successfulChecks: number;
      readonly degradedChecks: number;
      readonly failedChecks: number;
      readonly avgLatencyMs: number | null;
      readonly p95LatencyMs: number | null;
      readonly worstStatus: ServiceAvailabilityStatus;
      readonly incidentCount: number;
    }
  >,
  days = 90,
  now = new Date(),
): DailyUptimeSegment[] {
  const result: DailyUptimeSegment[] = [];
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  for (let offset = days - 1; offset >= 0; offset--) {
    const dt = new Date(todayUtc - offset * 86_400_000);
    const dayKey = dt.toISOString().slice(0, 10);
    const row = rollupsByDay.get(dayKey);
    if (!row || row.totalChecks === 0) {
      result.push({
        dayUtc: dayKey,
        status: 'no_data',
        availabilityPercent: null,
        totalChecks: 0,
        failedChecks: 0,
        avgLatencyMs: null,
        p95LatencyMs: null,
        incidentCount: 0,
      });
      continue;
    }
    const availableCount = row.successfulChecks + row.degradedChecks;
    const knownChecks = availableCount + row.failedChecks;
    const pct = knownChecks > 0 ? Math.round((availableCount / knownChecks) * 10_000) / 100 : null;
    result.push({
      dayUtc: dayKey,
      status: row.worstStatus,
      availabilityPercent: pct,
      totalChecks: row.totalChecks,
      failedChecks: row.failedChecks,
      avgLatencyMs: row.avgLatencyMs,
      p95LatencyMs: row.p95LatencyMs,
      incidentCount: row.incidentCount,
    });
  }
  return result;
}

export function deriveOverallStatus(
  services: readonly PublicServiceStatus[],
  hasActiveMaintenance: boolean,
): { readonly status: OverallSystemStatus; readonly message: string } {
  if (services.length === 0) {
    return {
      status: 'unknown',
      message: 'Monitoring status is currently unavailable.',
    };
  }

  const statuses = services.map((s) => s.status);
  const allUnknown = statuses.every((s) => s === 'unknown');
  if (allUnknown) {
    return {
      status: 'unknown',
      message: 'Collecting monitoring observations.',
    };
  }

  if (statuses.includes('major_outage')) {
    return {
      status: 'major_outage',
      message: 'Major service outage detected.',
    };
  }
  if (statuses.includes('partial_outage')) {
    return {
      status: 'partial_outage',
      message: 'Partial service disruption in progress.',
    };
  }
  if (statuses.includes('degraded')) {
    return {
      status: 'degraded',
      message: 'Some systems are experiencing degraded performance.',
    };
  }
  if (hasActiveMaintenance || statuses.includes('maintenance')) {
    return {
      status: 'maintenance',
      message: 'Scheduled maintenance in progress.',
    };
  }
  if (services.some((s) => s.stale || s.status === 'unknown')) {
    return {
      status: 'unknown',
      message: 'Some monitoring checks are awaiting fresh data.',
    };
  }
  return {
    status: 'operational',
    message: 'All systems operational.',
  };
}
