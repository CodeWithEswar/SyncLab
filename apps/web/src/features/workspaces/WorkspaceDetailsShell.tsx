import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useOutletContext } from 'react-router';
import {
  Alert,
  AlertDialog,
  AlertDialogContent,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  Skeleton,
  Tooltip,
  cn,
  useCopyToClipboard,
  useToast,
  type SyncLabIconName,
} from '@synclab/ui';
import { ROLE_DESCRIPTIONS, roleHasPermission, type WorkspaceRole } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { useWorkspaceRealtimeScope } from '../../lib/realtime/useRealtimeSync';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { SyncedWorkspaceAvatar } from './SyncedWorkspaceAvatar';
import type { WorkspaceSubnavTab } from './useWorkspaceQueries';
import { ApiClientError, apiRequest, type WorkspaceSummaryDto } from './workspace-api';

const ROLE_LABELS: Readonly<Record<WorkspaceRole, string>> = {
  owner: 'Owner',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

export interface WorkspaceDetailsShellProps {
  readonly workspace: WorkspaceSummaryDto;
  readonly active: WorkspaceSubnavTab;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

/**
 * Unified shell inherited by all six workspace detail sections
 * (Overview, Projects, Members, Invitations, Activity, Settings).
 * Guarantees identical content width, header alignment, underline navigation,
 * and spacing across every tab and viewport width.
 */
export function WorkspaceDetailsShell({
  workspace,
  active,
  actions,
  children,
}: WorkspaceDetailsShellProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { copy } = useCopyToClipboard();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, getAccessToken } = useAuth();
  useWorkspaceRealtimeScope(config, workspace.id);
  const activeLinkRef = useRef<HTMLAnchorElement | null>(null);

  const [pendingAction, setPendingAction] = useState<'leave' | 'delete' | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const base = `/w/${encodeURIComponent(workspace.slug)}`;
  const canLeave =
    workspace.type === 'team' &&
    workspace.role !== 'owner' &&
    workspace.status === 'active' &&
    roleHasPermission(workspace.role, 'member:leave');
  const canDelete = roleHasPermission(workspace.role, 'workspace:delete');

  const navItems: readonly {
    id: WorkspaceSubnavTab;
    label: string;
    path: string;
    show: boolean;
  }[] = [
    { id: 'overview', label: 'Overview', path: base, show: true },
    { id: 'projects', label: 'Projects', path: `${base}/projects`, show: true },
    { id: 'members', label: 'Members', path: `${base}/members`, show: true },
    {
      id: 'invitations',
      label: 'Invitations',
      path: `${base}/invitations`,
      show: workspace.type === 'team' && roleHasPermission(workspace.role, 'invitation:read'),
    },
    {
      id: 'activity',
      label: 'Activity',
      path: `${base}/activity`,
      show: roleHasPermission(workspace.role, 'audit:read'),
    },
    { id: 'settings', label: 'Settings', path: `${base}/settings`, show: true },
  ];

  useEffect(() => {
    const el = activeLinkRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [active]);

  const handleCopySlug = () => {
    void copy(workspace.slug).then((ok) => {
      if (ok) {
        notify({ title: 'Slug copied', description: `/${workspace.slug}`, variant: 'success' });
      }
    });
  };

  const handleConfirmAction = async () => {
    if (!pendingAction || actionBusy) return;
    setActionBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      if (pendingAction === 'leave') {
        await apiRequest(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}/leave`, token, {
          method: 'POST',
        });
        notify({ title: 'Left workspace', description: workspace.name, variant: 'info' });
      } else {
        await apiRequest(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}`, token, {
          method: 'DELETE',
        });
        notify({ title: 'Workspace deleted', description: workspace.name, variant: 'info' });
      }
      await queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] });
      setPendingAction(null);
      void navigate('/workspaces', { replace: true });
    } catch (err) {
      notify({
        title:
          pendingAction === 'leave' ? 'Unable to leave workspace' : 'Unable to delete workspace',
        description: err instanceof ApiClientError ? err.message : 'Please try again.',
        variant: 'error',
      });
      setPendingAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <PageLayout variant="full" className="@container/wsd gap-4 px-3 py-4 sm:px-6">
      <div className="flex min-w-0 flex-col gap-3">
        {/* Compact single-row workspace identity header */}
        <header className="flex min-w-0 flex-nowrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <SyncedWorkspaceAvatar
              workspaceId={workspace.id}
              name={workspace.name}
              avatarConfig={workspace.avatarConfig}
              size="lg"
              className="size-9 rounded-[10px] sm:size-11 sm:rounded-[12px]"
            />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-nowrap items-center gap-2">
                <Tooltip content={workspace.name}>
                  <h1 className="min-w-0 truncate font-sans text-[1.25rem] leading-tight font-bold tracking-[-0.025em] text-[var(--foreground)] sm:text-[1.5rem]">
                    {workspace.name}
                  </h1>
                </Tooltip>
                <Badge
                  tone="neutral"
                  title={ROLE_DESCRIPTIONS[workspace.role]}
                  className="hidden shrink-0 whitespace-nowrap sm:inline-flex"
                >
                  {ROLE_LABELS[workspace.role]}
                </Badge>
                <Badge
                  tone="neutral"
                  className="hidden shrink-0 whitespace-nowrap border-[var(--border)] bg-transparent md:inline-flex"
                >
                  {workspace.type === 'team' ? 'Team' : 'Personal'}
                </Badge>
                {workspace.status !== 'active' ? (
                  <Badge
                    tone="warning"
                    className="hidden shrink-0 whitespace-nowrap capitalize sm:inline-flex"
                  >
                    {workspace.status.replace('_', ' ')}
                  </Badge>
                ) : null}
              </div>
              <div className="flex min-w-0 flex-nowrap items-center gap-2 pt-0.5">
                <span className="truncate font-mono text-xs text-[var(--foreground-subtle)]">
                  /{workspace.slug}
                </span>
                <span className="text-[var(--border-strong)] sm:hidden" aria-hidden="true">
                  ·
                </span>
                <span className="shrink-0 text-xs text-[var(--foreground-muted)] sm:hidden">
                  {ROLE_LABELS[workspace.role]}
                </span>
                <span className="shrink-0 text-xs text-[var(--foreground-muted)] sm:hidden">
                  {workspace.type === 'team' ? 'Team' : 'Personal'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {actions}
            <DropdownMenu modal={false}>
              <Tooltip content="Workspace options">
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="Workspace options"
                    className="size-9 min-h-0 shrink-0 p-0"
                  >
                    <Icon name="more" size={16} />
                  </Button>
                </DropdownMenuTrigger>
              </Tooltip>
              <DropdownMenuContent align="end" className="min-w-[11.5rem]">
                <DropdownMenuItem onSelect={handleCopySlug}>
                  <Icon name="copy" size={14} />
                  Copy workspace slug
                </DropdownMenuItem>
                {active !== 'settings' ? (
                  <DropdownMenuItem onSelect={() => void navigate(`${base}/settings`)}>
                    <Icon name="settings" size={14} />
                    Workspace settings
                  </DropdownMenuItem>
                ) : null}
                {canLeave || canDelete ? (
                  <>
                    <DropdownMenuSeparator />
                    {canLeave ? (
                      <DropdownMenuItem destructive onSelect={() => setPendingAction('leave')}>
                        <Icon name="signOut" size={14} />
                        Leave workspace
                      </DropdownMenuItem>
                    ) : null}
                    {canDelete ? (
                      <DropdownMenuItem destructive onSelect={() => setPendingAction('delete')}>
                        <Icon name="delete" size={14} />
                        Delete workspace
                      </DropdownMenuItem>
                    ) : null}
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Single-row underline route navigation with mobile scroll */}
        <nav
          aria-label="Workspace navigation"
          className="scrollbar-none -mx-3 flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain border-b border-[var(--border)] px-3 sm:mx-0 sm:gap-2 sm:px-0"
        >
          {navItems
            .filter((item) => item.show)
            .map((item) => {
              const isActive = item.id === active;
              return (
                <Link
                  key={item.id}
                  ref={isActive ? activeLinkRef : undefined}
                  to={item.path}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex h-10 shrink-0 items-center px-2.5 text-[0.8125rem] font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:rounded-[var(--radius-sm)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                    isActive
                      ? 'text-[var(--foreground)] after:absolute after:inset-x-1 after:bottom-0 after:h-[2px] after:rounded-full after:bg-[var(--foreground)]'
                      : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
        </nav>
      </div>

      {workspace.status !== 'active' ? (
        <Alert
          tone="warning"
          title="Workspace is read-only"
          description="This workspace is archived. Restore it in Settings before creating or modifying projects and memberships."
        />
      ) : null}

      <div className="flex min-w-0 flex-col gap-5">{children}</div>

      <AlertDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setPendingAction(null);
        }}
      >
        {pendingAction ? (
          <AlertDialogContent
            title={
              pendingAction === 'leave'
                ? `Leave "${workspace.name}"?`
                : `Delete "${workspace.name}"?`
            }
            description={
              pendingAction === 'leave'
                ? 'You will immediately lose access to this workspace and its projects.'
                : 'All projects, memberships, invitations, and settings in this workspace will be permanently deleted. This cannot be undone.'
            }
            confirmLabel={pendingAction === 'leave' ? 'Leave workspace' : 'Delete workspace'}
            loadingText={pendingAction === 'leave' ? 'Leaving…' : 'Deleting…'}
            destructive
            loading={actionBusy}
            preventCloseOnConfirm
            onConfirm={() => void handleConfirmAction()}
          />
        ) : null}
      </AlertDialog>
    </PageLayout>
  );
}

export function WorkspaceDetailsLoading() {
  return (
    <PageLayout variant="full" className="gap-4 px-3 py-4 sm:px-6" aria-busy="true">
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Skeleton className="size-10 shrink-0 rounded-[11px] sm:size-11" />
            <div className="space-y-1.5">
              <Skeleton className="h-5 w-40 rounded-full" />
              <Skeleton className="h-3.5 w-24 rounded-full" />
            </div>
          </div>
          <Skeleton className="size-9 rounded-full" />
        </div>
        <div className="flex gap-4 border-b border-[var(--border)] pb-2.5">
          {[56, 56, 64, 72, 52, 56].map((w, i) => (
            <Skeleton key={i} className="h-4 rounded-full" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-24 rounded-[var(--radius-lg)]" />
        ))}
      </div>
    </PageLayout>
  );
}

export function WorkspaceMetricCard({
  label,
  value,
  hint,
  icon,
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: string | undefined;
  readonly icon: SyncLabIconName;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--card)] p-4">
      <div className="flex items-center justify-between gap-2 text-[var(--foreground-muted)]">
        <span className="truncate text-xs font-medium">{label}</span>
        <Icon name={icon} size={15} className="shrink-0 opacity-75" />
      </div>
      <div className="truncate text-xl font-bold tracking-[-0.025em] text-[var(--foreground)] tabular-nums">
        {value}
      </div>
      {hint ? (
        <span className="truncate text-xs text-[var(--foreground-subtle)]">{hint}</span>
      ) : null}
    </div>
  );
}

export function WorkspaceSectionHeader({
  title,
  count,
  actions,
}: {
  readonly title: string;
  readonly count?: string | undefined;
  readonly actions?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-baseline gap-2">
        <h2 className="truncate text-sm font-semibold tracking-[-0.015em] text-[var(--foreground)]">
          {title}
        </h2>
        {count ? (
          <span className="shrink-0 text-xs text-[var(--foreground-subtle)] tabular-nums">
            {count}
          </span>
        ) : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function WorkspaceEmptyPanel({
  icon,
  title,
  description,
  action,
}: {
  readonly icon: SyncLabIconName;
  readonly title: string;
  readonly description: string;
  readonly action?: ReactNode;
}) {
  return (
    <div className="flex min-h-[11rem] flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] px-6 py-8 text-center">
      <span className="grid size-10 place-items-center rounded-[var(--radius-icon-button)] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)]">
        <Icon name={icon} size={18} />
      </span>
      <div className="max-w-sm space-y-1">
        <p className="text-sm font-semibold text-[var(--foreground)]">{title}</p>
        <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">{description}</p>
      </div>
      {action ? <div className="pt-0.5">{action}</div> : null}
    </div>
  );
}
