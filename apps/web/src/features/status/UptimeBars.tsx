import { Tooltip, cn } from '@synclab/ui';
import {
  SERVICE_STATUS_LABEL,
  formatLatency,
  formatUptime,
  type DailySegmentStatus,
  type DailyUptimeSegment,
  type StatusTimeRange,
} from './status-api';

const SEGMENT_COLOR_CLASS: Readonly<Record<DailySegmentStatus, string>> = {
  operational: 'bg-[var(--success)]',
  degraded: 'bg-[var(--warning)]',
  partial_outage: 'bg-[var(--warning)]',
  major_outage: 'bg-[var(--danger)]',
  maintenance: 'bg-[var(--information)]',
  unknown: 'bg-[var(--border-strong)]',
  no_data: 'bg-[var(--border)]',
};

function rangeDayLabel(range: StatusTimeRange): string {
  switch (range) {
    case '24h':
      return '24-hour';
    case '7d':
      return '7-day';
    case '30d':
      return '30-day';
    case '90d':
      return '90-day';
  }
}

export interface UptimeBarsProps {
  readonly serviceName: string;
  readonly days: readonly DailyUptimeSegment[];
  readonly uptimePercent: number | null;
  readonly range?: StatusTimeRange;
}

/**
 * Accessible uptime segment strip for the selected window (24h/7d/30d/90d).
 * Unmonitored days render neutrally as `no_data` and are never fabricated as operational green bars.
 */
export function UptimeBars({ serviceName, days, uptimePercent, range = '90d' }: UptimeBarsProps) {
  const monitoredDays = days.filter((d) => d.totalChecks > 0).length;
  const totalFailed = days.reduce((sum, d) => sum + d.failedChecks, 0);
  const firstDay = days[0]?.dayUtc ?? `${rangeDayLabel(range)} start`;
  const lastDay = days[days.length - 1]?.dayUtc ?? 'Today';

  return (
    <div className="space-y-1.5">
      <div
        role="group"
        aria-label={`${serviceName} ${rangeDayLabel(range)} uptime history. ${formatUptime(uptimePercent)} across ${monitoredDays} monitored days, ${totalFailed} failed checks.`}
        className="flex w-full min-w-0 items-center gap-px sm:gap-[2px]"
      >
        {days.map((seg) => {
          const label =
            seg.totalChecks === 0
              ? `${seg.dayUtc}: No monitoring data recorded`
              : `${seg.dayUtc}: ${SERVICE_STATUS_LABEL[seg.status]} (${formatUptime(seg.availabilityPercent)}), ${seg.totalChecks} checks, avg ${formatLatency(seg.avgLatencyMs)}`;

          return (
            <Tooltip
              key={seg.dayUtc}
              content={
                <div className="space-y-0.5 text-xs">
                  <div className="font-mono font-medium">{seg.dayUtc} (UTC)</div>
                  <div>{SERVICE_STATUS_LABEL[seg.status]}</div>
                  {seg.totalChecks > 0 ? (
                    <>
                      <div className="tabular-nums">
                        Availability:{' '}
                        {seg.availabilityPercent !== null
                          ? formatUptime(seg.availabilityPercent)
                          : 'Unverified'}{' '}
                        ({seg.totalChecks} checks)
                      </div>
                      {seg.failedChecks > 0 ? (
                        <div className="tabular-nums">Failed checks: {seg.failedChecks}</div>
                      ) : null}
                      <div className="tabular-nums">
                        Avg latency: {formatLatency(seg.avgLatencyMs)}
                      </div>
                      {seg.incidentCount > 0 ? (
                        <div className="tabular-nums">Incidents: {seg.incidentCount}</div>
                      ) : null}
                    </>
                  ) : (
                    <div className="text-[var(--foreground-muted)]">
                      Before monitoring began or no check recorded
                    </div>
                  )}
                </div>
              }
            >
              <button
                type="button"
                aria-label={label}
                className={cn(
                  'h-6 min-w-0 flex-1 rounded-[1px] transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)] sm:h-7 sm:rounded-[2px]',
                  SEGMENT_COLOR_CLASS[seg.status],
                )}
              />
            </Tooltip>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
        <span className="font-mono">{firstDay}</span>
        <span>{monitoredDays > 0 ? formatUptime(uptimePercent) : 'Collecting data'}</span>
        <span className="font-mono">{lastDay}</span>
      </div>
    </div>
  );
}
