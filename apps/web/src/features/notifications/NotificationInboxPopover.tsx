import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  Button,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
  Timestamp,
  Tooltip,
  useToast,
} from '@synclab/ui';
import { resolveNotificationRoute } from '@synclab/permissions';
import type { WebConfig } from '../../env';
import { useAuth } from '../auth/providers/AuthProvider';
import type { NotificationDto } from './notification-api';
import { NotificationEmptyState } from './NotificationEmptyState';
import { NotificationResourceAvatar } from './NotificationResourceAvatar';
import { PendingNotificationsDialog } from './PendingNotificationsDialog';
import {
  useNotificationCountsQuery,
  useNotificationMutations,
  useNotificationsListQuery,
} from './useNotifications';

export interface NotificationInboxPopoverProps {
  readonly config: WebConfig;
}

/**
 * Global header inbox button, unread count badge, compact latest notifications
 * popover, and explicit trigger for `PendingNotificationsDialog`.
 */
export function NotificationInboxPopover({ config }: NotificationInboxPopoverProps) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { accessMode } = useAuth();
  const isAuthenticated = accessMode === 'authenticated';

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [pendingDialogOpen, setPendingDialogOpen] = useState(false);

  const countsQuery = useNotificationCountsQuery(config);
  const unreadCount = isAuthenticated ? (countsQuery.data?.unread ?? 0) : 0;
  const badgeText = unreadCount > 99 ? '99+' : String(unreadCount);

  const listQuery = useNotificationsListQuery(
    config,
    {
      view: filter === 'unread' ? 'unread' : 'inbox',
      sort: 'newest',
      limit: 6,
    },
    isAuthenticated && open,
  );
  const { itemAction, markAllRead } = useNotificationMutations(config);

  const items = listQuery.data?.notifications ?? [];

  const handleOpenItem = (item: NotificationDto) => {
    const route = resolveNotificationRoute({
      eventType: item.eventType,
      workspaceSlug: item.workspaceSlug,
      projectSlug: item.projectSlug,
      resourceAvailable: item.resourceAvailable,
    });
    if (item.readAt === null) {
      void itemAction.mutateAsync({ id: item.id, action: 'read' }).catch(() => undefined);
    }
    setOpen(false);
    if (!route) {
      notify({
        title: 'Resource unavailable',
        description: 'This resource was deleted or is no longer accessible.',
        variant: 'info',
      });
      return;
    }
    void navigate(route);
  };

  const buttonLabel = isAuthenticated
    ? unreadCount > 0
      ? `Notifications (${unreadCount} unread)`
      : 'Notifications (no unread)'
    : 'Notifications';

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <Tooltip content="Notifications">
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={buttonLabel}
              className="relative h-9 w-9 min-h-0 shrink-0 rounded-[2.25rem] border border-[var(--border)] bg-[var(--sidebar)] p-0 text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <Icon name={unreadCount > 0 ? 'inboxUnread' : 'inbox'} size={15} />
              {isAuthenticated && countsQuery.isSuccess && unreadCount > 0 ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-1 -right-1 inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full border-2 border-[var(--background)] bg-[var(--interactive-outline)] px-1 text-[0.5625rem] font-bold leading-none text-white tabular-nums"
                >
                  {badgeText}
                </span>
              ) : null}
            </Button>
          </PopoverTrigger>
        </Tooltip>

        <PopoverContent
          align="end"
          sideOffset={8}
          className="flex w-[min(24.5rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-[var(--radius-xxl)] p-0"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <span className="text-sm font-semibold text-[var(--foreground)]">Notifications</span>
              {isAuthenticated && countsQuery.isSuccess && unreadCount > 0 ? (
                <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--selected-background)] px-1.5 text-[0.6875rem] font-semibold text-[var(--interactive-foreground)] tabular-nums">
                  {badgeText}
                </span>
              ) : null}
            </div>
            {isAuthenticated ? (
              <div className="flex items-center gap-1">
                <div
                  role="tablist"
                  aria-label="Filter recent notifications"
                  className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0.5 text-[0.6875rem]"
                >
                  {(['all', 'unread'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      role="tab"
                      aria-selected={filter === mode}
                      onClick={() => setFilter(mode)}
                      className={`rounded-full px-2 py-0.5 font-medium capitalize transition-colors cursor-pointer ${
                        filter === mode
                          ? 'bg-[var(--card)] text-[var(--foreground)] shadow-xs'
                          : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Body */}
          <div className="scrollbar-premium max-h-[22rem] min-h-[7rem] overflow-y-auto overscroll-contain">
            {!isAuthenticated ? (
              <NotificationEmptyState
                variant="guest"
                compact
                action={
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setOpen(false);
                      void navigate('/auth/sign-in');
                    }}
                  >
                    Sign in
                  </Button>
                }
              />
            ) : listQuery.isLoading ? (
              <div className="divide-y divide-[var(--border)] px-3.5">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="flex items-start gap-2.5 py-3">
                    <Skeleton className="size-7 shrink-0 rounded-[8px]" />
                    <div className="flex-1 space-y-1.5">
                      <Skeleton className="h-3 w-3/4 rounded-full" />
                      <Skeleton className="h-2.5 w-full rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            ) : listQuery.isError ? (
              <div className="flex flex-col items-center gap-2 px-4 py-7 text-center">
                <p className="text-xs text-[var(--foreground-muted)]">
                  Unable to load notifications.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="compact"
                  onClick={() => void listQuery.refetch()}
                >
                  Retry
                </Button>
              </div>
            ) : items.length === 0 ? (
              <NotificationEmptyState
                variant={filter === 'unread' ? 'unread' : 'popover'}
                compact
              />
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {items.map((item) => {
                  const isUnread = item.readAt === null;
                  return (
                    <div
                      key={item.id}
                      className={`group flex min-w-0 items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[var(--surface-hover)] ${
                        isUnread ? 'bg-[var(--selected-background)]/15' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleOpenItem(item)}
                        className="flex min-w-0 flex-1 items-start gap-2.5 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] rounded-[8px]"
                      >
                        <div className="relative mt-0.5 shrink-0">
                          <NotificationResourceAvatar notification={item} size="default" />
                          {isUnread ? (
                            <span
                              aria-hidden="true"
                              className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full bg-[var(--interactive-outline)] ring-2 ring-[var(--popover)]"
                            />
                          ) : null}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`truncate text-xs leading-snug ${
                              isUnread
                                ? 'font-semibold text-[var(--foreground)]'
                                : 'font-medium text-[var(--foreground-secondary)]'
                            }`}
                          >
                            {item.title}
                          </p>
                          <p className="mt-0.5 line-clamp-1 text-[0.6875rem] text-[var(--foreground-muted)]">
                            {item.message}
                          </p>
                          <Timestamp
                            value={item.createdAt}
                            mode="relative"
                            className="mt-0.5 block text-[0.625rem] text-[var(--foreground-subtle)] tabular-nums"
                          />
                        </div>
                      </button>
                      {isUnread ? (
                        <Tooltip content="Mark as read">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={`Mark "${item.title}" as read`}
                            disabled={itemAction.isPending}
                            onClick={() =>
                              void itemAction
                                .mutateAsync({ id: item.id, action: 'read' })
                                .catch(() =>
                                  notify({
                                    title: 'Unable to update notification',
                                    variant: 'error',
                                  }),
                                )
                            }
                            className="mt-0.5 size-7 min-h-0 shrink-0 p-0 text-[var(--foreground-muted)] opacity-70 hover:text-[var(--foreground)] hover:opacity-100"
                          >
                            <Icon name="check" size={13} />
                          </Button>
                        </Tooltip>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer */}
          {isAuthenticated ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--sidebar)] px-3 py-2">
              <div className="flex items-center gap-1.5">
                {unreadCount > 0 ? (
                  <>
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      onClick={() => {
                        setOpen(false);
                        setPendingDialogOpen(true);
                      }}
                      className="h-7 px-2 text-xs text-[var(--interactive-foreground)]"
                    >
                      Review pending ({badgeText})
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      disabled={markAllRead.isPending}
                      onClick={() =>
                        void markAllRead
                          .mutateAsync(undefined)
                          .then(() =>
                            notify({
                              title: 'All notifications marked as read',
                              variant: 'success',
                            }),
                          )
                          .catch(() =>
                            notify({
                              title: 'Unable to mark notifications as read',
                              variant: 'error',
                            }),
                          )
                      }
                      className="h-7 px-2 text-xs"
                    >
                      Mark all read
                    </Button>
                  </>
                ) : null}
              </div>
              <Button
                type="button"
                variant="outline"
                size="compact"
                onClick={() => {
                  setOpen(false);
                  void navigate('/notifications');
                }}
                className="ml-auto h-7 px-2.5 text-xs"
              >
                View all
              </Button>
            </div>
          ) : null}
        </PopoverContent>
      </Popover>

      {isAuthenticated ? (
        <PendingNotificationsDialog
          config={config}
          open={pendingDialogOpen}
          onOpenChange={setPendingDialogOpen}
        />
      ) : null}
    </>
  );
}
