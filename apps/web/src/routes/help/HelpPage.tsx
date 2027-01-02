import { useCallback, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Accordion,
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  Kbd,
  SearchInput,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@synclab/ui';
import { formatShortcutKeys, isMacPlatform } from '../../app/registry/shortcuts';
import { getAllCaseStudies } from '../../features/case-studies/case-studies-api';
import { HelpArticleView, HelpLinks } from '../../features/help/HelpArticleView';
import {
  HELP_APP_VERSION,
  HELP_CATEGORIES,
  HELP_ERROR_MAPPINGS,
  HELP_FAQS,
  HELP_GLOSSARY,
  HELP_RELEASE_NOTES,
  getHelpArticleById,
  getHelpArticlesByCategory,
  getPopularHelpArticles,
} from '../../features/help/help-registry';
import { searchHelp } from '../../features/help/help-search';
import { HelpShortcutsSection } from '../../features/help/HelpShortcutsSection';
import { HelpStatusCard } from '../../features/help/HelpStatusCard';
import { HelpVideoCard } from '../../features/help/HelpVideoCard';
import type { HelpCategoryId, HelpSectionId } from '../../features/help/help-types';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

const RECENT_HELP_KEY = 'synclab.help.recent.v1';

function readRecentArticleIds(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_HELP_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string').slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

function writeRecentArticleId(id: string): void {
  try {
    const current = readRecentArticleIds().filter((item) => item !== id);
    window.localStorage.setItem(RECENT_HELP_KEY, JSON.stringify([id, ...current].slice(0, 5)));
  } catch {
    // Ignore storage quota errors.
  }
}

const VALID_SECTIONS = new Set<string>([
  'overview',
  'getting-started',
  'studios',
  'workflows',
  'troubleshooting',
  'architecture',
  'algorithms',
  'security',
  'persistence',
  'shortcuts',
  'videos',
  'glossary',
  'faqs',
  'release-notes',
]);

function normalizeSection(raw: string | null): HelpSectionId {
  return raw && VALID_SECTIONS.has(raw) ? (raw as HelpSectionId) : 'overview';
}

/**
 * SyncLab Help Center — built-in searchable documentation, keyboard reference,
 * practical workflows, troubleshooting & error-code index, real Case Studies
 * video tutorials, glossary, FAQs, release notes, and live System Status.
 *
 * Replaces the legacy minimal Help & Keyboard Reference and empty Planned Modules table.
 */
export default function HelpPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [glossaryFilter, setGlossaryFilter] = useState('');
  const [videoFilter, setVideoFilter] = useState('');

  const section = normalizeSection(searchParams.get('section'));
  const articleParam = searchParams.get('article') ?? undefined;
  const query = searchParams.get('q') ?? '';
  const activeArticle = useMemo(() => getHelpArticleById(articleParam), [articleParam]);

  // Preserve workspace/project context when navigating from Help Center into studios.
  const contextQuery = useMemo(() => {
    const ctx = new URLSearchParams();
    const ws = searchParams.get('ws');
    const project = searchParams.get('project');
    if (ws) ctx.set('ws', ws);
    if (project) ctx.set('project', project);
    return ctx.toString();
  }, [searchParams]);

  const setView = useCallback(
    (updates: { section?: HelpSectionId; article?: string | null; q?: string | null }) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (updates.section !== undefined) {
            if (updates.section === 'overview') next.delete('section');
            else next.set('section', updates.section);
          }
          if (updates.article !== undefined) {
            if (updates.article) next.set('article', updates.article);
            else next.delete('article');
          }
          if (updates.q !== undefined) {
            if (updates.q && updates.q.trim()) next.set('q', updates.q);
            else next.delete('q');
          }
          return next;
        },
        { replace: updates.q !== undefined },
      );
    },
    [setSearchParams],
  );

  const openArticle = useCallback(
    (id: string) => {
      writeRecentArticleId(id);
      setView({ article: id, q: null });
    },
    [setView],
  );

  const openCategory = useCallback(
    (cat: HelpCategoryId) => {
      setView({ section: cat, article: null, q: null });
    },
    [setView],
  );

  const searchResults = useMemo(() => searchHelp(query), [query]);
  const popularArticles = useMemo(() => getPopularHelpArticles(), []);
  const allVideos = useMemo(() => getAllCaseStudies(), []);
  const featuredVideos = useMemo(() => allVideos.slice(0, 4), [allVideos]);
  const recentArticles = useMemo(
    () =>
      readRecentArticleIds()
        .map((id) => getHelpArticleById(id))
        .filter((a): a is NonNullable<typeof a> => Boolean(a)),
    // Re-read when switching away from an article so newly opened items show up.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [articleParam],
  );

  const filteredVideos = useMemo(() => {
    const q = videoFilter.trim().toLowerCase();
    if (!q) return allVideos;
    return allVideos.filter(
      (v) =>
        v.title.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.category.toLowerCase().includes(q) ||
        v.modules.some((m) => m.toLowerCase().includes(q)),
    );
  }, [allVideos, videoFilter]);

  const filteredGlossary = useMemo(() => {
    const q = glossaryFilter.trim().toLowerCase();
    if (!q) return HELP_GLOSSARY;
    return HELP_GLOSSARY.filter(
      (g) => g.term.toLowerCase().includes(q) || g.definition.toLowerCase().includes(q),
    );
  }, [glossaryFilter]);

  const mac = isMacPlatform();
  const isCategoryView = HELP_CATEGORIES.some((c) => c.id === section);
  const activeCategoryMeta = HELP_CATEGORIES.find((c) => c.id === section);
  const activeTabValue = isCategoryView ? 'overview' : section;

  return (
    <PageLayout
      variant="wide"
      className={
        activeArticle
          ? '@container/help max-w-6xl py-0 pb-10'
          : '@container/help min-w-0 gap-5 px-3.5 pb-8 sm:px-6 lg:px-8'
      }
    >
      {activeArticle ? (
        <HelpArticleView
          key={activeArticle.id}
          article={activeArticle}
          contextQuery={contextQuery}
          onBack={() => setView({ section: 'overview', article: null })}
          onOpenCategory={openCategory}
          onSelectArticle={openArticle}
        />
      ) : (
        <>
          <PageHeader title="Help Center" actions={<HelpLinks />} />
          <div className="min-w-0 space-y-5">
            {/* Compact search hero */}
            <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6">
              <div className="flex flex-col gap-1">
                <h2 className="font-sans text-xl font-bold tracking-tight text-[var(--foreground)] sm:text-2xl">
                  How can we help?
                </h2>
                <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
                  Search for a guide, paste an error code or browse topics below.
                </p>
              </div>
              <div className="flex min-w-0 items-center gap-2">
                <div className="min-w-0 flex-1">
                  <SearchInput
                    value={query}
                    onChange={(e) => setView({ q: e.target.value })}
                    onClear={() => setView({ q: null })}
                    placeholder="Search Help Center…"
                    aria-label="Search Help Center"
                  />
                </div>
              </div>
            </Card>

            {/* Live search results view */}
            {query.trim().length > 0 ? (
              <div className="min-w-0 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="min-w-0 text-sm text-[var(--foreground-muted)] [overflow-wrap:anywhere]">
                    {searchResults.total} result{searchResults.total === 1 ? '' : 's'} for{' '}
                    <span className="font-medium text-[var(--foreground)]">
                      &ldquo;{query}&rdquo;
                    </span>
                  </p>
                  <Button size="compact" variant="ghost" onClick={() => setView({ q: null })}>
                    Clear search
                  </Button>
                </div>

                {searchResults.total === 0 ? (
                  <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
                    <EmptyState
                      icon="search"
                      title="No matching help resources"
                      description="Try searching for SQLite, push sync, conflict, lease, Ctrl+K, CRDT, or a studio name."
                    />
                  </Card>
                ) : (
                  <div className="grid gap-4 lg:grid-cols-2">
                    {searchResults.articles.length > 0 ? (
                      <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-bold text-[var(--foreground)]">Guides</h3>
                          <Badge tone="outline" size="compact">
                            {searchResults.articles.length}
                          </Badge>
                        </div>
                        <div className="divide-y divide-[var(--border)]">
                          {searchResults.articles.map((article) => (
                            <button
                              key={article.id}
                              type="button"
                              onClick={() => openArticle(article.id)}
                              className="flex w-full items-start justify-between gap-3 py-2.5 text-left transition-colors first:pt-0 last:pb-0 hover:text-[var(--foreground)]"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[var(--foreground)]">
                                  {article.title}
                                </p>
                                <p className="mt-1 text-sm leading-relaxed text-[var(--foreground-muted)]">
                                  {article.description}
                                </p>
                              </div>
                              <Icon
                                name="arrowRight"
                                size={14}
                                className="mt-1 shrink-0 text-[var(--foreground-subtle)]"
                              />
                            </button>
                          ))}
                        </div>
                      </Card>
                    ) : null}

                    {searchResults.errors.length > 0 ? (
                      <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-bold text-[var(--foreground)]">
                            Error codes
                          </h3>
                          <Badge tone="warning" size="compact">
                            {searchResults.errors.length}
                          </Badge>
                        </div>
                        <div className="divide-y divide-[var(--border)]">
                          {searchResults.errors.map((err) => (
                            <button
                              key={err.code}
                              type="button"
                              onClick={() => openArticle(err.articleId)}
                              className="flex w-full items-center justify-between gap-3 py-2.5 text-left first:pt-0 last:pb-0"
                            >
                              <div className="min-w-0">
                                <p className="font-mono text-xs font-semibold text-[var(--foreground)]">
                                  {err.code}
                                </p>
                                <p className="text-xs text-[var(--foreground-muted)]">
                                  {err.label}
                                </p>
                              </div>
                              <Icon
                                name="arrowRight"
                                size={14}
                                className="shrink-0 text-[var(--foreground-subtle)]"
                              />
                            </button>
                          ))}
                        </div>
                      </Card>
                    ) : null}

                    {searchResults.shortcuts.length > 0 ? (
                      <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-bold text-[var(--foreground)]">
                            Keyboard shortcuts
                          </h3>
                          <Badge tone="outline" size="compact">
                            {searchResults.shortcuts.length}
                          </Badge>
                        </div>
                        <div className="divide-y divide-[var(--border)]">
                          {searchResults.shortcuts.map((s) => (
                            <div
                              key={s.id}
                              className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[var(--foreground)]">
                                  {s.label}
                                </p>
                                <p className="text-xs text-[var(--foreground-muted)]">
                                  {s.context}
                                </p>
                              </div>
                              <div className="flex shrink-0 items-center gap-1">
                                {formatShortcutKeys(s, mac).map((k, idx) => (
                                  <Kbd key={`${s.id}-${k}-${idx}`}>{k}</Kbd>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </Card>
                    ) : null}

                    {searchResults.videos.length > 0 ? (
                      <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-bold text-[var(--foreground)]">
                            Video tutorials
                          </h3>
                          <Badge tone="outline" size="compact">
                            {searchResults.videos.length}
                          </Badge>
                        </div>
                        <div className="divide-y divide-[var(--border)]">
                          {searchResults.videos.slice(0, 6).map((video) => (
                            <Link
                              key={video.slug}
                              to={`/case-studies/${encodeURIComponent(video.slug)}`}
                              className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[var(--foreground)]">
                                  {video.title}
                                </p>
                                <p className="mt-0.5 line-clamp-1 text-xs text-[var(--foreground-muted)]">
                                  {video.description}
                                </p>
                              </div>
                              <span className="shrink-0 font-mono text-xs text-[var(--foreground-subtle)]">
                                {video.durationLabel}
                              </span>
                            </Link>
                          ))}
                        </div>
                      </Card>
                    ) : null}

                    {searchResults.glossary.length > 0 ? (
                      <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-bold text-[var(--foreground)]">Glossary</h3>
                          <Badge tone="outline" size="compact">
                            {searchResults.glossary.length}
                          </Badge>
                        </div>
                        <dl className="divide-y divide-[var(--border)]">
                          {searchResults.glossary.map((term) => (
                            <div key={term.id} className="py-2 first:pt-0 last:pb-0">
                              <dt className="text-sm font-medium text-[var(--foreground)]">
                                {term.term}
                              </dt>
                              <dd className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                                {term.definition}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </Card>
                    ) : null}

                    {searchResults.faqs.length > 0 ? (
                      <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                        <div className="flex items-center justify-between">
                          <h3 className="text-base font-bold text-[var(--foreground)]">FAQs</h3>
                          <Badge tone="outline" size="compact">
                            {searchResults.faqs.length}
                          </Badge>
                        </div>
                        <div className="space-y-2">
                          {searchResults.faqs.map((faq) => (
                            <Accordion key={faq.id} title={faq.question} variant="settings">
                              <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
                                {faq.answer}
                              </p>
                            </Accordion>
                          ))}
                        </div>
                      </Card>
                    ) : null}
                  </div>
                )}
              </div>
            ) : (
              <Tabs
                value={activeTabValue}
                onValueChange={(next) => setView({ section: next as HelpSectionId, article: null })}
                className="min-w-0 w-full space-y-5"
              >
                <div className="scrollbar-none min-w-0 overflow-x-auto">
                  <TabsList
                    aria-label="Help sections"
                    className="grid w-full grid-cols-3 rounded-[var(--radius-panel)] @xl/help:inline-flex @xl/help:w-auto @xl/help:rounded-[var(--radius-button)] [&>button]:h-9 [&>button]:px-1 @xl/help:[&>button]:px-3"
                  >
                    <TabsTrigger value="overview" className="whitespace-nowrap">
                      Overview
                    </TabsTrigger>
                    <TabsTrigger value="shortcuts" className="whitespace-nowrap">
                      Shortcuts
                    </TabsTrigger>
                    <TabsTrigger value="videos" className="whitespace-nowrap">
                      Videos ({allVideos.length})
                    </TabsTrigger>
                    <TabsTrigger value="glossary" className="whitespace-nowrap">
                      Glossary
                    </TabsTrigger>
                    <TabsTrigger value="faqs" className="whitespace-nowrap">
                      FAQs
                    </TabsTrigger>
                    <TabsTrigger value="release-notes" className="whitespace-nowrap">
                      Release notes
                    </TabsTrigger>
                  </TabsList>
                </div>

                {/* OVERVIEW (Landing or selected Category drill-down) */}
                <TabsContent value="overview" className="space-y-6">
                  {activeCategoryMeta ? (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <button
                            type="button"
                            aria-label="All topics"
                            title="All topics"
                            onClick={() => setView({ section: 'overview' })}
                            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                          >
                            <Icon name="arrowLeft" size={14} />
                          </button>
                          <div className="flex min-w-0 items-center gap-2">
                            <Icon
                              name={activeCategoryMeta.icon}
                              size={18}
                              className="shrink-0 text-[var(--foreground-muted)]"
                            />
                            <h3 className="truncate text-lg font-semibold text-[var(--foreground)]">
                              {activeCategoryMeta.title}
                            </h3>
                          </div>
                        </div>
                        <Badge tone="neutral" size="compact" className="shrink-0 whitespace-nowrap">
                          {getHelpArticlesByCategory(activeCategoryMeta.id).length} articles
                        </Badge>
                      </div>
                      <div className="grid gap-3 @lg/help:grid-cols-2 @4xl/help:grid-cols-3">
                        {getHelpArticlesByCategory(activeCategoryMeta.id).map((article) => (
                          <button
                            key={article.id}
                            type="button"
                            onClick={() => openArticle(article.id)}
                            className="flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-colors hover:border-[var(--interactive-outline)] hover:bg-[var(--surface-hover)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                          >
                            <div className="space-y-1.5">
                              <p className="text-base font-bold text-[var(--foreground)]">
                                {article.title}
                              </p>
                              <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
                                {article.description}
                              </p>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <Badge tone="neutral" size="compact">
                                {article.availability}
                              </Badge>
                              <Icon
                                name="arrowRight"
                                size={14}
                                className="text-[var(--foreground-subtle)]"
                              />
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Category Grid */}
                      <section className="space-y-3">
                        <h3 className="text-base font-bold text-[var(--foreground)]">
                          Browse by topic
                        </h3>
                        <div className="grid gap-3 @lg/help:grid-cols-2 @5xl/help:grid-cols-4">
                          {HELP_CATEGORIES.map((cat) => (
                            <button
                              key={cat.id}
                              type="button"
                              onClick={() => openCategory(cat.id)}
                              className="flex min-w-0 flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-left transition-colors hover:border-[var(--interactive-outline)] hover:bg-[var(--surface-hover)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="flex size-8 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground)]">
                                  <Icon name={cat.icon} size={16} />
                                </span>
                                <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                                  {getHelpArticlesByCategory(cat.id).length}
                                </span>
                              </div>
                              <div className="space-y-0.5">
                                <p className="text-base font-bold text-[var(--foreground)]">
                                  {cat.title}
                                </p>
                                <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
                                  {cat.description}
                                </p>
                              </div>
                            </button>
                          ))}
                        </div>
                      </section>

                      {/* Popular guides + Troubleshooting error codes */}
                      <div className="grid gap-4 lg:grid-cols-2">
                        <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                          <h3 className="text-base font-bold text-[var(--foreground)]">
                            Popular guides
                          </h3>
                          <div className="divide-y divide-[var(--border)]">
                            {popularArticles.map((article) => (
                              <button
                                key={article.id}
                                type="button"
                                onClick={() => openArticle(article.id)}
                                className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors first:pt-0 last:pb-0 hover:text-[var(--foreground)]"
                              >
                                <span className="min-w-0 text-sm font-bold text-[var(--foreground)]">
                                  {article.title}
                                </span>
                                <Icon
                                  name="arrowRight"
                                  size={14}
                                  className="shrink-0 text-[var(--foreground-subtle)]"
                                />
                              </button>
                            ))}
                          </div>
                        </Card>

                        <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-bold text-[var(--foreground)]">
                              Common error codes
                            </h3>
                            <Button
                              size="compact"
                              variant="ghost"
                              onClick={() => openCategory('troubleshooting')}
                            >
                              View all
                            </Button>
                          </div>
                          <div className="divide-y divide-[var(--border)]">
                            {HELP_ERROR_MAPPINGS.slice(0, 6).map((err) => (
                              <button
                                key={err.code}
                                type="button"
                                onClick={() => openArticle(err.articleId)}
                                className="flex w-full items-center justify-between gap-3 py-2 text-left first:pt-0 last:pb-0"
                              >
                                <div className="min-w-0">
                                  <p className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                                    {err.code}
                                  </p>
                                  <p className="truncate text-xs text-[var(--foreground-muted)]">
                                    {err.label}
                                  </p>
                                </div>
                                <Icon
                                  name="arrowRight"
                                  size={14}
                                  className="shrink-0 text-[var(--foreground-subtle)]"
                                />
                              </button>
                            ))}
                          </div>
                        </Card>
                      </div>

                      {/* Recently viewed (single-row horizontal scroll on mobile, wrapped on desktop) */}
                      {recentArticles.length > 0 ? (
                        <section className="min-w-0 space-y-2.5">
                          <h3 className="text-base font-bold text-[var(--foreground)]">
                            Recently viewed
                          </h3>
                          <div className="scrollbar-none flex min-w-0 flex-nowrap gap-2 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
                            {recentArticles.map((art) => {
                              const catIcon =
                                HELP_CATEGORIES.find((c) => c.id === art.category)?.icon ?? 'book';
                              return (
                                <button
                                  key={art.id}
                                  type="button"
                                  onClick={() => openArticle(art.id)}
                                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-xs font-medium whitespace-nowrap text-[var(--foreground-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                                >
                                  <Icon
                                    name={catIcon}
                                    size={13}
                                    className="shrink-0 text-[var(--foreground-muted)]"
                                  />
                                  <span>{art.title}</span>
                                </button>
                              );
                            })}
                          </div>
                        </section>
                      ) : null}

                      {/* Featured video tutorials from real Case Studies manifest */}
                      {featuredVideos.length > 0 ? (
                        <section className="min-w-0 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-base font-bold text-[var(--foreground)]">
                              Featured video tutorials
                            </h3>
                            <Button
                              size="compact"
                              variant="ghost"
                              className="shrink-0 whitespace-nowrap"
                              onClick={() => setView({ section: 'videos' })}
                            >
                              All {allVideos.length} videos
                            </Button>
                          </div>
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {featuredVideos.map((video) => (
                              <HelpVideoCard key={video.slug} video={video} />
                            ))}
                          </div>
                        </section>
                      ) : null}

                      {/* Live System Status + Version footer */}
                      <HelpStatusCard />

                      <p className="text-xs text-[var(--foreground-subtle)]">
                        SyncLab Help Center · v{HELP_APP_VERSION}.
                      </p>
                    </>
                  )}
                </TabsContent>

                {/* KEYBOARD SHORTCUTS */}
                <TabsContent value="shortcuts">
                  <HelpShortcutsSection />
                </TabsContent>

                {/* VIDEO TUTORIALS (Real Case Studies recordings) */}
                <TabsContent value="videos" className="space-y-4">
                  <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
                    Choose a case study to follow a recorded experiment. Use chapters to jump to a
                    step or read the transcript where available.
                  </p>
                  <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 flex-1 sm:max-w-sm">
                      <SearchInput
                        value={videoFilter}
                        onChange={(e) => setVideoFilter(e.target.value)}
                        onClear={() => setVideoFilter('')}
                        placeholder="Filter recorded walkthroughs…"
                        aria-label="Filter video tutorials"
                      />
                    </div>
                    <Button asChild size="sm" variant="outline">
                      <Link to="/case-studies">Open Case Studies Studio</Link>
                    </Button>
                  </div>

                  {filteredVideos.length === 0 ? (
                    <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-6">
                      <EmptyState
                        icon="play"
                        title="No matching video tutorials"
                        description="Try clearing your filter or browsing Case Studies Studio."
                      />
                    </Card>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 @xl/help:grid-cols-2 @4xl/help:grid-cols-3">
                      {filteredVideos.map((video) => (
                        <HelpVideoCard
                          key={video.slug}
                          video={video}
                          showDescription
                          showMetaBadges
                        />
                      ))}
                    </div>
                  )}
                </TabsContent>

                {/* GLOSSARY */}
                <TabsContent value="glossary" className="space-y-4">
                  <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
                    Search by term or meaning. Try “pending” to find out where an edit waits before
                    it reaches the server.
                  </p>
                  <div className="min-w-0 sm:max-w-sm">
                    <SearchInput
                      value={glossaryFilter}
                      onChange={(e) => setGlossaryFilter(e.target.value)}
                      onClear={() => setGlossaryFilter('')}
                      placeholder="Filter glossary terms…"
                      aria-label="Filter glossary"
                    />
                  </div>
                  <Card className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
                    {filteredGlossary.length === 0 && (
                      <div role="status" className="p-5 text-sm">
                        No matching terms. Try a shorter phrase or clear the filter.
                      </div>
                    )}
                    {filteredGlossary.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col gap-2 px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-base font-bold text-[var(--foreground)]">
                            {item.term}
                          </p>
                          <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
                            {item.definition}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {item.relatedArticleId ? (
                            <Button
                              size="compact"
                              variant="ghost"
                              onClick={() => {
                                if (item.relatedArticleId) openArticle(item.relatedArticleId);
                              }}
                            >
                              Read guide
                            </Button>
                          ) : null}
                          {item.studioPath ? (
                            <Button asChild size="compact" variant="outline">
                              <Link to={item.studioPath}>Open</Link>
                            </Button>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </Card>
                </TabsContent>

                {/* FAQs */}
                <TabsContent value="faqs" className="space-y-4">
                  <p className="text-sm leading-relaxed text-[var(--foreground-muted)]">
                    Choose a question for a quick answer. Each answer links to a guide with examples
                    or steps to follow.
                  </p>
                  <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-4 py-2 sm:px-5">
                    <div className="divide-y divide-[var(--border)]">
                      {HELP_FAQS.map((faq) => (
                        <Accordion key={faq.id} title={faq.question} variant="settings">
                          <div className="space-y-2 pb-1">
                            <p className="text-base leading-relaxed text-[var(--foreground-secondary)]">
                              {faq.answer}
                            </p>
                            {faq.relatedArticleId ? (
                              <Button
                                size="compact"
                                variant="ghost"
                                onClick={() => {
                                  if (faq.relatedArticleId) openArticle(faq.relatedArticleId);
                                }}
                              >
                                Read related guide
                                <Icon name="arrowRight" size={12} />
                              </Button>
                            ) : null}
                          </div>
                        </Accordion>
                      ))}
                    </div>
                  </Card>
                </TabsContent>

                {/* RELEASE NOTES */}
                <TabsContent value="release-notes" className="space-y-4">
                  {HELP_RELEASE_NOTES.map((note) => (
                    <Card
                      key={note.version}
                      className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-mono text-base font-bold text-[var(--foreground)]">
                          {note.version}
                        </h3>
                        <Badge tone="success" size="compact">
                          {note.label}
                        </Badge>
                      </div>
                      <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--foreground-secondary)]">
                        {note.highlights.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    </Card>
                  ))}
                </TabsContent>
              </Tabs>
            )}
          </div>
        </>
      )}
    </PageLayout>
  );
}
