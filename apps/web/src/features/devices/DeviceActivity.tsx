import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Icon,
  Pagination,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SystemStateIllustration,
  Timestamp,
  cn,
} from '@synclab/ui';
import { useAuth } from '../auth/providers/AuthProvider';
import { useMembersQuery } from '../workspaces/useWorkspaceQueries';
import { readLocalRuntimeEvents } from './activity-log';
import { DeviceArtwork } from './DeviceArtwork';
import type { useDeviceRegistry } from './registry';

const response = z.object({
  events: z.array(
    z.object({
      id: z.string(),
      actor_id: z.string().nullable(),
      created_at: z.string(),
      action: z.string(),
    }),
  ),
});

function formatAction(eventType: string): {
  label: string;
  dotClass: string;
  tone: 'success' | 'warning' | 'info' | 'neutral';
} {
  const raw = eventType.replace(/^device\./, '').replaceAll('_', ' ');
  const lower = raw.toLowerCase();
  const label = raw ? raw[0]?.toUpperCase() + raw.slice(1) : 'Updated';

  if (lower.includes('start') || lower.includes('resum') || lower.includes('restor')) {
    return { label, dotClass: 'bg-[var(--success)]', tone: 'success' };
  }
  if (lower.includes('regist') || lower.includes('creat')) {
    return { label, dotClass: 'bg-[var(--interactive-outline)]', tone: 'info' };
  }
  if (lower.includes('paus') || lower.includes('isolat') || lower.includes('quota')) {
    return { label, dotClass: 'bg-[var(--warning)]', tone: 'warning' };
  }
  return { label, dotClass: 'bg-[var(--foreground-muted)]', tone: 'neutral' };
}

function cleanSummary(summary: string): string {
  return summary.trim().replace(/\.+$/, '');
}

