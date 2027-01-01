import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useOutletContext } from 'react-router';
import {
  AlertDialog,
  AlertDialogContent,
  AvatarGroup,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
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
  useCopyToClipboard,
  useToast,
  type SegmentedOption,
  type SelectOption,
} from '@synclab/ui';
import {
  ROLE_DESCRIPTIONS,
  roleHasPermission,
  type WorkspaceRole,
  type WorkspaceType,
} from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageLayout, PageTitle } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RequestFailure } from './RequestFailure';
import { SyncedWorkspaceAvatar } from './SyncedWorkspaceAvatar';
import { useCloseFilterSheetOnDesktop } from './useCloseFilterSheetOnDesktop';
import { WorkspaceAuthRequiredCard } from './useWorkspaceQueries';
import { ApiClientError, apiRequest, type WorkspaceSummaryDto } from './workspace-api';

type ViewMode = 'grid' | 'list';
type TypeFilter = 'all' | WorkspaceType;
type RoleFilter = 'all' | WorkspaceRole;
type SortKey = 'updated_desc' | 'created_desc' | 'name_asc' | 'name_desc';

const VIEW_STORAGE_KEY = 'synclab-workspaces-view';

const TYPE_OPTIONS: readonly SelectOption[] = [
  { value: 'all', label: 'All types' },
  { value: 'team', label: 'Team' },
  { value: 'personal', label: 'Personal' },
];

const ROLE_OPTIONS: readonly SelectOption[] = [
  { value: 'all', label: 'All roles' },
  { value: 'owner', label: 'Owner' },
  { value: 'admin', label: 'Admin' },
  { value: 'editor', label: 'Editor' },
  { value: 'viewer', label: 'Viewer' },
];

