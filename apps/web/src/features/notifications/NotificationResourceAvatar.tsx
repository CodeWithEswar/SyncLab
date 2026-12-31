import { Avatar, Icon, ProjectAvatar, type SyncLabIconName } from '@synclab/ui';
import type { NotificationSeverity } from '@synclab/permissions';
import { SyncedWorkspaceAvatar } from '../workspaces/SyncedWorkspaceAvatar';
import type { NotificationDto } from './notification-api';

const SEVERITY_ICON: Readonly<
  Record<NotificationSeverity, { icon: SyncLabIconName; className: string }>
> = {
  info: { icon: 'info', className: 'text-[var(--foreground-muted)]' },
  success: { icon: 'success', className: 'text-[var(--success-foreground)]' },
  attention: { icon: 'shield', className: 'text-[var(--interactive-foreground)]' },
  warning: { icon: 'warning', className: 'text-[var(--warning-foreground)]' },
  critical: { icon: 'alert', className: 'text-[var(--danger-foreground)]' },
};

export function NotificationStatusIcon({
  severity,
  size = 14,
}: {
  readonly severity: NotificationSeverity;
  readonly size?: number;
}) {
  const meta = SEVERITY_ICON[severity];
  return <Icon name={meta.icon} size={size} className={meta.className} />;
}

/**
 * Renders the authoritative resource avatar for a notification (`NOTIF-007`):
 * - Project notifications → `ProjectAvatar` (with consistent project identity).
 * - Workspace / invitation / membership / permissions → `SyncedWorkspaceAvatar`.
 * - System fallback → subtle icon badge (never generic bell for every row).
 */
export function NotificationResourceAvatar({
  notification,
  size = 'default',
}: {
  readonly notification: NotificationDto;
  readonly size?: 'sm' | 'default' | 'lg';
}) {
  const isProject =
    Boolean(notification.projectName || notification.projectId) &&
    notification.eventType.startsWith('project.');

  if (isProject) {
    return (
      <ProjectAvatar
        name={notification.projectName ?? 'Project'}
        size={size === 'sm' ? 'xs' : size === 'lg' ? 'default' : 'sm'}
      />
    );
  }

  if (notification.workspaceId || notification.workspaceName) {
    return (
      <SyncedWorkspaceAvatar
        workspaceId={notification.workspaceId ?? notification.workspaceName ?? notification.id}
        name={notification.workspaceName ?? 'Workspace'}
        avatarConfig={notification.workspaceAvatarConfig}
        size={size === 'sm' ? 'xs' : size === 'lg' ? 'default' : 'sm'}
      />
    );
  }

  if (notification.actorId && notification.actorDisplayName) {
    return (
      <Avatar
        name={notification.actorDisplayName}
        src={notification.actorAvatarUrl}
        seed={notification.actorId}
        size={size === 'sm' ? 'xs' : size === 'lg' ? 'default' : 'sm'}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className="grid size-7 shrink-0 place-items-center rounded-[8px] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)]"
    >
      <NotificationStatusIcon severity={notification.severity} size={14} />
    </span>
  );
}
