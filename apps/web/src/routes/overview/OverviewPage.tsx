import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router';
import { SDK_VERSION } from '@synclab/sdk';
import {
  Alert,
  AvatarGroup,
  Badge,
  Button,
  Card,
  ContextualEmptyState,
  Icon,
  Tooltip,
  cn,
  useToast,
  type SyncLabIconName,
} from '@synclab/ui';
import { useAuth } from '../../features/auth/providers/AuthProvider';
import { SyncedWorkspaceAvatar } from '../../features/workspaces/SyncedWorkspaceAvatar';
import { useWorkspacesListQuery } from '../../features/workspaces/useWorkspaceQueries';
import { useApiReadiness, type ApiDependencyCheck } from '../../hooks/useApiReadiness';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageLayout, PageSection, PageTitle } from '../../layouts/page-layout/PageLayout';
import { RUNTIME_SCOPES } from './overview-data';

type StatusTone = 'success' | 'warning' | 'info' | 'neutral';

const DOT_TONE_CLASS: Readonly<Record<StatusTone, string>> = {
  success: 'bg-[var(--success)]',
  warning: 'bg-[var(--warning)]',
  info: 'bg-[var(--interactive-outline)]',
  neutral: 'bg-[var(--foreground-subtle)]',
};

const API_HEALTH_TOAST_ID = 'api-health-check';

function StatusValue({
  tone,
  label,
  spinning = false,
}: {
  readonly tone: StatusTone;
  readonly label: string;
  readonly spinning?: boolean;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-2 text-[0.8125rem] font-medium text-[var(--foreground)]">
      {spinning ? (
        <Icon
          name="loading"
          size={13}
          className="shrink-0 text-[var(--interactive-foreground)] motion-safe:animate-spin"
        />
      ) : (
        <span
          aria-hidden="true"
          className={cn('size-2 shrink-0 rounded-full', DOT_TONE_CLASS[tone])}
        />
      )}
      <span className="break-words">{label}</span>
    </span>
  );
}

function InfoRow({
  label,
  value,
  mono = false,
  tooltip,
}: {
  readonly label: string;
  readonly value: React.ReactNode;
  readonly mono?: boolean;
  readonly tooltip?: string | undefined;
}) {
  const valueContent = (
    <dd
      className={cn(
        'min-w-0 max-w-full text-right text-[0.8125rem] text-[var(--foreground)] [overflow-wrap:anywhere] max-[420px]:text-left',
        mono && 'font-mono text-xs tabular-nums',
      )}
    >
      {tooltip ? (
        <Tooltip content={tooltip}>
          <span className="cursor-default">{value}</span>
        </Tooltip>
      ) : (
        value
      )}
    </dd>
  );

  return (
    <div className="flex min-w-0 items-center justify-between gap-4 py-2.5 first:pt-0 last:pb-0 max-[420px]:flex-col max-[420px]:items-start max-[420px]:gap-1">
      <dt className="shrink-0 text-[0.8125rem] text-[var(--foreground-muted)]">{label}</dt>
      {valueContent}
    </div>
  );
}

function MetricCard({
  label,
  value,
  meta,
  icon,
  tone = 'neutral',
}: {
  readonly label: string;
  readonly value: string;
  readonly meta: string;
  readonly icon: SyncLabIconName;
  readonly tone?: StatusTone;
}) {
  return (
    <Card className="flex h-full min-w-0 flex-col justify-between gap-3 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-[var(--foreground-muted)]">{label}</span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[var(--foreground-subtle)]">
          {tone !== 'neutral' ? (
            <span
              aria-hidden="true"
              className={cn('size-1.5 rounded-full', DOT_TONE_CLASS[tone])}
            />
          ) : null}
          <Icon name={icon} size={15} />
        </span>
      </div>
      <div className="min-w-0 space-y-1">
        <p className="truncate text-[clamp(1.375rem,2.4vw,1.75rem)] leading-none font-bold tracking-[-0.025em] text-[var(--foreground)] tabular-nums">
          {value}
        </p>
        <p className="truncate text-xs text-[var(--foreground-muted)]">{meta}</p>
      </div>
    </Card>
  );
}

