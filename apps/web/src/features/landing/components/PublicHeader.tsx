import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link, useNavigate } from 'react-router';
import {
  Avatar,
  Badge,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  Sheet,
  SheetContent,
  SheetTrigger,
  ThemeSwitcher,
  SyncLabLogo,
  cn,
  useTheme,
} from '@synclab/ui';
import { useAuth } from '../../auth/providers/AuthProvider';
import {
  DEVELOPER_NAV_GROUPS,
  GITHUB_REPO_URL,
  PRODUCT_NAV_GROUPS,
  SOLUTIONS_NAV_GROUPS,
  type PublicNavGroup,
} from '../data/navigation-config';
import '../styles/landing.css';

type NavSheetId = 'product' | 'solutions' | 'developers';

interface NavSheetConfig {
  readonly id: NavSheetId;
  readonly label: string;
  readonly groups: readonly PublicNavGroup[];
  readonly columns: 1 | 2 | 3;
}

const DESKTOP_SHEETS: readonly NavSheetConfig[] = [
  { id: 'product', label: 'Product', groups: PRODUCT_NAV_GROUPS, columns: 3 },
  { id: 'solutions', label: 'Solutions', groups: SOLUTIONS_NAV_GROUPS, columns: 1 },
  { id: 'developers', label: 'Developers', groups: DEVELOPER_NAV_GROUPS, columns: 2 },
];

/**
 * Compact 64px editorial public header with smooth hover-triggered full-width sheets (NAV-001..006).
 * Preserves click/keyboard toggling, Escape dismissal, focus return, and zero body scroll-lock shifts.
 */
