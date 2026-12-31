import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router';
import {
  Badge,
  Button,
  Icon,
  SearchInput,
  Select,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTrigger,
  Tooltip,
  type SelectOption,
} from '@synclab/ui';
import {
  roleHasPermission,
  type AuditEventCategory,
  type AuditEventOutcome,
} from '@synclab/permissions';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RequestFailure } from './RequestFailure';
import {
  ActivityTimelineSkeleton,
  WorkspaceActivityTimeline,
  formatAuditAction,
  resolveEventActor,
} from './WorkspaceActivityTimeline';
import {
  WorkspaceDetailsLoading,
  WorkspaceDetailsShell,
  WorkspaceEmptyPanel,
} from './WorkspaceDetailsShell';
import { useCloseFilterSheetOnDesktop } from './useCloseFilterSheetOnDesktop';
import {
  WorkspaceAuthRequiredView,
  useAuditEventsPageQuery,
  useMembersQuery,
  useWorkspaceQuery,
} from './useWorkspaceQueries';

type CategoryFilter = 'all' | AuditEventCategory;
type OutcomeFilter = 'all' | AuditEventOutcome;

const PAGE_SIZE = 20;

const CATEGORY_OPTIONS: readonly SelectOption[] = [
  { value: 'all', label: 'All categories' },
  { value: 'workspace', label: 'Workspace' },
  { value: 'project', label: 'Projects' },
  { value: 'membership', label: 'Membership' },
  { value: 'invitation', label: 'Invitations' },
];

const OUTCOME_OPTIONS: readonly SelectOption[] = [
  { value: 'all', label: 'All outcomes' },
  { value: 'success', label: 'Success' },
  { value: 'denied', label: 'Denied' },
  { value: 'failure', label: 'Failure' },
];