function renderDependencyStatus(
  readinessState: ReturnType<typeof useApiReadiness>['state'],
  check: ApiDependencyCheck | undefined,
): { readonly label: string; readonly tone: StatusTone; readonly spinning?: boolean } {
  if (readinessState === 'checking') {
    return { label: 'Checking…', tone: 'info', spinning: true };
  }
  if (readinessState === 'unreachable') {
    return { label: 'Unavailable', tone: 'warning' };
  }
  if (!check) {
    return { label: 'Unknown', tone: 'neutral' };
  }
  if (check.status === 'ready') {
    const unverified = check.detail.toLowerCase().includes('unverified');
    return {
      label: unverified ? 'Configured (unverified)' : 'Ready',
      tone: unverified ? 'info' : 'success',
    };
  }
  if (check.status === 'not_configured') {
    return { label: 'Not configured', tone: 'neutral' };
  }
  return { label: 'Unavailable', tone: 'warning' };
}

/**
 * Pure operational Overview dashboard summarizing verified runtime health, backend
 * dependency readiness, workspace state, and honest in-studio data scopes.
 * Navigation to studios, developer tools, docs, and settings stays in the sidebar.
 */
export default function OverviewPage() {
  const { config, apiHealth } = useOutletContext<ShellOutletContext>();
  const { accessMode, isConfigured } = useAuth();
  const { notify, dismiss } = useToast();
  const isDev = import.meta.env.DEV;

  const apiReadiness = useApiReadiness(config.VITE_API_BASE_URL);
  const workspacesQuery = useWorkspacesListQuery();

  const [isRechecking, setIsRechecking] = useState(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isCheckingApi = apiHealth.state === 'checking' || apiReadiness.state === 'checking';
  const isBusy = isCheckingApi || isRechecking;

  const handleRecheckApi = useCallback(async () => {
    if (isBusy) return;
    setIsRechecking(true);

    notify({
      id: API_HEALTH_TOAST_ID,
      title: 'Checking API health…',
      description: `${config.VITE_API_BASE_URL}/health`,
      variant: 'loading',
    });

    try {
      const [outcome] = await Promise.all([apiHealth.check(), apiReadiness.check()]);
      if (!mountedRef.current) return;

      if (!outcome) {
        dismiss(API_HEALTH_TOAST_ID);
        return;
      }

      if (outcome.state === 'reachable') {
        notify({
          id: API_HEALTH_TOAST_ID,
          title: 'API is reachable',
          description: outcome.version
            ? `${config.VITE_API_BASE_URL} (v${outcome.version})`
            : config.VITE_API_BASE_URL,
          variant: 'success',
          durationMs: 3000,
        });
      } else if (outcome.state === 'unreachable') {
        notify({
          id: API_HEALTH_TOAST_ID,
          title: 'API is unreachable',
          description: `Could not reach ${config.VITE_API_BASE_URL}/health.`,
          variant: 'warning',
          durationMs: 4000,
        });
      } else {
        notify({
          id: API_HEALTH_TOAST_ID,
          title: 'Unexpected API response',
          description: `${config.VITE_API_BASE_URL}/health returned an unrecognized payload.`,
          variant: 'info',
          durationMs: 3500,
        });
      }
    } finally {
      if (mountedRef.current) {
        setIsRechecking(false);
      }
    }
  }, [apiHealth, apiReadiness, config.VITE_API_BASE_URL, dismiss, isBusy, notify]);

  const apiStatusMeta: {
    readonly label: string;
    readonly tone: StatusTone;
    readonly spinning?: boolean;
  } =
    apiHealth.state === 'reachable'
      ? { label: 'Reachable', tone: 'success' }
      : apiHealth.state === 'checking'
        ? { label: 'Checking…', tone: 'info', spinning: true }
        : apiHealth.state === 'unreachable'
          ? { label: 'Unreachable', tone: 'warning' }
          : { label: 'Unknown', tone: 'neutral' };

  const authStatus =
    accessMode === 'authenticated' ? (
      <StatusValue tone="success" label="Authenticated" />
    ) : accessMode === 'guest' ? (
      <StatusValue tone="neutral" label="Guest (local)" />
    ) : isConfigured ? (
      <StatusValue tone="neutral" label="Signed out" />
    ) : (
      <StatusValue tone="neutral" label="Supabase unconfigured" />
    );

  const workspaceLabel =
    accessMode === 'authenticated'
      ? 'Authenticated cloud'
      : accessMode === 'guest'
        ? 'Guest (local)'
        : 'Local development';

  const workspaceMetric = useMemo(() => {
    if (accessMode === 'authenticated') {
      if (workspacesQuery.isLoading) {
        return { value: '…', meta: 'Loading cloud workspaces', tone: 'info' as StatusTone };
      }
      if (workspacesQuery.isError) {
        return {
          value: 'Unavailable',
          meta: 'Failed to load workspaces',
          tone: 'warning' as StatusTone,
        };
      }
      const list = workspacesQuery.data ?? [];
      const totalProjects = list.reduce((sum, ws) => sum + ws.projectCount, 0);
      return {
        value: String(list.length),
        meta: `${totalProjects} ${totalProjects === 1 ? 'project' : 'projects'} total`,
        tone: 'success' as StatusTone,
      };
    }
    if (accessMode === 'guest') {
      return {
        value: 'Guest',
        meta: isConfigured ? 'Local isolated · Supabase configured' : 'Local isolated session',
        tone: 'neutral' as StatusTone,
      };
    }
    return {
      value: 'Local',
      meta: isConfigured ? 'Signed out · Supabase configured' : 'Supabase unconfigured',
      tone: 'neutral' as StatusTone,
    };
  }, [
    accessMode,
    isConfigured,
    workspacesQuery.data,
    workspacesQuery.isError,
    workspacesQuery.isLoading,
  ]);

  const dependenciesMetric = useMemo(() => {
    if (apiReadiness.state === 'checking') {
      return { value: '…', meta: 'Checking /ready', tone: 'info' as StatusTone };
    }
    if (apiReadiness.state === 'unreachable') {
      return {
        value: 'Unavailable',
        meta: 'API /ready unreachable',
        tone: 'warning' as StatusTone,
      };
    }
    if (!apiReadiness.checks) {
      return { value: 'Unknown', meta: 'No /ready snapshot', tone: 'neutral' as StatusTone };
    }
    const entries = Object.values(apiReadiness.checks);
    const readyCount = entries.filter((item) => item.status === 'ready').length;
    const unconfiguredCount = entries.filter((item) => item.status === 'not_configured').length;
    return {
      value: `${readyCount}/${entries.length}`,
      meta:
        unconfiguredCount > 0
          ? `${unconfiguredCount} not configured`
          : apiReadiness.state === 'ready'
            ? 'All checks initialized'
            : 'Dependency issue detected',
      tone: (apiReadiness.state === 'ready' ? 'success' : 'warning') as StatusTone,
    };
  }, [apiReadiness.checks, apiReadiness.state]);

  const runtimeDep = renderDependencyStatus(apiReadiness.state, apiReadiness.checks?.['runtime']);
  const authDep = renderDependencyStatus(apiReadiness.state, apiReadiness.checks?.['auth']);
  const dbDep = renderDependencyStatus(apiReadiness.state, apiReadiness.checks?.['database']);
  const pgDep = renderDependencyStatus(apiReadiness.state, apiReadiness.checks?.['postgres']);

  const persistenceLabel =
    pgDep.label === 'Ready'
      ? 'Local + PostgreSQL'
      : accessMode === 'authenticated'
        ? 'Cloud workspaces + local'
        : 'Local (in-studio sessions)';

  const showApiAlert = apiHealth.state === 'unreachable';
  const showReadinessAlert = apiReadiness.state === 'not_ready';
  const showWorkspaceErrorAlert = accessMode === 'authenticated' && workspacesQuery.isError;
  const hasAlerts = showApiAlert || showReadinessAlert || showWorkspaceErrorAlert;

  return (
    <PageLayout variant="wide" className="@container/overview gap-5 pt-0 pb-4 sm:gap-6 sm:pb-6">
      <header
        data-slot="page-header"
        className="flex min-h-[4.5rem] min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-[var(--border)] py-2.5 sm:gap-3"
      >
        <div className="flex min-w-0 items-center gap-2">
          <PageTitle className="truncate text-[clamp(1.375rem,2.4vw,1.875rem)] font-bold tracking-[-0.025em]">
            Overview
          </PageTitle>
          <Badge
            size="sm"
            tone="neutral"
            className="hidden shrink-0 font-mono whitespace-nowrap min-[360px]:inline-flex"
          >
            {SDK_VERSION}
          </Badge>
          <Badge
            size="sm"
            tone={accessMode === 'authenticated' ? 'success' : 'neutral'}
            className="hidden shrink-0 whitespace-nowrap md:inline-flex"
          >
            {workspaceLabel}
          </Badge>
        </div>

        <Tooltip content={isBusy ? 'Checking API health…' : 'Recheck API health'}>
          <Button
            variant="secondary"
            size="sm"
            disabled={isBusy}
            aria-busy={isBusy}
            aria-label={isBusy ? 'Checking API…' : 'Recheck API'}
            onClick={() => void handleRecheckApi()}
            className="shrink-0 max-sm:size-9 max-sm:min-h-0 max-sm:gap-0 max-sm:rounded-full max-sm:p-0"
          >
            <Icon
              name={isBusy ? 'loading' : 'refresh'}
              size={15}
              className={cn(isBusy && 'motion-safe:animate-spin')}
            />
            <span className="hidden sm:inline">{isBusy ? 'Checking…' : 'Recheck API'}</span>
          </Button>
        </Tooltip>
      </header>

      {hasAlerts ? (
        <section aria-label="Operational alerts" className="space-y-2.5">
          {showApiAlert ? (
            <Alert
              tone="warning"
              title="Backend API unreachable"
              description={`Could not reach ${config.VITE_API_BASE_URL}/health. Local simulation studios remain available.`}
            />
          ) : null}
          {showReadinessAlert ? (
            <Alert
              tone="warning"
              title="Backend dependencies not ready"
              description="The API responded to /ready with a not_ready status. Review dependency readiness below."
            />
          ) : null}
          {showWorkspaceErrorAlert ? (
            <Alert
              tone="warning"
              title="Could not load workspaces"
              description="Authenticated workspace counts are unavailable until the API request succeeds."
              action={
                <Button
                  variant="outline"
                  size="compact"
                  onClick={() => void workspacesQuery.refetch()}
                  leadingIcon={<Icon name="refresh" size={14} />}
                >
                  Retry
                </Button>
              }
            />
          ) : null}
        </section>
      ) : null}

      <PageSection
        aria-label="Workspace summary"
        className="grid min-w-0 grid-cols-1 gap-3 min-[420px]:grid-cols-2 @4xl/overview:grid-cols-4"
      >
        <MetricCard
          label="API health"
          value={apiStatusMeta.label}
          meta={apiHealth.version ? `v${apiHealth.version} · /health` : config.VITE_API_BASE_URL}
          icon={apiHealth.state === 'reachable' ? 'network' : 'networkOff'}
          tone={apiStatusMeta.tone}
        />
        <MetricCard
          label="Backend ready"
          value={dependenciesMetric.value}
          meta={dependenciesMetric.meta}
          icon="storage"
          tone={dependenciesMetric.tone}
        />
        <MetricCard
          label={accessMode === 'authenticated' ? 'Cloud workspaces' : 'Active workspace'}
          value={workspaceMetric.value}
          meta={workspaceMetric.meta}
          icon="database"
          tone={workspaceMetric.tone}
        />
        <MetricCard
          label="Sync & simulation"
          value="Local"
          meta="Isolated per studio session"
          icon="syncArrows"
        />
      </PageSection>

      <PageSection className="space-y-3">
        <h2 className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-[var(--foreground)]">
          System health
        </h2>
        <div className="grid min-w-0 grid-cols-1 gap-3 @3xl/overview:grid-cols-2">
          <Card className="flex h-full flex-col overflow-hidden">
            <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--sidebar)] px-4 py-3 sm:px-5">
              <Icon name="activity" size={15} className="text-[var(--foreground-muted)]" />
              <h3 className="text-[0.8125rem] font-semibold text-[var(--foreground)]">
                Runtime status
              </h3>
            </div>
            <dl className="flex-1 divide-y divide-[var(--border)] px-4 py-3.5 sm:px-5">
              <InfoRow
                label="Application shell"
                value={<StatusValue tone="success" label="Available" />}
              />
              <InfoRow
                label="Backend API (/health)"
                value={
                  <StatusValue
                    tone={apiStatusMeta.tone}
                    label={apiStatusMeta.label}
                    spinning={Boolean(apiStatusMeta.spinning)}
                  />
                }
                tooltip={`${config.VITE_API_BASE_URL}/health`}
              />
              <InfoRow label="Authentication" value={authStatus} />
              <InfoRow
                label="Sync engine"
                value={
                  pgDep.label === 'Ready' ? (
                    <StatusValue tone="success" label="Cloud + Local" />
                  ) : (
                    <StatusValue tone="info" label="Local engine" />
                  )
                }
                tooltip={
                  pgDep.label === 'Ready'
                    ? 'Direct PostgreSQL sync backend verified; interactive studios run isolated browser engines.'
                    : 'Interactive studios run isolated browser-local engines.'
                }
              />
            </dl>
          </Card>

          <Card className="flex h-full flex-col overflow-hidden">
            <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--sidebar)] px-4 py-3 sm:px-5">
              <Icon name="storage" size={15} className="text-[var(--foreground-muted)]" />
              <h3 className="text-[0.8125rem] font-semibold text-[var(--foreground)]">
                Backend dependencies (/ready)
              </h3>
            </div>
            <dl className="flex-1 divide-y divide-[var(--border)] px-4 py-3.5 sm:px-5">
              <InfoRow
                label="HTTP runtime"
                value={
                  <StatusValue
                    tone={runtimeDep.tone}
                    label={runtimeDep.label}
                    spinning={Boolean(runtimeDep.spinning)}
                  />
                }
                tooltip={apiReadiness.checks?.['runtime']?.detail}
              />
              <InfoRow
                label="Auth verifier"
                value={
                  <StatusValue
                    tone={authDep.tone}
                    label={authDep.label}
                    spinning={Boolean(authDep.spinning)}
                  />
                }
                tooltip={apiReadiness.checks?.['auth']?.detail}
              />
              <InfoRow
                label="Supabase profiles"
                value={
                  <StatusValue
                    tone={dbDep.tone}
                    label={dbDep.label}
                    spinning={Boolean(dbDep.spinning)}
                  />
                }
                tooltip={apiReadiness.checks?.['database']?.detail}
              />
              <InfoRow
                label="Direct PostgreSQL"
                value={
                  <StatusValue
                    tone={pgDep.tone}
                    label={pgDep.label}
                    spinning={Boolean(pgDep.spinning)}
                  />
                }
                tooltip={apiReadiness.checks?.['postgres']?.detail}
              />
            </dl>
          </Card>
        </div>
      </PageSection>

      {accessMode === 'authenticated' ? (
        <PageSection className="space-y-3">
          <div className="flex flex-nowrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-[0.9375rem] font-semibold tracking-[-0.015em] text-[var(--foreground)]">
                Workspaces
              </h2>
              {(workspacesQuery.data ?? []).length > 0 ? (
                <Badge tone="neutral" size="compact" className="shrink-0 font-mono tabular-nums">
                  {(workspacesQuery.data ?? []).length}
                </Badge>
              ) : null}
            </div>
            {(workspacesQuery.data ?? []).length > 0 ? (
              <Link
                to="/workspaces"
                className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <span>View all</span>
                <Icon name="arrowRight" size={13} />
              </Link>
            ) : null}
          </div>
          {workspacesQuery.isLoading ? (
            <div className="flex w-full justify-center py-2">
              <Card className="relative w-full max-w-md overflow-hidden p-6 text-center sm:p-7">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle, color-mix(in srgb, var(--foreground) 18%, transparent) 1px, transparent 1px)',
                    backgroundSize: '12px 12px',
                    maskImage:
                      'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.4) 34%, transparent 72%)',
                    WebkitMaskImage:
                      'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.4) 34%, transparent 72%)',
                  }}
                />
                <div className="relative z-10 flex flex-col items-center gap-3.5">
                  <span className="grid size-12 shrink-0 place-items-center rounded-[var(--radius-icon-button)] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)]">
                    <Icon name="loading" size={20} className="motion-safe:animate-spin" />
                  </span>
                  <div className="flex flex-col items-center gap-1.5">
                    <h3 className="text-sm font-semibold text-[var(--foreground)]">
                      Loading cloud workspaces
                    </h3>
                    <p className="text-xs text-[var(--foreground-muted)]">
                      Checking authorized workspace memberships…
                    </p>
                  </div>
                </div>
              </Card>
            </div>
          ) : workspacesQuery.isError ? (
            <div className="flex w-full justify-center py-2">
              <Card
                role="region"
                aria-label="Workspaces unavailable"
                className="relative w-full max-w-md overflow-hidden p-6 text-center sm:p-7"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle, color-mix(in srgb, var(--foreground) 18%, transparent) 1px, transparent 1px)',
                    backgroundSize: '12px 12px',
                    maskImage:
                      'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.4) 34%, transparent 72%)',
                    WebkitMaskImage:
                      'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.4) 34%, transparent 72%)',
                  }}
                />
                <div className="relative z-10 flex flex-col items-center gap-4">
                  <span className="grid size-12 shrink-0 place-items-center rounded-[var(--radius-icon-button)] border border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]">
                    <Icon name="warning" size={20} />
                  </span>
                  <div className="flex flex-col items-center gap-1.5">
                    <Badge
                      tone="warning"
                      size="sm"
                      className="bg-[var(--sidebar)] font-mono tracking-[0.04em] uppercase"
                    >
                      Unavailable
                    </Badge>
                    <h3 className="text-base font-bold tracking-[-0.02em] text-[var(--foreground)]">
                      Workspace records unavailable
                    </h3>
                    <p className="max-w-xs text-xs leading-relaxed text-[var(--foreground-muted)] text-balance">
                      Unable to retrieve your authorized cloud workspaces from the backend API.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={workspacesQuery.isFetching}
                    onClick={() => void workspacesQuery.refetch()}
                    leadingIcon={
                      <Icon
                        name={workspacesQuery.isFetching ? 'loading' : 'refresh'}
                        size={14}
                        className={cn(workspacesQuery.isFetching && 'motion-safe:animate-spin')}
                      />
                    }
                  >
                    {workspacesQuery.isFetching ? 'Retrying…' : 'Try again'}
                  </Button>
                </div>
              </Card>
            </div>
          ) : (workspacesQuery.data ?? []).length === 0 ? (
            <div className="flex w-full justify-center py-2">
              <Card className="relative w-full max-w-md overflow-hidden p-6 sm:p-7">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundImage:
                      'radial-gradient(circle, color-mix(in srgb, var(--foreground) 18%, transparent) 1px, transparent 1px)',
                    backgroundSize: '12px 12px',
                    maskImage:
                      'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.4) 34%, transparent 72%)',
                    WebkitMaskImage:
                      'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.4) 34%, transparent 72%)',
                  }}
                />
                <ContextualEmptyState
                  domain="workspaces"
                  scope="card"
                  badge="Empty"
                  className="relative z-10 border-0 bg-transparent p-0"
                />
              </Card>
            </div>
          ) : (
            <div className="grid min-w-0 grid-cols-1 gap-3 @lg/overview:grid-cols-2 @4xl/overview:grid-cols-3">
              {(workspacesQuery.data ?? []).slice(0, 6).map((ws) => {
                const previews = ws.memberPreviews ?? [];
                return (
                  <Link
                    key={ws.id}
                    to={`/w/${encodeURIComponent(ws.slug)}`}
                    className="group flex h-full min-w-0 flex-col gap-3.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 transition-[border-color,background-color] duration-[var(--duration-fast)] hover:border-[var(--interactive-outline)]/60 hover:bg-[var(--surface-hover)]/35 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <div className="flex min-w-0 items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <SyncedWorkspaceAvatar
                          workspaceId={ws.id}
                          name={ws.name}
                          avatarConfig={ws.avatarConfig}
                          size="default"
                        />
                        <div className="min-w-0 space-y-0.5">
                          <p className="truncate text-sm font-semibold tracking-[-0.01em] text-[var(--foreground)] transition-colors group-hover:text-[var(--interactive-foreground)]">
                            {ws.name}
                          </p>
                          <p className="truncate text-xs text-[var(--foreground-muted)] capitalize">
                            {ws.type} workspace
                          </p>
                        </div>
                      </div>
                      <Badge size="compact" tone="neutral" className="shrink-0 capitalize">
                        {ws.role}
                      </Badge>
                    </div>

                    <div className="mt-auto flex flex-nowrap items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-3">
                      <div className="flex min-w-0 flex-nowrap items-center gap-3 text-xs text-[var(--foreground-muted)] tabular-nums">
                        <span className="inline-flex shrink-0 items-center gap-1.5">
                          <Icon
                            name="folder"
                            size={13}
                            className="text-[var(--foreground-subtle)]"
                          />
                          <span className="font-mono">
                            {ws.projectCount} {ws.projectCount === 1 ? 'project' : 'projects'}
                          </span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1.5">
                          <Icon name="user" size={13} className="text-[var(--foreground-subtle)]" />
                          <span className="font-mono">
                            {ws.memberCount} {ws.memberCount === 1 ? 'member' : 'members'}
                          </span>
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {previews.length > 0 ? (
                          <AvatarGroup
                            size="xs"
                            max={3}
                            totalCount={ws.memberCount}
                            members={previews.map((m) => ({
                              id: m.userId,
                              name: m.displayName,
                              src: m.avatarUrl,
                            }))}
                            className="hidden sm:flex"
                          />
                        ) : null}
                        <Icon
                          name="arrowRight"
                          size={14}
                          className="shrink-0 text-[var(--foreground-subtle)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--interactive-foreground)]"
                        />
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </PageSection>
      ) : null}

      <PageSection className="space-y-3">
        <h2 className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-[var(--foreground)]">
          Data & synchronization scope
        </h2>
        <div className="grid min-w-0 grid-cols-1 gap-3 @lg/overview:grid-cols-2 @4xl/overview:grid-cols-4">
          {RUNTIME_SCOPES.map((scope) => (
            <Card key={scope.id} className="flex h-full min-w-0 flex-col gap-3 p-4">
              <div className="flex min-w-0 items-start justify-between gap-2">
                <span
                  aria-hidden="true"
                  style={scope.tileStyle}
                  className="relative grid size-10 shrink-0 place-items-center overflow-hidden rounded-[var(--radius-navigation)] ring-1 ring-white/25 ring-inset"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/30 to-transparent"
                  />
                  <Icon
                    name={scope.icon}
                    size={19}
                    strokeWidth={2}
                    className="relative z-10 text-white drop-shadow-[0_1px_1.5px_rgb(0_0_0_/_0.32)]"
                  />
                </span>
                <Badge size="sm" tone="neutral" className="shrink-0 whitespace-nowrap">
                  {scope.statusLabel}
                </Badge>
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="text-[0.875rem] leading-snug font-semibold text-[var(--foreground)]">
                  {scope.label}
                </h3>
                <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                  {scope.detail}
                </p>
              </div>
            </Card>
          ))}
        </div>
      </PageSection>

      <PageSection className="space-y-3">
        <h2 className="text-[0.9375rem] font-semibold tracking-[-0.015em] text-[var(--foreground)]">
          Environment
        </h2>
        <Card className="overflow-hidden">
          <div className="grid min-w-0 grid-cols-1 px-4 py-3.5 sm:px-5 @3xl/overview:grid-cols-2 @3xl/overview:gap-x-8">
            <dl className="divide-y divide-[var(--border)] pb-2.5 @3xl/overview:pb-0">
              <InfoRow label="Persistence mode" value={persistenceLabel} />
              <InfoRow
                label="Configured API"
                value={config.VITE_API_BASE_URL}
                mono
                tooltip={config.VITE_API_BASE_URL}
              />
              <InfoRow label="API version" value={apiHealth.version ?? 'Unavailable'} mono />
            </dl>
            <dl className="divide-y divide-[var(--border)] border-t border-[var(--border)] pt-2.5 @3xl/overview:border-t-0 @3xl/overview:pt-0">
              <InfoRow label="Workspace mode" value={workspaceLabel} />
              <InfoRow label="Application version" value={SDK_VERSION} mono />
              <InfoRow label="Runtime" value={isDev ? 'Development' : 'Production'} mono />
            </dl>
          </div>
        </Card>
      </PageSection>
    </PageLayout>
  );
}
