import { useState } from 'react';
import {
  Avatar,
  Badge,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Icon,
  Skeleton,
  Tooltip,
  type SyncLabIconName,
} from '@synclab/ui';
import {
  getAuditEventDefinition,
  sanitizeAuditMetadata,
  type AuditEventCategory,
} from '@synclab/permissions';
import type { AuditEventDto, MemberDto } from './workspace-api';

export interface FormattedAuditAction {
  readonly verb: string;
  readonly icon: SyncLabIconName;
  readonly category: AuditEventCategory;
}

export function formatAuditAction(action: string): FormattedAuditAction {
  const def = getAuditEventDefinition(action);
  return {
    verb: def.verb,
    icon: def.icon,
    category: def.category,
  };
}

export interface ResolvedActor {
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly seed: string;
  readonly isSystem: boolean;
}

export function resolveEventActor(
  actorId: string | null,
  membersById: ReadonlyMap<string, MemberDto>,
): ResolvedActor {
  if (!actorId) {
    return {
      displayName: 'System',
      avatarUrl: null,
      seed: 'synclab-system',
      isSystem: true,
    };
  }
  const member = membersById.get(actorId);
  if (member) {
    return {
      displayName: member.displayName,
      avatarUrl: member.avatarUrl,
      seed: member.userId,
      isSystem: false,
    };
  }
  return {
    displayName: 'Unavailable user',
    avatarUrl: null,
    seed: actorId,
    isSystem: false,
  };
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Unknown time';
  const diffSec = Math.round((nowMs - ts) / 1000);
  if (diffSec < 45) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 86400 * 7) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatDateGroupLabel(iso: string, now = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Earlier';
  const todayKey = now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === todayKey) return 'Today';
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  });
}

export function groupEventsByDate(events: readonly AuditEventDto[]) {
  const groups: { label: string; items: AuditEventDto[] }[] = [];
  for (const event of events) {
    const label = formatDateGroupLabel(event.createdAt);
    const last = groups[groups.length - 1];
    if (last && last.label === label) {
      last.items.push(event);
    } else {
      groups.push({ label, items: [event] });
    }
  }
  return groups;
}

const METADATA_LABELS: Readonly<Record<string, string>> = {
  name: 'Name',
  slug: 'Slug',
  role: 'Role',
  fromRole: 'Previous role',
  toRole: 'New role',
  previous_owner_new_role: 'Previous owner role',
  status: 'Status',
};

