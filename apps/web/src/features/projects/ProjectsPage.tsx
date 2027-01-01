import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  AlertDialog,
  AlertDialogContent,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogTrigger,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  ProjectAvatar,
  SearchInput,
  SegmentedControl,
  Select,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTrigger,
  Skeleton,
  Textarea,
  cn,
  useToast,
  type SegmentedOption,
  type SelectOption,
} from '@synclab/ui';
import { isValidSlug, normalizeSlug, roleHasPermission } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { crossTabBus } from '../../lib/realtime/cross-tab-bus';
import { PermissionGate } from '../permissions/PermissionGate';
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
  useProjectsQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ApiClientError, apiRequest, type ProjectDto } from '../workspaces/workspace-api';
import { ProjectGridCard, ProjectListRow } from './ProjectCards';

type ViewMode = 'grid' | 'list';
type StatusFilter = 'all' | 'active' | 'archived';
type SortKey = 'updated_desc' | 'created_desc' | 'name_asc' | 'name_desc';

const VIEW_STORAGE_KEY = 'synclab-projects-view';
const PROJECT_NAME_MAX = 80;
const PROJECT_SLUG_MAX = 64;
const PROJECT_DESC_MAX = 400;

function CharCounter({ current, max }: { readonly current: number; readonly max: number }) {
  const isAtMax = current >= max;
  const isNearMax = !isAtMax && current >= Math.floor(max * 0.9);
  return (
    <span
      aria-live="off"
      className={cn(
        'font-mono text-[0.6875rem] tabular-nums transition-colors duration-[var(--duration-fast)]',
        isAtMax
          ? 'font-medium text-[var(--danger-foreground)]'
          : isNearMax
            ? 'text-[var(--warning-foreground)]'
            : 'text-[var(--foreground-subtle)]',
      )}
    >
      {current}/{max}
    </span>
  );
}

