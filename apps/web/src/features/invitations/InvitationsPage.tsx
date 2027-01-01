import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useOutletContext, useParams } from 'react-router';
import {
  AlertDialog,
  AlertDialogContent,
  Avatar,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FieldError,
  Icon,
  SearchInput,
  Select,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTrigger,
  Skeleton,
  Timestamp,
  Tooltip,
  useToast,
  type SelectOption,
} from '@synclab/ui';
import {
  roleHasPermission,
  type AssignableRole,
  type InvitationStatus,
} from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RequestFailure } from '../workspaces/RequestFailure';
import {
  WorkspaceDetailsLoading,
  WorkspaceDetailsShell,
  WorkspaceEmptyPanel,
} from '../workspaces/WorkspaceDetailsShell';
import { WorkspacePagination } from '../workspaces/WorkspacePagination';
import { useCloseFilterSheetOnDesktop } from '../workspaces/useCloseFilterSheetOnDesktop';
import {
  WorkspaceAuthRequiredView,
  useInvitationsQuery,
  useMembersQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import {
  ApiClientError,
  apiRequest,
  type InvitationDto,
  type MemberDto,
} from '../workspaces/workspace-api';
import { CreateWorkspaceInvitationDialog } from './CreateWorkspaceInvitationDialog';
import { WorkspaceInvitationShareDialog } from './WorkspaceInvitationShareDialog';
import { downloadBrandedQrPng } from './qr-code';

type RoleFilter = 'all' | AssignableRole;
type StatusFilter = 'all' | InvitationStatus;
type SortKey = 'created_desc' | 'expires_asc' | 'email_asc';

const ROLE_OPTIONS: readonly SelectOption[] = [
  { value: 'all', label: 'All roles' },
  { value: 'admin', label: 'Admin' },
  { value: 'editor', label: 'Editor' },
  { value: 'viewer', label: 'Viewer' },
];

const STATUS_OPTIONS: readonly SelectOption[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'declined', label: 'Declined' },
  { value: 'revoked', label: 'Revoked' },
  { value: 'expired', label: 'Expired' },
];

const SORT_OPTIONS: readonly SelectOption[] = [
  { value: 'created_desc', label: 'Newest first' },
  { value: 'expires_asc', label: 'Expiring soon' },
  { value: 'email_asc', label: 'Email A–Z' },
];

const ROLE_LABELS: Readonly<Record<AssignableRole, string>> = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

function deriveEffectiveStatus(invite: InvitationDto, nowMs = Date.now()): InvitationStatus {
  if (invite.status === 'pending' && Date.parse(invite.expiresAt) <= nowMs) {
    return 'expired';
  }
  return invite.status;
}

function statusBadgeTone(
  status: InvitationStatus,
): 'success' | 'info' | 'neutral' | 'warning' | 'danger' {
  if (status === 'accepted') return 'success';
  if (status === 'pending') return 'info';
  if (status === 'expired') return 'warning';
  if (status === 'declined') return 'danger';
  return 'neutral';
}

