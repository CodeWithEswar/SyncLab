import { SDK_VERSION } from '@synclab/sdk';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Icon,
  IconButton,
  Kbd,
  Select,
  Sheet,
  SheetContent,
  SyncLabLogo,
  ThemeSwitcher,
  Tooltip,
  cn,
} from '@synclab/ui';
import {
  DOCS_CHANGELOG_URL,
  DOCS_GITHUB_REPO,
  DOCS_GROUPS,
  DOCS_ISSUES_URL,
  DOCS_SECTIONS,
  findDocsArticle,
  findDocsPageByPath,
  getDocsCoverageSummary,
  type DocsNavItem,
} from './docs-registry';
import { isPageVisibleInSidebar } from './docs-visibility';
import { DocsSearchDialog } from './DocsSearchDialog';
import { FloatingMobileToc } from './FloatingMobileToc';
import type { DocsGroup, DocsInternalNavItem, DocsSearchEntry } from './docs-types';
import './docs.css';

const DOCS_SIDEBAR_STORAGE_KEY = 'synclab-docs-sidebar-collapsed';

function readStoredCollapsed(): boolean {
  try {
    return localStorage.getItem(DOCS_SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export interface DocsOutletContext {
  readonly scrollContainerRef: React.RefObject<HTMLElement | null>;
  readonly openSearch: () => void;
  readonly scrollToHeading: (id: string) => void;
}

/**
 * Collapsible sidebar category list with a single smoothly animated active branch rail
 * aligned pixel-for-pixel to the active link's vertical center.
 */
function DocsTreeGroupList({
  items,
  activePath,
  onNavigate,
}: {
  readonly items: readonly DocsNavItem[];
  readonly activePath: string | undefined;
  readonly onNavigate: () => void;
}) {
  const listRef = useRef<HTMLUListElement | null>(null);
  const activeItemRef = useRef<HTMLLIElement | null>(null);
  const [branchHeight, setBranchHeight] = useState<number>(0);
  const hasActive = useMemo(
    () => items.some((it) => it.kind === 'page' && it.path === activePath),
    [items, activePath],
  );

  useLayoutEffect(() => {
    const update = () => {
      const activeEl = activeItemRef.current;
      if (!hasActive || !activeEl) {
        setBranchHeight(0);
        return;
      }
      const center = activeEl.offsetTop + activeEl.offsetHeight / 2;
      setBranchHeight(Math.max(16, Math.round(center)));
    };
    update();

    activeItemRef.current?.scrollIntoView?.({ block: 'nearest' });
    const listEl = listRef.current;
    if (!listEl || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(update);
    ro.observe(listEl);
    return () => ro.disconnect();
  }, [hasActive, activePath, items]);

  return (
    <ul ref={listRef} className="docs-tree-list mt-1 space-y-0.5">
      <span
        aria-hidden="true"
        className="docs-tree-active-path"
        style={{
          height: `${branchHeight}px`,
          opacity: hasActive && branchHeight > 0 ? 1 : 0,
        }}
      />
      {items.map((item) => {
        if (item.kind === 'external') {
          return (
            <li key={item.id} className="docs-tree-item">
              <a
                href={item.href}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-8 items-center justify-between gap-2 rounded-[var(--radius-navigation)] px-2.5 py-1.5 text-[0.8125rem] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Icon name={item.icon} size={15} className="shrink-0" />
                  <span className="truncate">{item.title}</span>
                </span>
                <Icon name="externalLink" size={12} className="shrink-0 opacity-50" />
              </a>
            </li>
          );
        }

        const active = item.path === activePath;
        const isPlanned = item.status === 'planned';
        return (
          <li key={item.id} ref={active ? activeItemRef : undefined} className="docs-tree-item">
            <Link
              to={item.path}
              onClick={onNavigate}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'flex min-h-8 items-center justify-between gap-2 rounded-[var(--radius-navigation)] px-2.5 py-1.5 text-[0.8125rem] transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]',
                active
                  ? 'bg-[var(--surface-elevated)] font-medium text-[var(--foreground)]'
                  : isPlanned
                    ? 'text-[var(--foreground-subtle)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground-secondary)]'
                    : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
              )}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon
                  name={item.icon}
                  size={15}
                  className={cn(
                    'shrink-0',
                    active
                      ? 'text-[var(--interactive-foreground)]'
                      : isPlanned
                        ? 'opacity-55'
                        : 'text-[var(--foreground-muted)]',
                  )}
                />
                <span className="truncate">{item.title}</span>
              </span>
              {isPlanned ? (
                <span
                  title="Planned documentation page"
                  className="size-1.5 shrink-0 rounded-full bg-[var(--border-strong)]"
                  aria-label="(planned)"
                />
              ) : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Standalone Expo-inspired Documentation Shell (Phase 40-R10).
 * Completely independent from ApplicationShell — never loads private workspace
 * data, SQLite workers, sync coordinators, or Realtime subscriptions.
 */
interface DocsCollection {
  label?: string;
  home?: string;
  article: DocsInternalNavItem;
  groups: readonly DocsGroup[];
  search: readonly DocsSearchEntry[];
  children: React.ReactNode;
}

export function DocsLayout({ collection }: { collection?: DocsCollection } = {}) {
  const groups = collection?.groups ?? DOCS_GROUPS;
  const current = collection?.article;

  const { pathname } = useLocation();
  const navigate = useNavigate();
  const matchedPage = useMemo(() => current ?? findDocsPageByPath(pathname), [pathname, current]);
  const article = useMemo(() => current ?? findDocsArticle(pathname), [pathname, current]);
  const coverage = useMemo(() => getDocsCoverageSummary(), []);
  const headings = useMemo(() => matchedPage?.headings ?? [], [matchedPage]);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(readStoredCollapsed);
  const [activeHeadingId, setActiveHeadingId] = useState<string>(headings[0]?.id ?? '');
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isScrollable, setIsScrollable] = useState(false);
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const [tocIndicator, setTocIndicator] = useState<{
    top: number;
    height: number;
    visible: boolean;
  }>({ top: 0, height: 0, visible: false });
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(groups.map((g) => [g.id, g.defaultExpanded])),
  );

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const tocListRef = useRef<HTMLUListElement | null>(null);
  const tocItemRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const manualTargetRef = useRef<{ id: string; until: number } | null>(null);
  const manualLockTimerRef = useRef<number | null>(null);

  const toggleSidebarCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;

      try {
        localStorage.setItem(DOCS_SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Storage is optional.
      }
      return next;
    });
  }, []);

  // Keep browser document title aligned with the active docs page.
  useEffect(() => {
    const prevTitle = document.title;
    document.title = matchedPage
      ? `${matchedPage.title} | SyncLab Docs`
      : 'Not found | SyncLab Docs';
    return () => {
      document.title = prevTitle;
    };
  }, [matchedPage]);

  // Global Ctrl/Cmd+K shortcut scoped to docs shell.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !event.isComposing &&
        !event.shiftKey &&
        !event.altKey &&
        (event.ctrlKey || event.metaKey) &&
        event.key.toLowerCase() === 'k'
      ) {
        event.preventDefault();

        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-close mobile nav sheet when expanding to desktop width.
  useEffect(() => {
    if (
      !mobileNavOpen ||
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    ) {
      return undefined;
    }
    const mq = window.matchMedia('(min-width: 1024px)');
    if (mq.matches) {
      setMobileNavOpen(false);
      return undefined;
    }
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileNavOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mobileNavOpen]);

  // Reset article scroll (or scroll to URL hash), active heading, and auto-expand active group.
  const { hash } = useLocation();
  useEffect(() => {
    const activeGroup = groups.find((g) =>
      g.items.some((i) => i.kind === 'page' && i.path === article.path),
    );
    if (activeGroup) {
      setOpenGroups((prev) => (prev[activeGroup.id] ? prev : { ...prev, [activeGroup.id]: true }));
    }
    manualTargetRef.current = null;
    if (manualLockTimerRef.current !== null) {
      window.clearTimeout(manualLockTimerRef.current);
      manualLockTimerRef.current = null;
    }
    const root = mainScrollRef.current;
    if (hash && (!current || headings.some((h) => h.id === hash.slice(1)))) {
      const targetId = hash.slice(1);
      const go = () => {
        const el = document.getElementById(targetId);
        if (el && root) {
          const offset =
            el.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - 20;
          if (typeof root.scrollTo === 'function') {
            root.scrollTo({ top: Math.max(0, offset), behavior: 'instant' });
          } else {
            root.scrollTop = Math.max(0, offset);
          }
          setActiveHeadingId(targetId);
          return true;
        }
        return false;
      };
      setMobileTocOpen(false);
      if (go() || !root) return;
      const observer = new MutationObserver(() => {
        if (go()) observer.disconnect();
      });
      observer.observe(root, { childList: true, subtree: true });
      return () => observer.disconnect();
    }
    if (root) {
      if (typeof root.scrollTo === 'function') {
        root.scrollTo({ top: 0 });
      } else {
        root.scrollTop = 0;
      }
    }
    setActiveHeadingId(headings[0]?.id ?? '');
    setScrollProgress(0);
    setMobileTocOpen(false);
    return undefined;
  }, [article.path, headings, hash, groups, current]);

  // Accurate scroll-position spy + reading progress tracker rooted at the docs article container.
  useEffect(() => {
    const root = mainScrollRef.current;
    if (!root) return undefined;

    let rafId = 0;

    const compute = () => {
      rafId = 0;
      const maxScroll = Math.max(0, root.scrollHeight - root.clientHeight);
      const scrollable = maxScroll > 4;
      setIsScrollable(scrollable);
      setScrollProgress(scrollable ? Math.min(1, Math.max(0, root.scrollTop / maxScroll)) : 0);

      if (headings.length === 0) return;

      const lock = manualTargetRef.current;
      if (lock && Date.now() < lock.until) {
        setActiveHeadingId(lock.id);
        return;
      }

      const present = headings
        .map((h) => ({ id: h.id, el: document.getElementById(h.id) }))
        .filter((item): item is { id: string; el: HTMLElement } => item.el !== null);
      if (present.length === 0) return;

      const first = present[0];
      const last = present[present.length - 1];
      if (!first || !last) return;

      if (root.scrollTop <= 8) {
        setActiveHeadingId(first.id);
        return;
      }

      if (scrollable && root.scrollTop + root.clientHeight >= root.scrollHeight - 24) {
        setActiveHeadingId(last.id);
        return;
      }

      const rootTop = root.getBoundingClientRect().top;
      const activationOffset = Math.min(140, Math.max(88, root.clientHeight * 0.22));
      let nextActive = first.id;
      for (const item of present) {
        const relativeTop = item.el.getBoundingClientRect().top - rootTop;
        if (relativeTop <= activationOffset) {
          nextActive = item.id;
        } else {
          break;
        }
      }
      setActiveHeadingId(nextActive);
    };

    const scheduleCompute = () => {
      if (rafId === 0) {
        rafId = window.requestAnimationFrame(compute);
      }
    };

    const releaseLock = () => {
      manualTargetRef.current = null;
      if (manualLockTimerRef.current !== null) {
        window.clearTimeout(manualLockTimerRef.current);
        manualLockTimerRef.current = null;
      }
    };

    compute();
    root.addEventListener('scroll', scheduleCompute, { passive: true });
    root.addEventListener('wheel', releaseLock, { passive: true });
    root.addEventListener('touchstart', releaseLock, { passive: true });
    root.addEventListener('pointerdown', releaseLock, { passive: true });
    window.addEventListener('resize', scheduleCompute, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(scheduleCompute);
      resizeObserver.observe(root);
      if (root.firstElementChild) {
        resizeObserver.observe(root.firstElementChild);
      }
    }

    let mutationObserver: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        if (resizeObserver && root.firstElementChild) {
          resizeObserver.observe(root.firstElementChild);
        }
        scheduleCompute();
      });
      mutationObserver.observe(root, { childList: true, subtree: true });
    }

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      root.removeEventListener('scroll', scheduleCompute);
      root.removeEventListener('wheel', releaseLock);
      root.removeEventListener('touchstart', releaseLock);
      root.removeEventListener('pointerdown', releaseLock);
      window.removeEventListener('resize', scheduleCompute);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [article, headings]);

  // Measure sliding rail indicator geometry for the active TOC link.
  useEffect(() => {
    const updateIndicator = () => {
      const btn = activeHeadingId ? tocItemRefs.current[activeHeadingId] : null;
      const list = tocListRef.current;
      if (!btn || !list) {
        setTocIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      const nextTop = btn.offsetTop + 4;
      const nextHeight = Math.max(16, btn.offsetHeight - 8);
      setTocIndicator({ top: nextTop, height: nextHeight, visible: true });
    };

    updateIndicator();
    const list = tocListRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(updateIndicator);
    ro.observe(list);
    return () => ro.disconnect();
  }, [activeHeadingId, headings]);

  useEffect(() => {
    return () => {
      if (manualLockTimerRef.current !== null) {
        window.clearTimeout(manualLockTimerRef.current);
      }
    };
  }, []);

  const scrollToHeading = useCallback(
    (id: string) => {
      const el = document.getElementById(id);
      const root = mainScrollRef.current;
      if (!el || !root) return;
      const reduced =
        document.documentElement.dataset['motion'] === 'reduce' ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const offset =
        el.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop - 20;
      const nextTop = Math.max(0, offset);
      manualTargetRef.current = { id, until: Date.now() + (reduced ? 120 : 650) };
      if (manualLockTimerRef.current !== null) {
        window.clearTimeout(manualLockTimerRef.current);
      }
      manualLockTimerRef.current = window.setTimeout(
        () => {
          manualTargetRef.current = null;
          manualLockTimerRef.current = null;
        },
        reduced ? 150 : 680,
      );
      if (current) {
        void navigate({ hash: '#' + id }, { replace: true, preventScrollReset: true });
      }
      setActiveHeadingId(id);
      setMobileTocOpen(false);
      if (typeof root.scrollTo === 'function') {
        root.scrollTo({ top: nextTop, behavior: reduced ? 'auto' : 'smooth' });
      } else {
        root.scrollTop = nextTop;
      }
    },
    [current, navigate],
  );

  const scrollToTop = useCallback(() => {
    if (current && hash) void navigate({ hash: '' }, { replace: true, preventScrollReset: true });
    const root = mainScrollRef.current;
    if (!root) return;
    manualTargetRef.current = null;
    const reduced =
      document.documentElement.dataset['motion'] === 'reduce' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (typeof root.scrollTo === 'function') {
      root.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    } else {
      root.scrollTop = 0;
    }
    if (headings[0]?.id) {
      setActiveHeadingId(headings[0].id);
    }
  }, [headings, current, hash, navigate]);

  const progressPercent = Math.round(scrollProgress * 100);

  const handleNavigate = useCallback(
    (to: string) => {
      setMobileNavOpen(false);
      void navigate(to);
    },
    [navigate],
  );

  const editUrl = article.sourceFile
    ? `${DOCS_GITHUB_REPO}/blob/main/${article.sourceFile}`
    : DOCS_GITHUB_REPO;

  const sidebarContent = (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 space-y-3 border-b border-[var(--border)] p-3.5">
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search documentation"
          className="flex h-9 w-full items-center gap-2 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--background)] px-3 text-xs text-[var(--foreground-muted)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ring)]"
        >
          <Icon name="search" size={14} />
          <span className="flex-1 truncate text-left">
            {current
              ? collection?.label
                ? 'Search SDK…'
                : 'Search design system…'
              : 'Search docs…'}
          </span>
          <Kbd className="hidden sm:inline-flex">Ctrl K</Kbd>
        </button>

        {current ? null : (
          <>
            {' '}
            <div
              className="grid grid-cols-6 gap-1"
              role="navigation"
              aria-label="Documentation sections"
            >
              {DOCS_SECTIONS.map((sec) => {
                const active = article.section === sec.id;
                return (
                  <Tooltip key={sec.id} content={sec.label}>
                    <button
                      type="button"
                      onClick={() => handleNavigate(sec.to)}
                      aria-label={sec.label}
                      aria-current={active ? 'true' : undefined}
                      className={cn(
                        'grid h-9 w-full place-items-center rounded-[var(--radius-navigation)] border transition-colors',
                        active
                          ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)] text-[var(--interactive-foreground)]'
                          : 'border-transparent text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                      )}
                    >
                      <Icon name={sec.icon} size={17} />
                    </button>
                  </Tooltip>
                );
              })}
            </div>
            <Select
              aria-label="Documentation version"
              value="current"
              onValueChange={() => {
                // Only the current workspace prerelease exists.
              }}
              options={[{ value: 'current', label: 'Current (' + SDK_VERSION + ')' }]}
            />
          </>
        )}
      </div>

      <nav
        aria-label="Documentation navigation"
        className="scrollbar-auto-hide min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3.5"
      >
        {groups.map((group) => {
          const isOpen = openGroups[group.id] ?? group.defaultExpanded;
          const visibleItems = group.items.filter(
            (item) => item.kind === 'external' || isPageVisibleInSidebar(item.status),
          );
          if (visibleItems.length === 0) return null;
          return (
            <Collapsible
              key={group.id}
              open={isOpen}
              onOpenChange={(next) => setOpenGroups((prev) => ({ ...prev, [group.id]: next }))}
            >
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-center justify-between rounded-[var(--radius-navigation)] px-2.5 py-1 text-[0.6875rem] font-semibold tracking-[0.06em] text-[var(--foreground-subtle)] uppercase hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
                >
                  <span className="truncate">{group.title}</span>
                  <Icon
                    name="chevronDown"
                    size={13}
                    className={cn(
                      'shrink-0 motion-safe:transition-transform',
                      !isOpen && '-rotate-90',
                    )}
                  />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="ui-collapsible-content">
                <DocsTreeGroupList
                  items={visibleItems}
                  activePath={matchedPage?.path}
                  onNavigate={() => setMobileNavOpen(false)}
                />
              </CollapsibleContent>
            </Collapsible>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-[var(--border)] px-3 py-2 text-xs">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <p className="min-w-0 truncate px-1 font-mono text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums">
            {current
              ? (collection?.label ?? 'Design System')
              : `${coverage.published} published · ${coverage.totalCategories} categories`}
          </p>
          <div className="flex shrink-0 items-center gap-1 text-[var(--foreground-muted)]">
            {current ? (
              <Tooltip content="Documentation">
                <Link
                  to="/docs"
                  aria-label="Documentation"
                  className="inline-flex size-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Icon name="book" size={15} />
                </Link>
              </Tooltip>
            ) : null}
            <Tooltip content="GitHub repository">
              <a
                href={DOCS_GITHUB_REPO}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub repository"
                className="inline-flex size-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="github" size={15} />
              </a>
            </Tooltip>
            <Tooltip content="Report issue">
              <a
                href={DOCS_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Report issue"
                className="inline-flex size-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="alert" size={15} />
              </a>
            </Tooltip>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div
      className={cn('docs-shell', current && 'design-docs', collection?.label && 'sdk-docs')}
      data-sidebar-collapsed={collapsed ? 'true' : 'false'}
    >
      <a
        href="#docs-article-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--z-tooltip)] focus:rounded-[var(--radius-button)] focus:bg-[var(--primary)] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-[var(--primary-foreground)]"
      >
        Skip to documentation content
      </a>

      <header className="flex h-[var(--docs-header-height)] w-full min-w-0 shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--sidebar)] px-3 sm:gap-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <IconButton
            aria-label="Open documentation navigation"
            icon={<Icon name="menu" size={18} />}
            onClick={() => setMobileNavOpen(true)}
            className="h-9 w-9 shrink-0 rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--sidebar)] lg:hidden"
          />
          <IconButton
            aria-label={
              collapsed ? 'Expand documentation sidebar' : 'Collapse documentation sidebar'
            }
            icon={<Icon name={collapsed ? 'sidebarOpen' : 'sidebarClose'} size={17} />}
            onClick={toggleSidebarCollapsed}
            className="hidden h-9 w-9 shrink-0 rounded-[var(--radius-icon-button)] lg:inline-flex"
          />
          <Link
            to={current ? (collection?.home ?? '/dev/design-system') : '/docs'}
            className="inline-flex h-9 min-w-0 items-center gap-2 rounded-[var(--radius-navigation)] px-1 sm:gap-2.5 sm:px-1.5 focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
          >
            <SyncLabLogo size={20} className="shrink-0 sm:hidden" />
            <SyncLabLogo size={22} className="hidden shrink-0 sm:inline-flex" />
            <span className="hidden text-[var(--border-strong)] sm:inline" aria-hidden="true">
              /
            </span>
            <span className="hidden items-center gap-1.5 text-sm font-medium text-[var(--foreground-muted)] sm:inline-flex">
              <Icon name="book" size={15} />
              {current ? (collection?.label ?? 'Design System') : 'Docs'}
            </span>
          </Link>
        </div>

        <nav
          aria-label="Documentation header"
          className="flex shrink-0 items-center gap-1.5 sm:gap-2"
        >
          <Link
            to="/docs"
            className="hidden h-9 items-center rounded-[var(--radius-button)] px-3 text-[0.8125rem] font-medium whitespace-nowrap text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)] md:inline-flex"
          >
            Documentation
          </Link>
          {import.meta.env.DEV && !current && (
            <Link className="hidden text-xs px-2 xl:block" to="/dev/design-system">
              Design System
            </Link>
          )}
          <a
            href={DOCS_CHANGELOG_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden h-9 items-center rounded-[var(--radius-button)] px-3 text-[0.8125rem] font-medium whitespace-nowrap text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] md:inline-flex"
          >
            Changelog
          </a>
          <a
            href={DOCS_GITHUB_REPO}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="SyncLab on GitHub"
            className="hidden h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:grid"
          >
            <Icon name="github" size={16} />
          </a>
          <IconButton
            aria-label="Search documentation"
            icon={<Icon name="search" size={16} />}
            onClick={() => setSearchOpen(true)}
            className={cn(
              'h-9 w-9 shrink-0 rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--sidebar)]',
              !collapsed && 'lg:hidden',
            )}
          />
          <div className="hidden h-9 items-center sm:flex">
            <ThemeSwitcher />
          </div>
          <Button
            variant="primary"
            size="sm"
            onClick={() => handleNavigate('/overview')}
            className="h-9 shrink-0 rounded-[var(--radius-button)] px-3 text-[0.8125rem] font-semibold whitespace-nowrap sm:px-4"
          >
            Open<span className="sr-only sm:not-sr-only"> workspace</span>
          </Button>
        </nav>
      </header>

      <div className="docs-viewport">
        <aside
          aria-label="Documentation sidebar"
          aria-hidden={collapsed}
          inert={collapsed}
          className="docs-sidebar hidden border-r border-[var(--border)] bg-[var(--sidebar)] lg:block"
        >
          <div className="docs-sidebar-inner">{sidebarContent}</div>
        </aside>

        <main
          id="docs-article-main"
          ref={mainScrollRef}
          tabIndex={-1}
          className="docs-main scrollbar-premium focus:outline-none"
        >
          <div
            className={cn(
              'mx-auto w-full px-4 pt-4 pb-6 sm:px-8 sm:py-9 lg:px-10',
              collection?.label ? 'max-w-[65rem]' : 'max-w-[49rem]',
            )}
          >
            {collection?.children ?? (
              <Outlet
                context={
                  {
                    scrollContainerRef: mainScrollRef,
                    openSearch: () => setSearchOpen(true),
                    scrollToHeading,
                  } satisfies DocsOutletContext
                }
              />
            )}
          </div>
        </main>

        <aside
          aria-label="On this page"
          className="docs-toc scrollbar-auto-hide hidden border-l border-[var(--border)] bg-[var(--background)] px-4 py-8 xl:block"
        >
          <div className="space-y-4">
            <div className="space-y-2.5 px-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-mono text-[0.6875rem] font-semibold tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
                  <Icon name="hierarchy" size={13} />
                  On this page
                </span>
                {isScrollable ? (
                  <span
                    aria-label={`Reading progress ${progressPercent} percent`}
                    className="font-mono text-[0.6875rem] font-medium text-[var(--foreground-muted)] tabular-nums"
                  >
                    {progressPercent}%
                  </span>
                ) : null}
              </div>
              <div
                aria-hidden="true"
                className="h-0.5 w-full overflow-hidden rounded-full bg-[var(--border)]"
              >
                <div
                  className="h-full w-full origin-left rounded-full bg-[var(--interactive-outline)] motion-safe:transition-transform motion-safe:duration-150 motion-safe:ease-out"
                  style={{ transform: `scaleX(${isScrollable ? scrollProgress : 0})` }}
                />
              </div>
            </div>

            {headings.length > 0 ? (
              <ul
                ref={tocListRef}
                className="relative ml-1 space-y-0.5 border-l border-[var(--border)]"
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-px top-0 w-[2px] rounded-full bg-[var(--interactive-outline)] motion-safe:transition-[transform,height,opacity] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]"
                  style={{
                    transform: `translateY(${tocIndicator.top}px)`,
                    height: `${tocIndicator.height}px`,
                    opacity: tocIndicator.visible ? 1 : 0,
                  }}
                />
                {headings.map((h) => {
                  const active = activeHeadingId === h.id;
                  return (
                    <li key={h.id} className="pl-2">
                      <Tooltip content={h.text} side="left">
                        <button
                          ref={(el) => {
                            tocItemRefs.current[h.id] = el;
                          }}
                          type="button"
                          aria-current={active ? 'location' : undefined}
                          onClick={() => scrollToHeading(h.id)}
                          className={cn(
                            'block w-full cursor-pointer truncate rounded-[var(--radius-navigation)] py-1.5 pr-3 text-left text-[0.8125rem] leading-snug transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]',
                            h.level === 3 ? 'pl-5 text-xs' : 'pl-3',
                            active
                              ? 'bg-[var(--selected-background)]/45 font-medium text-[var(--interactive-foreground)]'
                              : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                          )}
                        >
                          {h.text}
                        </button>
                      </Tooltip>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="px-1 text-xs text-[var(--foreground-muted)]">
                No sections on this page.
              </p>
            )}

            <div className="space-y-0.5 border-t border-[var(--border)] pt-3 text-[0.8125rem] text-[var(--foreground-muted)]">
              <a
                href={editUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-8 items-center justify-between gap-2 rounded-[var(--radius-navigation)] px-2 transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Icon name="edit" size={14} />
                  <span>Edit this page</span>
                </span>
                <Icon name="externalLink" size={12} className="opacity-50" />
              </a>
              <a
                href={DOCS_ISSUES_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-8 items-center justify-between gap-2 rounded-[var(--radius-navigation)] px-2 transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
              >
                <span className="inline-flex items-center gap-2">
                  <Icon name="alert" size={14} />
                  <span>Report doc issue</span>
                </span>
                <Icon name="externalLink" size={12} className="opacity-50" />
              </a>
              <button
                type="button"
                onClick={scrollToTop}
                className={cn(
                  'flex min-h-8 w-full cursor-pointer items-center gap-2 rounded-[var(--radius-navigation)] px-2 text-left transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]',
                  scrollProgress > 0.05 && 'text-[var(--foreground-secondary)]',
                )}
              >
                <Icon name="chevronUp" size={14} />
                <span>Back to top</span>
              </button>
            </div>

            <div className="border-t border-[var(--border)] px-2 pt-3">
              <button
                type="button"
                onClick={scrollToTop}
                className="text-xs text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              >
                v{SDK_VERSION} · Local prerelease
              </button>
            </div>
          </div>
        </aside>
      </div>

      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent
          side="left"
          title={
            <span className="inline-flex items-center gap-2">
              <SyncLabLogo size={20} />
              <span className="text-sm font-medium text-[var(--foreground-muted)]">
                {current ? (collection?.label ?? 'Design System') : 'Docs'}
              </span>
            </span>
          }
          overlayClassName="lg:hidden"
          className="w-[min(18.5rem,86vw)] bg-[var(--sidebar)] lg:hidden"
          bodyClassName="p-0 overflow-hidden"
          footer={
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-xs font-medium text-[var(--foreground-muted)]">Appearance</span>
              <ThemeSwitcher />
            </div>
          }
        >
          {sidebarContent}
        </SheetContent>
      </Sheet>

      <FloatingMobileToc
        headings={headings}
        activeHeadingId={activeHeadingId}
        open={mobileTocOpen}
        onOpenChange={setMobileTocOpen}
        onSelectHeading={scrollToHeading}
        scrollProgress={scrollProgress}
        isScrollable={isScrollable}
        articleKey={article.path}
      />

      <DocsSearchDialog
        entries={collection?.search}
        open={searchOpen}
        onOpenChange={setSearchOpen}
        onSelect={handleNavigate}
      />
    </div>
  );
}