const STATUS_OPTIONS: readonly SelectOption[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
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

function readViewMode(): ViewMode {
  if (typeof window === 'undefined') return 'grid';
  try {
    return window.localStorage.getItem(VIEW_STORAGE_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

export default function ProjectsPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectsQuery = useProjectsQuery(workspace?.id);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortKey>('updated_desc');
  const [viewMode, setViewMode] = useState<ViewMode>(readViewMode);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterTriggerRef = useCloseFilterSheetOnDesktop(filtersOpen, () => setFiltersOpen(false));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<ProjectDto | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const canCreate = Boolean(
    workspace &&
    workspace.status === 'active' &&
    roleHasPermission(workspace.role, 'project:create'),
  );

  // Open creation dialog if navigated from Overview's empty-state CTA (?new=1)
  useEffect(() => {
    if (searchParams.get('new') === '1' && canCreate) {
      setDialogOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [canCreate, searchParams, setSearchParams]);

  // Reset pagination when workspace or filters change
  useEffect(() => {
    setPage(1);
  }, [workspace?.id, search, statusFilter, sortBy, pageSize]);

  const filtered = useMemo(() => {
    const all = projectsQuery.data ?? [];
    const normalized = search.trim().toLowerCase();
    const matched = all.filter((project) => {
      if (statusFilter !== 'all' && project.status !== statusFilter) return false;
      if (!normalized) return true;
      return (
        project.name.toLowerCase().includes(normalized) ||
        project.slug.toLowerCase().includes(normalized) ||
        (project.description?.toLowerCase().includes(normalized) ?? false)
      );
    });
    return [...matched].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'updated_desc') cmp = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      else if (sortBy === 'created_desc') cmp = Date.parse(b.createdAt) - Date.parse(a.createdAt);
      else if (sortBy === 'name_asc')
        cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      else cmp = b.name.localeCompare(a.name, undefined, { sensitivity: 'base' });
      return Number.isNaN(cmp) || cmp === 0 ? a.id.localeCompare(b.id) : cmp;
    });
  }, [projectsQuery.data, search, sortBy, statusFilter]);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Projects" />;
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

  const totalCount = (projectsQuery.data ?? []).length;
  const visibleTotal = filtered.length;
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);
  const activeFilterCount = (statusFilter !== 'all' ? 1 : 0) + (sortBy !== 'updated_desc' ? 1 : 0);
  const hasAnyFilter = search.trim().length > 0 || statusFilter !== 'all';

  const handleViewChange = (next: ViewMode) => {
    setViewMode(next);
    try {
      window.localStorage.setItem(VIEW_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures.
    }
  };

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setSortBy('updated_desc');
  };

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['projects', identity?.userId, workspace.id] }),
      queryClient.invalidateQueries({ queryKey: ['workspace', identity?.userId, workspace.slug] }),
      queryClient.invalidateQueries({ queryKey: ['audit-events', identity?.userId, workspace.id] }),
    ]);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (creating || !canCreate) return;
    if (name.trim().length === 0) {
      setFormError('Project name is required.');
      return;
    }
    if (name.trim().length > PROJECT_NAME_MAX) {
      setFormError(`Project name must be ${PROJECT_NAME_MAX} characters or fewer.`);
      return;
    }
    if (!isValidSlug(slug)) {
      setFormError('Slug must use lowercase letters, numbers, and internal hyphens only.');
      return;
    }
    if (slug.length > PROJECT_SLUG_MAX) {
      setFormError(`Slug must be ${PROJECT_SLUG_MAX} characters or fewer.`);
      return;
    }
    if (description.trim().length > PROJECT_DESC_MAX) {
      setFormError(`Description must be ${PROJECT_DESC_MAX} characters or fewer.`);
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await apiRequest<{ project: ProjectDto }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            slug,
            description: description.trim() || null,
          }),
        },
      );
      await invalidate();
      setDialogOpen(false);
      setName('');
      setSlug('');
      setSlugTouched(false);
      setDescription('');
      notify({ title: 'Project created', variant: 'success' });
      void navigate(
        `/w/${encodeURIComponent(workspace.slug)}/p/${encodeURIComponent(res.project.slug)}`,
      );
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Unable to create project.');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleArchive = async (project: ProjectDto) => {
    if (actionBusy) return;
    setActionBusy(true);
    const action = project.status === 'active' ? 'archive' : 'restore';
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}/${action}`,
        token,
        { method: 'POST' },
      );
      await invalidate();
      notify({
        title: action === 'archive' ? 'Project archived' : 'Project restored',
        description: project.name,
        variant: 'info',
      });
      if (identity?.userId) {
        crossTabBus.publish({
          eventType: action === 'archive' ? 'project.archived' : 'project.restored',
          scope: 'workspace',
          entityType: 'project',
          accountId: identity.userId,
          workspaceId: workspace.id,
          projectId: project.id,
          entityId: project.id,
          executionScope: 'live',
        });
      }
    } catch (err) {
      notify({
        title: `Unable to ${action} project`,
        description: err instanceof ApiClientError ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || actionBusy) return;
    setActionBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${deleteTarget.id}`,
        token,
        { method: 'DELETE' },
      );
      await invalidate();
      if (identity?.userId) {
        crossTabBus.publish({
          eventType: 'project.deleted',
          scope: 'workspace',
          entityType: 'project',
          accountId: identity.userId,
          workspaceId: workspace.id,
          projectId: deleteTarget.id,
          entityId: deleteTarget.id,
          executionScope: 'live',
        });
      }
      notify({ title: 'Project deleted', description: deleteTarget.name, variant: 'info' });
      setDeleteTarget(null);
    } catch (err) {
      notify({
        title: 'Unable to delete project',
        description: err instanceof ApiClientError ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setActionBusy(false);
    }
  };

  const newProjectAction = (
    <PermissionGate role={workspace.role} permission="project:create">
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogTrigger asChild>
          <Button
            size="sm"
            disabled={workspace.status !== 'active'}
            className="h-9 shrink-0 whitespace-nowrap max-sm:size-9 max-sm:p-0"
            aria-label="New project"
          >
            <Icon name="add" size={15} className="shrink-0" />
            <span className="hidden sm:inline">New project</span>
          </Button>
        </DialogTrigger>
        <DialogContent
          title="Create project"
          description="Projects scope future virtual devices, datasets, sync logs, and benchmarks."
          footer={
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" form="create-project-form" size="sm" loading={creating}>
                Create project
              </Button>
            </>
          }
        >
          <form
            id="create-project-form"
            className="space-y-4"
            onSubmit={(e) => void handleCreate(e)}
          >
            <div className="flex items-center gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] p-3">
              <ProjectAvatar name={name.trim() || 'Project'} size="xl" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                  {name.trim() || 'New project'}
                </p>
                <p className="truncate text-xs text-[var(--foreground-muted)]">
                  Auto-generated from project initials (read-only).
                </p>
              </div>
            </div>

            <FormField>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="proj-name" required>
                  Project name
                </FieldLabel>
                <CharCounter current={name.length} max={PROJECT_NAME_MAX} />
              </div>
              <Input
                id="proj-name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (!slugTouched) {
                    setSlug(normalizeSlug(e.target.value).slice(0, PROJECT_SLUG_MAX));
                  }
                  if (formError) setFormError(null);
                }}
                maxLength={PROJECT_NAME_MAX}
                placeholder="Offline Replica Lab"
                autoFocus
              />
            </FormField>
            <FormField>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="proj-slug" required>
                  Slug
                </FieldLabel>
                <CharCounter current={slug.length} max={PROJECT_SLUG_MAX} />
              </div>
              <Input
                id="proj-slug"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(normalizeSlug(e.target.value).slice(0, PROJECT_SLUG_MAX));
                  if (formError) setFormError(null);
                }}
                maxLength={PROJECT_SLUG_MAX}
                className="font-mono"
                placeholder="offline-replica-lab"
              />
              <FieldDescription>
                URL: /w/{workspace.slug}/p/{slug || 'your-project'}
              </FieldDescription>
            </FormField>
            <FormField>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="proj-desc">Description</FieldLabel>
                <CharCounter current={description.length} max={PROJECT_DESC_MAX} />
              </div>
              <Textarea
                id="proj-desc"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (formError) setFormError(null);
                }}
                maxLength={PROJECT_DESC_MAX}
                placeholder="Optional engineering context…"
              />
            </FormField>
            {formError ? <FieldError>{formError}</FieldError> : null}
          </form>
        </DialogContent>
      </Dialog>
    </PermissionGate>
  );

  return (
    <WorkspaceDetailsShell workspace={workspace} active="projects" actions={newProjectAction}>
      {/* Unified toolbar */}
      <div
        role="region"
        aria-label="Project filters"
        className="flex min-w-0 flex-wrap items-center gap-2"
      >
        <div className="min-w-[10rem] flex-1">
          <SearchInput
            aria-label="Search projects"
            placeholder="Search projects..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onClear={() => setSearch('')}
            className="h-9"
          />
        </div>

        <div className="hidden items-center gap-2 @3xl/wsd:flex">
          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as StatusFilter)}
            options={STATUS_OPTIONS}
            className="h-9 w-[9rem]"
          />
          <Select
            aria-label="Sort projects"
            value={sortBy}
            onValueChange={(v) => setSortBy(v as SortKey)}
            options={SORT_OPTIONS}
            className="h-9 w-[11rem]"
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
              title="Filter & sort projects"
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
                    aria-label="Sort projects"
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
          aria-label="Project view"
          value={viewMode}
          onValueChange={handleViewChange}
          options={VIEW_OPTIONS}
          className="h-9 shrink-0"
        />
      </div>

      {/* Result count */}
      {!projectsQuery.isLoading && !projectsQuery.isError && totalCount > 0 ? (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <p className="text-xs text-[var(--foreground-muted)] tabular-nums">
            {hasAnyFilter
              ? `${visibleTotal} of ${totalCount} ${totalCount === 1 ? 'project' : 'projects'}`
              : `${totalCount} ${totalCount === 1 ? 'project' : 'projects'}`}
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

      {/* Content */}
      {projectsQuery.isLoading ? (
        viewMode === 'list' ? (
          <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex min-h-[68px] items-center gap-3 px-4 py-3">
                <Skeleton className="size-8 rounded-[9px]" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-36 rounded-full" />
                  <Skeleton className="h-3 w-24 rounded-full" />
                </div>
                <Skeleton className="size-8 rounded-full" />
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[144px] rounded-[var(--radius-card)]" />
            ))}
          </div>
        )
      ) : projectsQuery.isError ? (
        <RequestFailure
          error={projectsQuery.error}
          retry={() => void projectsQuery.refetch()}
          busy={projectsQuery.isFetching}
        />
      ) : totalCount === 0 ? (
        <WorkspaceEmptyPanel
          icon="folder"
          title="No projects yet"
          description="Create a project to organize your engineering resources."
          action={
            canCreate ? (
              <Button
                size="sm"
                leadingIcon={<Icon name="add" size={14} />}
                onClick={() => setDialogOpen(true)}
              >
                New project
              </Button>
            ) : null
          }
        />
      ) : visibleTotal === 0 ? (
        <WorkspaceEmptyPanel
          icon="search"
          title="No matching projects"
          description="Adjust your search query or active filters."
          action={
            <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
              Clear filters
            </Button>
          }
        />
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3">
          {paged.map((project) => (
            <ProjectGridCard
              key={project.id}
              workspaceSlug={workspace.slug}
              workspaceStatus={workspace.status}
              role={workspace.role}
              project={project}
              onToggleArchive={(p) => void handleToggleArchive(p)}
              onRequestDelete={setDeleteTarget}
            />
          ))}
        </div>
      ) : (
        <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
          <div
            aria-hidden="true"
            className="hidden border-b border-[var(--border)] bg-[var(--sidebar)] px-4 py-2.5 text-[0.6875rem] font-medium uppercase tracking-[0.04em] text-[var(--foreground-subtle)] @2xl/wsd:grid @2xl/wsd:grid-cols-[minmax(0,2fr)_6.5rem_9rem_2.25rem] @2xl/wsd:gap-4"
          >
            <span>Project</span>
            <span>Status</span>
            <span>Updated</span>
            <span className="sr-only">Actions</span>
          </div>
          <div className="divide-y divide-[var(--border)]">
            {paged.map((project) => (
              <ProjectListRow
                key={project.id}
                workspaceSlug={workspace.slug}
                workspaceStatus={workspace.status}
                role={workspace.role}
                project={project}
                onToggleArchive={(p) => void handleToggleArchive(p)}
                onRequestDelete={setDeleteTarget}
              />
            ))}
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

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !actionBusy) setDeleteTarget(null);
        }}
      >
        {deleteTarget ? (
          <AlertDialogContent
            title={`Delete "${deleteTarget.name}"?`}
            description="All data associated with this project will be permanently deleted. This cannot be undone."
            confirmLabel="Delete project"
            loadingText="Deleting…"
            destructive
            loading={actionBusy}
            preventCloseOnConfirm
            onConfirm={() => void handleDelete()}
          />
        ) : null}
      </AlertDialog>
    </WorkspaceDetailsShell>
  );
}
