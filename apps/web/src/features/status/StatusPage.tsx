import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  Skeleton,
  SyncLabMark,
  ThemeSwitcher,
  Tooltip,
  cn,
  type SemanticTone,
} from '@synclab/ui';
import type { WebConfig } from '../../env';
import { StatusLatencyCharts } from './StatusLatencyCharts';
import { SubscribeStatusDialog } from './SubscribeStatusDialog';
import { UptimeBars } from './UptimeBars';
import {
  INCIDENT_STATUS_LABEL,
  SERVICE_STATUS_LABEL,
  fetchPublicStatusSnapshot,
  formatIncidentDuration,
  formatLatency,
  formatRelativeAge,
  formatUptime,
  readLastKnownSnapshot,
  resolveStatusBaseUrl,
  type OverallSystemStatus,
  type PublicIncidentSummary,
  type PublicStatusSnapshot,
  type ServiceAvailabilityStatus,
  type StatusTimeRange,
} from './status-api';

const POLL_INTERVAL_MS = 60_000;
const TIME_RANGES: readonly StatusTimeRange[] = ['24h', '7d', '30d', '90d'];

function rangeToDays(range: StatusTimeRange): number {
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

function rangeSubtitle(range: StatusTimeRange): string {
  switch (range) {
    case '24h':
      return 'Last 24 hours availability · Gray = no recorded data.';
    case '7d':
      return '7-day availability · Gray = no recorded data.';
    case '30d':
      return '30-day availability · Gray = no recorded data.';
    case '90d':
      return '90-day availability · Gray = no recorded data.';
  }
}

const STATUS_TONE: Readonly<Record<ServiceAvailabilityStatus, SemanticTone>> = {
  operational: 'success',
  degraded: 'warning',
  partial_outage: 'warning',
  major_outage: 'danger',
  maintenance: 'info',
  unknown: 'neutral',
};

const BANNER_STYLE: Readonly<Record<OverallSystemStatus, string>> = {
  operational:
    'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]',
  degraded:
    'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
  partial_outage:
    'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
  major_outage:
    'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]',
  maintenance:
    'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]',
  unknown: 'border-[var(--border)] bg-[var(--surface)] text-[var(--foreground)]',
};

const STATUS_ICON_PILL_STYLE: Readonly<Record<ServiceAvailabilityStatus, string>> = {
  operational:
    'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]',
  degraded:
    'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
  partial_outage:
    'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
  major_outage:
    'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]',
  maintenance:
    'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]',
  unknown: 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground-muted)]',
};

function statusIcon(status: ServiceAvailabilityStatus) {
  switch (status) {
    case 'operational':
      return 'success' as const;
    case 'degraded':
    case 'partial_outage':
      return 'warning' as const;
    case 'major_outage':
      return 'error' as const;
    case 'maintenance':
      return 'clock' as const;
    case 'unknown':
      return 'info' as const;
  }
}

function groupIncidentsByDate(
  items: readonly PublicIncidentSummary[],
): readonly (readonly [string, readonly PublicIncidentSummary[]])[] {
  const map = new Map<string, PublicIncidentSummary[]>();
  for (const item of items) {
    const dt = new Date(item.startedAt);
    const label = Number.isNaN(dt.getTime())
      ? item.startedAt.slice(0, 10)
      : dt.toLocaleDateString(undefined, {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
        });
    const list = map.get(label) ?? [];
    list.push(item);
    map.set(label, list);
  }
  return [...map.entries()];
}

export interface StatusPageProps {
  readonly config: WebConfig;
}

/**
 * Standalone public SyncLab Status Page (`/status`).
 * Accessible without authentication, renders no application sidebar,
 * reuses Graphite/Expo tokens, and never fabricates uptime history or incidents.
 */
