import { Tooltip, cn } from '@synclab/ui';
import {
  SERVICE_STATUS_LABEL,
  formatLatency,
  formatUptime,
  type DailySegmentStatus,
  type DailyUptimeSegment,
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

export interface UptimeBarsProps {
  readonly serviceName: string;
  readonly days: readonly DailyUptimeSegment[];
  readonly uptimePercent: number | null;
}

/**
 * Accessible 90-day uptime segment strip. Unmonitored days render neutrally as `no_data`
 * and are never fabricated as operational green bars.
 */
export function UptimeBars({ serviceName, days, uptimePercent }: UptimeBarsProps) {
  const monitoredDays = days.filter((d) => d.totalChecks > 0).length;
  const totalFailed = days.reduce((sum, d) => sum + d.failedChecks, 0);
  const firstDay = days[0]?.dayUtc ?? '90 days ago';
  const lastDay = days[days.length - 1]?.dayUtc ?? 'Today';

  return (
    <div className="space-y-1.5">
      <div className="overflow-x-auto pb-0.5">
        <div
          role="group"
          aria-label={`${serviceName} 90-day uptime history. ${formatUptime(uptimePercent)} across ${monitoredDays} monitored days, ${totalFailed} failed checks.`}
          className="flex min-w-[360px] items-center gap-[2px]"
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
                          Availability: {formatUptime(seg.availabilityPercent)} ({seg.totalChecks}{' '}
                          checks)
                        </div>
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
                    'h-7 flex-1 min-w-[2px] rounded-[2px] transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--background)]',
                    SEGMENT_COLOR_CLASS[seg.status],
                  )}
                />
              </Tooltip>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
        <span className="font-mono">{firstDay}</span>
        <span>{monitoredDays > 0 ? formatUptime(uptimePercent) : 'Collecting data'}</span>
        <span className="font-mono">{lastDay}</span>
      </div>
    </div>
  );
}
