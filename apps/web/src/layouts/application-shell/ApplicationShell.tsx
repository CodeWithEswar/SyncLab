import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Outlet, useLocation, useNavigate } from 'react-router';
import {
  Avatar,
  Badge,
  Breadcrumb,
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
  IconButton,
  Kbd,
  LoadingState,
  Separator,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  SyncLabLogo,
  SyncLabMark,
  Tooltip,
  useSidebar,
  useTheme,
  useToast,
} from '@synclab/ui';
import { type AppCommand } from '../../app/registry/commands';
import {
  LOCAL_WORKSPACE,
  NAVIGATION_GROUPS,
  findRouteByPath,
  getAvailableRoutes,
  getPlannedRoutes,
  getRouteBreadcrumbs,
} from '../../app/registry/routes';
import { isMacPlatform } from '../../app/registry/shortcuts';
import { CommandPalette } from '../../components/command-palette/CommandPalette';
import { KeyboardShortcutsDialog } from '../../components/help/KeyboardShortcutsDialog';
import { ApplicationStatusBar } from '../../components/status-bar/ApplicationStatusBar';
import type { WebConfig } from '../../env';
import { useAuth } from '../../features/auth/providers/AuthProvider';
import { apiRequest, type WorkspaceSummaryDto } from '../../features/workspaces/workspace-api';
import { useApiHealth, type ApiHealthResult } from '../../hooks/useApiHealth';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { usePreferencesStore } from '../../stores/preferences-store';

export interface ShellOutletContext {
  readonly config: WebConfig;
  readonly apiHealth: ApiHealthResult;
  readonly openCommandPalette: () => void;
  readonly openShortcutsDialog: () => void;
}

