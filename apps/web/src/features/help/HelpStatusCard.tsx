import { Link, useOutletContext } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Badge, Button, Card, Icon } from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import {
  SERVICE_STATUS_LABEL,
  fetchPublicStatusSnapshot,
  type OverallSystemStatus,
} from '../status/status-api';

function overallTone(
  status: OverallSystemStatus | 'unavailable',
): 'success' | 'warning' | 'danger' | 'neutral' {
  switch (status) {
    case 'operational':
      return 'success';
    case 'degraded':
    case 'partial_outage':
    case 'maintenance':
      return 'warning';
    case 'major_outage':
      return 'danger';
    default:
      return 'neutral';
  }
}

/**
 * Live honest System Status summary card wired to the existing public status endpoint.
 * Never fabricates healthy indicators when telemetry is unavailable or offline.
 */
export function HelpStatusCard() {
  const outlet = useOutletContext<ShellOutletContext | undefined>();
  const apiBaseUrl = (
    outlet?.config.VITE_API_BASE_URL ??
    (import.meta.env['VITE_API_BASE_URL'] as string | undefined) ??
    'http://localhost:4000'
  ).replace(/\/+$/, '');

  const statusQuery = useQuery({
    queryKey: ['help-system-status', apiBaseUrl],
    queryFn: ({ signal }) => fetchPublicStatusSnapshot(apiBaseUrl, '24h', signal),
    staleTime: 60_000,
    retry: false,
  });

  const overall: OverallSystemStatus | 'unavailable' = statusQuery.isError
    ? 'unavailable'
    : (statusQuery.data?.overallStatus ?? 'unknown');

  const label = statusQuery.isLoading
    ? 'Checking…'
    : overall === 'unavailable'
      ? 'Unavailable'
      : SERVICE_STATUS_LABEL[overall];

  const description = statusQuery.isLoading
    ? 'Reading current service health from the status API.'
    : statusQuery.isError
      ? 'We couldn’t load the latest service report. Check your connection or open System status to try again.'
      : (statusQuery.data?.overallMessage ??
        'View service availability, latency, and local storage health.');

  return (
    <Card className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 @2xl/help:flex-row @2xl/help:items-center @2xl/help:justify-between sm:p-5">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Icon name="activity" size={16} className="shrink-0 text-[var(--foreground-muted)]" />
          <h3 className="text-sm font-semibold text-[var(--foreground)]">System status</h3>
          <Badge tone={overallTone(overall)} size="compact" className="whitespace-nowrap">
            {label}
          </Badge>
        </div>
        <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">{description}</p>
      </div>
      <div className="flex w-full shrink-0 flex-col items-stretch gap-2 @sm/help:flex-row @2xl/help:w-auto">
        <Button
          asChild
          size="sm"
          variant="outline"
          className="flex-1 whitespace-nowrap sm:flex-none"
        >
          <Link to="/status">System status</Link>
        </Button>
        <Button
          asChild
          size="sm"
          variant="secondary"
          className="flex-1 whitespace-nowrap sm:flex-none"
        >
          <Link to="/observability">Observability</Link>
        </Button>
      </div>
    </Card>
  );
}
