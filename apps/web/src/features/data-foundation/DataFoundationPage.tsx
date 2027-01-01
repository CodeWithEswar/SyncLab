import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { crossTabBus } from '../../lib/realtime/cross-tab-bus';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useOutletContext, useParams } from 'react-router';
import {
  AlertDialog,
  AlertDialogContent,
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  ErrorState,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  JsonPreview,
  SegmentedControl,
  Select,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  Timestamp,
  Tooltip,
  cn,
  useCopyToClipboard,
  useToast,
  type SegmentedOption,
} from '@synclab/ui';
import { isValidSlug, normalizeSlug, roleHasPermission } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { ProjectDetailsShell } from '../projects/ProjectDetailsShell';
import { WorkspaceDetailsLoading } from '../workspaces/WorkspaceDetailsShell';
import {
  WorkspaceAuthRequiredView,
  useProjectQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ApiClientError, apiRequest } from '../workspaces/workspace-api';

interface CollectionDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly schemaDefinition: Record<string, unknown>;
  readonly schemaVersion: number;
  readonly conflictStrategy: 'last_write_wins' | 'manual' | 'server_wins' | 'reject';
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
}

const COLLECTION_NAME_MAX = 80;
const COLLECTION_SLUG_MAX = 64;
const COLLECTION_DESC_MAX = 400;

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

const STRATEGY_OPTIONS = [
  { value: 'last_write_wins', label: 'Last Write Wins' },
  { value: 'manual', label: 'Manual resolution' },
  { value: 'server_wins', label: 'Server Wins' },
  { value: 'reject', label: 'Reject conflict' },
] as const;

const STRATEGY_LABELS: Readonly<Record<CollectionDto['conflictStrategy'], string>> = {
  last_write_wins: 'Last Write Wins',
  manual: 'Manual',
  server_wins: 'Server Wins',
  reject: 'Reject',
};

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All statuses' },
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
] as const;

const COLLECTION_VIEW_OPTIONS: readonly SegmentedOption<'list' | 'grid'>[] = [
  { value: 'list', label: 'Row view', icon: 'list' },
  { value: 'grid', label: 'Grid view', icon: 'apps' },
];

function CollectionsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading collections" className="space-y-3">
      <div className="flex items-center gap-2">
        <Skeleton className="h-9 flex-1 rounded-full" />
        <Skeleton className="h-9 w-32 rounded-full" />
      </div>
      <div className="overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)]">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-4 border-b border-[var(--border)] px-4 py-3.5 last:border-b-0"
          >
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-32 rounded-full" />
              <Skeleton className="h-3 w-20 rounded-full" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DataFoundationPage() {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug: string;
    projectSlug: string;
  }>();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { copy } = useCopyToClipboard();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectQuery = useProjectQuery(workspace?.id, projectSlug);
  const project = projectQuery.data;

  const collectionsQuery = useQuery({
    queryKey: queryKeys.collections.list(identity?.userId, workspace?.id, project?.id),
    enabled:
      accessMode === 'authenticated' &&
      Boolean(identity?.userId) &&
      Boolean(workspace?.id) &&
      Boolean(project?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ collections: CollectionDto[] }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspace?.id ?? '')}/projects/${encodeURIComponent(project?.id ?? '')}/collections`,
        token,
        { signal },
      );
      return res.collections;
    },
  });

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>(() => {
    if (typeof window === 'undefined') return 'list';
    try {
      return window.localStorage.getItem('synclab.collections.viewMode.v1') === 'grid'
        ? 'grid'
        : 'list';
    } catch {
      return 'list';
    }
  });

  const handleViewChange = (next: 'list' | 'grid') => {
    setViewMode(next);
    try {
      window.localStorage.setItem('synclab.collections.viewMode.v1', next);
    } catch {
      // Ignore storage quota or private browsing errors.
    }
  };

  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<CollectionDto | null>(null);
  const [inspecting, setInspecting] = useState<CollectionDto | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    readonly kind: 'archive' | 'delete';
    readonly collection: CollectionDto;
  } | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [strategy, setStrategy] = useState<CollectionDto['conflictStrategy']>('last_write_wins');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const collections = collectionsQuery.data ?? [];
  const filteredCollections = useMemo(() => {
    const q = search.trim().toLowerCase();
    return collections.filter((col) => {
      if (statusFilter === 'active' && col.archivedAt !== null) return false;
      if (statusFilter === 'archived' && col.archivedAt === null) return false;
      if (!q) return true;
      return (
        col.name.toLowerCase().includes(q) ||
        col.slug.toLowerCase().includes(q) ||
        (col.description?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [collections, search, statusFilter]);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Data Foundation" />;
  }

  if (workspaceQuery.isLoading || projectQuery.isLoading) {
    return <WorkspaceDetailsLoading />;
  }

  if (workspaceQuery.isError || !workspace || projectQuery.isError || !project) {
    return (
      <PageLayout variant="full" className="gap-4 px-3 py-4 sm:px-6">
        <ErrorState
          titleAs="h1"
          title="Project unavailable"
          description="This project does not exist or you do not have access."
        />
      </PageLayout>
    );
  }

  const isWritable = workspace.status === 'active' && project.status === 'active';
  const canCreate = isWritable && roleHasPermission(workspace.role, 'dataset:write');
  const canUpdate = isWritable && roleHasPermission(workspace.role, 'dataset:write');
  const canArchive = isWritable && roleHasPermission(workspace.role, 'project:archive');
  const canRestore = isWritable && roleHasPermission(workspace.role, 'project:restore');
  const canDelete = isWritable && roleHasPermission(workspace.role, 'project:delete');

  const invalidateProjectData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: queryKeys.collections.list(identity?.userId, workspace.id, project.id),
      }),
      queryClient.invalidateQueries({
        queryKey: queryKeys.projects.summary(identity?.userId, workspace.id, project.id),
      }),
    ]);
    if (identity?.userId) {
      crossTabBus.publish({
        eventType: 'collection.changed',
        scope: 'project',
        entityType: 'collection',
        accountId: identity.userId,
        workspaceId: workspace.id,
        projectId: project.id,
        executionScope: 'live',
      });
    }
  };

  const resetCreateForm = () => {
    setName('');
    setSlug('');
    setSlugTouched(false);
    setDescription('');
    setStrategy('last_write_wins');
    setError(null);
  };

  const openEdit = (col: CollectionDto) => {
    setEditing(col);
    setName(col.name);
    setDescription(col.description ?? '');
    setStrategy(col.conflictStrategy);
    setError(null);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canCreate || busy) return;
    if (!name.trim()) {
      setError('Collection name is required.');
      return;
    }
    if (name.trim().length > COLLECTION_NAME_MAX) {
      setError(`Collection name must be ${COLLECTION_NAME_MAX} characters or fewer.`);
      return;
    }
    if (slug.length > COLLECTION_SLUG_MAX || !isValidSlug(slug)) {
      setError(
        `Slug must be ${COLLECTION_SLUG_MAX} characters or fewer using lowercase letters, numbers, and internal hyphens only.`,
      );
      return;
    }
    if (description.trim().length > COLLECTION_DESC_MAX) {
      setError(`Description must be ${COLLECTION_DESC_MAX} characters or fewer.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}/collections`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            slug,
            description: description.trim() || null,
            schemaVersion: 1,
            schemaDefinition: {},
            conflictStrategy: strategy,
          }),
        },
      );
      await invalidateProjectData();
      setCreateOpen(false);
      resetCreateForm();
      notify({ title: 'Collection created', variant: 'success' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create collection.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing || !canUpdate || busy) return;
    if (!name.trim()) {
      setError('Collection name is required.');
      return;
    }
    if (name.trim().length > COLLECTION_NAME_MAX) {
      setError(`Collection name must be ${COLLECTION_NAME_MAX} characters or fewer.`);
      return;
    }
    if (description.trim().length > COLLECTION_DESC_MAX) {
      setError(`Description must be ${COLLECTION_DESC_MAX} characters or fewer.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}/collections/${editing.id}`,
        token,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            description: description.trim() || null,
            conflictStrategy: strategy,
          }),
        },
      );
      await invalidateProjectData();
      setEditing(null);
      resetCreateForm();
      notify({ title: 'Collection updated', variant: 'success' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update collection.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (col: CollectionDto) => {
    if (!canRestore || busy) return;
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}/collections/${col.id}/restore`,
        token,
        { method: 'POST' },
      );
      await invalidateProjectData();
      notify({ title: 'Collection restored', description: col.name, variant: 'success' });
    } catch (err) {
      notify({
        title: 'Unable to restore collection',
        description: err instanceof ApiClientError ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingAction || busy) return;
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) return;
      if (pendingAction.kind === 'archive') {
        await apiRequest(
          config.VITE_API_BASE_URL,
          `/v1/workspaces/${workspace.id}/projects/${project.id}/collections/${pendingAction.collection.id}/archive`,
          token,
          { method: 'POST' },
        );
        notify({
          title: 'Collection archived',
          description: pendingAction.collection.name,
          variant: 'info',
        });
      } else {
        await apiRequest(
          config.VITE_API_BASE_URL,
          `/v1/workspaces/${workspace.id}/projects/${project.id}/collections/${pendingAction.collection.id}`,
          token,
          { method: 'DELETE' },
        );
        notify({
          title: 'Collection deleted',
          description: pendingAction.collection.name,
          variant: 'info',
        });
      }
      await invalidateProjectData();
      setPendingAction(null);
    } catch (err) {
      notify({
        title:
          pendingAction.kind === 'archive'
            ? 'Unable to archive collection'
            : 'Unable to delete collection',
        description: err instanceof ApiClientError ? err.message : 'Please try again.',
        variant: 'error',
      });
      setPendingAction(null);
    } finally {
      setBusy(false);
    }
  };

  const errStatus =
    collectionsQuery.error instanceof ApiClientError ? collectionsQuery.error.status : undefined;
  const hasFilters = search.trim().length > 0 || statusFilter !== 'all';

  return (
    <ProjectDetailsShell
      workspace={workspace}
      project={project}
      active="data"
      actions={
        canCreate ? (
          <Dialog
            open={createOpen}
            onOpenChange={(open) => {
              setCreateOpen(open);
              if (open) resetCreateForm();
            }}
          >
            <Tooltip content="New collection">
              <DialogTrigger asChild>
                <Button
                  size="sm"
                  aria-label="New collection"
                  leadingIcon={<Icon name="add" size={14} />}
                  className="size-9 min-h-0 shrink-0 rounded-full p-0 sm:h-9 sm:w-auto sm:px-3.5"
                >
                  <span className="hidden sm:inline">New collection</span>
                </Button>
              </DialogTrigger>
            </Tooltip>
            <DialogContent
              title="Create collection"
              description="Define a logical dataset boundary enforced by composite tenant-safe foreign keys."
            >
              <form className="space-y-4" onSubmit={(e) => void handleCreate(e)}>
                <FormField>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="col-name" required>
                      Name
                    </FieldLabel>
                    <CharCounter current={name.length} max={COLLECTION_NAME_MAX} />
                  </div>
                  <Input
                    id="col-name"
                    value={name}
                    onChange={(e) => {
                      const next = e.target.value.slice(0, COLLECTION_NAME_MAX);
                      setName(next);
                      if (!slugTouched) {
                        setSlug(normalizeSlug(next).slice(0, COLLECTION_SLUG_MAX));
                      }
                    }}
                    maxLength={COLLECTION_NAME_MAX}
                    placeholder="Orders"
                  />
                </FormField>
                <FormField>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="col-slug" required>
                      Slug
                    </FieldLabel>
                    <CharCounter current={slug.length} max={COLLECTION_SLUG_MAX} />
                  </div>
                  <Input
                    id="col-slug"
                    value={slug}
                    onChange={(e) => {
                      setSlugTouched(true);
                      setSlug(normalizeSlug(e.target.value).slice(0, COLLECTION_SLUG_MAX));
                    }}
                    maxLength={COLLECTION_SLUG_MAX}
                    className="font-mono"
                    placeholder="orders"
                  />
                  <FieldDescription>Unique within this project.</FieldDescription>
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="col-strategy">Conflict strategy</FieldLabel>
                  <Select
                    id="col-strategy"
                    value={strategy}
                    onValueChange={(v) => setStrategy(v as CollectionDto['conflictStrategy'])}
                    options={STRATEGY_OPTIONS}
                  />
                </FormField>
                <FormField>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="col-desc">Description</FieldLabel>
                    <CharCounter current={description.length} max={COLLECTION_DESC_MAX} />
                  </div>
                  <Textarea
                    id="col-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value.slice(0, COLLECTION_DESC_MAX))}
                    maxLength={COLLECTION_DESC_MAX}
                  />
                </FormField>
                {error ? <FieldError>{error}</FieldError> : null}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setCreateOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" loading={busy}>
                    Create collection
                  </Button>
                </div>
              </form>
            </DialogContent>
          </Dialog>
        ) : null
      }
    >
      {collectionsQuery.isLoading ? (
        <CollectionsSkeleton />
      ) : collectionsQuery.isError ? (
        errStatus === 403 ? (
          <ErrorState
            titleAs="h2"
            title="Access restricted"
            description="You do not have permission to view collections in this project."
          />
        ) : errStatus === 503 ? (
          <ErrorState
            titleAs="h2"
            title="Collections unavailable"
            description="Collection storage is not configured on the API server. Configure Supabase Auth or DATABASE_URL in apps/api/.env and restart the API."
            onRetry={() => void collectionsQuery.refetch()}
          />
        ) : (
          <ErrorState
            titleAs="h2"
            title="Collections unavailable"
            description="Unable to load collections for this project right now."
            onRetry={() => void collectionsQuery.refetch()}
          />
        )
      ) : collections.length === 0 ? (
        <EmptyState
          titleAs="h2"
          icon="database"
          title="No collections yet"
          description="Create a collection to define a versioned dataset boundary within this project."
          primaryAction={
            canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                Create collection
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-3">
          {/* Compact single-row toolbar */}
          <div className="flex min-w-0 flex-nowrap items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                aria-label="Search collections"
                className="h-9"
              />
            </div>
            <div className="w-[7rem] shrink-0 sm:w-[9.5rem]">
              <Select
                aria-label="Filter collections by status"
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as 'all' | 'active' | 'archived')}
                options={STATUS_FILTER_OPTIONS}
              />
            </div>
            <SegmentedControl
              aria-label="Collection view"
              value={viewMode}
              onValueChange={handleViewChange}
              options={COLLECTION_VIEW_OPTIONS}
              className="h-9 shrink-0"
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-xs text-[var(--foreground-subtle)]">
            <span className="tabular-nums">
              {filteredCollections.length}{' '}
              {filteredCollections.length === 1 ? 'collection' : 'collections'}
              {hasFilters ? ` (of ${collections.length})` : ''}
            </span>
            {hasFilters ? (
              <Button
                type="button"
                variant="ghost"
                size="compact"
                onClick={() => {
                  setSearch('');
                  setStatusFilter('all');
                }}
              >
                Clear filters
              </Button>
            ) : null}
          </div>

          {filteredCollections.length === 0 ? (
            <EmptyState
              titleAs="h2"
              icon="search"
              title="No matching collections"
              description="Try adjusting your search or status filter."
              primaryAction={
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          ) : viewMode === 'grid' ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filteredCollections.map((col) => (
                <Card
                  key={col.id}
                  className="flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex flex-nowrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => setInspecting(col)}
                          className="block max-w-full truncate text-left text-sm font-semibold text-[var(--foreground)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                        >
                          {col.name}
                        </button>
                        <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                          /{col.slug}
                        </p>
                      </div>
                      <Badge
                        tone={col.archivedAt ? 'warning' : 'success'}
                        size="sm"
                        className="shrink-0 capitalize whitespace-nowrap"
                      >
                        {col.archivedAt ? 'archived' : 'active'}
                      </Badge>
                    </div>
                    {col.description ? (
                      <p className="line-clamp-2 text-xs text-[var(--foreground-muted)]">
                        {col.description}
                      </p>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface-elevated)] px-2 py-0.5 font-mono text-[0.6875rem] text-[var(--foreground-secondary)]">
                        v{col.schemaVersion}
                      </span>
                      <Badge tone="neutral" size="sm" className="whitespace-nowrap">
                        {STRATEGY_LABELS[col.conflictStrategy]}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                    <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      <Timestamp value={col.updatedAt} mode="relative" />
                    </span>
                    <div className="inline-flex shrink-0 flex-nowrap items-center gap-1 whitespace-nowrap">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setInspecting(col)}
                        className="h-8 min-h-0 shrink-0 rounded-full px-3 text-xs whitespace-nowrap"
                      >
                        Schema
                      </Button>
                      {canUpdate || canArchive || canRestore || canDelete ? (
                        <DropdownMenu modal={false}>
                          <DropdownMenuTrigger asChild>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              aria-label={`Actions for ${col.name}`}
                              className="size-8 min-h-0 shrink-0 rounded-full p-0"
                            >
                              <Icon name="more" size={15} />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="min-w-[10.5rem]">
                            {canUpdate ? (
                              <DropdownMenuItem onSelect={() => openEdit(col)}>
                                <Icon name="edit" size={14} />
                                Edit details
                              </DropdownMenuItem>
                            ) : null}
                            {!col.archivedAt && canArchive ? (
                              <DropdownMenuItem
                                onSelect={() =>
                                  setPendingAction({ kind: 'archive', collection: col })
                                }
                              >
                                <Icon name="archive" size={14} />
                                Archive
                              </DropdownMenuItem>
                            ) : null}
                            {col.archivedAt && canRestore ? (
                              <DropdownMenuItem onSelect={() => void handleRestore(col)}>
                                <Icon name="recovery" size={14} />
                                Restore
                              </DropdownMenuItem>
                            ) : null}
                            {canDelete ? (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  destructive
                                  onSelect={() =>
                                    setPendingAction({ kind: 'delete', collection: col })
                                  }
                                >
                                  <Icon name="delete" size={14} />
                                  Delete
                                </DropdownMenuItem>
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="min-w-[9rem]">Collection</TableHead>
                  <TableHead className="whitespace-nowrap">Schema</TableHead>
                  <TableHead className="whitespace-nowrap">Conflict Strategy</TableHead>
                  <TableHead className="whitespace-nowrap">Status</TableHead>
                  <TableHead className="whitespace-nowrap">Updated</TableHead>
                  <TableHead className="whitespace-nowrap text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredCollections.map((col) => (
                  <TableRow key={col.id}>
                    <TableCell>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setInspecting(col)}
                          className="block max-w-full truncate text-left font-medium text-[var(--foreground)] underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                        >
                          {col.name}
                        </button>
                        <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                          /{col.slug}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs whitespace-nowrap">
                      v{col.schemaVersion}
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">
                      <Badge tone="neutral" size="sm" className="whitespace-nowrap">
                        {STRATEGY_LABELS[col.conflictStrategy]}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Badge
                        tone={col.archivedAt ? 'warning' : 'success'}
                        size="sm"
                        className="capitalize whitespace-nowrap"
                      >
                        {col.archivedAt ? 'archived' : 'active'}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Timestamp value={col.updatedAt} mode="relative" />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <div className="inline-flex shrink-0 flex-nowrap items-center justify-end gap-1.5 whitespace-nowrap">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => setInspecting(col)}
                          className="h-8 min-h-0 shrink-0 rounded-full px-3 text-xs whitespace-nowrap"
                        >
                          Schema
                        </Button>
                        {canUpdate || canArchive || canRestore || canDelete ? (
                          <DropdownMenu modal={false}>
                            <DropdownMenuTrigger asChild>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                aria-label={`Actions for ${col.name}`}
                                className="size-8 min-h-0 shrink-0 rounded-full p-0"
                              >
                                <Icon name="more" size={15} />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="min-w-[10.5rem]">
                              {canUpdate ? (
                                <DropdownMenuItem onSelect={() => openEdit(col)}>
                                  <Icon name="edit" size={14} />
                                  Edit details
                                </DropdownMenuItem>
                              ) : null}
                              {!col.archivedAt && canArchive ? (
                                <DropdownMenuItem
                                  onSelect={() =>
                                    setPendingAction({ kind: 'archive', collection: col })
                                  }
                                >
                                  <Icon name="archive" size={14} />
                                  Archive
                                </DropdownMenuItem>
                              ) : null}
                              {col.archivedAt && canRestore ? (
                                <DropdownMenuItem onSelect={() => void handleRestore(col)}>
                                  <Icon name="recovery" size={14} />
                                  Restore
                                </DropdownMenuItem>
                              ) : null}
                              {canDelete ? (
                                <>
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem
                                    destructive
                                    onSelect={() =>
                                      setPendingAction({ kind: 'delete', collection: col })
                                    }
                                  >
                                    <Icon name="delete" size={14} />
                                    Delete
                                  </DropdownMenuItem>
                                </>
                              ) : null}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      )}

      {/* Collection Details & Schema Dialog */}
      <Dialog open={inspecting !== null} onOpenChange={(open) => !open && setInspecting(null)}>
        <DialogContent
          title={inspecting ? inspecting.name : 'Collection details'}
          {...(inspecting
            ? {
                description: `/${inspecting.slug} · Schema v${inspecting.schemaVersion}`,
              }
            : {})}
          className="w-[calc(100vw-2rem)] max-w-xl"
        >
          {inspecting ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 p-3.5 sm:grid-cols-3">
                <div className="space-y-1">
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Status</p>
                  <Badge
                    tone={inspecting.archivedAt ? 'warning' : 'success'}
                    size="sm"
                    className="capitalize"
                  >
                    {inspecting.archivedAt ? 'archived' : 'active'}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Schema</p>
                  <p className="font-mono text-xs font-medium text-[var(--foreground)]">
                    v{inspecting.schemaVersion}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                    Conflict strategy
                  </p>
                  <p className="truncate text-xs font-medium text-[var(--foreground)]">
                    {STRATEGY_LABELS[inspecting.conflictStrategy]}
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Created</p>
                  <p className="text-xs text-[var(--foreground-secondary)]">
                    <Timestamp value={inspecting.createdAt} mode="relative" />
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Updated</p>
                  <p className="text-xs text-[var(--foreground-secondary)]">
                    <Timestamp value={inspecting.updatedAt} mode="relative" />
                  </p>
                </div>
                <div className="space-y-1">
                  <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">Collection ID</p>
                  <button
                    type="button"
                    onClick={() => {
                      void copy(inspecting.id);
                      notify({ title: 'Collection ID copied', variant: 'success' });
                    }}
                    className="inline-flex max-w-full items-center gap-1 font-mono text-xs text-[var(--foreground-secondary)] hover:text-[var(--foreground)]"
                    title={inspecting.id}
                  >
                    <span className="truncate">{inspecting.id.slice(0, 8)}…</span>
                    <Icon name="copy" size={12} />
                  </button>
                </div>
              </div>

              {inspecting.description ? (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-[var(--foreground)]">Description</p>
                  <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                    {inspecting.description}
                  </p>
                </div>
              ) : null}

              <div className="space-y-1.5">
                <p className="text-xs font-medium text-[var(--foreground)]">Schema definition</p>
                {Object.keys(inspecting.schemaDefinition).length === 0 ? (
                  <div className="rounded-[var(--radius-panel)] border border-dashed border-[var(--border)] px-3.5 py-4 text-center text-xs text-[var(--foreground-muted)]">
                    No custom JSON schema fields defined yet.
                  </div>
                ) : (
                  <JsonPreview
                    value={inspecting.schemaDefinition}
                    className="max-h-72 overflow-auto"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] pt-3">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setInspecting(null)}
                >
                  Close
                </Button>
                {canUpdate ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      const target = inspecting;
                      setInspecting(null);
                      openEdit(target);
                    }}
                  >
                    <Icon name="edit" size={14} />
                    Edit details
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Edit Collection Dialog */}
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setEditing(null);
            resetCreateForm();
          }
        }}
      >
        <DialogContent
          title={editing ? `Edit ${editing.name}` : 'Edit collection'}
          description="Update collection metadata and conflict resolution strategy."
        >
          <form className="space-y-4" onSubmit={(e) => void handleSaveEdit(e)}>
            <FormField>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="col-edit-name" required>
                  Name
                </FieldLabel>
                <CharCounter current={name.length} max={COLLECTION_NAME_MAX} />
              </div>
              <Input
                id="col-edit-name"
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, COLLECTION_NAME_MAX))}
                maxLength={COLLECTION_NAME_MAX}
              />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="col-edit-slug">Slug</FieldLabel>
              <Input
                id="col-edit-slug"
                value={editing?.slug ?? ''}
                readOnly
                className="font-mono"
              />
            </FormField>
            <FormField>
              <FieldLabel htmlFor="col-edit-strategy">Conflict strategy</FieldLabel>
              <Select
                id="col-edit-strategy"
                value={strategy}
                onValueChange={(v) => setStrategy(v as CollectionDto['conflictStrategy'])}
                options={STRATEGY_OPTIONS}
              />
            </FormField>
            <FormField>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="col-edit-desc">Description</FieldLabel>
                <CharCounter current={description.length} max={COLLECTION_DESC_MAX} />
              </div>
              <Textarea
                id="col-edit-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, COLLECTION_DESC_MAX))}
                maxLength={COLLECTION_DESC_MAX}
              />
            </FormField>
            {error ? <FieldError>{error}</FieldError> : null}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setEditing(null)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" loading={busy}>
                Save changes
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Archive / Delete Confirmation Dialog */}
      <AlertDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setPendingAction(null);
        }}
      >
        {pendingAction ? (
          <AlertDialogContent
            title={
              pendingAction.kind === 'archive'
                ? `Archive "${pendingAction.collection.name}"?`
                : `Delete "${pendingAction.collection.name}"?`
            }
            description={
              pendingAction.kind === 'archive'
                ? 'Members keep read access to this collection until an owner or admin restores it.'
                : 'This permanently deletes the collection and its schema metadata. This cannot be undone.'
            }
            confirmLabel={
              pendingAction.kind === 'archive' ? 'Archive collection' : 'Delete collection'
            }
            loadingText={pendingAction.kind === 'archive' ? 'Archiving…' : 'Deleting…'}
            destructive={pendingAction.kind === 'delete'}
            loading={busy}
            preventCloseOnConfirm
            onConfirm={() => void handleConfirmPendingAction()}
          />
        ) : null}
      </AlertDialog>
    </ProjectDetailsShell>
  );
}