export function DeviceActivity({
  registry,
  id,
}: {
  registry: ReturnType<typeof useDeviceRegistry>;
  id?: string;
}) {
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const pageSize = id ? 6 : 8;
  const { identity } = useAuth();
  const { accountId, workspaceId, projectId, cloud, query, can, request } = registry;
  const devices = query.data?.devices ?? [];
  const showAudit = cloud && can('audit:read');
  const members = useMembersQuery(showAudit ? workspaceId : undefined);

  const audit = useQuery({
    queryKey: [
      'device-activity',
      accountId,
      workspaceId,
      projectId,
      id ?? 'all',
      devices.map((d) => d.identity.deviceId),
    ],
    enabled: showAudit,
    queryFn: async ({ signal }) =>
      (
        await Promise.all(
          devices
            .filter((d) => !id || d.identity.deviceId === id)
            .map(async (d) => {
              const deviceId = d.identity.deviceId;
              const { events } = response.parse(
                await request('/' + deviceId + '/activity?workspaceId=' + workspaceId, { signal }),
              );
              return events.map((e) => ({
                deviceId,
                eventId: e.id,
                actor: e.actor_id,
                eventType: e.action,
                occurredAt: e.created_at,
                summary: d.config.displayName,
              }));
            }),
        )
      ).flat(),
  });

  const persistedLocal = accountId
    ? readLocalRuntimeEvents(accountId, workspaceId, projectId).map((e) => ({
        ...e,
        source: 'local' as const,
      }))
    : [];
  const liveLocal = (query.data?.manager.listEvents(100) ?? []).map((e) => ({
    ...e,
    actor: accountId ?? null,
    source: 'local' as const,
  }));
  const registered = cloud
    ? []
    : (query.data?.rows ?? []).map((r) => ({
        eventId: r.id,
        deviceId: r.id,
        actor: r.created_by,
        eventType: 'device.registered',
        occurredAt: r.created_at,
        summary: r.name,
        source: 'local' as const,
      }));
  const auditEvents = (audit.data ?? []).map((e) => ({ ...e, source: 'audit' as const }));
  const deduped = new Map<
    string,
    {
      eventId: string;
      deviceId: string;
      actor: string | null;
      eventType: string;
      occurredAt: string;
      summary: string;
      source: 'local' | 'audit';
    }
  >();
  for (const event of [...persistedLocal, ...liveLocal, ...registered, ...auditEvents]) {
    deduped.set(event.eventId, event);
  }
  const items = [...deduped.values()]
    .filter((e) => (id ?? filter) === 'all' || e.deviceId === (id ?? filter))
    .sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));

  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const visibleItems = items.slice(startIndex, startIndex + pageSize);

  useEffect(() => {
    setPage(1);
  }, [filter, id]);

  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [page, totalPages]);

  const countLabel =
    items.length === 0
      ? 'No events'
      : totalPages > 1
        ? `Showing ${startIndex + 1}–${Math.min(startIndex + pageSize, items.length)} of ${items.length} events`
        : `${items.length} event${items.length === 1 ? '' : 's'}`;

  return (
    <Card className="grid min-w-0 gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-sm sm:p-5">
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 truncate text-xs font-medium text-[var(--foreground-muted)] tabular-nums">
            {countLabel}
          </span>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="compact"
                aria-label="Activity history details"
                className="size-6 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="info" size={13} />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-72 space-y-1.5 p-3 text-xs">
              <p className="font-semibold text-[var(--foreground)]">Activity sources</p>
              <p className="leading-relaxed text-[var(--foreground-muted)]">
                {cloud
                  ? 'Registrations and edits are persisted in PostgreSQL project audit. Runtime transitions (started, paused, isolated) are saved locally in this browser (last 100 events).'
                  : 'All local lab registrations and runtime transitions are saved in this browser (last 100 events).'}
              </p>
            </PopoverContent>
          </Popover>
        </div>
        {!id ? (
          <div className="w-36 shrink-0 sm:w-48">
            <Select
              aria-label="Filter activity by device"
              options={[
                { label: 'All devices', value: 'all' },
                ...devices.map((d) => ({
                  label: d.config.displayName,
                  value: d.identity.deviceId,
                })),
              ]}
              value={filter}
              onValueChange={setFilter}
            />
          </div>
        ) : null}
      </div>

      {audit.isError ? (
        <p className="text-xs text-[var(--warning-foreground)]">Project audit unavailable.</p>
      ) : audit.isLoading ? (
        <p className="text-xs text-[var(--foreground-muted)]">Loading activity…</p>
      ) : cloud && !showAudit ? (
        <p className="text-xs text-[var(--foreground-muted)]">Local session activity only.</p>
      ) : null}

      {!items.length && !audit.isLoading ? (
        <div className="flex flex-col items-center justify-center gap-1.5 py-6 text-center">
          <SystemStateIllustration kind="empty-operations" size="sm" />
          <p className="text-xs font-semibold text-[var(--foreground)]">No activity to display.</p>
          <p className="max-w-xs text-xs text-[var(--foreground-muted)]">
            Device registrations, lifecycle transitions, and transport changes appear here.
          </p>
        </div>
      ) : (
        <ol className="min-w-0" aria-label="Device activity timeline">
          {visibleItems.map((e, index) => {
            const device = devices.find((d) => d.identity.deviceId === e.deviceId);
            const actor = members.data?.find((m) => m.userId === e.actor);
            const name =
              actor?.displayName ??
              (e.actor === accountId ? (identity?.displayName ?? 'You') : 'Project member');
            const action = formatAction(e.eventType);
            const summary = cleanSummary(e.summary);
            const isLast = index === visibleItems.length - 1;
            const isFirst = index === 0;
            const stacked = Boolean(id);

            return (
              <li
                key={e.eventId}
                className="relative grid min-w-0 grid-cols-[1rem_minmax(0,1fr)] gap-x-2.5 sm:gap-x-3"
              >
                {/* Vertical connector + semantic dot aligned with avatar center */}
                <div className="relative flex justify-center" aria-hidden="true">
                  {!isFirst ? (
                    <span className="absolute top-0 h-[1.375rem] w-px bg-[var(--border)]" />
                  ) : null}
                  {!isLast ? (
                    <span className="absolute top-[1.375rem] bottom-0 w-px bg-[var(--border)]" />
                  ) : null}
                  <span
                    className={cn(
                      'relative z-10 mt-[1.125rem] size-2 shrink-0 rounded-full ring-4 ring-[var(--surface)]',
                      action.dotClass,
                    )}
                  />
                </div>

                {/* Event row */}
                <div
                  className={cn(
                    'flex min-w-0 items-start gap-2.5 py-2.5',
                    !isLast && 'border-b border-[var(--border)]/60',
                  )}
                >
                  <Avatar
                    name={name}
                    size="sm"
                    src={actor?.avatarUrl}
                    className="mt-0.5 shrink-0"
                  />

                  {device && !stacked ? (
                    <div className="hidden size-8 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/50 p-0.5 sm:flex">
                      <DeviceArtwork profile={device.config.profile} className="h-6 w-7" />
                    </div>
                  ) : null}

                  <div
                    className={cn(
                      'flex min-w-0 flex-1 gap-x-4 gap-y-1',
                      stacked
                        ? 'flex-col'
                        : 'flex-col sm:flex-row sm:items-center sm:justify-between',
                    )}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                          {name}
                        </span>
                        <Badge tone={action.tone} size="compact" className="whitespace-nowrap">
                          {action.label}
                        </Badge>
                        {cloud && e.source === 'local' ? (
                          <span className="text-[0.625rem] font-medium text-[var(--foreground-subtle)]">
                            Browser
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-[var(--foreground-muted)] [overflow-wrap:anywhere]">
                        {summary}
                      </p>
                    </div>

                    <div
                      className={cn(
                        'flex shrink-0 items-center gap-1.5 text-[0.6875rem] text-[var(--foreground-subtle)]',
                        stacked ? 'flex-wrap' : 'sm:flex-col sm:items-end sm:gap-0.5',
                      )}
                    >
                      <Timestamp
                        value={e.occurredAt}
                        mode="relative"
                        className="text-[0.6875rem] font-medium text-[var(--foreground-secondary)]"
                      />
                      {!stacked ? (
                        <span className="text-[var(--foreground-subtle)] sm:hidden" aria-hidden>
                          ·
                        </span>
                      ) : null}
                      <Timestamp
                        value={e.occurredAt}
                        mode="local"
                        className="text-[0.6875rem] text-[var(--foreground-subtle)]"
                      />
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {totalPages > 1 ? (
        <div className="border-t border-[var(--border)] pt-3">
          <Pagination page={safePage} totalPages={totalPages} onPageChange={setPage} />
        </div>
      ) : null}
    </Card>
  );
}