const SORT_OPTIONS: readonly SelectOption[] = [
  { value: 'updated_desc', label: 'Recently updated' },
  { value: 'created_desc', label: 'Recently created' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
];

const VIEW_OPTIONS: readonly SegmentedOption<ViewMode>[] = [
  { value: 'grid', label: 'Grid view', icon: 'apps' },
  { value: 'list', label: 'List view', icon: 'list' },
];

const ROLE_LABELS: Readonly<Record<WorkspaceRole, string>> = {
  owner: 'Owner',
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

const TYPE_LABELS: Readonly<Record<WorkspaceType, string>> = {
  team: 'Team',
  personal: 'Personal',
};

function readInitialViewMode(): ViewMode {
  if (typeof window === 'undefined') return 'grid';
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function persistViewMode(mode: ViewMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(VIEW_STORAGE_KEY, mode);
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

function sortWorkspaces(items: readonly WorkspaceSummaryDto[], sortBy: SortKey) {
  return [...items].sort((a, b) => {
    let cmp = 0;
    if (sortBy === 'updated_desc') {
      cmp = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
    } else if (sortBy === 'created_desc') {
      cmp = Date.parse(b.createdAt) - Date.parse(a.createdAt);
    } else if (sortBy === 'name_asc') {
      cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    } else if (sortBy === 'name_desc') {
      cmp = b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
    }
    if (Number.isNaN(cmp) || cmp === 0) {
      return a.id.localeCompare(b.id);
    }
    return cmp;
  });
}

function NeutralRoleBadge({ role }: { readonly role: WorkspaceRole }) {
  return (
    <Badge tone="neutral" title={ROLE_DESCRIPTIONS[role]} className="shrink-0">
      {ROLE_LABELS[role]}
    </Badge>
  );
}

function WorkspaceActionsMenu({
  workspace,
  onCopySlug,
  onRequestLeave,
  onRequestDelete,
}: {
  readonly workspace: WorkspaceSummaryDto;
  readonly onCopySlug: (slug: string) => void;
  readonly onRequestLeave: (ws: WorkspaceSummaryDto) => void;
  readonly onRequestDelete: (ws: WorkspaceSummaryDto) => void;
}) {
  const navigate = useNavigate();
  const base = `/w/${encodeURIComponent(workspace.slug)}`;
  const canReadSettings = roleHasPermission(workspace.role, 'workspace:read');
  const canManageMembers =
    workspace.type === 'team' && roleHasPermission(workspace.role, 'member:read');
  const canLeave =
    workspace.type === 'team' &&
    workspace.role !== 'owner' &&
    roleHasPermission(workspace.role, 'member:leave');
  const canDelete = roleHasPermission(workspace.role, 'workspace:delete');

  return (
    <DropdownMenu modal={false}>
      <Tooltip content="Workspace actions">
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Actions for ${workspace.name}`}
            className="relative z-10 size-8 min-h-0 shrink-0 p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
          >
            <Icon name="more" size={16} />
          </Button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent align="end" className="min-w-[11.5rem]">
        <DropdownMenuItem onSelect={() => void navigate(base)}>
          <Icon name="externalLink" size={14} />
          Open workspace
        </DropdownMenuItem>
        {canReadSettings ? (
          <DropdownMenuItem onSelect={() => void navigate(`${base}/settings`)}>
            <Icon name="settings" size={14} />
            Workspace settings
          </DropdownMenuItem>
        ) : null}
        {canManageMembers ? (
          <DropdownMenuItem onSelect={() => void navigate(`${base}/members`)}>
            <Icon name="user" size={14} />
            Manage members
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={() => onCopySlug(workspace.slug)}>
          <Icon name="copy" size={14} />
          Copy workspace slug
        </DropdownMenuItem>
        {canLeave || canDelete ? (
          <>
            <DropdownMenuSeparator />
            {canLeave ? (
              <DropdownMenuItem destructive onSelect={() => onRequestLeave(workspace)}>
                <Icon name="signOut" size={14} />
                Leave workspace
              </DropdownMenuItem>
            ) : null}
            {canDelete ? (
              <DropdownMenuItem destructive onSelect={() => onRequestDelete(workspace)}>
                <Icon name="delete" size={14} />
                Delete workspace
              </DropdownMenuItem>
            ) : null}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function WorkspaceGridCard({
  workspace,
  onCopySlug,
  onRequestLeave,
  onRequestDelete,
}: {
  readonly workspace: WorkspaceSummaryDto;
  readonly onCopySlug: (slug: string) => void;
  readonly onRequestLeave: (ws: WorkspaceSummaryDto) => void;
  readonly onRequestDelete: (ws: WorkspaceSummaryDto) => void;
}) {
  const description = workspace.description?.trim() ?? '';
  const href = `/w/${encodeURIComponent(workspace.slug)}`;

  return (
    <article className="group relative flex min-h-[168px] min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-5 transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] focus-within:border-[var(--interactive-outline)]">
      <div className="flex min-w-0 items-start justify-between gap-2.5">
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <SyncedWorkspaceAvatar
            workspaceId={workspace.id}
            name={workspace.name}
            avatarConfig={workspace.avatarConfig}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[0.9375rem] font-semibold leading-snug tracking-[-0.015em] text-[var(--foreground)]">
              <Link
                to={href}
                className="outline-none after:absolute after:inset-0 after:rounded-[var(--radius-card)] focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[var(--focus-ring)]"
              >
                {workspace.name}
              </Link>
            </h2>
            <p className="truncate font-mono text-[0.75rem] text-[var(--foreground-subtle)]">
              /{workspace.slug}
            </p>
          </div>
        </div>
        <WorkspaceActionsMenu
          workspace={workspace}
          onCopySlug={onCopySlug}
          onRequestLeave={onRequestLeave}
          onRequestDelete={onRequestDelete}
        />
      </div>

      {description ? (
        <p className="line-clamp-2 text-[0.8125rem] leading-relaxed text-[var(--foreground-muted)]">
          {description}
        </p>
      ) : null}

      {workspace.memberPreviews && workspace.memberPreviews.length > 0 ? (
        <div className="relative z-10 mt-auto flex items-center justify-between gap-2 pt-1">
          <AvatarGroup
            members={workspace.memberPreviews.map((m) => ({
              id: m.userId,
              name: m.displayName,
              src: m.avatarUrl,
            }))}
            totalCount={workspace.memberCount}
            max={4}
            size="xs"
          />
          <span className="shrink-0 text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums">
            {workspace.memberCount} {workspace.memberCount === 1 ? 'member' : 'members'}
          </span>
        </div>
      ) : null}

      <div
        className={`flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-3 ${
          workspace.memberPreviews && workspace.memberPreviews.length > 0 ? '' : 'mt-auto'
        }`}
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral" className="shrink-0 border-[var(--border)] bg-transparent">
            {TYPE_LABELS[workspace.type]}
          </Badge>
          <NeutralRoleBadge role={workspace.role} />
          {workspace.status !== 'active' ? (
            <Badge tone="warning" className="shrink-0 capitalize">
              {workspace.status.replace('_', ' ')}
            </Badge>
          ) : null}
        </div>
        <Timestamp
          value={workspace.updatedAt}
          mode="relative"
          className="shrink-0 text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums"
        />
      </div>
    </article>
  );
}

function WorkspaceListRow({
  workspace,
  onCopySlug,
  onRequestLeave,
  onRequestDelete,
}: {
  readonly workspace: WorkspaceSummaryDto;
  readonly onCopySlug: (slug: string) => void;
  readonly onRequestLeave: (ws: WorkspaceSummaryDto) => void;
  readonly onRequestDelete: (ws: WorkspaceSummaryDto) => void;
}) {
  const href = `/w/${encodeURIComponent(workspace.slug)}`;

  return (
    <div className="group relative flex min-h-[72px] min-w-0 items-center justify-between gap-3 px-5 py-3.5 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] focus-within:bg-[var(--surface-hover)] @2xl/ws:grid @2xl/ws:grid-cols-[minmax(0,1.8fr)_6rem_6rem_8.5rem_2.25rem] @2xl/ws:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <SyncedWorkspaceAvatar
          workspaceId={workspace.id}
          name={workspace.name}
          avatarConfig={workspace.avatarConfig}
          size="default"
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            <h2 className="truncate text-sm font-semibold tracking-[-0.01em] text-[var(--foreground)]">
              <Link
                to={href}
                className="outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-[var(--focus-ring)]"
              >
                {workspace.name}
              </Link>
            </h2>
            {workspace.status !== 'active' ? (
              <Badge tone="warning" className="shrink-0 capitalize">
                {workspace.status.replace('_', ' ')}
              </Badge>
            ) : null}
          </div>
          <p className="truncate font-mono text-[0.75rem] text-[var(--foreground-subtle)]">
            /{workspace.slug}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 @2xl/ws:hidden">
            <Badge tone="neutral" className="bg-transparent border-[var(--border)]">
              {TYPE_LABELS[workspace.type]}
            </Badge>
            <NeutralRoleBadge role={workspace.role} />
          </div>
        </div>
      </div>

      <div className="hidden @2xl/ws:flex @2xl/ws:items-center">
        <Badge tone="neutral" className="bg-transparent border-[var(--border)]">
          {TYPE_LABELS[workspace.type]}
        </Badge>
      </div>

      <div className="hidden @2xl/ws:flex @2xl/ws:items-center">
        <NeutralRoleBadge role={workspace.role} />
      </div>

      <div className="hidden text-xs text-[var(--foreground-subtle)] tabular-nums @2xl/ws:flex @2xl/ws:items-center">
        <Timestamp value={workspace.updatedAt} mode="relative" />
      </div>

      <div className="flex shrink-0 items-center justify-end">
        <WorkspaceActionsMenu
          workspace={workspace}
          onCopySlug={onCopySlug}
          onRequestLeave={onRequestLeave}
          onRequestDelete={onRequestDelete}
        />
      </div>
    </div>
  );
}

function WorkspacesSkeleton({ viewMode }: { readonly viewMode: ViewMode }) {
  if (viewMode === 'list') {
    return (
      <div
        aria-label="Loading workspaces"
        aria-busy="true"
        className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]"
      >
        {[0, 1, 2, 3].map((item) => (
          <div key={item} className="flex min-h-[72px] items-center gap-3 px-5 py-3.5">
            <Skeleton className="size-8 shrink-0 rounded-[9px]" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-4 w-40 rounded-full" />
              <Skeleton className="h-3 w-24 rounded-full" />
            </div>
            <Skeleton className="hidden h-5 w-16 rounded-full @2xl/ws:block" />
            <Skeleton className="hidden h-5 w-16 rounded-full @2xl/ws:block" />
            <Skeleton className="size-8 rounded-full" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      aria-label="Loading workspaces"
      aria-busy="true"
      className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-3.5"
    >
      {[0, 1, 2].map((item) => (
        <div
          key={item}
          className="flex min-h-[168px] flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-5"
        >
          <div className="flex items-center gap-3.5">
            <Skeleton className="size-10 shrink-0 rounded-[11px]" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-4 w-32 rounded-full" />
              <Skeleton className="h-3 w-20 rounded-full" />
            </div>
            <Skeleton className="size-8 rounded-full" />
          </div>
          <div className="mt-auto flex items-center justify-between border-t border-[var(--border)]/70 pt-3">
            <div className="flex items-center gap-1.5">
              <Skeleton className="h-5 w-14 rounded-full" />
              <Skeleton className="h-5 w-14 rounded-full" />
            </div>
            <Skeleton className="h-3 w-16 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function WorkspacesPage() {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { copy } = useCopyToClipboard();
  const { config, openCreateWorkspaceDialog } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('updated_desc');
  const [viewMode, setViewMode] = useState<ViewMode>(readInitialViewMode);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterTriggerRef = useCloseFilterSheetOnDesktop(filtersOpen, () => setFiltersOpen(false));

  const [pendingAction, setPendingAction] = useState<{
    readonly kind: 'leave' | 'delete';
    readonly workspace: WorkspaceSummaryDto;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const query = useQuery({
    queryKey: ['workspaces', identity?.userId ?? 'anon'],
    enabled: accessMode === 'authenticated' && Boolean(identity?.userId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ workspaces: WorkspaceSummaryDto[] }>(
        config.VITE_API_BASE_URL,
        '/v1/workspaces',
        token,
        { signal },
      );
      return res.workspaces;
    },
  });

  const handleViewModeChange = (next: ViewMode) => {
    setViewMode(next);
    persistViewMode(next);
  };

  const clearFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setRoleFilter('all');
    setSortBy('updated_desc');
  };

  const activeFilterCount =
    (typeFilter !== 'all' ? 1 : 0) +
    (roleFilter !== 'all' ? 1 : 0) +
    (sortBy !== 'updated_desc' ? 1 : 0);
  const hasAnyFilter = search.trim().length > 0 || typeFilter !== 'all' || roleFilter !== 'all';

  const filtered = useMemo(() => {
    const all = query.data ?? [];
    const normalized = search.trim().toLowerCase();
    const matched = all.filter((ws) => {
      if (typeFilter !== 'all' && ws.type !== typeFilter) return false;
      if (roleFilter !== 'all' && ws.role !== roleFilter) return false;
      if (!normalized) return true;
      return (
        ws.name.toLowerCase().includes(normalized) ||
        ws.slug.toLowerCase().includes(normalized) ||
        (ws.description?.toLowerCase().includes(normalized) ?? false)
      );
    });
    return sortWorkspaces(matched, sortBy);
  }, [query.data, roleFilter, search, sortBy, typeFilter]);

  const handleCopySlug = (slug: string) => {
    void copy(slug).then((ok) => {
      if (ok) {
        notify({ title: 'Slug copied', description: `/${slug}`, variant: 'success' });
      }
    });
  };

  const handleConfirmAction = async () => {
    if (!pendingAction || actionBusy) return;
    setActionBusy(true);
    const { kind, workspace } = pendingAction;
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      if (kind === 'leave') {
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
    } catch (err) {
      notify({
        title: kind === 'leave' ? 'Unable to leave workspace' : 'Unable to delete workspace',
        description: err instanceof ApiClientError ? err.message : 'Please try again.',
        variant: 'error',
      });
      setPendingAction(null);
    } finally {
      setActionBusy(false);
    }
  };

  if (accessMode !== 'authenticated') {
    return (
      <PageLayout variant="wide" className="gap-3 px-4 py-4 sm:px-6">
        <div className="flex flex-nowrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
          <PageTitle className="text-[1.5rem] sm:text-[1.75rem]">Workspaces</PageTitle>
        </div>
        <WorkspaceAuthRequiredCard returnTo="/workspaces" />
      </PageLayout>
    );
  }

  const totalCount = (query.data ?? []).length;
  const visibleCount = filtered.length;
  const resultLabel = hasAnyFilter
    ? `${visibleCount} of ${totalCount} ${totalCount === 1 ? 'workspace' : 'workspaces'}`
    : `${totalCount} ${totalCount === 1 ? 'workspace' : 'workspaces'}`;

  return (
    <PageLayout variant="full" className="@container/ws gap-3 px-4 py-4 sm:px-6">
      {/* Compact Header */}
      <header className="flex min-w-0 flex-nowrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
        <PageTitle className="min-w-0 truncate text-[1.5rem] sm:text-[1.75rem]">
          Workspaces
        </PageTitle>
        <Button
          size="sm"
          onClick={openCreateWorkspaceDialog}
          className="h-9 shrink-0 whitespace-nowrap max-sm:size-9 max-sm:p-0"
          aria-label="New workspace"
        >
          <Icon name="add" size={15} className="shrink-0" />
          <span className="hidden sm:inline">New workspace</span>
        </Button>
      </header>

      {/* Unified Toolbar */}
      <div
        role="region"
        aria-label="Workspace filters"
        className="flex min-w-0 flex-wrap items-center gap-2"
      >
        <div className="min-w-[10rem] flex-1">
          <SearchInput
            aria-label="Search workspaces"
            placeholder="Search workspaces..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch('')}
            className="h-9"
          />
        </div>

        {/* Desktop inline filters & sort */}
        <div className="hidden items-center gap-2 @3xl/ws:flex">
          <Select
            aria-label="Filter by workspace type"
            value={typeFilter}
            onValueChange={(v) => setTypeFilter(v as TypeFilter)}
            options={TYPE_OPTIONS}
            className="h-9 w-[9rem]"
          />
          <Select
            aria-label="Filter by role"
            value={roleFilter}
            onValueChange={(v) => setRoleFilter(v as RoleFilter)}
            options={ROLE_OPTIONS}
            className="h-9 w-[8.5rem]"
          />
          <Select
            aria-label="Sort workspaces"
            value={sortBy}
            onValueChange={(v) => setSortBy(v as SortKey)}
            options={SORT_OPTIONS}
            className="h-9 w-[11.25rem]"
          />
        </div>

        {/* Tablet & mobile filter sheet trigger */}
        <div ref={filterTriggerRef} className="flex @3xl/ws:hidden">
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
                  <Badge tone="neutral" className="min-h-4 px-1.5 text-[0.6875rem]">
                    {activeFilterCount}
                  </Badge>
                ) : null}
              </Button>
            </SheetTrigger>
            <SheetContent
              side="bottom"
              title="Filter & sort workspaces"
              description="Narrow your workspaces by type, role, or display order."
              footer={
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={clearFilters}
                    disabled={!hasAnyFilter && sortBy === 'updated_desc'}
                  >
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
                    Workspace type
                  </span>
                  <Select
                    aria-label="Filter by workspace type"
                    value={typeFilter}
                    onValueChange={(v) => setTypeFilter(v as TypeFilter)}
                    options={TYPE_OPTIONS}
                  />
                </div>
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                    Membership role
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
                    aria-label="Sort workspaces"
                    value={sortBy}
                    onValueChange={(v) => setSortBy(v as SortKey)}
                    options={SORT_OPTIONS}
                  />
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>

        {/* Grid / List segmented icon toggle */}
        <SegmentedControl
          aria-label="Workspace view"
          value={viewMode}
          onValueChange={handleViewModeChange}
          options={VIEW_OPTIONS}
          className="h-9 shrink-0"
        />
      </div>

      {/* Result Count */}
      {!query.isLoading && !query.isError && totalCount > 0 ? (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <p className="text-xs text-[var(--foreground-muted)] tabular-nums">{resultLabel}</p>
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

      {/* Content */}
      {query.isLoading ? (
        <WorkspacesSkeleton viewMode={viewMode} />
      ) : query.isError ? (
        <RequestFailure
          error={query.error}
          retry={() => void query.refetch()}
          busy={query.isFetching}
        />
      ) : totalCount === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] px-6 py-12 text-center">
          <span className="grid size-10 place-items-center rounded-[var(--radius-icon-button)] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)]">
            <Icon name="layers" size={18} />
          </span>
          <div className="space-y-1">
            <p className="text-sm font-semibold text-[var(--foreground)]">No workspaces yet</p>
            <p className="text-xs text-[var(--foreground-muted)]">
              Create a personal or team workspace to organize your projects.
            </p>
          </div>
          <Button
            size="sm"
            onClick={openCreateWorkspaceDialog}
            leadingIcon={<Icon name="add" size={14} />}
          >
            New workspace
          </Button>
        </div>
      ) : visibleCount === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] px-6 py-10 text-center">
          <p className="text-sm font-semibold text-[var(--foreground)]">No matching workspaces</p>
          <p className="text-xs text-[var(--foreground-muted)]">
            Adjust your search query or active filters.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
            Clear filters
          </Button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))] gap-3.5">
          {filtered.map((ws) => (
            <WorkspaceGridCard
              key={ws.id}
              workspace={ws}
              onCopySlug={handleCopySlug}
              onRequestLeave={(workspace) => setPendingAction({ kind: 'leave', workspace })}
              onRequestDelete={(workspace) => setPendingAction({ kind: 'delete', workspace })}
            />
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
          <div
            aria-hidden="true"
            className="hidden border-b border-[var(--border)] bg-[var(--sidebar)] px-5 py-2.5 text-[0.6875rem] font-medium uppercase tracking-[0.04em] text-[var(--foreground-subtle)] @2xl/ws:grid @2xl/ws:grid-cols-[minmax(0,1.8fr)_6rem_6rem_8.5rem_2.25rem] @2xl/ws:gap-4"
          >
            <span>Workspace</span>
            <span>Type</span>
            <span>Role</span>
            <span>Updated</span>
            <span className="sr-only">Actions</span>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {filtered.map((ws) => (
              <WorkspaceListRow
                key={ws.id}
                workspace={ws}
                onCopySlug={handleCopySlug}
                onRequestLeave={(workspace) => setPendingAction({ kind: 'leave', workspace })}
                onRequestDelete={(workspace) => setPendingAction({ kind: 'delete', workspace })}
              />
            ))}
          </div>
        </div>
      )}

      {/* Confirmation dialog for Leave / Delete */}
      <AlertDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setPendingAction(null);
        }}
      >
        {pendingAction ? (
          <AlertDialogContent
            title={
              pendingAction.kind === 'leave'
                ? `Leave "${pendingAction.workspace.name}"?`
                : `Delete "${pendingAction.workspace.name}"?`
            }
            description={
              pendingAction.kind === 'leave'
                ? 'You will lose access to this workspace and its projects until invited again.'
                : 'All projects, memberships, invitations, and settings in this workspace will be permanently deleted. This cannot be undone.'
            }
            confirmLabel={pendingAction.kind === 'leave' ? 'Leave workspace' : 'Delete workspace'}
            loadingText={pendingAction.kind === 'leave' ? 'Leaving…' : 'Deleting…'}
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
