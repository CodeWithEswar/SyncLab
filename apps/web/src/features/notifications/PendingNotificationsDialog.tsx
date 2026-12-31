import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  Icon,
  Skeleton,
  Timestamp,
  Tooltip,
  useToast,
} from '@synclab/ui';
import { resolveNotificationRoute } from '@synclab/permissions';
import type { WebConfig } from '../../env';
import type { NotificationDto } from './notification-api';
import { NotificationEmptyState } from './NotificationEmptyState';
import { NotificationResourceAvatar, NotificationStatusIcon } from './NotificationResourceAvatar';
import {
  useNotificationCountsQuery,
  useNotificationMutations,
  useNotificationsListQuery,
} from './useNotifications';

export interface PendingNotificationsDialogProps {
  readonly config: WebConfig;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

/**
 * User-initiated unread review dialog (`NOTIF-011`).
 * Never opens automatically and immediately closes if unread count reaches zero.
 */
export function PendingNotificationsDialog({
  config,
  open,
  onOpenChange,
}: PendingNotificationsDialogProps) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const hadUnreadRef = useRef(false);

  const countsQuery = useNotificationCountsQuery(config);
  const unreadCount = countsQuery.data?.unread ?? 0;

  const listQuery = useNotificationsListQuery(
    config,
    { view: 'unread', sort: 'newest', limit: 25 },
    open && unreadCount > 0,
  );
  const { itemAction, markAllRead } = useNotificationMutations(config);

  useEffect(() => {
    if (!open) {
      hadUnreadRef.current = false;
      return;
    }
    if (unreadCount > 0) {
      hadUnreadRef.current = true;
    } else if (countsQuery.isSuccess && unreadCount === 0) {
      onOpenChange(false);
      if (hadUnreadRef.current) {
        hadUnreadRef.current = false;
        notify({ title: "You're all caught up", variant: 'success' });
      }
    }
  }, [countsQuery.isSuccess, notify, onOpenChange, open, unreadCount]);

  const items = listQuery.data?.notifications ?? [];

  const handleOpenResource = (item: NotificationDto) => {
    const route = resolveNotificationRoute({
      eventType: item.eventType,
      workspaceSlug: item.workspaceSlug,
      projectSlug: item.projectSlug,
      resourceAvailable: item.resourceAvailable,
    });
    if (item.readAt === null) {
      void itemAction.mutateAsync({ id: item.id, action: 'read' }).catch(() => undefined);
    }
    if (!route) {
      notify({
        title: 'Resource unavailable',
        description: 'This resource was deleted or is no longer accessible.',
        variant: 'info',
      });
      return;
    }
    onOpenChange(false);
    void navigate(route);
  };

  return (
    <Dialog open={open && unreadCount > 0} onOpenChange={onOpenChange}>
      <DialogContent
        title={
          <span className="inline-flex items-center gap-2">
            <span>Unread notifications</span>
            <Badge tone="info" size="sm" className="tabular-nums">
              {unreadCount > 99 ? '99+' : unreadCount}
            </Badge>
          </span>
        }
        className="max-h-[85dvh] w-[min(36rem,calc(100%-1.5rem))] p-4 sm:p-5"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                void navigate('/notifications');
              }}
            >
              View notification center
            </Button>
            <Button
              type="button"
              size="sm"
              loading={markAllRead.isPending}
              leadingIcon={<Icon name="check" size={14} />}
              onClick={() =>
                void markAllRead.mutateAsync(undefined).catch(() => {
                  notify({ title: 'Unable to mark notifications as read', variant: 'error' });
                })
              }
            >
              Mark all as read
            </Button>
          </div>
        }
      >
        {listQuery.isLoading ? (
          <div className="divide-y divide-[var(--border)]">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-start gap-3 py-3">
                <Skeleton className="size-7 shrink-0 rounded-[8px]" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-3/4 rounded-full" />
                  <Skeleton className="h-3 w-full rounded-full" />
                </div>
              </div>
            ))}
          </div>
        ) : listQuery.isError ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <p className="text-sm text-[var(--foreground-muted)]">
              Unable to load unread notifications.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void listQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : items.length === 0 ? (
          <NotificationEmptyState variant="unread" compact />
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex min-w-0 items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <button
                  type="button"
                  onClick={() => handleOpenResource(item)}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] cursor-pointer rounded-[10px]"
                >
                  <div className="relative mt-0.5 shrink-0">
                    <NotificationResourceAvatar notification={item} size="default" />
                    <span
                      aria-hidden="true"
                      className="absolute -right-0.5 -bottom-0.5 size-2 rounded-full bg-[var(--interactive-outline)] ring-2 ring-[var(--popover)]"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <NotificationStatusIcon severity={item.severity} size={13} />
                      <p className="truncate text-[0.8125rem] font-semibold text-[var(--foreground)]">
                        {item.title}
                      </p>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--foreground-muted)]">
                      {item.message}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[0.6875rem] text-[var(--foreground-subtle)]">
                      {item.workspaceName ? (
                        <span className="truncate">{item.workspaceName}</span>
                      ) : null}
                      {item.workspaceName ? <span aria-hidden="true">·</span> : null}
                      <Timestamp value={item.createdAt} mode="relative" className="tabular-nums" />
                    </div>
                  </div>
                </button>
                <Tooltip content="Mark as read">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={itemAction.isPending}
                    aria-label={`Mark "${item.title}" as read`}
                    onClick={() =>
                      void itemAction
                        .mutateAsync({ id: item.id, action: 'read' })
                        .catch(() =>
                          notify({ title: 'Unable to update notification', variant: 'error' }),
                        )
                    }
                    className="size-8 min-h-0 shrink-0 p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                  >
                    <Icon name="check" size={14} />
                  </Button>
                </Tooltip>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
