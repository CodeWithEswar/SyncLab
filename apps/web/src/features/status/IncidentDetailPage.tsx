import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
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
  type SemanticTone,
} from '@synclab/ui';
import type { WebConfig } from '../../env';
import {
  INCIDENT_STATUS_LABEL,
  fetchPublicIncidentDetail,
  formatIncidentDuration,
  type IncidentStatus,
  type PublicIncidentDetail,
} from './status-api';

const INCIDENT_TONE: Readonly<Record<IncidentStatus, SemanticTone>> = {
  investigating: 'warning',
  identified: 'warning',
  monitoring: 'info',
  resolved: 'success',
  scheduled: 'info',
  in_progress: 'info',
  completed: 'success',
  cancelled: 'neutral',
};

export interface IncidentDetailPageProps {
  readonly config: WebConfig;
}

/**
 * Standalone public incident detail & timeline page (`/status/incidents/:incidentId`).
 */
export default function IncidentDetailPage({ config }: IncidentDetailPageProps) {
  const { incidentId = '' } = useParams<{ incidentId: string }>();
  const [incident, setIncident] = useState<PublicIncidentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setNotFound(false);
    setError(null);

    fetchPublicIncidentDetail(config.VITE_API_BASE_URL, incidentId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        if (!result) {
          setNotFound(true);
          document.title = 'Incident Not Found — SyncLab Status';
        } else {
          setIncident(result);
          document.title = `${result.title} — SyncLab Status`;
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to load incident details.');
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [config.VITE_API_BASE_URL, incidentId]);

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--foreground)]">
      <header className="sticky top-0 z-[var(--z-header)] border-b border-[var(--border)] bg-[var(--background)]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 w-full max-w-[1080px] items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/status" className="flex items-center gap-2.5">
            <SyncLabMark size={24} />
            <span className="text-base font-bold tracking-tight">SyncLab</span>
            <span className="text-[var(--border-strong)]" aria-hidden="true">
              /
            </span>
            <span className="text-sm font-medium text-[var(--foreground-muted)]">Status</span>
          </Link>
          <ThemeSwitcher />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[820px] space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link to="/status">
            <Icon name="arrowLeft" size={16} />
            Back to status
          </Link>
        </Button>

        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-40 w-full rounded-[var(--radius-card)]" />
          </div>
        ) : null}

        {error ? <Alert tone="danger" title="Unable to load incident" description={error} /> : null}

        {notFound ? (
          <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-8">
            <EmptyState
              icon="info"
              title="Incident not found"
              description="This incident record does not exist or has not been published."
            />
          </Card>
        ) : null}

        {incident ? (
          <>
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={INCIDENT_TONE[incident.status]} size="compact">
                  {INCIDENT_STATUS_LABEL[incident.status]}
                </Badge>
                <Badge tone="neutral" size="compact">
                  Impact: {incident.impact}
                </Badge>
                <span className="font-mono text-xs text-[var(--foreground-muted)]">
                  Duration: {formatIncidentDuration(incident.startedAt, incident.resolvedAt)}
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-balance">{incident.title}</h1>
              <p className="text-xs text-[var(--foreground-muted)]">
                Started {new Date(incident.startedAt).toUTCString()}
                {incident.resolvedAt
                  ? ` · Resolved ${new Date(incident.resolvedAt).toUTCString()}`
                  : ''}{' '}
                · Affected services: {incident.affectedServices.join(', ')}
              </p>
            </div>

            <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
              <h2 className="mb-4 text-sm font-semibold text-[var(--foreground)]">Timeline</h2>
              {incident.updates.length === 0 ? (
                <p className="text-xs text-[var(--foreground-muted)]">No updates published yet.</p>
              ) : (
                <ol className="space-y-4 border-l border-[var(--border)] pl-4">
                  {[...incident.updates].reverse().map((upd) => (
                    <li key={upd.id} className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--foreground)]">
                          {INCIDENT_STATUS_LABEL[upd.status]}
                        </span>
                        <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                          {new Date(upd.publishedAt).toLocaleString()}
                        </span>
                      </div>
                      <p className="text-sm text-[var(--foreground-secondary)]">{upd.message}</p>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            {incident.postmortemMarkdown ? (
              <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
                <h2 className="mb-2 text-sm font-semibold text-[var(--foreground)]">
                  Summary &amp; root cause
                </h2>
                <p className="whitespace-pre-wrap text-sm leading-relaxed text-[var(--foreground-secondary)]">
                  {incident.postmortemMarkdown}
                </p>
              </Card>
            ) : null}
          </>
        ) : null}
      </main>
    </div>
  );
}