export function PublicHeader() {
  const navigate = useNavigate();
  const { resolvedTheme, setMode } = useTheme();
  const { status, accessMode, identity, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [openMobileGroup, setOpenMobileGroup] = useState<string | null>(null);
  const [activeSheet, setActiveSheet] = useState<NavSheetId | null>(null);

  const headerRef = useRef<HTMLElement | null>(null);
  const triggerRefs = useRef<Record<NavSheetId, HTMLButtonElement | null>>({
    product: null,
    solutions: null,
    developers: null,
  });
  const clickedSheet = useRef<NavSheetId | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const openSheet = useCallback(
    (id: NavSheetId) => {
      clearCloseTimer();
      clickedSheet.current = null;
      setActiveSheet(id);
    },
    [clearCloseTimer],
  );

  const scheduleClose = useCallback(() => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setActiveSheet(null);
      closeTimerRef.current = null;
    }, 140);
  }, [clearCloseTimer]);

  const closeImmediately = useCallback(() => {
    clearCloseTimer();
    setActiveSheet(null);
  }, [clearCloseTimer]);

  useEffect(() => {
    return () => clearCloseTimer();
  }, [clearCloseTimer]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!mobileOpen || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(min-width: 1024px)');
    if (mq.matches) {
      setMobileOpen(false);
      return undefined;
    }
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mobileOpen]);

  useEffect(() => {
    if (!activeSheet) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const prev = triggerRefs.current[activeSheet];
        closeImmediately();
        prev?.focus();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        closeImmediately();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [activeSheet, closeImmediately]);

  const go = (to: string) => {
    setMobileOpen(false);
    closeImmediately();
    void navigate(to);
  };

  const toggleTheme = () => setMode(resolvedTheme === 'dark' ? 'light' : 'dark');
  const isAuthReady = status !== 'initializing';
  const isSignedIn = isAuthReady && accessMode === 'authenticated' && Boolean(identity);
  const currentSheet = DESKTOP_SHEETS.find((s) => s.id === activeSheet) ?? null;

  const mobileSections = [
    { id: 'Product', groups: PRODUCT_NAV_GROUPS },
    { id: 'Solutions', groups: SOLUTIONS_NAV_GROUPS },
    { id: 'Developers', groups: DEVELOPER_NAV_GROUPS },
  ];

  return (
    <header
      ref={headerRef}
      onPointerLeave={scheduleClose}
      onPointerEnter={clearCloseTimer}
      className={cn(
        'sticky top-0 z-40 transition-colors duration-200',
        scrolled || activeSheet
          ? 'border-b border-[var(--border)] bg-[var(--background)]'
          : 'border-b border-transparent bg-[var(--background)]',
      )}
    >
      <div className="sl-container flex h-16 items-center justify-between gap-4">
        {/* Left: Brand + Desktop hover-sheet navigation */}
        <div className="flex min-w-0 items-center gap-6 lg:gap-8">
          <Link
            to="/"
            onClick={closeImmediately}
            aria-label="SyncLab home"
            id="public-home"
            className="inline-flex shrink-0 items-center rounded-[var(--radius-compact)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]"
          >
            <SyncLabLogo size={22} variant="monochrome" />
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
            {DESKTOP_SHEETS.map((sheet) => {
              const isOpen = activeSheet === sheet.id;
              return (
                <button
                  key={sheet.id}
                  ref={(el) => {
                    triggerRefs.current[sheet.id] = el;
                  }}
                  type="button"
                  aria-expanded={isOpen}
                  aria-haspopup="menu"
                  aria-controls={`nav-sheet-${sheet.id}`}
                  onPointerEnter={(event) => {
                    if (event.pointerType === 'mouse') openSheet(sheet.id);
                  }}
                  onClick={(event) => {
                    if (isOpen && (event.detail === 0 || clickedSheet.current === sheet.id)) {
                      closeImmediately();
                      return;
                    }
                    openSheet(sheet.id);
                    clickedSheet.current = sheet.id;
                  }}
                  className={cn(
                    'inline-flex h-9 items-center gap-1 rounded-[var(--radius-button)] px-3 text-[0.875rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                    isOpen
                      ? 'bg-[var(--surface-hover)] text-[var(--foreground)]'
                      : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                  )}
                >
                  <span>{sheet.label}</span>
                  <Icon
                    name="chevronDown"
                    size={14}
                    className={cn(
                      'opacity-75 transition-transform duration-200',
                      isOpen && 'rotate-180 opacity-100',
                    )}
                  />
                </button>
              );
            })}
            <Link
              to="/docs"
              onPointerEnter={scheduleClose}
              onClick={closeImmediately}
              className="inline-flex h-9 items-center rounded-[var(--radius-button)] px-3 text-[0.875rem] font-medium text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              Docs
            </Link>
          </nav>
        </div>

        {/* Right: Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <a
            href={GITHUB_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="SyncLab repository on GitHub"
            className="hidden h-9 items-center gap-1.5 rounded-[var(--radius-button)] px-3 text-[0.875rem] font-medium text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] md:inline-flex"
          >
            <Icon name="github" size={17} />
            <span className="hidden xl:inline">GitHub</span>
            <Icon name="externalLink" size={13} className="hidden opacity-70 xl:inline" />
          </a>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <Icon name={resolvedTheme === 'dark' ? 'sun' : 'moon'} size={16} />
          </button>

          {/* Auth-aware action controls (hidden while initializing to prevent flash — NAV-005) */}
          {isAuthReady ? (
            isSignedIn && identity ? (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => go('/overview')}
                  className="sl-hero-cta hidden h-9 rounded-full px-4 sm:inline-flex"
                >
                  Open workspace
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      aria-label="Account menu"
                      className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-1.5 pr-2.5 text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)]"
                    >
                      <Avatar name={identity.displayName} size="sm" />
                      <span className="hidden max-w-[6.5rem] truncate md:inline">
                        {identity.displayName}
                      </span>
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuItem onSelect={() => go('/overview')}>
                      <Icon name="dashboard" size={15} /> Overview
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => go('/account')}>
                      <Icon name="user" size={15} /> Account
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      destructive
                      onSelect={() => {
                        void signOut().then(() => go('/'));
                      }}
                    >
                      <Icon name="arrowLeft" size={15} /> Sign out
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </>
            ) : (
              <>
                <Link
                  to="/auth/sign-in"
                  className="sl-hero-cta hidden h-9 items-center gap-1.5 rounded-full border border-[var(--border-strong)] px-4 text-[0.875rem] font-medium text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:inline-flex"
                >
                  Sign in
                </Link>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => go('/overview')}
                  className="sl-hero-cta hidden h-9 rounded-full px-4 sm:inline-flex"
                >
                  Launch app
                </Button>
              </>
            )
          ) : (
            <span className="hidden h-9 w-24 sm:inline-block" aria-hidden="true" />
          )}

          {/* Mobile sheet navigation */}
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <button
                type="button"
                aria-label="Open navigation menu"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-strong)] text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)] lg:hidden"
              >
                <Icon name="menu" size={18} />
              </button>
            </SheetTrigger>
            <SheetContent
              side="right"
              overlayClassName="lg:hidden"
              className="w-[min(25rem,95%)] bg-[var(--background)] lg:hidden"
              bodyClassName="px-5 py-6"
              title={
                <span className="flex flex-wrap items-center gap-3">
                  <SyncLabLogo size={23} />
                  <Badge tone="neutral" size="compact">
                    Alpha
                  </Badge>
                </span>
              }
              footer={
                <div className="flex w-full gap-2">
                  {isAuthReady && !isSignedIn && (
                    <Button
                      variant="outline"
                      size="lg"
                      className="flex-1 rounded-full"
                      onClick={() => go('/auth/sign-in')}
                    >
                      Sign in
                    </Button>
                  )}
                  <Button
                    size="lg"
                    className="flex-[1.4] rounded-full"
                    onClick={() => go('/overview')}
                    trailingIcon={<Icon name="arrowRight" size={16} />}
                  >
                    {isSignedIn ? 'Open workspace' : 'Launch app'}
                  </Button>
                </div>
              }
            >
              <nav aria-label="Mobile navigation">
                <div className="grid grid-cols-2 gap-3 pb-6">
                  <Link
                    to="/docs"
                    onClick={() => setMobileOpen(false)}
                    className="group flex flex-col gap-4 rounded-[var(--radius-panel)] bg-[var(--secondary)] p-4 text-sm font-medium transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)]"
                  >
                    <Icon name="book" size={21} />
                    <span className="flex items-center justify-between">
                      Docs
                      <Icon
                        name="arrowRight"
                        size={14}
                        className="motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] group-hover:translate-x-0.5"
                      />
                    </span>
                  </Link>
                  <a
                    href={GITHUB_REPO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex flex-col gap-4 rounded-[var(--radius-panel)] bg-[var(--secondary)] p-4 text-sm font-medium transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)]"
                  >
                    <Icon name="github" size={21} />
                    <span className="flex items-center justify-between">
                      GitHub
                      <Icon
                        name="externalLink"
                        size={14}
                        className="motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                      />
                    </span>
                  </a>
                </div>
                <div className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                  {mobileSections.map((section) => {
                    const isOpen = openMobileGroup === section.id;
                    return (
                      <Collapsible
                        key={section.id}
                        open={isOpen}
                        onOpenChange={(next) => setOpenMobileGroup(next ? section.id : null)}
                      >
                        <CollapsibleTrigger asChild>
                          <button
                            type="button"
                            className="flex w-full items-center justify-between py-4 text-lg tracking-tight font-semibold text-[var(--foreground)] transition-colors duration-[var(--duration-fast)] hover:text-[var(--foreground-secondary)]"
                          >
                            <span>{section.id}</span>
                            <Icon
                              name="add"
                              size={20}
                              className={cn(
                                'motion-safe:transition-transform motion-safe:duration-[var(--duration-overlay)] motion-safe:ease-[var(--ease-enter)]',
                                isOpen && 'rotate-45',
                              )}
                            />
                          </button>
                        </CollapsibleTrigger>
                        <CollapsibleContent className="ui-collapsible-content">
                          <div className="space-y-3 pb-3">
                            {section.groups.map((group) => (
                              <div key={group.heading} className="space-y-1">
                                <p className="mb-2 text-xs font-medium text-[var(--foreground-muted)]">
                                  {group.heading}
                                </p>
                                {group.items.map((item) => (
                                  <Link
                                    key={item.to}
                                    to={item.to}
                                    onClick={() => setMobileOpen(false)}
                                    className="group flex min-h-11 items-center gap-3 rounded-[var(--radius-navigation)] px-2 py-2 text-sm text-[var(--foreground-secondary)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                                  >
                                    <Icon
                                      name={item.icon}
                                      size={17}
                                      className="text-[var(--foreground-muted)] transition-colors duration-[var(--duration-fast)] group-hover:text-[var(--foreground)]"
                                    />
                                    <span className="flex-1 font-medium">{item.label}</span>
                                    <Icon
                                      name="arrowRight"
                                      size={14}
                                      className="text-[var(--foreground-muted)] motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] group-hover:translate-x-0.5 group-hover:text-[var(--foreground)]"
                                    />
                                  </Link>
                                ))}
                              </div>
                            ))}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    );
                  })}
                </div>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
                  Appearance <ThemeSwitcher />
                </div>
                <p className="mt-5 text-xs text-[var(--foreground-muted)]">
                  v0.1.0-alpha.1 · Local prerelease
                </p>
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>

      {/* Smooth hover-triggered full-width editorial sheet (desktop) */}
      <AnimatePresence>
        {currentSheet ? (
          <>
            {/* Soft dimmed backdrop below sheet without locking body scroll */}
            <motion.div
              key="nav-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={closeImmediately}
              onPointerEnter={scheduleClose}
              aria-hidden="true"
              className="fixed inset-x-0 top-16 bottom-0 z-30 hidden bg-[var(--overlay-scrim)] lg:block"
            />
            <motion.div
              key="nav-sheet-panel"
              id={`nav-sheet-${currentSheet.id}`}
              role="menu"
              aria-label={`${currentSheet.label} navigation`}
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onPointerEnter={clearCloseTimer}
              onPointerLeave={scheduleClose}
              className="absolute inset-x-0 top-full z-40 hidden max-h-[calc(100dvh-4.25rem)] overflow-y-auto border-b border-[var(--border)] bg-[var(--background)] shadow-[var(--shadow-popover)] lg:block"
            >
              <div className="sl-container py-7">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={currentSheet.id}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                    className={cn(
                      'grid gap-8',
                      currentSheet.columns === 3
                        ? 'grid-cols-3'
                        : currentSheet.columns === 2
                          ? 'max-w-4xl grid-cols-2'
                          : 'max-w-xl grid-cols-1',
                    )}
                  >
                    {currentSheet.groups.map((group) => (
                      <div key={group.heading} className="min-w-0 space-y-3">
                        <p className="px-3 font-mono text-[0.6875rem] font-medium tracking-[0.08em] text-[var(--foreground-subtle)] uppercase">
                          {group.heading}
                        </p>
                        <div className="space-y-1">
                          {group.items.map((item) => (
                            <button
                              key={item.to}
                              type="button"
                              role="menuitem"
                              onClick={() => go(item.to)}
                              className="group flex w-full items-start gap-3 rounded-[var(--radius-navigation)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:bg-[var(--surface-hover)] focus-visible:outline-none"
                            >
                              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--card)] text-[var(--foreground-muted)] transition-colors group-hover:border-[var(--border-strong)] group-hover:text-[var(--foreground)]">
                                <Icon name={item.icon} size={16} />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex items-center gap-1.5 text-[0.875rem] font-medium leading-tight text-[var(--foreground)]">
                                  <span>{item.label}</span>
                                  <Icon
                                    name="arrowRight"
                                    size={12}
                                    className="opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-60"
                                  />
                                </span>
                                <span className="mt-0.5 block text-[0.75rem] leading-snug text-[var(--foreground-muted)]">
                                  {item.description}
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </motion.div>
                </AnimatePresence>
              </div>
            </motion.div>
          </>
        ) : null}
      </AnimatePresence>
    </header>
  );
}
