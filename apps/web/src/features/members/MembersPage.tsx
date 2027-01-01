import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams } from 'react-router';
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
  SegmentedControl,
  Select,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTrigger,
  Skeleton,
  Timestamp,
  Tooltip,
  useToast,
  type SegmentedOption,
  type SelectOption,
} from '@synclab/ui';
import {
  ROLE_DESCRIPTIONS,
  canManageMember,
  getAssignableRoles,
  roleHasPermission,
  type AssignableRole,
  type WorkspaceRole,
} from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { MemberPermissionsSheet } from './MemberPermissionsSheet';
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
  useMembersQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ApiClientError, apiRequest, type MemberDto } from '../workspaces/workspace-api';

type ViewMode = 'list' | 'grid';
type RoleFilter = 'all' | WorkspaceRole;
type SortKey = 'role' | 'name_asc' | 'joined_desc';

const VIEW_STORAGE_KEY = 'synclab-members-view';

const ROLE_ORDER: Readonly<Record<WorkspaceRole, number>> = {
  owner: 0,
  admin: 1,
  editor: 2,
  viewer: 3,
};

const ROLE_LABELS: Readonly<Record<WorkspaceRole, string>> = {
  owner: 'Owner',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

const ROLE_OPTIONS: readonly SelectOption[] = [
  { value: 'all', label: 'All roles' },
  { value: 'owner', label: 'Owner' },
  { value: 'admin', label: 'Admin' },
  { value: 'editor', label: 'Editor' },
  { value: 'viewer', label: 'Viewer' },
];

const SORT_OPTIONS: readonly SelectOption[] = [
  { value: 'role', label: 'Role' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'joined_desc', label: 'Recently joined' },
];

const VIEW_OPTIONS: readonly SegmentedOption<ViewMode>[] = [
  { value: 'list', label: 'List view', icon: 'list' },
  { value: 'grid', label: 'Grid view', icon: 'apps' },
];

function readViewMode(): ViewMode {
  if (typeof window === 'undefined') return 'list';
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'grid' ? 'grid' : 'list';
  } catch {
    return 'list';
  }
}