export default function WorkspaceActivityPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const { accessMode } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const canReadAudit = Boolean(workspace && roleHasPermission(workspace.role, 'audit:read'));

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all');
  const [cursorStack, setCursorStack] = useState<(string | null)[]>([null]);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterTriggerRef = useCloseFilterSheetOnDesktop(filtersOpen, () => setFiltersOpen(false));

  const currentCursor = cursorStack[cursorStack.length - 1] ?? null;

  useEffect(() => {
    setCursorStack([null]);
  }, [workspace?.id, categoryFilter, outcomeFilter]);

  const auditQuery = useAuditEventsPageQuery(workspace?.id, canReadAudit, {
    limit: PAGE_SIZE,
    cursor: currentCursor,
    ...(categoryFilter !== 'all' ? { category: categoryFilter } : {}),
    ...(outcomeFilter !== 'all' ? { outcome: outcomeFilter } : {}),
  });
  const membersQuery = useMembersQuery(workspace?.id);

  const members = useMemo(() => membersQuery.data ?? [], [membersQuery.data]);
  const membersById = useMemo(() => new Map(members.map((m) => [m.userId, m])), [members]);

  const pageEvents = useMemo(() => auditQuery.data?.events ?? [], [auditQuery.data?.events]);
  const hasMore = Boolean(auditQuery.data?.hasMore);
  const nextCursor = auditQuery.data?.nextCursor ?? null;

  const filtered = useMemo(() => {
    const normalized = search.trim().toLowerCase();
    if (!normalized) return pageEvents;
    return pageEvents.filter((event) => {
      const actor = resolveEventActor(event.actorId, membersById);
      const formatted = formatAuditAction(event.action);
      const resourceName =
        typeof event.metadata?.['name'] === 'string' ? event.metadata['name'] : '';
      return (
        actor.displayName.toLowerCase().includes(normalized) ||
        formatted.verb.toLowerCase().includes(normalized) ||
        resourceName.toLowerCase().includes(normalized) ||
        event.action.toLowerCase().includes(normalized) ||
        event.resourceType.toLowerCase().includes(normalized) ||
        event.requestId.toLowerCase().includes(normalized)
      );
    });
  }, [membersById, pageEvents, search]);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Workspace activity" />;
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

  const pageNumber = cursorStack.length;
  const activeFilterCount = (categoryFilter !== 'all' ? 1 : 0) + (outcomeFilter !== 'all' ? 1 : 0);
  const hasAnyFilter =
    search.trim().length > 0 || categoryFilter !== 'all' || outcomeFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setCategoryFilter('all');
    setOutcomeFilter('all');
    setCursorStack([null]);
  };

  const refreshAction = canReadAudit ? (
    <Tooltip content="Refresh activity">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="Refresh activity"
        disabled={auditQuery.isFetching}
        onClick={() => void auditQuery.refetch()}
        className="size-9 min-h-0 shrink-0 p-0"
      >
        <Icon
          name={auditQuery.isFetching ? 'loading' : 'refresh'}
          size={14}
          {...(auditQuery.isFetching ? { className: 'animate-spin' } : {})}
        />
      </Button>
    </Tooltip>
  ) : null;

  return (
    <WorkspaceDetailsShell workspace={workspace} active="activity" actions={refreshAction}>
      {!canReadAudit ? (
        <WorkspaceEmptyPanel
          icon="shield"
          title="Restricted to owners and admins"
          description="Your current role cannot view workspace audit activity."
        />
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          {/* Unified toolbar */}
          <div
            role="region"
            aria-label="Activity filters"
            className="flex min-w-0 flex-wrap items-center gap-2"
          >
            <div className="min-w-[10rem] flex-1">
              <SearchInput
                aria-label="Search activity"
                placeholder="Search actor, action, or resource..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                className="h-9"
              />
            </div>

            <div className="hidden items-center gap-2 @3xl/wsd:flex">
              <Select
                aria-label="Filter by category"
                value={categoryFilter}
                onValueChange={(v) => setCategoryFilter(v as CategoryFilter)}
                options={CATEGORY_OPTIONS}
                className="h-9 w-[9.5rem]"
              />
              <Select
                aria-label="Filter by outcome"
                value={outcomeFilter}
                onValueChange={(v) => setOutcomeFilter(v as OutcomeFilter)}
                options={OUTCOME_OPTIONS}
                className="h-9 w-[9rem]"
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
                    aria-label="Filters"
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
                  title="Filter activity"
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
                        Category
                      </span>
                      <Select
                        aria-label="Filter by category"
                        value={categoryFilter}
                        onValueChange={(v) => setCategoryFilter(v as CategoryFilter)}
                        options={CATEGORY_OPTIONS}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <span className="text-xs font-medium text-[var(--foreground-secondary)]">
                        Outcome
                      </span>
                      <Select
                        aria-label="Filter by outcome"
                        value={outcomeFilter}
                        onValueChange={(v) => setOutcomeFilter(v as OutcomeFilter)}
                        options={OUTCOME_OPTIONS}
                      />
                    </div>
                  </div>
                </SheetContent>
              </Sheet>
            </div>
          </div>

          {!auditQuery.isLoading && !auditQuery.isError && pageEvents.length > 0 ? (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-[var(--foreground-muted)] tabular-nums">
                {search.trim()
                  ? `${filtered.length} matching on page ${pageNumber}`
                  : `${pageEvents.length} ${pageEvents.length === 1 ? 'event' : 'events'} on page ${pageNumber}`}
                {hasMore ? ' · more available' : ''}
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

          {auditQuery.isLoading ? (
            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
              <ActivityTimelineSkeleton rows={6} />
            </div>
          ) : auditQuery.isError ? (
            <RequestFailure
              error={auditQuery.error}
              retry={() => void auditQuery.refetch()}
              busy={auditQuery.isFetching}
            />
          ) : pageEvents.length === 0 && !hasAnyFilter && pageNumber === 1 ? (
            <WorkspaceEmptyPanel
              icon="clock"
              title="No activity yet"
              description="Workspace and project mutations will appear here automatically."
            />
          ) : filtered.length === 0 ? (
            <WorkspaceEmptyPanel
              icon="search"
              title="No matching activity"
              description="Adjust your search query or active filters."
              action={
                <Button type="button" variant="outline" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5">
              <WorkspaceActivityTimeline events={filtered} members={members} grouped expandable />
            </div>
          )}

          {/* Cursor-based pagination */}
          {pageNumber > 1 || hasMore ? (
            <nav
              aria-label="Activity pagination"
              className="flex min-w-0 items-center justify-between gap-3 border-t border-[var(--border)] pt-3"
            >
              <p className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                Page {pageNumber}
              </p>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pageNumber <= 1 || auditQuery.isFetching}
                  onClick={() =>
                    setCursorStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
                  }
                  leadingIcon={<Icon name="arrowLeft" size={14} />}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!hasMore || !nextCursor || auditQuery.isFetching}
                  onClick={() => {
                    if (nextCursor) setCursorStack((prev) => [...prev, nextCursor]);
                  }}
                  trailingIcon={<Icon name="arrowRight" size={14} />}
                >
                  Next
                </Button>
              </div>
            </nav>
          ) : null}
        </div>
      )}
    </WorkspaceDetailsShell>
  );
}