function TimelineRow({
  event,
  actor,
  isLast,
  compact,
  expandable,
}: {
  readonly event: AuditEventDto;
  readonly actor: ResolvedActor;
  readonly isLast: boolean;
  readonly compact: boolean;
  readonly expandable: boolean;
}) {
  const [open, setOpen] = useState(false);
  const meta = formatAuditAction(event.action);
  const safeMeta = sanitizeAuditMetadata(event.metadata);
  const resourceName = typeof safeMeta['name'] === 'string' ? safeMeta['name'] : null;
  const fullTime = new Date(event.createdAt).toLocaleString();
  const relTime = formatRelativeTime(event.createdAt);
  const metaEntries = Object.entries(safeMeta);

  return (
    <li
      className="relative flex min-w-0 items-start gap-3"
      style={{ paddingBottom: isLast ? 0 : compact ? '0.875rem' : '1.125rem' }}
    >
      {!isLast ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-8 bottom-0 left-[0.9375rem] w-px bg-[var(--border)]"
        />
      ) : null}

      <div className="relative z-10 shrink-0 pt-0.5">
        {actor.isSystem ? (
          <span
            role="img"
            aria-label="System"
            className="grid size-8 place-items-center rounded-full border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)]"
          >
            <Icon name={meta.icon} size={14} />
          </span>
        ) : (
          <Avatar name={actor.displayName} size="default" src={actor.avatarUrl} seed={actor.seed} />
        )}
      </div>

      <Collapsible open={open} onOpenChange={setOpen} className="min-w-0 flex-1 pt-0.5">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 text-[0.8125rem] leading-snug text-[var(--foreground-secondary)]">
                <span className="font-semibold text-[var(--foreground)]">{actor.displayName}</span>{' '}
                <span>{meta.verb}</span>
                {resourceName ? (
                  <>
                    {' '}
                    <span className="font-medium text-[var(--foreground)]">{resourceName}</span>
                  </>
                ) : null}
                {event.outcome !== 'success' ? (
                  <Badge
                    tone={event.outcome === 'denied' ? 'warning' : 'danger'}
                    size="sm"
                    className="ml-2 align-middle capitalize"
                  >
                    {event.outcome}
                  </Badge>
                ) : null}
              </p>
              <Tooltip content={fullTime}>
                <time
                  dateTime={event.createdAt}
                  className="shrink-0 text-xs text-[var(--foreground-subtle)] tabular-nums"
                >
                  {relTime}
                </time>
              </Tooltip>
            </div>
            <div className="mt-1 flex min-w-0 flex-wrap items-center gap-2 text-[0.6875rem] text-[var(--foreground-subtle)]">
              <span className="capitalize">{meta.category}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono">{event.action}</span>
              {event.resourceId ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{event.resourceId.slice(0, 8)}</span>
                </>
              ) : null}
            </div>
          </div>

          {expandable ? (
            <Tooltip content={open ? 'Hide details' : 'Show details'}>
              <CollapsibleTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={open ? 'Hide event details' : 'Show event details'}
                  className="size-7 min-h-0 shrink-0 p-0 text-[var(--foreground-subtle)] hover:text-[var(--foreground)]"
                >
                  <Icon
                    name="chevronDown"
                    size={14}
                    className={
                      open
                        ? 'rotate-180 transition-transform duration-[var(--duration-fast)]'
                        : 'transition-transform duration-[var(--duration-fast)]'
                    }
                  />
                </Button>
              </CollapsibleTrigger>
            </Tooltip>
          ) : null}
        </div>

        {expandable ? (
          <CollapsibleContent className="mt-2.5 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--sidebar)] p-3 text-xs">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-[0.6875rem] text-[var(--foreground-subtle)]">Event ID</dt>
                <dd className="truncate font-mono text-[var(--foreground)]">{event.id}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[0.6875rem] text-[var(--foreground-subtle)]">Recorded at</dt>
                <dd className="truncate text-[var(--foreground)]">{fullTime}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[0.6875rem] text-[var(--foreground-subtle)]">Outcome</dt>
                <dd className="capitalize text-[var(--foreground)]">{event.outcome}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[0.6875rem] text-[var(--foreground-subtle)]">Request source</dt>
                <dd className="truncate font-mono text-[var(--foreground)]">{event.requestId}</dd>
              </div>
              {metaEntries.map(([key, value]) => (
                <div key={key} className="min-w-0">
                  <dt className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {METADATA_LABELS[key] ?? key}
                  </dt>
                  <dd className="truncate font-mono text-[var(--foreground)]">{String(value)}</dd>
                </div>
              ))}
            </dl>
          </CollapsibleContent>
        ) : null}
      </Collapsible>
    </li>
  );
}

export function WorkspaceActivityTimeline({
  events,
  members = [],
  grouped = false,
  compact = false,
  expandable = !compact,
}: {
  readonly events: readonly AuditEventDto[];
  readonly members?: readonly MemberDto[];
  readonly grouped?: boolean;
  readonly compact?: boolean;
  readonly expandable?: boolean;
}) {
  const membersById = new Map(members.map((m) => [m.userId, m]));

  if (!grouped) {
    return (
      <ol className="flex min-w-0 flex-col">
        {events.map((event, idx) => (
          <TimelineRow
            key={event.id}
            event={event}
            actor={resolveEventActor(event.actorId, membersById)}
            isLast={idx === events.length - 1}
            compact={compact}
            expandable={expandable}
          />
        ))}
      </ol>
    );
  }

  const groups = groupEventsByDate(events);
  return (
    <div className="flex min-w-0 flex-col gap-5">
      {groups.map((group) => (
        <section key={group.label} aria-label={group.label} className="min-w-0 space-y-3">
          <h3 className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-[var(--foreground-subtle)]">
            {group.label}
          </h3>
          <ol className="flex min-w-0 flex-col">
            {group.items.map((event, idx) => (
              <TimelineRow
                key={event.id}
                event={event}
                actor={resolveEventActor(event.actorId, membersById)}
                isLast={idx === group.items.length - 1}
                compact={compact}
                expandable={expandable}
              />
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

export function ActivityTimelineSkeleton({ rows = 4 }: { readonly rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading activity" className="flex flex-col gap-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-start gap-3">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5 pt-0.5">
            <Skeleton className="h-3.5 w-3/5 rounded-full" />
            <Skeleton className="h-3 w-2/5 rounded-full" />
          </div>
          <Skeleton className="h-3 w-12 shrink-0 rounded-full" />
        </div>
      ))}
    </div>
  );
}