export default function MembersPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const membersQuery = useMembersQuery(workspace?.id);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('role');
  const [viewMode, setViewMode] = useState<ViewMode>(readViewMode);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterTriggerRef = useCloseFilterSheetOnDesktop(filtersOpen, () => setFiltersOpen(false));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [inspectMember, setInspectMember] = useState<MemberDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { readonly kind: 'transfer'; readonly member: MemberDto }
    | { readonly kind: 'remove'; readonly member: MemberDto }
    | { readonly kind: 'leave' }
    | null
  >(null);

  useEffect(() => {
    setPage(1);
  }, [workspace?.id, search, roleFilter, sortBy, pageSize]);

  const filtered = useMemo(() => {
    const all = membersQuery.data ?? [];
    const normalized = search.trim().toLowerCase();
    const matched = all.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (!normalized) return true;
      return (
        m.displayName.toLowerCase().includes(normalized) ||
        m.role.toLowerCase().includes(normalized)
      );
    });
    return [...matched].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'role') cmp = ROLE_ORDER[a.role] - ROLE_ORDER[b.role];
      else if (sortBy === 'joined_desc') cmp = Date.parse(b.joinedAt) - Date.parse(a.joinedAt);
      if (cmp === 0)
        cmp = a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });
      return cmp === 0 ? a.userId.localeCompare(b.userId) : cmp;
    });
  }, [membersQuery.data, roleFilter, search, sortBy]);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Members" />;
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

  const totalCount = (membersQuery.data ?? []).length;
  const visibleTotal = filtered.length;
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);
  const assignableRoles = getAssignableRoles(workspace.role);
  const isTeamActive = workspace.type === 'team' && workspace.status === 'active';
  const canLeave = isTeamActive && roleHasPermission(workspace.role, 'member:leave');
  const canInvite = isTeamActive && roleHasPermission(workspace.role, 'member:invite');
  const activeFilterCount = (roleFilter !== 'all' ? 1 : 0) + (sortBy !== 'role' ? 1 : 0);
  const hasAnyFilter = search.trim().length > 0 || roleFilter !== 'all';

  const handleViewChange = (next: ViewMode) => {
    setViewMode(next);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors.
    }
  };

  const clearFilters = () => {
    setSearch('');
    setRoleFilter('all');
    setSortBy('role');
  };

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['members', identity?.userId, workspace.id] }),
      queryClient.invalidateQueries({
        queryKey: ['member-permissions', identity?.userId, workspace.id],
      }),
      queryClient.invalidateQueries({ queryKey: ['workspace', identity?.userId, workspace.slug] }),
      queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] }),
      queryClient.invalidateQueries({ queryKey: ['audit-events', identity?.userId, workspace.id] }),
    ]);
  };

  const handleRoleChange = async (memberId: string, nextRole: AssignableRole) => {
    if (busyUserId) return;
    setBusyUserId(memberId);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/members/${memberId}`,
        token,
        { method: 'PATCH', body: JSON.stringify({ role: nextRole }) },
      );
      await invalidate();
      notify({ title: 'Member role updated', variant: 'success' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update member role.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction || busyUserId) return;
    const token = await getAccessToken();
    if (!token) return;
    setError(null);

    if (confirmAction.kind === 'remove') {
      const id = confirmAction.member.userId;
      setBusyUserId(id);
      try {
        await apiRequest(
          config.VITE_API_BASE_URL,
          `/v1/workspaces/${workspace.id}/members/${id}`,
          token,
          { method: 'DELETE' },
        );
        await invalidate();
        notify({ title: 'Member removed', variant: 'info' });
        setConfirmAction(null);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to remove member.');
      } finally {
        setBusyUserId(null);
      }
      return;
    }

    if (confirmAction.kind === 'transfer') {
      const id = confirmAction.member.userId;
      setBusyUserId(id);
      try {
        await apiRequest(
          config.VITE_API_BASE_URL,
          `/v1/workspaces/${workspace.id}/ownership-transfer`,
          token,
          { method: 'POST', body: JSON.stringify({ targetUserId: id }) },
        );
        await invalidate();
        notify({
          title: 'Ownership transferred',
          description: 'Your role is now Admin.',
          variant: 'info',
        });
        setConfirmAction(null);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.message : 'Unable to transfer ownership.');
      } finally {
        setBusyUserId(null);
      }
      return;
    }

    setBusyUserId(identity?.userId ?? 'self');
    try {
      await apiRequest(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}/leave`, token, {
        method: 'POST',
      });
      await queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] });
      setConfirmAction(null);
      notify({ title: 'Left workspace', variant: 'info' });
      void navigate('/workspaces', { replace: true });
    } catch (err) {
      setConfirmAction(null);
      setError(err instanceof ApiClientError ? err.message : 'Unable to leave workspace.');
      setBusyUserId(null);
    }
  };

  const renderMemberMenu = (
    member: MemberDto,
    isSelf: boolean,
    manageable: boolean,
    canTransferTo: boolean,
  ) => {
    return (
      <DropdownMenu modal={false}>
        <Tooltip content="Member actions">
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busyUserId === member.userId}
              aria-label={`Actions for ${member.displayName}`}
              className="size-8 min-h-0 shrink-0 p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              <Icon name="more" size={16} />
            </Button>
          </DropdownMenuTrigger>
        </Tooltip>
        <DropdownMenuContent align="end" className="min-w-[12rem]">
          <DropdownMenuItem onSelect={() => setInspectMember(member)}>
            <Icon name="shield" size={14} />
            View permissions
          </DropdownMenuItem>
          {canTransferTo || manageable || (isSelf && canLeave) ? <DropdownMenuSeparator /> : null}
          {canTransferTo ? (
            <DropdownMenuItem onSelect={() => setConfirmAction({ kind: 'transfer', member })}>
              <Icon name="shield" size={14} />
              Transfer ownership
            </DropdownMenuItem>
          ) : null}
          {manageable ? (
            <DropdownMenuItem
              destructive
              onSelect={() => setConfirmAction({ kind: 'remove', member })}
            >
              <Icon name="delete" size={14} />
              Remove member
            </DropdownMenuItem>
          ) : null}
          {isSelf && canLeave ? (
            <DropdownMenuItem destructive onSelect={() => setConfirmAction({ kind: 'leave' })}>
              <Icon name="signOut" size={14} />
              Leave workspace
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const headerActions = canInvite ? (
    <Button
      size="sm"
      onClick={() => void navigate(`/w/${encodeURIComponent(workspace.slug)}/invitations`)}
      className="h-9 shrink-0 whitespace-nowrap max-sm:size-9 max-sm:p-0"
      aria-label="Invite member"
    >
      <Icon name="add" size={15} className="shrink-0" />
      <span className="hidden sm:inline">Invite member</span>
    </Button>
  ) : null;

  return (
    <WorkspaceDetailsShell workspace={workspace} active="members" actions={headerActions}>
      {error ? <FieldError>{error}</FieldError> : null}

      {/* Unified toolbar */}
      <div
        role="region"
        aria-label="Member filters"
        className="flex min-w-0 flex-wrap items-center gap-2"
      >
        <div className="min-w-[10rem] flex-1">
          <SearchInput
            aria-label="Search members"
            placeholder="Search members..."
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
            className="h-9 w-[8.5rem]"
          />
          <Select
            aria-label="Sort members"
            value={sortBy}
            onValueChange={(v) => setSortBy(v as SortKey)}
            options={SORT_OPTIONS}
            className="h-9 w-[10.5rem]"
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
              title="Filter & sort members"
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
                    Sort order
                  </span>
                  <Select
                    aria-label="Sort members"
                    value={sortBy}
                    onValueChange={(v) => setSortBy(v as SortKey)}
                    options={SORT_OPTIONS}
                  />
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>

        <SegmentedControl
          aria-label="Member view"
          value={viewMode}
          onValueChange={handleViewChange}
          options={VIEW_OPTIONS}
          className="h-9 shrink-0"
        />
      </div>

      {!membersQuery.isLoading && !membersQuery.isError && totalCount > 0 ? (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <p className="text-xs text-[var(--foreground-muted)] tabular-nums">
            {hasAnyFilter
              ? `${visibleTotal} of ${totalCount} ${totalCount === 1 ? 'member' : 'members'}`
              : `${totalCount} ${totalCount === 1 ? 'member' : 'members'}`}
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

      {membersQuery.isLoading ? (
        <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex min-h-[68px] items-center gap-3 px-4 py-3">
              <Skeleton className="size-8 rounded-full" />
              <div className="flex-1 space-y-1.5">
                <Skeleton className="h-4 w-32 rounded-full" />
                <Skeleton className="h-3 w-20 rounded-full" />
              </div>
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
          ))}
        </div>
      ) : membersQuery.isError ? (
        <RequestFailure
          error={membersQuery.error}
          retry={() => void membersQuery.refetch()}
          busy={membersQuery.isFetching}
        />
      ) : totalCount === 0 ? (
        <WorkspaceEmptyPanel
          icon="user"
          title="No active members"
          description="No active memberships were returned for this workspace."
        />
      ) : visibleTotal === 0 ? (
        <WorkspaceEmptyPanel
          icon="search"
          title="No matching members"
          description="Adjust your search query or active filters."
          action={
            <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : viewMode === 'list' ? (
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
          <div
            aria-hidden="true"
            className="hidden border-b border-[var(--border)] bg-[var(--sidebar)] px-4 py-2.5 text-[0.6875rem] font-medium uppercase tracking-[0.04em] text-[var(--foreground-subtle)] @2xl/wsd:grid @2xl/wsd:grid-cols-[minmax(0,2fr)_8.5rem_5.5rem_8.5rem_2.5rem] @2xl/wsd:gap-4"
          >
            <span>Member</span>
            <span>Role</span>
            <span>Status</span>
            <span>Joined</span>
            <span className="sr-only">Actions</span>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {paged.map((member) => {
              const isSelf = member.userId === identity?.userId;
              const manageable =
                isTeamActive && canManageMember(workspace.role, member.role, isSelf);
              const canTransferTo =
                isTeamActive && workspace.role === 'owner' && !isSelf && member.role !== 'owner';
              const isBusy = busyUserId === member.userId;

              return (
                <div
                  key={member.userId}
                  className="flex min-h-[68px] min-w-0 items-center justify-between gap-3 px-4 py-3 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] @2xl/wsd:grid @2xl/wsd:grid-cols-[minmax(0,2fr)_8.5rem_5.5rem_8.5rem_2.5rem] @2xl/wsd:gap-4"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar
                      name={member.displayName}
                      size="default"
                      src={member.avatarUrl}
                      seed={member.userId}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-[var(--foreground)]">
                          {member.displayName}
                        </span>
                        {isSelf ? (
                          <Badge tone="neutral" size="sm" className="shrink-0">
                            You
                          </Badge>
                        ) : null}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 @2xl/wsd:hidden">
                        <Badge tone="neutral" size="sm" title={ROLE_DESCRIPTIONS[member.role]}>
                          {ROLE_LABELS[member.role]}
                        </Badge>
                        <Timestamp
                          value={member.joinedAt}
                          mode="date"
                          className="text-[0.6875rem] text-[var(--foreground-subtle)]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="hidden @2xl/wsd:flex @2xl/wsd:items-center">
                    {manageable && assignableRoles.length > 0 ? (
                      <Select
                        aria-label={`Role for ${member.displayName}`}
                        value={member.role}
                        disabled={isBusy}
                        onValueChange={(next) =>
                          void handleRoleChange(member.userId, next as AssignableRole)
                        }
                        options={assignableRoles.map((r) => ({
                          value: r,
                          label: ROLE_LABELS[r],
                        }))}
                        className="h-8 w-32 text-xs"
                      />
                    ) : (
                      <Badge tone="neutral" size="sm" title={ROLE_DESCRIPTIONS[member.role]}>
                        {ROLE_LABELS[member.role]}
                      </Badge>
                    )}
                  </div>

                  <div className="hidden @2xl/wsd:flex @2xl/wsd:items-center">
                    <Badge
                      tone={member.status === 'active' ? 'success' : 'neutral'}
                      size="sm"
                      className="capitalize"
                    >
                      {member.status}
                    </Badge>
                  </div>

                  <div className="hidden text-xs text-[var(--foreground-subtle)] tabular-nums @2xl/wsd:flex @2xl/wsd:items-center">
                    <Timestamp value={member.joinedAt} mode="date" />
                  </div>

                  <div className="flex shrink-0 items-center justify-end">
                    {renderMemberMenu(member, isSelf, manageable, canTransferTo)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3">
          {paged.map((member) => {
            const isSelf = member.userId === identity?.userId;
            const manageable = isTeamActive && canManageMember(workspace.role, member.role, isSelf);
            const canTransferTo =
              isTeamActive && workspace.role === 'owner' && !isSelf && member.role !== 'owner';
            return (
              <article
                key={member.userId}
                className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)]"
              >
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <Avatar
                      name={member.displayName}
                      size="lg"
                      src={member.avatarUrl}
                      seed={member.userId}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <h3 className="truncate text-sm font-semibold text-[var(--foreground)]">
                          {member.displayName}
                        </h3>
                        {isSelf ? (
                          <Badge tone="neutral" size="sm" className="shrink-0">
                            You
                          </Badge>
                        ) : null}
                      </div>
                      <Timestamp
                        value={member.joinedAt}
                        mode="date"
                        className="text-[0.6875rem] text-[var(--foreground-subtle)]"
                      />
                    </div>
                  </div>
                  {renderMemberMenu(member, isSelf, manageable, canTransferTo)}
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-2.5">
                  <Badge tone="neutral" size="sm" title={ROLE_DESCRIPTIONS[member.role]}>
                    {ROLE_LABELS[member.role]}
                  </Badge>
                  <Badge
                    tone={member.status === 'active' ? 'success' : 'neutral'}
                    size="sm"
                    className="capitalize"
                  >
                    {member.status}
                  </Badge>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <WorkspacePagination
        page={page}
        pageSize={pageSize}
        totalItems={visibleTotal}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      <AlertDialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open && !busyUserId) setConfirmAction(null);
        }}
      >
        {confirmAction?.kind === 'transfer' ? (
          <AlertDialogContent
            title={`Transfer ownership to ${confirmAction.member.displayName}?`}
            description="Ownership transfer is atomic. They will become the sole Owner and your role will change to Admin."
            confirmLabel="Transfer ownership"
            loadingText="Transferring…"
            loading={busyUserId !== null}
            preventCloseOnConfirm
            onConfirm={() => void handleConfirmAction()}
          />
        ) : confirmAction?.kind === 'remove' ? (
          <AlertDialogContent
            title={`Remove ${confirmAction.member.displayName}?`}
            description="Their workspace access will be revoked immediately."
            confirmLabel="Remove member"
            loadingText="Removing…"
            destructive
            loading={busyUserId !== null}
            preventCloseOnConfirm
            onConfirm={() => void handleConfirmAction()}
          />
        ) : confirmAction?.kind === 'leave' ? (
          <AlertDialogContent
            title={`Leave "${workspace.name}"?`}
            description="You will immediately lose access to this workspace and its projects."
            confirmLabel="Leave workspace"
            loadingText="Leaving…"
            destructive
            loading={busyUserId !== null}
            preventCloseOnConfirm
            onConfirm={() => void handleConfirmAction()}
          />
        ) : null}
      </AlertDialog>
      <MemberPermissionsSheet
        workspaceId={workspace.id}
        member={inspectMember}
        onOpenChange={(open) => {
          if (!open) setInspectMember(null);
        }}
      />
    </WorkspaceDetailsShell>
  );
}