export default function StatusPage({ config }: StatusPageProps) {
  const [range, setRange] = useState<StatusTimeRange>('90d');
  const [snapshot, setSnapshot] = useState<PublicStatusSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usingCachedSnapshot, setUsingCachedSnapshot] = useState(false);
  const [subscribeOpen, setSubscribeOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const apiBase = resolveStatusBaseUrl(config.VITE_API_BASE_URL);

  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'SyncLab Status';

    const addedLinks: HTMLLinkElement[] = [];
    const feeds = [
      {
        type: 'application/rss+xml',
        title: 'SyncLab Status (RSS)',
        href: `${apiBase}/status/rss.xml`,
      },
      {
        type: 'application/atom+xml',
        title: 'SyncLab Status (Atom)',
        href: `${apiBase}/status/atom.xml`,
      },
    ];
    for (const feed of feeds) {
      const link = document.createElement('link');
      link.rel = 'alternate';
      link.type = feed.type;
      link.title = feed.title;
      link.href = feed.href;
      document.head.appendChild(link);
      addedLinks.push(link);
    }

    return () => {
      document.title = prevTitle;
      for (const link of addedLinks) link.remove();
    };
  }, [apiBase]);

  const loadSnapshot = useCallback(
    async (selectedRange: StatusTimeRange, _isManualRefresh = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setRefreshing(true);
      try {
        const next = await fetchPublicStatusSnapshot(apiBase, selectedRange, controller.signal);
        if (controller.signal.aborted) return;
        setSnapshot(next);
        setError(null);
        setUsingCachedSnapshot(false);
      } catch (err) {
        if (controller.signal.aborted) return;
        const message =
          err instanceof Error ? err.message : 'Unable to reach monitoring status API.';
        setError(message);
        const cached = readLastKnownSnapshot();
        if (cached) {
          setSnapshot((prev) => prev ?? cached);
          setUsingCachedSnapshot(true);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [apiBase],
  );

  useEffect(() => {
    void loadSnapshot(range);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadSnapshot(range);
      }
    }, POLL_INTERVAL_MS);
    return () => {
      window.clearInterval(id);
      abortRef.current?.abort();
    };
  }, [loadSnapshot, range]);

  const groupedServices = useMemo(() => {
    const services = snapshot?.services ?? [];
    const groups = new Map<string, typeof services>();
    for (const svc of services) {
      const list = groups.get(svc.group) ?? [];
      groups.set(svc.group, [...list, svc]);
    }
    return [...groups.entries()];
  }, [snapshot]);

  const groupedHistory = useMemo(
    () => groupIncidentsByDate(snapshot?.incidentHistory ?? []),
    [snapshot],
  );

  const timezone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }, []);

  const hasAnyStale = useMemo(() => (snapshot?.services ?? []).some((s) => s.stale), [snapshot]);

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <header className="sticky top-0 z-[var(--z-header)] border-b border-[var(--border)] bg-[var(--background)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-[1080px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            to="/status"
            className="flex min-w-0 items-center gap-2.5 rounded-[var(--radius-navigation)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <SyncLabMark size={24} />
            <span className="truncate text-base font-bold tracking-tight text-[var(--foreground)]">
              SyncLab
            </span>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              /
            </span>
            <span className="text-sm font-medium text-[var(--foreground-muted)]">Status</span>
          </Link>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeSwitcher />
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSubscribeOpen(true)}
              aria-label="Subscribe to status updates"
            >
              <Icon name="bell" size={16} />
              <span className="hidden sm:inline">Subscribe</span>
            </Button>
            <Button variant="primary" size="sm" asChild className="hidden sm:inline-flex">
              <Link to="/overview">Open App</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1080px] space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {loading && !snapshot ? (
          <div className="space-y-6" aria-busy="true" aria-label="Loading system status">
            <Skeleton className="h-20 w-full rounded-[var(--radius-card)]" />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Skeleton className="h-24 w-full rounded-[var(--radius-card)]" />
              <Skeleton className="h-24 w-full rounded-[var(--radius-card)]" />
              <Skeleton className="h-24 w-full rounded-[var(--radius-card)]" />
              <Skeleton className="h-24 w-full rounded-[var(--radius-card)]" />
            </div>
            <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />
          </div>
        ) : null}

        {error ? (
          <Alert
            tone={usingCachedSnapshot ? 'warning' : 'danger'}
            title={
              usingCachedSnapshot
                ? 'Showing cached status snapshot'
                : 'Live monitoring status unavailable'
            }
            description={
              usingCachedSnapshot
                ? `Could not reach the monitoring API (${error}). Displaying the last saved snapshot from ${formatRelativeAge(snapshot?.generatedAt ?? null)}.`
                : `Could not reach the monitoring API (${error}). Live availability cannot be verified from this browser right now.`
            }
            action={
              <Button
                size="sm"
                variant="outline"
                disabled={refreshing}
                onClick={() => void loadSnapshot(range, true)}
              >
                <Icon
                  name="refresh"
                  size={14}
                  {...(refreshing ? { className: 'animate-spin' } : {})}
                />
                Retry
              </Button>
            }
          />
        ) : null}

        {snapshot ? (
          <>
            {/* Overall status banner */}
            <section
              aria-label="Overall system status"
              className={cn(
                'flex items-start justify-between gap-3 rounded-[var(--radius-card)] border px-4 py-4 sm:items-center sm:px-5 sm:py-5',
                BANNER_STYLE[snapshot.overallStatus],
              )}
            >
              <div className="flex min-w-0 items-start gap-3">
                <Icon
                  name={statusIcon(snapshot.overallStatus)}
                  size={20}
                  className="mt-0.5 shrink-0 sm:h-[22px] sm:w-[22px]"
                />
                <div className="min-w-0 space-y-0.5">
                  <h1 className="text-base font-bold tracking-tight text-balance sm:text-xl">
                    {snapshot.overallMessage}
                  </h1>
                  <p className="text-xs opacity-85">
                    Updated {formatRelativeAge(snapshot.generatedAt)} ·{' '}
                    {snapshot.monitoringCoverage.sampledServices}/
                    {snapshot.monitoringCoverage.totalServices} reporting
                    {hasAnyStale ? ' · Awaiting fresh checks' : ''}
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                variant="outline"
                aria-label="Refresh status"
                className="h-8 w-8 shrink-0 border-current/25 bg-[var(--background)]/70 p-0 text-[var(--foreground)] hover:bg-[var(--background)] sm:h-9 sm:w-auto sm:px-3"
                disabled={refreshing}
                onClick={() => void loadSnapshot(range, true)}
              >
                <Icon
                  name="refresh"
                  size={14}
                  {...(refreshing ? { className: 'animate-spin' } : {})}
                />
                <span className="hidden sm:inline">Refresh</span>
              </Button>
            </section>

            {/* Active incidents & ongoing maintenance (rendered ONLY when real records exist) */}
            {snapshot.activeIncidents.length > 0 ? (
              <section aria-labelledby="active-incidents-heading" className="space-y-3">
                <h2
                  id="active-incidents-heading"
                  className="text-sm font-semibold text-[var(--foreground)]"
                >
                  Active incidents
                </h2>
                <div className="space-y-3">
                  {snapshot.activeIncidents.map((inc) => (
                    <Card
                      key={inc.id}
                      className="rounded-[var(--radius-card)] border border-[var(--warning-border)] bg-[var(--warning-bg)] p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <Link
                            to={`/status/incidents/${inc.id}`}
                            className="text-sm font-bold text-[var(--foreground)] underline-offset-4 hover:underline"
                          >
                            {inc.title}
                          </Link>
                          <p className="text-xs text-[var(--foreground-secondary)]">
                            {inc.latestUpdate?.message ?? 'Investigation underway.'}
                          </p>
                        </div>
                        <Badge tone="warning" size="compact">
                          {INCIDENT_STATUS_LABEL[inc.status]}
                        </Badge>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[var(--foreground-muted)]">
                        <span>Started {formatRelativeAge(inc.startedAt)}</span>
                        <span>Affected: {inc.affectedServices.join(', ')}</span>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            ) : null}

            {snapshot.scheduledMaintenance.length > 0 ? (
              <section aria-labelledby="maintenance-heading" className="space-y-3">
                <h2
                  id="maintenance-heading"
                  className="text-sm font-semibold text-[var(--foreground)]"
                >
                  Scheduled maintenance
                </h2>
                <div className="space-y-3">
                  {snapshot.scheduledMaintenance.map((mnt) => (
                    <Card
                      key={mnt.id}
                      className="rounded-[var(--radius-card)] border border-[var(--information-border)] bg-[var(--information-bg)] p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <Link
                            to={`/status/incidents/${mnt.id}`}
                            className="text-sm font-bold text-[var(--foreground)] underline-offset-4 hover:underline"
                          >
                            {mnt.title}
                          </Link>
                          <p className="text-xs text-[var(--foreground-secondary)]">
                            {mnt.latestUpdate?.message ?? 'Scheduled infrastructure maintenance.'}
                          </p>
                        </div>
                        <Badge tone="info" size="compact">
                          {INCIDENT_STATUS_LABEL[mnt.status]}
                        </Badge>
                      </div>
                    </Card>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Summary KPI row */}
            <section
              aria-label="Monitoring summary metrics"
              className="grid grid-cols-2 gap-3 lg:grid-cols-4"
            >
              {[
                {
                  label: `API availability (${range})`,
                  value: formatUptime(snapshot.metrics.apiAvailabilityPercent),
                  hint: 'Sampled synthetic checks',
                },
                {
                  label: `API median latency (${range})`,
                  value: formatLatency(snapshot.metrics.apiMedianLatencyMs),
                  hint: 'Cloudflare probe RTT',
                },
                {
                  label: `API p95 latency (${range})`,
                  value: formatLatency(snapshot.metrics.apiP95LatencyMs),
                  hint: 'Synthetic monitoring',
                },
                {
                  label: 'DB readiness latency',
                  value: formatLatency(snapshot.metrics.dbLatestLatencyMs),
                  hint: 'Latest /ready check',
                },
              ].map((stat) => (
                <Card
                  key={stat.label}
                  className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4"
                >
                  <span className="text-xs text-[var(--foreground-muted)]">{stat.label}</span>
                  <span className="font-mono text-xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
                    {stat.value}
                  </span>
                  <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {stat.hint}
                  </span>
                </Card>
              ))}
            </section>

            {/* Service availability groups with 90-day uptime bars */}
            <section aria-labelledby="services-heading" className="space-y-4">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
                <div className="min-w-0">
                  <h2
                    id="services-heading"
                    className="text-base font-bold tracking-tight text-[var(--foreground)]"
                  >
                    Service availability
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">{rangeSubtitle(range)}</p>
                </div>
                <span className="shrink-0 font-mono text-[0.6875rem] text-[var(--foreground-muted)] sm:text-xs">
                  Every {Math.round(snapshot.monitoringCoverage.checkIntervalSeconds / 60)} min ·
                  Global edge
                </span>
              </div>

              {groupedServices.map(([groupName, groupServices]) => (
                <Card
                  key={groupName}
                  className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-0"
                >
                  <div className="border-b border-[var(--border)] bg-[var(--surface-elevated)]/60 px-4 py-2.5 sm:px-5 sm:py-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--foreground-muted)]">
                      {groupName}
                    </h3>
                  </div>
                  <div className="divide-y divide-[var(--border)]">
                    {groupServices.map((svc) => (
                      <div key={svc.id} className="space-y-3 px-4 py-3.5 sm:px-5 sm:py-4">
                        <div className="flex flex-nowrap items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-[var(--foreground)]">
                                {svc.displayName}
                              </span>
                              {svc.stale && svc.lastCheckedAt ? (
                                <Badge tone="neutral" size="compact">
                                  Stale ({formatRelativeAge(svc.lastCheckedAt)})
                                </Badge>
                              ) : null}
                            </div>
                            <p className="text-xs text-[var(--foreground-muted)]">
                              {svc.description}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2.5">
                            {svc.latestLatencyMs !== null ? (
                              <span className="hidden font-mono text-xs text-[var(--foreground-muted)] tabular-nums sm:inline">
                                {formatLatency(svc.latestLatencyMs)}
                              </span>
                            ) : null}
                            <Tooltip content={SERVICE_STATUS_LABEL[svc.status]}>
                              <button
                                type="button"
                                aria-label={`${svc.displayName}: ${SERVICE_STATUS_LABEL[svc.status]}`}
                                className={cn(
                                  'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:hidden',
                                  STATUS_ICON_PILL_STYLE[svc.status],
                                )}
                              >
                                <Icon name={statusIcon(svc.status)} size={14} />
                              </button>
                            </Tooltip>
                            <Badge
                              tone={STATUS_TONE[svc.status]}
                              size="compact"
                              icon={statusIcon(svc.status)}
                              className="hidden sm:inline-flex"
                            >
                              {SERVICE_STATUS_LABEL[svc.status]}
                            </Badge>
                          </div>
                        </div>

                        <UptimeBars
                          serviceName={svc.displayName}
                          days={svc.days.slice(-rangeToDays(range))}
                          uptimePercent={svc.uptimePercent}
                          range={range}
                        />
                      </div>
                    ))}
                  </div>
                </Card>
              ))}
            </section>

            {/* Latency performance charts */}
            <section aria-labelledby="performance-heading" className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2
                    id="performance-heading"
                    className="text-base font-bold tracking-tight text-[var(--foreground)]"
                  >
                    Synthetic monitoring latency
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Automated scheduler checks, not end-user telemetry.
                  </p>
                </div>

                <div
                  role="group"
                  aria-label="Monitoring time range"
                  className="grid w-full grid-cols-4 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 sm:inline-flex sm:w-auto"
                >
                  {TIME_RANGES.map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={range === option}
                      onClick={() => setRange(option)}
                      className={cn(
                        'rounded-full px-3 py-1 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]',
                        range === option
                          ? 'bg-[var(--primary)] text-[var(--primary-foreground)]'
                          : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                      )}
                    >
                      {option}
                    </button>
                  ))}
                </div>
              </div>

              <div
                aria-busy={refreshing}
                className={cn(refreshing ? 'opacity-70 transition-opacity' : 'transition-opacity')}
              >
                <StatusLatencyCharts
                  range={range}
                  generatedAt={snapshot.generatedAt}
                  apiLatencySeries={snapshot.apiLatencySeries}
                  dbLatencySeries={snapshot.dbLatencySeries}
                  services={snapshot.services}
                />
              </div>
            </section>

            {/* Incident history */}
            <section aria-labelledby="history-heading" className="space-y-4">
              <h2
                id="history-heading"
                className="text-base font-bold tracking-tight text-[var(--foreground)]"
              >
                Incident history
              </h2>

              {groupedHistory.length === 0 ? (
                <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
                  <EmptyState
                    icon="success"
                    title="No published incidents"
                    description="No past incidents or maintenance events have been recorded yet."
                  />
                </Card>
              ) : (
                <div className="space-y-5">
                  {groupedHistory.map(([dateLabel, items]) => (
                    <div key={dateLabel} className="space-y-2.5">
                      <h3 className="border-b border-[var(--border)] pb-1.5 text-xs font-semibold text-[var(--foreground-muted)]">
                        {dateLabel}
                      </h3>
                      <div className="space-y-2">
                        {items.map((item) => (
                          <Card
                            key={item.id}
                            className="flex flex-col gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:flex-row sm:items-start sm:justify-between"
                          >
                            <div className="min-w-0 space-y-1">
                              <Link
                                to={`/status/incidents/${item.id}`}
                                className="text-sm font-semibold text-[var(--foreground)] underline-offset-4 hover:underline"
                              >
                                {item.title}
                              </Link>
                              {item.latestUpdate ? (
                                <p className="text-xs text-[var(--foreground-muted)]">
                                  {item.latestUpdate.message}
                                </p>
                              ) : null}
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] text-[var(--foreground-subtle)]">
                                <span>
                                  Duration:{' '}
                                  {formatIncidentDuration(item.startedAt, item.resolvedAt)}
                                </span>
                                <span>Services: {item.affectedServices.join(', ')}</span>
                              </div>
                            </div>
                            <Badge
                              tone={
                                item.status === 'resolved' || item.status === 'completed'
                                  ? 'success'
                                  : 'neutral'
                              }
                              size="compact"
                              className="self-start"
                            >
                              {INCIDENT_STATUS_LABEL[item.status]}
                            </Badge>
                          </Card>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </main>

      <footer className="mt-10 border-t border-[var(--border)] bg-[var(--background)] sm:mt-12">
        <div className="mx-auto flex w-full max-w-[1080px] flex-col items-center justify-between gap-2.5 px-4 py-6 text-center text-xs text-[var(--foreground-muted)] sm:flex-row sm:px-6 sm:text-left">
          <nav
            aria-label="Status footer links"
            className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 sm:justify-start"
          >
            <Link to="/" className="transition-colors hover:text-[var(--foreground)]">
              SyncLab
            </Link>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <Link to="/docs" className="transition-colors hover:text-[var(--foreground)]">
              Docs
            </Link>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <a
              href={`${apiBase}/status/rss.xml`}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[var(--foreground)]"
            >
              RSS
            </a>
            <span aria-hidden="true" className="text-[var(--border-strong)]">
              ·
            </span>
            <a
              href={`${apiBase}/status/atom.xml`}
              target="_blank"
              rel="noreferrer"
              className="transition-colors hover:text-[var(--foreground)]"
            >
              Atom
            </a>
          </nav>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
            <Icon name="clock" size={12} />
            <span className="truncate">{timezone} · UTC</span>
          </span>
        </div>
      </footer>

      <SubscribeStatusDialog
        open={subscribeOpen}
        onOpenChange={setSubscribeOpen}
        apiBaseUrl={apiBase}
      />
    </div>
  );
}
