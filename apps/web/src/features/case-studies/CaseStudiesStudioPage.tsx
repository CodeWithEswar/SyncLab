import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Badge,
  Button,
  EmptyState,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  SegmentedControl,
  Select,
  type SegmentedOption,
} from '@synclab/ui';
import { PageLayout } from '../../layouts/page-layout/PageLayout';
import {
  getCaseStudiesManifest,
  loadLocalPlaybackProgress,
  resolveCaseStudyMediaUrl,
} from './case-studies-api';
import type { CaseStudyItem } from './types';

type ViewMode = 'grid' | 'list';

const VIEW_STORAGE_KEY = 'synclab-case-studies-view';

const VIEW_OPTIONS: readonly SegmentedOption<ViewMode>[] = [
  { value: 'grid', label: 'Grid view', icon: 'apps' },
  { value: 'list', label: 'List view', icon: 'list' },
];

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
    // Ignore storage quota or privacy-mode errors.
  }
}

function verificationTone(status: CaseStudyItem['verificationStatus']) {
  if (status === 'PASS') return 'success' as const;
  if (status === 'FAIL') return 'danger' as const;
  return 'warning' as const;
}

export default function CaseStudiesStudioPage() {
  const manifest = useMemo(() => getCaseStudiesManifest(), []);
  const progressMap = useMemo(() => loadLocalPlaybackProgress(), []);
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewMode, setViewMode] = useState<ViewMode>(readInitialViewMode);

  const handleViewModeChange = (mode: ViewMode) => {
    setViewMode(mode);
    persistViewMode(mode);
  };

  const query = searchParams.get('q') ?? '';
  const category = searchParams.get('category') ?? 'all';
  const statusFilter = searchParams.get('status') ?? 'all';

  const categories = useMemo(
    () => ['all', ...Array.from(new Set(manifest.items.map((item) => item.category)))],
    [manifest.items],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return manifest.items.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (statusFilter !== 'all' && item.verificationStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.modules.some((m) => m.toLowerCase().includes(q)) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [category, manifest.items, query, statusFilter]);

  const updateParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (!value || value === 'all') next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  };

  const activeFilterCount = (category !== 'all' ? 1 : 0) + (statusFilter !== 'all' ? 1 : 0);
  const listSearch = searchParams.toString();
  const detailLink = (slug: string) =>
    listSearch
      ? `/case-studies/${encodeURIComponent(slug)}?${listSearch}`
      : `/case-studies/${encodeURIComponent(slug)}`;

  return (
    <PageLayout
      variant="full"
      className="mx-auto w-full max-w-[1440px] gap-5 px-3 pb-4 sm:px-6 sm:pb-6"
    >
      <div
        data-slot="page-header"
        className="flex min-h-[4.5rem] min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-[var(--border)] py-2.5"
      >
        <h1 className="min-w-0 truncate font-sans text-[clamp(1.25rem,2vw,1.75rem)] leading-tight font-semibold tracking-[-0.025em] text-[var(--foreground)]">
          Case Studies Studio
        </h1>
        <div className="flex shrink-0 items-center gap-1.5">
          <Badge tone="neutral" size="compact" className="font-mono whitespace-nowrap tabular-nums">
            <span className="hidden sm:inline">{manifest.items.length} validated</span>
            <span className="sm:hidden">{manifest.items.length}</span>
          </Badge>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="icon"
                size="compact"
                aria-label="Recording collection details"
                className="size-7 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="info" size={14} />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80 space-y-2 p-3.5 text-xs">
              <p className="font-semibold text-[var(--foreground)]">Media delivery</p>
              <p className="leading-relaxed text-[var(--foreground-muted)]">
                {(() => {
                  const narratedCount = manifest.items.filter((i) => i.hasAudio).length;
                  if (narratedCount === manifest.items.length && narratedCount > 0) {
                    return `All ${narratedCount} recordings include English voiceover narration, selectable WebVTT captions, and downloadable transcripts streamed via HTTP byte ranges.`;
                  }
                  if (narratedCount > 0) {
                    return `${narratedCount} of ${manifest.items.length} recordings include English voiceover narration; all include WebVTT captions streamed via HTTP byte ranges.`;
                  }
                  return `Videos are silent 1080p H.264 MP4 captures streamed with HTTP byte ranges instead of bundled into the app.`;
                })()}{' '}
                {manifest.blocked.length} blocked topics remain excluded from playback.
              </p>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* Single-row Search + Filter dropdown popover + Grid/List toggle */}
      <div className="flex flex-nowrap items-center gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-2.5 sm:p-3">
        <div className="min-w-0 flex-1">
          <SearchInput
            aria-label="Search case studies"
            placeholder="Search workflows, modules, or IDs…"
            value={query}
            onChange={(e) => updateParam('q', e.target.value)}
            onClear={() => updateParam('q', '')}
            className="h-9"
          />
        </div>

        <Popover>
          <PopoverTrigger asChild>
            <Button
              variant={activeFilterCount > 0 ? 'outline' : 'secondary'}
              size="sm"
              aria-label={
                activeFilterCount > 0 ? `Filters (${activeFilterCount} active)` : 'Filters'
              }
              className="h-9 shrink-0 rounded-full px-2.5 text-xs whitespace-nowrap sm:px-3.5"
            >
              <Icon name="filter" size={14} />
              <span className="hidden sm:inline">Filters</span>
              {activeFilterCount > 0 ? (
                <Badge tone="info" size="compact" className="font-mono tabular-nums">
                  {activeFilterCount}
                </Badge>
              ) : null}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="grid w-72 max-w-[calc(100vw-2rem)] gap-3 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--foreground)]">
                Filter workflows
              </span>
              {activeFilterCount > 0 ? (
                <Button
                  size="compact"
                  variant="ghost"
                  className="h-6 px-2 text-[11px]"
                  onClick={() => {
                    const next = new URLSearchParams(searchParams);
                    next.delete('category');
                    next.delete('status');
                    setSearchParams(next, { replace: true });
                  }}
                >
                  Clear
                </Button>
              ) : null}
            </div>
            <label className="grid gap-1 text-xs font-medium text-[var(--foreground-secondary)]">
              Category
              <Select
                aria-label="Filter by category"
                value={category}
                onValueChange={(value) => updateParam('category', value)}
                options={categories.map((cat) => ({
                  value: cat,
                  label: cat === 'all' ? 'All categories' : cat,
                }))}
              />
            </label>
            <label className="grid gap-1 text-xs font-medium text-[var(--foreground-secondary)]">
              Verification status
              <Select
                aria-label="Filter by verification status"
                value={statusFilter}
                onValueChange={(value) => updateParam('status', value)}
                options={[
                  { value: 'all', label: 'All statuses' },
                  { value: 'PASS', label: 'Verified (PASS)' },
                  { value: 'FAIL', label: 'Failed (FAIL)' },
                ]}
              />
            </label>
          </PopoverContent>
        </Popover>

        <SegmentedControl
          aria-label="Case studies view"
          value={viewMode}
          onValueChange={handleViewModeChange}
          options={VIEW_OPTIONS}
          className="h-9 shrink-0 flex-nowrap items-center"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon="search"
          title="No matching case studies"
          description="Try clearing your search or adjusting the category and status filters."
          primaryAction={
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSearchParams({}, { replace: true })}
            >
              Clear filters
            </Button>
          }
        />
      ) : viewMode === 'list' ? (
        <div data-testid="case-studies-list" className="flex flex-col gap-3">
          {filtered.map((item) => {
            const prog = progressMap[item.slug];
            const extraModules = item.modules.length > 3 ? ` +${item.modules.length - 3}` : '';
            return (
              <Link
                key={item.slug}
                to={detailLink(item.slug)}
                className="group flex min-w-0 flex-col gap-2.5 rounded-[var(--radius-panel)] p-1.5 transition-colors duration-150 hover:bg-[var(--surface-hover)]/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:flex-row sm:items-start sm:gap-4 sm:p-2"
              >
                <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-black transition-colors duration-150 group-hover:border-[var(--interactive-outline)]/70 sm:w-44 md:w-48">
                  <img
                    src={resolveCaseStudyMediaUrl(item.thumbnailPath)}
                    alt={`${item.title} thumbnail`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                  >
                    <span className="grid size-9 place-items-center rounded-full border border-white/25 bg-black/70 text-white backdrop-blur-sm">
                      <Icon name="play" size={14} />
                    </span>
                  </span>
                  <span className="absolute top-2 left-2 rounded-full border border-white/15 bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-sm">
                    {item.id}
                  </span>
                  <span className="absolute right-2 bottom-2 rounded-[var(--radius-inline-code)] bg-black/80 px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-white tabular-nums backdrop-blur-sm">
                    {item.durationLabel}
                  </span>
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-1 py-0.5">
                  <h2 className="line-clamp-2 text-sm leading-snug font-semibold tracking-[-0.01em] text-[var(--foreground)] transition-colors group-hover:text-[var(--interactive-foreground)] sm:text-[0.9375rem]">
                    {item.title}
                  </h2>

                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--foreground-muted)]">
                    <span className="truncate">{item.category}</span>
                    <Badge tone={verificationTone(item.verificationStatus)} size="compact" dot>
                      {item.verificationStatus}
                    </Badge>
                    {prog?.completed ? (
                      <span className="shrink-0 font-medium text-[var(--interactive-foreground)]">
                        Watched
                      </span>
                    ) : null}
                  </div>

                  <p className="line-clamp-2 max-w-2xl pt-0.5 text-xs leading-relaxed text-[var(--foreground-muted)] sm:line-clamp-1">
                    {item.description}
                  </p>

                  {item.modules.length > 0 ? (
                    <p className="truncate pt-0.5 font-mono text-[11px] text-[var(--foreground-muted)]">
                      {item.modules.slice(0, 3).join(' · ')}
                      {extraModules}
                    </p>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div
          data-testid="case-studies-grid"
          className="grid grid-cols-1 gap-x-4 gap-y-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
        >
          {filtered.map((item) => {
            const prog = progressMap[item.slug];
            const extraModules = item.modules.length > 2 ? ` +${item.modules.length - 2}` : '';
            return (
              <Link
                key={item.slug}
                to={detailLink(item.slug)}
                className="group flex min-w-0 flex-col gap-2.5 rounded-[var(--radius-panel)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]"
              >
                <div className="relative aspect-video w-full overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-black transition-colors duration-150 group-hover:border-[var(--interactive-outline)]/70">
                  <img
                    src={resolveCaseStudyMediaUrl(item.thumbnailPath)}
                    alt={`${item.title} thumbnail`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                  >
                    <span className="grid size-10 place-items-center rounded-full border border-white/25 bg-black/70 text-white backdrop-blur-sm">
                      <Icon name="play" size={16} />
                    </span>
                  </span>
                  <span className="absolute top-2 left-2 rounded-full border border-white/15 bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white backdrop-blur-sm">
                    {item.id}
                  </span>
                  <span className="absolute right-2 bottom-2 rounded-[var(--radius-inline-code)] bg-black/80 px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium text-white tabular-nums backdrop-blur-sm">
                    {item.durationLabel}
                  </span>
                </div>

                <div className="flex min-w-0 flex-col gap-1 px-0.5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="line-clamp-2 min-w-0 text-sm leading-snug font-semibold tracking-[-0.01em] text-[var(--foreground)] transition-colors group-hover:text-[var(--interactive-foreground)]">
                      {item.title}
                    </h2>
                    <Badge
                      tone={verificationTone(item.verificationStatus)}
                      size="compact"
                      dot
                      className="mt-0.5 shrink-0"
                    >
                      {item.verificationStatus}
                    </Badge>
                  </div>

                  <div className="flex min-w-0 flex-nowrap items-center gap-1.5 text-xs text-[var(--foreground-muted)]">
                    <span className="min-w-0 truncate">{item.category}</span>
                    {prog?.completed ? (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="shrink-0 font-medium text-[var(--interactive-foreground)]">
                          Watched
                        </span>
                      </>
                    ) : null}
                  </div>

                  {item.modules.length > 0 ? (
                    <p className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                      {item.modules.slice(0, 2).join(' · ')}
                      {extraModules}
                    </p>
                  ) : null}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </PageLayout>
  );
}