function SidebarInner({
  config,
  isDev,
  onOpenShortcuts,
}: {
  readonly config: WebConfig;
  readonly isDev: boolean;
  readonly onOpenShortcuts: () => void;
}) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { open, mobileOpen, setMobileOpen } = useSidebar();
  const { accessMode, identity, getAccessToken } = useAuth();
  const isCollapsedDesktop = !open && !mobileOpen;
  const [roadmapOpen, setRoadmapOpen] = useState(false);

  const workspacesQuery = useQuery({
    queryKey: ['workspaces', identity?.userId ?? 'anon'],
    enabled: accessMode === 'authenticated' && Boolean(identity?.userId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) return [];
      const res = await apiRequest<{ workspaces: WorkspaceSummaryDto[] }>(
        config.VITE_API_BASE_URL,
        '/v1/workspaces',
        token,
        { signal },
      );
      return res.workspaces;
    },
  });

  const activeWorkspaceSlug = useMemo(() => {
    const match = /^\/w\/([^/]+)/.exec(pathname);
    return match?.[1] ? decodeURIComponent(match[1]) : null;
  }, [pathname]);

  const activeWorkspace = useMemo(
    () =>
      activeWorkspaceSlug
        ? (workspacesQuery.data ?? []).find((w) => w.slug === activeWorkspaceSlug)
        : undefined,
    [activeWorkspaceSlug, workspacesQuery.data],
  );

  const availableRoutes = useMemo(
    () => getAvailableRoutes(isDev).filter((route) => route.showInNavigation),
    [isDev],
  );
  const plannedRoutes = useMemo(() => getPlannedRoutes(), []);
  const collapsedNavGroups = usePreferencesStore((state) => state.collapsedNavGroups);
  const toggleNavGroup = usePreferencesStore((state) => state.toggleNavGroup);
  const activeRouteGroup = findRouteByPath(pathname, isDev)?.group ?? null;

  const handleNavigate = useCallback(
    (path: string) => {
      if (pathname !== path) {
        void navigate(path);
      }
      setMobileOpen(false);
    },
    [navigate, pathname, setMobileOpen],
  );

  return (
    <>
      <SidebarHeader className="h-[3.25rem] justify-center">
        <div
          className={
            isCollapsedDesktop
              ? 'flex h-full items-center justify-center'
              : 'flex h-full items-center gap-2 px-3'
          }
        >
          <button
            type="button"
            onClick={() => handleNavigate('/overview')}
            aria-label="SyncLab overview"
            className="flex min-w-0 items-center gap-2 rounded-[var(--radius-sm)] p-1 focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
          >
            {isCollapsedDesktop ? <SyncLabMark size={22} /> : <SyncLabLogo size={22} />}
          </button>
        </div>
      </SidebarHeader>

      {/* Workspace switcher — sibling below SidebarHeader so top seam stays pixel-aligned at 52px */}
      {!isCollapsedDesktop ? (
        <div className="shrink-0 border-b border-[var(--border)] px-3 py-2.5">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Switch workspace"
                className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--background)] px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--surface-hover)]"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium text-[var(--foreground)]">
                    {accessMode === 'authenticated'
                      ? (activeWorkspace?.name ?? 'Select workspace')
                      : LOCAL_WORKSPACE.name}
                  </span>
                  <span className="block truncate font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                    {accessMode === 'authenticated'
                      ? activeWorkspace
                        ? `${activeWorkspace.type} · ${activeWorkspace.role}`
                        : 'cloud workspaces'
                      : accessMode === 'guest'
                        ? 'guest (local)'
                        : 'local mode'}
                  </span>
                </span>
                <Icon name="chevronDown" size={13} className="text-[var(--foreground-muted)]" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-60">
              {accessMode === 'authenticated' ? (
                <>
                  {(workspacesQuery.data ?? []).length > 0 ? (
                    (workspacesQuery.data ?? []).map((ws) => (
                      <DropdownMenuItem
                        key={ws.id}
                        onSelect={() => handleNavigate(`/w/${encodeURIComponent(ws.slug)}`)}
                      >
                        <span className="min-w-0 flex-1 truncate">{ws.name}</span>
                        <span className="font-mono text-[0.625rem] text-[var(--foreground-subtle)]">
                          {ws.role}
                        </span>
                      </DropdownMenuItem>
                    ))
                  ) : (
                    <div className="px-2.5 py-2 text-[0.6875rem] text-[var(--foreground-muted)]">
                      {workspacesQuery.isLoading
                        ? 'Loading workspaces…'
                        : workspacesQuery.isError
                          ? 'Unable to reach workspace API.'
                          : 'No workspaces yet.'}
                    </div>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => handleNavigate('/workspaces')}>
                    <Icon name="database" size={14} /> All workspaces
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => handleNavigate('/workspaces/new')}>
                    <Icon name="add" size={14} /> New workspace
                  </DropdownMenuItem>
                </>
              ) : (
                <>
                  <div className="px-2.5 py-2">
                    <p className="text-xs font-medium text-[var(--foreground)]">
                      {LOCAL_WORKSPACE.name}
                    </p>
                    <p className="mt-1 text-[0.6875rem] leading-relaxed text-[var(--foreground-muted)]">
                      {accessMode === 'guest'
                        ? 'Guest sessions are isolated locally from private workspaces.'
                        : 'Sign in with Google to access multi-tenant cloud workspaces.'}
                    </p>
                  </div>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => handleNavigate('/auth/sign-in')}>
                    <Icon name="shield" size={14} /> Sign in with Google
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}

      <SidebarContent>
        {NAVIGATION_GROUPS.map((group) => {
          const items = availableRoutes.filter((route) => route.group === group.id);
          if (items.length === 0) return null;
          const isGroupOpen =
            isCollapsedDesktop ||
            group.id === activeRouteGroup ||
            !collapsedNavGroups.includes(group.id);
          return (
            <SidebarGroup key={group.id}>
              {isCollapsedDesktop ? (
                <>
                  <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
                  <SidebarMenu>
                    {items.map((route) => (
                      <SidebarMenuItem key={route.id}>
                        <SidebarMenuButton
                          active={pathname === route.path}
                          icon={<Icon name={route.icon} size={16} />}
                          tooltip={
                            route.access === 'authenticated' && accessMode !== 'authenticated'
                              ? `${route.label} (sign in required)`
                              : route.label
                          }
                          onClick={() => handleNavigate(route.path)}
                        >
                          {route.label}
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </>
              ) : (
                <Collapsible
                  open={isGroupOpen}
                  onOpenChange={() => {
                    if (group.id !== activeRouteGroup) {
                      toggleNavGroup(group.id);
                    }
                  }}
                >
                  <CollapsibleTrigger asChild>
                    <button
                      type="button"
                      aria-expanded={isGroupOpen}
                      className="flex w-full items-center justify-between rounded-[var(--radius-xs)] px-2.5 py-1 font-mono text-[0.6875rem] font-medium tracking-[0.06em] text-[var(--foreground-subtle)] uppercase transition-colors hover:text-[var(--foreground-muted)]"
                    >
                      <span>{group.label}</span>
                      <Icon name={isGroupOpen ? 'chevronDown' : 'arrowRight'} size={11} />
                    </button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-0.5">
                    <SidebarMenu>
                      {items.map((route) => (
                        <SidebarMenuItem key={route.id}>
                          <SidebarMenuButton
                            active={pathname === route.path}
                            icon={<Icon name={route.icon} size={15} />}
                            tooltip={
                              route.access === 'authenticated' && accessMode !== 'authenticated'
                                ? `${route.label} (sign in required)`
                                : route.label
                            }
                            badge={
                              route.access === 'authenticated' && accessMode !== 'authenticated' ? (
                                <Icon
                                  name="lock"
                                  size={12}
                                  label="Sign in required"
                                  className="text-[var(--foreground-subtle)]"
                                />
                              ) : undefined
                            }
                            onClick={() => handleNavigate(route.path)}
                          >
                            {route.label}
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </SidebarMenu>
                  </CollapsibleContent>
                </Collapsible>
              )}
            </SidebarGroup>
          );
        })}

        {!isCollapsedDesktop && plannedRoutes.length > 0 ? (
          <SidebarGroup>
            <Collapsible open={roadmapOpen} onOpenChange={setRoadmapOpen}>
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded-[var(--radius-xs)] px-2.5 py-1 font-mono text-[0.6875rem] font-medium tracking-[0.06em] text-[var(--foreground-subtle)] uppercase hover:text-[var(--foreground-muted)]"
                >
                  <span>Planned Modules ({plannedRoutes.length})</span>
                  <Icon name={roadmapOpen ? 'chevronUp' : 'chevronDown'} size={12} />
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-1 space-y-0.5 px-2.5">
                {plannedRoutes.map((route) => (
                  <div
                    key={route.id}
                    className="flex items-center justify-between gap-2 py-1 text-xs text-[var(--foreground-subtle)]"
                  >
                    <span className="inline-flex min-w-0 items-center gap-2">
                      <Icon name={route.icon} size={13} />
                      <span className="truncate">{route.label}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[0.625rem]">
                      {route.plannedPhase ?? 'Planned'}
                    </span>
                  </div>
                ))}
              </CollapsibleContent>
            </Collapsible>
          </SidebarGroup>
        ) : null}
      </SidebarContent>

      <SidebarFooter className={isCollapsedDesktop ? 'justify-center px-0' : ''}>
        {!isCollapsedDesktop ? (
          <div className="flex w-full items-center justify-between gap-2 px-0.5">
            <Badge tone="neutral">0.1.0-alpha.1</Badge>
            <button
              type="button"
              onClick={onOpenShortcuts}
              className="text-xs text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
            >
              Shortcuts
            </button>
          </div>
        ) : (
          <Tooltip side="right" content="Keyboard shortcuts">
            <IconButton
              aria-label="Keyboard shortcuts"
              icon={<Icon name="command" size={14} />}
              onClick={onOpenShortcuts}
              className="h-6 w-6"
            />
          </Tooltip>
        )}
      </SidebarFooter>
    </>
  );
}

/**
 * Persistent SyncLab application shell uniting Sidebar, Header, Main Outlet,
 * StatusBar, CommandPalette, KeyboardShortcutsDialog, and mobile Sheet nav.
 */
export function ApplicationShell({ config }: { readonly config: WebConfig }) {
  const isDev = import.meta.env.DEV;
  const location = useLocation();
  const navigate = useNavigate();
  const { mode, resolvedTheme, setMode } = useTheme();
  const { notify } = useToast();
  const { accessMode, identity, isConfigured, signOut } = useAuth();

  const sidebarCollapsed = usePreferencesStore((state) => state.sidebarCollapsed);
  const sidebarWidth = usePreferencesStore((state) => state.sidebarWidth);
  const setSidebarCollapsed = usePreferencesStore((state) => state.setSidebarCollapsed);
  const setSidebarWidth = usePreferencesStore((state) => state.setSidebarWidth);
  const toggleSidebar = usePreferencesStore((state) => state.toggleSidebar);
  const resetPanelLayout = usePreferencesStore((state) => state.resetPanelLayout);
  const recentRouteIds = usePreferencesStore((state) => state.recentRouteIds);
  const recordRecentRoute = usePreferencesStore((state) => state.recordRecentRoute);

  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const apiHealth = useApiHealth(config.VITE_API_BASE_URL);
  const activeRoute = findRouteByPath(location.pathname, isDev);
  const breadcrumbs = useMemo(
    () => getRouteBreadcrumbs(location.pathname, isDev),
    [location.pathname, isDev],
  );

  // Close mobile nav, reset content scroll on route change, record recent route & update title.
  useEffect(() => {
    setMobileNavOpen(false);
    const mainEl = document.getElementById('main-content');
    if (mainEl) {
      mainEl.scrollTop = 0;
    }
    if (activeRoute) {
      recordRecentRoute(activeRoute.id);
      document.title = `${activeRoute.label} — ${config.VITE_APP_NAME}`;
    } else {
      const leaf = breadcrumbs[breadcrumbs.length - 1]?.label ?? 'Not Found';
      document.title = `${leaf} — ${config.VITE_APP_NAME}`;
    }
  }, [activeRoute, breadcrumbs, config.VITE_APP_NAME, location.pathname, recordRecentRoute]);

  const openCommandPalette = useCallback(() => setCommandOpen(true), []);
  const toggleCommandPalette = useCallback(() => setCommandOpen((prev) => !prev), []);
  const openShortcutsDialog = useCallback(() => setShortcutsOpen(true), []);

  useKeyboardShortcuts({
    onToggleCommandPalette: toggleCommandPalette,
    onToggleSidebar: toggleSidebar,
  });

  const commands = useMemo<readonly AppCommand[]>(() => {
    const mod = isMacPlatform() ? '⌘' : 'Ctrl';
    const routes = getAvailableRoutes(isDev);
    const navCommands: AppCommand[] = routes.map((route) => ({
      id: `nav-${route.id}`,
      title: `Go to ${route.label}`,
      description: route.description,
      ...(route.keywords !== undefined ? { keywords: route.keywords } : {}),
      category: route.devOnly ? 'Developer' : 'Navigation',
      icon: route.icon,
      isAvailable: () => true,
      execute: () => {
        if (location.pathname !== route.path) {
          void navigate(route.path);
        }
      },
    }));

    const recentCommands: AppCommand[] = recentRouteIds
      .filter((id) => id !== activeRoute?.id)
      .map((id) => routes.find((route) => route.id === id))
      .filter((route): route is NonNullable<typeof route> => Boolean(route))
      .slice(0, 3)
      .map((route) => ({
        id: `recent-${route.id}`,
        title: `Return to ${route.label}`,
        category: 'Recent',
        icon: route.icon,
        isAvailable: () => true,
        execute: () => {
          void navigate(route.path);
        },
      }));

    return [
      ...recentCommands,
      ...navCommands,
      {
        id: 'theme-dark',
        title: 'Switch to dark theme',
        keywords: ['appearance', 'graphite', 'dark', 'mode'],
        category: 'Appearance',
        icon: 'moon',
        isAvailable: () => mode !== 'dark',
        execute: () => setMode('dark'),
      },
      {
        id: 'theme-light',
        title: 'Switch to light theme',
        keywords: ['appearance', 'light', 'mode'],
        category: 'Appearance',
        icon: 'sun',
        isAvailable: () => mode !== 'light',
        execute: () => setMode('light'),
      },
      {
        id: 'theme-system',
        title: 'Use system theme',
        keywords: ['appearance', 'os', 'system'],
        category: 'Appearance',
        icon: 'system',
        isAvailable: () => mode !== 'system',
        execute: () => setMode('system'),
      },
      {
        id: 'workspace-toggle-sidebar',
        title: sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar',
        keywords: ['layout', 'navigation', 'panel'],
        category: 'Workspace',
        icon: sidebarCollapsed ? 'arrowRight' : 'arrowLeft',
        shortcutKeys: [mod, 'B'],
        isAvailable: () => true,
        execute: () => toggleSidebar(),
      },
      {
        id: 'workspace-reset-layout',
        title: 'Reset workspace panel layout',
        keywords: ['layout', 'resize', 'default'],
        category: 'Workspace',
        icon: 'refresh',
        isAvailable: () => true,
        execute: () => {
          resetPanelLayout();
          notify({
            id: 'layout-reset',
            title: 'Workspace layout reset',
            variant: 'info',
          });
        },
      },
      {
        id: 'help-shortcuts',
        title: 'Keyboard shortcuts',
        keywords: ['help', 'keys', 'hotkeys'],
        category: 'Help',
        icon: 'command',
        isAvailable: () => true,
        execute: () => setShortcutsOpen(true),
      },
    ];
  }, [
    activeRoute?.id,
    isDev,
    location.pathname,
    mode,
    navigate,
    notify,
    recentRouteIds,
    resetPanelLayout,
    setMode,
    sidebarCollapsed,
    toggleSidebar,
  ]);

  const outletContext = useMemo<ShellOutletContext>(
    () => ({
      config,
      apiHealth,
      openCommandPalette,
      openShortcutsDialog,
    }),
    [apiHealth, config, openCommandPalette, openShortcutsDialog],
  );

  const modifierKey = isMacPlatform() ? '⌘' : 'Ctrl';

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[var(--z-tooltip)] focus:rounded-[var(--radius-sm)] focus:bg-[var(--primary)] focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-[var(--primary-foreground)]"
      >
        Skip to content
      </a>

      <SidebarProvider
        open={!sidebarCollapsed}
        onOpenChange={(isOpen) => setSidebarCollapsed(!isOpen)}
        width={sidebarWidth}
        onWidthChange={setSidebarWidth}
        mobileOpen={mobileNavOpen}
        onMobileOpenChange={setMobileNavOpen}
      >
        <Sidebar>
          <SidebarInner config={config} isDev={isDev} onOpenShortcuts={openShortcutsDialog} />
        </Sidebar>

        <SidebarInset>
          <header className="sticky top-0 z-[var(--z-header)] flex h-[3.25rem] shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--background)]/95 px-3 backdrop-blur-sm sm:px-4">
            <div className="flex min-w-0 items-center gap-2">
              <SidebarTrigger />
              <Separator orientation="vertical" className="h-4" />
              <Breadcrumb items={breadcrumbs} className="truncate" />
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={openCommandPalette}
                aria-label="Open command palette"
                leadingIcon={<Icon name="search" size={13} />}
                className="hidden sm:inline-flex"
              >
                <span>Search</span>
                <Kbd className="ml-1 h-4 px-1 text-[0.625rem]">{modifierKey}K</Kbd>
              </Button>
              <IconButton
                aria-label="Open command palette"
                icon={<Icon name="search" size={15} />}
                onClick={openCommandPalette}
                className="sm:hidden"
              />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton
                    aria-label="Change theme"
                    icon={<Icon name={resolvedTheme === 'light' ? 'sun' : 'moon'} size={15} />}
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setMode('dark')}>
                    <Icon name="moon" size={14} />
                    <span className="flex-1">Dark</span>
                    {mode === 'dark' ? <Icon name="check" size={13} /> : null}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setMode('light')}>
                    <Icon name="sun" size={14} />
                    <span className="flex-1">Light</span>
                    {mode === 'light' ? <Icon name="check" size={13} /> : null}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setMode('system')}>
                    <Icon name="system" size={14} />
                    <span className="flex-1">System</span>
                    {mode === 'system' ? <Icon name="check" size={13} /> : null}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <IconButton
                aria-label="Help and shortcuts"
                icon={<Icon name="info" size={15} />}
                onClick={() => void navigate('/help')}
              />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Account menu"
                    className="inline-flex h-[var(--control-sm)] items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)]"
                  >
                    {accessMode === 'authenticated' && identity ? (
                      <>
                        <Avatar name={identity.displayName} size="sm" />
                        <span className="hidden max-w-[7rem] truncate sm:inline">
                          {identity.displayName}
                        </span>
                      </>
                    ) : accessMode === 'guest' ? (
                      <>
                        <Badge tone="warning">Guest</Badge>
                      </>
                    ) : (
                      <span>Sign in</span>
                    )}
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  {accessMode === 'authenticated' && identity ? (
                    <>
                      <div className="px-2.5 py-2">
                        <p className="truncate text-xs font-medium text-[var(--foreground)]">
                          {identity.displayName}
                        </p>
                        <p className="font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                          {identity.provider}
                        </p>
                      </div>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => void navigate('/account')}>
                        <Icon name="shield" size={14} /> Account & security
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void navigate('/settings')}>
                        <Icon name="settings" size={14} /> Preferences
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        destructive
                        onSelect={() => {
                          void signOut().then(
                            () => void navigate('/auth/sign-in', { replace: true }),
                          );
                        }}
                      >
                        <Icon name="arrowLeft" size={14} /> Sign out
                      </DropdownMenuItem>
                    </>
                  ) : accessMode === 'guest' ? (
                    <>
                      <div className="px-2.5 py-2">
                        <p className="text-xs font-medium text-[var(--foreground)]">Guest mode</p>
                        <p className="mt-0.5 text-[0.6875rem] text-[var(--foreground-muted)]">
                          Isolated locally from private workspaces.
                        </p>
                      </div>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={() => void navigate('/auth/sign-in')}>
                        <Icon name="shield" size={14} /> Sign in
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void navigate('/settings')}>
                        <Icon name="settings" size={14} /> Preferences
                      </DropdownMenuItem>
                    </>
                  ) : (
                    <>
                      <DropdownMenuItem onSelect={() => void navigate('/auth/sign-in')}>
                        <Icon name="shield" size={14} />
                        {isConfigured ? 'Sign in with Google' : 'Sign in / Guest mode'}
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => void navigate('/settings')}>
                        <Icon name="settings" size={14} /> Preferences
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </header>

          <main
            id="main-content"
            className="scrollbar-premium scrollbar-stable min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain focus:outline-none"
          >
            <Suspense
              fallback={
                <div className="p-6">
                  <LoadingState label="Loading route…" />
                </div>
              }
            >
              <Outlet context={outletContext} />
            </Suspense>
          </main>

          <ApplicationStatusBar
            apiHealth={apiHealth.state}
            resolvedTheme={resolvedTheme}
            isDev={isDev}
            onRefreshHealth={apiHealth.check}
          />
        </SidebarInset>
      </SidebarProvider>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} commands={commands} />
      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </>
  );
}
