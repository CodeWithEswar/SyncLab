import { Button, Icon, type SyncLabIconName } from '@synclab/ui';
import type { ReactNode } from 'react';

export type NotificationEmptyVariant =
  'inbox' | 'unread' | 'saved' | 'done' | 'search' | 'filtered' | 'guest' | 'popover';

const EMPTY_META: Readonly<
  Record<NotificationEmptyVariant, { icon: SyncLabIconName; title: string; description: string }>
> = {
  inbox: {
    icon: 'inboxCheck',
    title: "You're all caught up",
    description:
      'Workspace, project, membership, and security alerts will appear here as they happen.',
  },
  unread: {
    icon: 'inboxCheck',
    title: 'No unread notifications',
    description: 'Everything in your inbox has been reviewed.',
  },
  saved: {
    icon: 'bookmark',
    title: 'No saved notifications',
    description:
      'Bookmark important updates to keep them pinned here even after marking them done.',
  },
  done: {
    icon: 'archive',
    title: 'No completed notifications',
    description:
      'Notifications you mark as done are archived here without affecting audit history.',
  },
  search: {
    icon: 'search',
    title: 'No matching notifications',
    description: 'Try a different keyword or broaden your active search query.',
  },
  filtered: {
    icon: 'filter',
    title: 'No notifications match these filters',
    description: 'Clear or adjust your category, workspace, or view filters to see more updates.',
  },
  guest: {
    icon: 'inbox',
    title: 'Sign in for cloud notifications',
    description:
      'Guest sessions stay isolated locally. Sign in with Google to receive workspace and project notifications.',
  },
  popover: {
    icon: 'inboxCheck',
    title: "You're all caught up",
    description: 'New workspace and project notifications will appear here.',
  },
};

/**
 * Centered, dotted-grid empty state card matching SyncLab's premium workspace
 * empty panels while staying compact inside popovers and notification center.
 */
export function NotificationEmptyState({
  variant,
  compact = false,
  action,
  onClearFilters,
}: {
  readonly variant: NotificationEmptyVariant;
  readonly compact?: boolean;
  readonly action?: ReactNode;
  readonly onClearFilters?: (() => void) | undefined;
}) {
  const meta = EMPTY_META[variant];

  return (
    <div
      className={
        compact
          ? 'flex flex-col items-center justify-center px-4 py-8 text-center'
          : 'relative flex min-h-[260px] w-full flex-col items-center justify-center overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] px-6 py-12 text-center'
      }
    >
      {!compact ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(circle, color-mix(in srgb, var(--foreground) 14%, transparent) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
            maskImage:
              'radial-gradient(ellipse 65% 60% at 50% 50%, rgb(0 0 0 / 0.85) 0%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 65% 60% at 50% 50%, rgb(0 0 0 / 0.85) 0%, transparent 100%)',
          }}
        />
      ) : null}
      <div className="relative z-10 flex max-w-sm flex-col items-center gap-3">
        <span
          aria-hidden="true"
          className={
            compact
              ? 'grid size-10 place-items-center rounded-[12px] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)]'
              : 'grid size-12 place-items-center rounded-[14px] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)] shadow-sm'
          }
        >
          <Icon name={meta.icon} size={compact ? 18 : 20} />
        </span>
        <div className="space-y-1">
          <h3 className="text-sm font-semibold tracking-[-0.01em] text-[var(--foreground)]">
            {meta.title}
          </h3>
          <p className="text-xs leading-relaxed text-[var(--foreground-muted)] text-balance">
            {meta.description}
          </p>
        </div>
        {onClearFilters ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClearFilters}
            className="mt-1"
          >
            Clear filters
          </Button>
        ) : action ? (
          <div className="mt-1">{action}</div>
        ) : null}
      </div>
    </div>
  );
}