export default function InvitationsPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;

  const canRead = Boolean(
    workspace && workspace.type === 'team' && roleHasPermission(workspace.role, 'invitation:read'),
  );
  const invitationsQuery = useInvitationsQuery(workspace?.id, canRead);
  const membersQuery = useMembersQuery(workspace?.id);

  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Transient in-memory map of freshly generated/regenerated URLs (never persisted to localStorage).
  const [sessionUrls, setSessionUrls] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [shareState, setShareState] = useState<{
    readonly invitation: InvitationDto;
    readonly url: string;
  } | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<InvitationDto | null>(null);
  const [regenerateTarget, setRegenerateTarget] = useState<InvitationDto | null>(null);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('created_desc');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterTriggerRef = useCloseFilterSheetOnDesktop(filtersOpen, () => setFiltersOpen(false));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    setPage(1);
  }, [workspace?.id, search, roleFilter, statusFilter, sortBy, pageSize]);

  // Clear transient invite URLs whenever switching workspace.
  useEffect(() => {
    setSessionUrls(new Map());
    setShareState(null);
  }, [workspace?.id]);

  const membersById = useMemo(() => {
    const map = new Map<string, MemberDto>();
    for (const m of membersQuery.data ?? []) {
      map.set(m.userId, m);
    }
    return map;
  }, [membersQuery.data]);

  const filtered = useMemo(() => {
    const all = invitationsQuery.data ?? [];
    const nowMs = Date.now();
    const normalized = search.trim().toLowerCase();
    const matched = all.filter((invite) => {
      const effectiveStatus = deriveEffectiveStatus(invite, nowMs);
      if (roleFilter !== 'all' && invite.role !== roleFilter) return false;
      if (statusFilter !== 'all' && effectiveStatus !== statusFilter) return false;
      if (!normalized) return true;
      return invite.emailNormalized.toLowerCase().includes(normalized);
    });
    return [...matched].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'created_desc') cmp = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      else if (sortBy === 'expires_asc') cmp = Date.parse(a.expiresAt) - Date.parse(b.expiresAt);
      else cmp = a.emailNormalized.localeCompare(b.emailNormalized);
      return Number.isNaN(cmp) || cmp === 0 ? a.id.localeCompare(b.id) : cmp;
    });
  }, [invitationsQuery.data, roleFilter, search, sortBy, statusFilter]);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Invitations" />;
  }

  if (workspaceQuery.isLoading) {
    return <WorkspaceDetailsLoading />;
  }

  if (workspaceQuery.isError || !workspace) {
    return (
      <PageLayout variant="full" className="gap-4 px-3 py-4 sm:px-6">
        <RequestFailure
          error={workspaceQuery.error}
          retry={() => void workspaceQuery.refetch()}
          busy={workspaceQuery.isFetching}
        />
      </PageLayout>
    );
  }

  if (workspace.type !== 'team') {
    return (
      <WorkspaceDetailsShell workspace={workspace} active="invitations">
        <WorkspaceEmptyPanel
          icon="shield"
          title="Invitations unavailable for personal workspaces"
          description="Create a team workspace to invite additional members."
        />
      </WorkspaceDetailsShell>
    );
  }

  const canInvite =
    workspace.status === 'active' && roleHasPermission(workspace.role, 'member:invite');
  const totalCount = (invitationsQuery.data ?? []).length;
  const visibleTotal = filtered.length;
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);
  const activeFilterCount =
    (roleFilter !== 'all' ? 1 : 0) +
    (statusFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'created_desc' ? 1 : 0);
  const hasAnyFilter = search.trim().length > 0 || roleFilter !== 'all' || statusFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setRoleFilter('all');
    setStatusFilter('all');
    setSortBy('created_desc');
  };

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['invitations', identity?.userId, workspace.id] }),
      queryClient.invalidateQueries({ queryKey: ['audit-events', identity?.userId, workspace.id] }),
    ]);
  };

  const buildInviteUrl = (rawToken: string) =>
    `${config.VITE_APP_URL}/invitations/accept?token=${encodeURIComponent(rawToken)}`;

  const rememberSessionUrl = (inviteId: string, url: string) => {
    setSessionUrls((prev) => {
      const next = new Map(prev);
      next.set(inviteId, url);
      return next;
    });
  };

  const forgetSessionUrl = (inviteId: string) => {
    setSessionUrls((prev) => {
      if (!prev.has(inviteId)) return prev;
      const next = new Map(prev);
      next.delete(inviteId);
      return next;
    });
  };

  const handleCreate = async (input: {
    readonly email: string;
    readonly role: AssignableRole;
    readonly expiresInHours: number;
  }) => {
    if (!canInvite || busy) return;
    setBusy(true);
    setCreateError(null);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setCreateError('Sign in to create an invitation.');
        return;
      }
      const res = await apiRequest<{
        invitation: InvitationDto;
        inviteToken: string;
        emailDeliveryConfigured: boolean;
      }>(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}/invitations`, token, {
        method: 'POST',
        body: JSON.stringify({
          email: input.email,
          role: input.role,
          expiresInHours: input.expiresInHours,
        }),
      });
      const url = buildInviteUrl(res.inviteToken);
      rememberSessionUrl(res.invitation.id, url);
      setCreateOpen(false);
      setShareState({ invitation: res.invitation, url });
      await invalidate();
      notify({
        title: 'Invitation generated',
        description: 'Share the link or QR code manually.',
        variant: 'success',
      });
    } catch (err) {
      setCreateError(err instanceof ApiClientError ? err.message : 'Unable to create invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget || busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        const message = 'Sign in to revoke an invitation.';
        setError(message);
        notify({ title: 'Unable to revoke invitation', description: message, variant: 'error' });
        setRevokeTarget(null);
        return;
      }
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/invitations/${revokeTarget.id}/revoke`,
        token,
        { method: 'POST' },
      );
      forgetSessionUrl(revokeTarget.id);
      if (shareState?.invitation.id === revokeTarget.id) {
        setShareState(null);
      }
      await invalidate();
      notify({ title: 'Invitation revoked', variant: 'info' });
      setRevokeTarget(null);
    } catch (err) {
      const message = err instanceof ApiClientError ? err.message : 'Unable to revoke invitation.';
      setError(message);
      notify({ title: 'Unable to revoke invitation', description: message, variant: 'error' });
      setRevokeTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    if (!regenerateTarget || busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        const message = 'Sign in to regenerate an invitation.';
        setError(message);
        notify({
          title: 'Unable to regenerate invitation',
          description: message,
          variant: 'error',
        });
        setRegenerateTarget(null);
        return;
      }
      const res = await apiRequest<{
        invitation: InvitationDto;
        inviteToken: string;
      }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/invitations/${regenerateTarget.id}/reissue`,
        token,
        { method: 'POST' },
      );
      const url = buildInviteUrl(res.inviteToken);
      rememberSessionUrl(res.invitation.id, url);
      setRegenerateTarget(null);
      setShareState({ invitation: res.invitation, url });
      await invalidate();
      notify({
        title: 'Invitation regenerated',
        description: 'Previous link and QR code invalidated.',
        variant: 'info',
      });
    } catch (err) {
      const message =
        err instanceof ApiClientError ? err.message : 'Unable to regenerate invitation.';
      setError(message);
      notify({ title: 'Unable to regenerate invitation', description: message, variant: 'error' });
      setRegenerateTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const handleCopySessionUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      notify({ title: 'Invitation link copied', variant: 'success' });
    } catch {
      notify({
        title: 'Clipboard unavailable',
        description: 'Open Show QR / link to copy manually.',
        variant: 'info',
      });
    }
  };

  const headerActions = canInvite ? (
    <Button
      size="sm"
      onClick={() => {
        setCreateError(null);
        setCreateOpen(true);
      }}
      className="h-9 shrink-0 whitespace-nowrap max-sm:size-9 max-sm:p-0"
      aria-label="New invitation"
    >
      <Icon name="add" size={15} className="shrink-0" />
      <span className="hidden sm:inline">New invitation</span>
    </Button>
  ) : null;

  return (
    <WorkspaceDetailsShell workspace={workspace} active="invitations" actions={headerActions}>
      {!canRead ? (
        <WorkspaceEmptyPanel
          icon="shield"
          title="Restricted to owners and admins"
          description="Your current role cannot manage workspace invitations."
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          {error ? <FieldError>{error}</FieldError> : null}

          {/* Compact unified toolbar */}
          <div
            role="region"
            aria-label="Invitation filters"
            className="flex min-w-0 flex-wrap items-center gap-2"
          >
            <div className="min-w-[10rem] flex-1">
              <SearchInput
                aria-label="Search invitations"
                placeholder="Search by email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                className="h-9"
              />
            </div>
            <div className="hidden items-center gap-2 @3xl/wsd:flex">
              <Select
                aria-label="Filter by role"
                value={roleFilter}
                onValueChange={(v) => setRoleFilter(v as RoleFilter)}
                options={ROLE_OPTIONS}
                className="h-9 w-[8rem]"
              />
              <Select
                aria-label="Filter by status"
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as StatusFilter)}
                options={STATUS_OPTIONS}
                className="h-9 w-[8.75rem]"
              />
              <Select
                aria-label="Sort invitations"
                value={sortBy}
                onValueChange={(v) => setSortBy(v as SortKey)}
                options={SORT_OPTIONS}
                className="h-9 w-[9.5rem]"
              />
            </div>
            <div ref={filterTriggerRef} className="flex @3xl/wsd:hidden">
              <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
                <SheetTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    leadingIcon={<Icon name="filter" size={14} />}
                    className="h-9 shrink-0 gap-1.5"
                    aria-label="Filters and sort"
                  >
                    <span className="hidden min-[400px]:inline">Filters</span>
                    {activeFilterCount > 0 ? (
                      <Badge tone="neutral" size="sm" className="min-h-4 px-1.5">
                        {activeFilterCount}
                      </Badge>
                    ) : null}
                  </Button>
                </SheetTrigger>
                <SheetContent
                  side="bottom"
                  title="Filter & sort invitations"
                  footer={
                    <>
                      <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
                        Clear filters
                      </Button>
                      <SheetClose asChild>
                        <Button type="button" size="sm">
                          Done
                        </Button>
                      </SheetClose>
                    </>
                  }
                >
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                        Role
                      </span>
                      <Select
                        aria-label="Filter by role"
                        value={roleFilter}
                        onValueChange={(v) => setRoleFilter(v as RoleFilter)}
                        options={ROLE_OPTIONS}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                        Status
                      </span>
                      <Select
                        aria-label="Filter by status"
                        value={statusFilter}
                        onValueChange={(v) => setStatusFilter(v as StatusFilter)}
                        options={STATUS_OPTIONS}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                        Sort order
                      </span>
                      <Select
                        aria-label="Sort invitations"
                        value={sortBy}
                        onValueChange={(v) => setSortBy(v as SortKey)}
                        options={SORT_OPTIONS}
                      />
                    </div>
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </div>

          {!invitationsQuery.isLoading && !invitationsQuery.isError && totalCount > 0 ? (
            <div className="flex min-w-0 items-center justify-between gap-2">
              <p className="text-xs text-[var(--foreground-muted)] tabular-nums">
                {hasAnyFilter
                  ? `${visibleTotal} of ${totalCount} ${totalCount === 1 ? 'invitation' : 'invitations'}`
                  : `${totalCount} ${totalCount === 1 ? 'invitation' : 'invitations'}`}
              </p>
              {hasAnyFilter ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  onClick={clearFilters}
                  className="h-7 px-2.5 text-xs"
                >
                  Clear filters
                </Button>
              ) : null}
            </div>
          ) : null}

          {invitationsQuery.isLoading ? (
            <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex min-h-[64px] items-center gap-3 px-4 py-3">
                  <Skeleton className="h-4 flex-1 max-w-xs rounded-full" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-5 w-16 rounded-full" />
                </div>
              ))}
            </div>
          ) : invitationsQuery.isError ? (
            <RequestFailure
              error={invitationsQuery.error}
              retry={() => void invitationsQuery.refetch()}
              busy={invitationsQuery.isFetching}
            />
          ) : totalCount === 0 ? (
            <WorkspaceEmptyPanel
              icon="clock"
              title="No invitations yet"
              description="Share invitations manually using single-use links and branded QR codes."
              {...(canInvite
                ? {
                    action: (
                      <Button
                        type="button"
                        size="sm"
                        leadingIcon={<Icon name="add" size={14} />}
                        onClick={() => {
                          setCreateError(null);
                          setCreateOpen(true);
                        }}
                      >
                        New invitation
                      </Button>
                    ),
                  }
                : {})}
            />
          ) : visibleTotal === 0 ? (
            <WorkspaceEmptyPanel
              icon="search"
              title="No matching invitations"
              description="Adjust your search query or active filters."
              action={
                <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
              <div
                aria-hidden="true"
                className="hidden border-b border-[var(--border)] bg-[var(--sidebar)] px-4 py-2.5 text-[0.6875rem] font-medium uppercase tracking-[0.04em] text-[var(--foreground-subtle)] @2xl/wsd:grid @2xl/wsd:grid-cols-[minmax(0,1.8fr)_5.5rem_6rem_minmax(0,1fr)_9.5rem_2.5rem] @2xl/wsd:gap-3"
              >
                <span>Invitee</span>
                <span>Role</span>
                <span>Status</span>
                <span>Created by</span>
                <span>Expires</span>
                <span className="sr-only">Actions</span>
              </div>
              <div className="divide-y divide-[var(--border)]">
                {paged.map((invite) => {
                  const effectiveStatus = deriveEffectiveStatus(invite);
                  const isPending = effectiveStatus === 'pending';
                  const canManageInvite =
                    workspace.status === 'active' &&
                    invite.status !== 'accepted' &&
                    invite.status !== 'revoked' &&
                    invite.status !== 'declined' &&
                    (workspace.role === 'owner' || invite.role !== 'admin');
                  const activeSessionUrl = isPending ? (sessionUrls.get(invite.id) ?? null) : null;
                  const inviter = invite.invitedBy ? membersById.get(invite.invitedBy) : undefined;
                  const expiryLabel =
                    effectiveStatus === 'expired' || Date.parse(invite.expiresAt) <= Date.now()
                      ? 'Expired'
                      : 'Expires';

                  return (
                    <div
                      key={invite.id}
                      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2.5 p-3.5 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] sm:p-4 @2xl/wsd:min-h-[64px] @2xl/wsd:grid-cols-[minmax(0,1.8fr)_5.5rem_6rem_minmax(0,1fr)_9.5rem_2.5rem] @2xl/wsd:gap-3 @2xl/wsd:px-4 @2xl/wsd:py-3"
                    >
                      <div className="col-start-1 row-start-1 min-w-0">
                        <p className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
                          {invite.emailNormalized}
                        </p>
                      </div>

                      <div className="hidden @2xl/wsd:flex @2xl/wsd:items-center">
                        <Badge tone="neutral" size="sm">
                          {ROLE_LABELS[invite.role]}
                        </Badge>
                      </div>

                      <div className="hidden @2xl/wsd:flex @2xl/wsd:items-center">
                        <Badge
                          tone={statusBadgeTone(effectiveStatus)}
                          size="sm"
                          className="capitalize"
                        >
                          {effectiveStatus}
                        </Badge>
                      </div>

                      <div className="hidden min-w-0 items-center gap-2 @2xl/wsd:flex">
                        <Avatar
                          name={inviter?.displayName ?? 'Member'}
                          src={inviter?.avatarUrl ?? null}
                          seed={inviter?.userId ?? invite.invitedBy ?? invite.id}
                          size="xs"
                        />
                        <span className="truncate text-xs text-[var(--foreground-muted)]">
                          {inviter?.displayName ?? 'Workspace member'}
                        </span>
                      </div>

                      <div className="hidden text-xs text-[var(--foreground-subtle)] tabular-nums @2xl/wsd:flex @2xl/wsd:items-center">
                        <Timestamp value={invite.expiresAt} mode="local" />
                      </div>

                      <div className="col-start-2 row-start-1 flex shrink-0 items-center justify-end @2xl/wsd:col-start-6">
                        {canManageInvite ? (
                          <DropdownMenu modal={false}>
                            <Tooltip content="Invitation actions">
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  disabled={busy}
                                  aria-label={`Actions for ${invite.emailNormalized}`}
                                  className="size-8 min-h-0 p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                                >
                                  <Icon name="more" size={16} />
                                </Button>
                              </DropdownMenuTrigger>
                            </Tooltip>
                            <DropdownMenuContent align="end" className="min-w-[12.5rem]">
                              {activeSessionUrl ? (
                                <>
                                  <DropdownMenuItem
                                    onSelect={() =>
                                      setShareState({ invitation: invite, url: activeSessionUrl })
                                    }
                                  >
                                    <Icon name="expand" size={14} />
                                    Show link & QR code
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onSelect={() => void handleCopySessionUrl(activeSessionUrl)}
                                  >
                                    <Icon name="copy" size={14} />
                                    Copy invitation link
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onSelect={() =>
                                      void downloadBrandedQrPng(
                                        activeSessionUrl,
                                        'synclab-workspace-invitation.png',
                                        1024,
                                      )
                                    }
                                  >
                                    <Icon name="download" size={14} />
                                    Download QR PNG
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator />
                                </>
                              ) : null}
                              <DropdownMenuItem onSelect={() => setRegenerateTarget(invite)}>
                                <Icon name="refresh" size={14} />
                                Regenerate invitation
                              </DropdownMenuItem>
                              {isPending ? (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    destructive
                                    onSelect={() => setRevokeTarget(invite)}
                                  >
                                    <Icon name="close" size={14} />
                                    Revoke invitation
                                  </DropdownMenuItem>
                                </>
                              ) : null}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </div>

                      <div className="col-span-2 flex flex-col gap-2 @2xl/wsd:hidden">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge tone="neutral" size="sm">
                            {ROLE_LABELS[invite.role]}
                          </Badge>
                          <Badge
                            tone={statusBadgeTone(effectiveStatus)}
                            size="sm"
                            className="capitalize"
                          >
                            {effectiveStatus}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 border-t border-[var(--border)]/60 pt-2 text-[0.6875rem] text-[var(--foreground-subtle)]">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <Avatar
                              name={inviter?.displayName ?? 'Member'}
                              src={inviter?.avatarUrl ?? null}
                              seed={inviter?.userId ?? invite.invitedBy ?? invite.id}
                              size="xs"
                            />
                            <span className="truncate text-[var(--foreground-muted)]">
                              {inviter?.displayName ?? 'Workspace member'}
                            </span>
                          </div>
                          <span className="inline-flex shrink-0 items-center gap-1 tabular-nums">
                            <span>{expiryLabel}</span>
                            <Timestamp value={invite.expiresAt} mode="local" />
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <WorkspacePagination
            page={page}
            pageSize={pageSize}
            totalItems={visibleTotal}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}

      <CreateWorkspaceInvitationDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        workspace={workspace}
        actorRole={workspace.role}
        busy={busy}
        error={createError}
        onSubmit={handleCreate}
      />

      <WorkspaceInvitationShareDialog
        open={shareState !== null}
        onOpenChange={(open) => {
          if (!open) setShareState(null);
        }}
        workspace={workspace}
        invitation={shareState?.invitation ?? null}
        shareUrl={shareState?.url ?? null}
      />

      <AlertDialog
        open={regenerateTarget !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setRegenerateTarget(null);
        }}
      >
        {regenerateTarget ? (
          <AlertDialogContent
            title="Regenerate invitation?"
            description={`Any previously shared link or downloaded QR code for ${regenerateTarget.emailNormalized} will stop working immediately.`}
            confirmLabel="Regenerate"
            loadingText="Regenerating…"
            loading={busy}
            preventCloseOnConfirm
            onConfirm={() => void handleRegenerate()}
          />
        ) : null}
      </AlertDialog>

      <AlertDialog
        open={revokeTarget !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setRevokeTarget(null);
        }}
      >
        {revokeTarget ? (
          <AlertDialogContent
            title="Revoke invitation?"
            description={`The invitation link and QR code for ${revokeTarget.emailNormalized} will stop working immediately.`}
            confirmLabel="Revoke"
            loadingText="Revoking…"
            destructive
            loading={busy}
            preventCloseOnConfirm
            onConfirm={() => void handleRevoke()}
          />
        ) : null}
      </AlertDialog>
    </WorkspaceDetailsShell>
  );
}
