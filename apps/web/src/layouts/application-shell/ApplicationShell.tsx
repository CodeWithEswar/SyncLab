import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useIsFetching, useQuery } from '@tanstack/react-query';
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
  OfflineState,
  RefreshIndicator,
  useDelayedLoading,
  RouteSkeleton,
  Separator,
  type RouteSkeletonVariant,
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
  ThemeSwitcher,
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
import {
  resolveUserAvatar,
  useAvatarPreferences,
} from '../../features/account/useAvatarPreferences';
import { useAuth } from '../../features/auth/providers/AuthProvider';
import { CreateWorkspaceDialog } from '../../features/workspaces/CreateWorkspaceDialog';
import { NotificationInboxPopover } from '../../features/notifications/NotificationInboxPopover';
import { useNotificationRealtimeSync } from '../../features/notifications/useNotifications';
import { SyncedWorkspaceAvatar } from '../../features/workspaces/SyncedWorkspaceAvatar';
import { apiRequest, type WorkspaceSummaryDto } from '../../features/workspaces/workspace-api';
import { useApiHealth, type ApiHealthResult } from '../../hooks/useApiHealth';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { usePreferencesStore } from '../../stores/preferences-store';

export interface ShellOutletContext {
  readonly config: WebConfig;
  readonly apiHealth: ApiHealthResult;
  readonly openCommandPalette: () => void;
  readonly openShortcutsDialog: () => void;
  readonly openCreateWorkspaceDialog: () => void;
}

function resolveRouteSkeletonVariant(pathname: string): RouteSkeletonVariant {
  if (pathname.includes('/datasets')) return 'datasets';
  if (pathname.includes('/devices')) return 'devices';
  if (pathname.includes('/operations') || pathname.includes('/queues')) return 'operations';
  if (
    pathname.includes('/playground') ||
    pathname.includes('/network') ||
    pathname.includes('/chaos')
  ) {
    return 'playground';
  }
  if (pathname.includes('/conflicts') || pathname.includes('/crdt')) return 'conflicts';
  if (pathname.includes('/benchmarks') || pathname.includes('/performance')) return 'benchmarks';
  if (pathname.includes('/settings') || pathname.includes('/account')) return 'settings';
  if (pathname.includes('/docs')) return 'docs';
  if (pathname.startsWith('/w/')) return 'detail';
  return 'overview';
}

function useBrowserOnline(): boolean {
  const [online, setOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine !== false,
  );
  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);
  return online;
}

function SidebarInner({
  config,
  isDev,
  onOpenShortcuts,
  onOpenCreateWorkspace,
}: {
  readonly config: WebConfig;
  readonly isDev: boolean;
  readonly onOpenShortcuts: () => void;
  readonly onOpenCreateWorkspace: () => void;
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
      <SidebarHeader className="hidden h-[3.25rem] justify-center md:flex">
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
              <Button
                variant="outline"
                size="sm"
                aria-label={`${accessMode === 'authenticated' ? (activeWorkspace?.name ?? 'Select workspace') : LOCAL_WORKSPACE.name} — Choose workspace`}
                className="h-auto min-h-[3.25rem] w-full justify-between rounded-[var(--radius-xl)] border-[var(--border-strong)] bg-[var(--card)] px-2.5 py-2 text-left [&>span]:w-full"
              >
                <SyncedWorkspaceAvatar
                  workspaceId={
                    accessMode === 'authenticated' && activeWorkspace
                      ? activeWorkspace.id
                      : LOCAL_WORKSPACE.id
                  }
                  name={
                    accessMode === 'authenticated'
                      ? (activeWorkspace?.name ?? 'Select workspace')
                      : LOCAL_WORKSPACE.name
                  }
                  avatarConfig={
                    accessMode === 'authenticated' && activeWorkspace
                      ? activeWorkspace.avatarConfig
                      : undefined
                  }
                  size="default"
                />
                <span className="min-w-0 flex-1 space-y-0.5">
                  <span className="block truncate leading-tight font-medium text-[var(--foreground)]">
                    {accessMode === 'authenticated'
                      ? (activeWorkspace?.name ?? 'Select workspace')
                      : LOCAL_WORKSPACE.name}
                  </span>
                  <span className="block truncate font-mono text-[0.6875rem] leading-tight text-[var(--foreground-subtle)]">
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
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              className="w-[max(15rem,var(--radix-dropdown-menu-trigger-width))] max-w-[calc(100vw-2rem)] rounded-[var(--radius-xxl)] p-2"
            >
              {accessMode === 'authenticated' ? (
                <>
                  {(workspacesQuery.data ?? []).length > 0 ? (
                    (workspacesQuery.data ?? []).map((ws) => (
                      <DropdownMenuItem
                        key={ws.id}
                        className="gap-2.5 rounded-[var(--radius-xl)] px-2.5 py-2"
                        onSelect={() => handleNavigate(`/w/${encodeURIComponent(ws.slug)}`)}
                      >
                        <SyncedWorkspaceAvatar
                          workspaceId={ws.id}
                          name={ws.name}
                          avatarConfig={ws.avatarConfig}
                          size="xs"
                        />
                        <span className="min-w-0 flex-1 truncate">{ws.name}</span>
                        {activeWorkspace?.id === ws.id ? (
                          <Icon
                            name="check"
                            size={14}
                            className="text-[var(--interactive-foreground)]"
                          />
                        ) : null}
                        <Badge size="compact">{ws.role}</Badge>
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
                  <DropdownMenuItem
                    className="rounded-[var(--radius-xl)] px-3"
                    onSelect={() => handleNavigate('/workspaces')}
                  >
                    <Icon name="database" size={14} /> All workspaces
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="rounded-[var(--radius-xl)] px-3"
                    onSelect={() => {
                      setMobileOpen(false);
                      onOpenCreateWorkspace();
                    }}
                  >
                    <Icon name="add" size={14} /> New workspace
                  </DropdownMenuItem>
                </>
              ) : (
                <>
                  <div className="relative overflow-hidden rounded-[var(--radius-xl)] bg-[var(--sidebar)] p-3">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0"
                      style={{
                        backgroundImage:
                          'radial-gradient(circle, color-mix(in srgb, var(--foreground) 18%, transparent) 1px, transparent 1px)',
                        backgroundSize: '10px 10px',
                        maskImage:
                          'linear-gradient(270deg, rgb(0 0 0 / 0.9) 0%, rgb(0 0 0 / 0.45) 38%, transparent 78%)',
                        WebkitMaskImage:
                          'linear-gradient(270deg, rgb(0 0 0 / 0.9) 0%, rgb(0 0 0 / 0.45) 38%, transparent 78%)',
                      }}
                    />
                    <div className="relative z-10">
                      <div className="flex items-center gap-2.5">
                        <span className="grid size-7 shrink-0 place-items-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)]">
                          <Icon name="database" size={14} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-xs font-semibold text-[var(--foreground)]">
                              {LOCAL_WORKSPACE.name}
                            </p>
                            <Badge
                              tone="neutral"
                              size="compact"
                              className="shrink-0 bg-[var(--surface)]"
                            >
                              {accessMode === 'guest' ? 'Guest' : 'Local'}
                            </Badge>
                          </div>
                        </div>
                      </div>
                      <p className="mt-2 text-[0.6875rem] leading-relaxed text-[var(--foreground-muted)]">
                        {accessMode === 'guest'
                          ? 'Guest sessions are isolated locally from private workspaces.'
                          : 'Sign in with Google to access multi-tenant cloud workspaces.'}
                      </p>
                    </div>
                  </div>
                  <div className="mt-2">
                    <DropdownMenuItem
                      onSelect={() => handleNavigate('/auth/sign-in')}
                      className="group min-h-10 justify-between rounded-[2.25rem] bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition-colors data-[highlighted]:bg-[var(--primary-hover)] data-[highlighted]:text-[var(--primary-foreground)]"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Icon name="signIn" size={14} />
                        <span>Sign in with Google</span>
                      </span>
                      <Icon
                        name="arrowRight"
                        size={13}
                        className="opacity-80 motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] group-hover:translate-x-0.5 group-data-[highlighted]:translate-x-0.5"
                      />
                    </DropdownMenuItem>
                  </div>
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
                      className="flex w-full items-center justify-between rounded-[var(--radius-lg)] px-3 py-2 text-xs font-semibold tracking-tight text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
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
                  className="flex w-full items-center justify-between rounded-[var(--radius-lg)] px-3 py-2 text-xs font-semibold tracking-tight text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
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
                    <Badge size="compact">{route.plannedPhase ?? 'Planned'}</Badge>
                  </div>
                ))}
              </CollapsibleContent>
            </Collapsible>
          </SidebarGroup>
        ) : null}
      </SidebarContent>

      {mobileOpen ? (
        <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-3 text-sm font-medium md:hidden">
          Appearance <ThemeSwitcher />
        </div>
      ) : null}
      <SidebarFooter className={isCollapsedDesktop ? 'justify-center px-0' : ''}>
        {!isCollapsedDesktop ? (
          <div className="flex w-full min-w-0 items-center justify-between gap-1.5">
            <Badge tone="neutral" size="compact" className="shrink-0 whitespace-nowrap">
              0.1.0-alpha.1
            </Badge>
            <Button
              variant="ghost"
              size="compact"
              className="shrink-0 rounded-[2.25rem] px-2 whitespace-nowrap"
              onClick={() => {
                setMobileOpen(false);
                onOpenShortcuts();
              }}
              leadingIcon={<Icon name="command" size={14} />}
            >
              Shortcuts
            </Button>
          </div>
        ) : (
          <Tooltip side="right" content="Keyboard shortcuts">
            <IconButton
              aria-label="Keyboard shortcuts"
              className="rounded-[2.25rem]"
              icon={<Icon name="command" size={14} />}
              onClick={onOpenShortcuts}
              size="sm"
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
  useNotificationRealtimeSync(config);
  const { prefs: avatarPrefs } = useAvatarPreferences(identity?.userId);
  const resolvedAvatar = useMemo(
    () =>
      resolveUserAvatar({
        userId: identity?.userId,
        displayName: identity?.displayName ?? 'SyncLab User',
        providerAvatarUrl: identity?.avatarUrl,
        prefs: avatarPrefs,
      }),
    [avatarPrefs, identity?.avatarUrl, identity?.displayName, identity?.userId],
  );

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
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false);

  const apiHealth = useApiHealth(config.VITE_API_BASE_URL);
  const revalidating = useIsFetching({ predicate: (query) => query.state.dataUpdatedAt > 0 });
  const showRefresh = useDelayedLoading(revalidating > 0);
  const browserOnline = useBrowserOnline();
  const skeletonVariant = resolveRouteSkeletonVariant(location.pathname);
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
  const openCreateWorkspaceDialog = useCallback(() => setCreateWorkspaceOpen(true), []);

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
      openCreateWorkspaceDialog,
    }),
    [apiHealth, config, openCommandPalette, openCreateWorkspaceDialog, openShortcutsDialog],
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
        <Sidebar
          mobileTitle={
            <>
              <SyncLabLogo size={22} />
              <span className="sr-only">Navigation</span>
            </>
          }
        >
          <SidebarInner
            config={config}
            isDev={isDev}
            onOpenShortcuts={openShortcutsDialog}
            onOpenCreateWorkspace={openCreateWorkspaceDialog}
          />
        </Sidebar>

        <SidebarInset>
          <header className="sticky top-0 z-[var(--z-header)] flex h-[3.25rem] shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--background)] px-2 sm:px-4">
            <div className="flex min-w-0 flex-1 items-center gap-2">
              <SidebarTrigger />
              <Separator orientation="vertical" className="h-4" />
              <Breadcrumb
                items={breadcrumbs}
                onNavigate={(href) => void navigate(href)}
                className="min-w-0 truncate"
              />
              <RefreshIndicator active={showRefresh} label="Updating" compactOnMobile />
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={openCommandPalette}
                aria-label="Search — Open command palette"
                leadingIcon={<Icon name="search" size={14} />}
                className="hidden h-9 justify-start rounded-[2.25rem] border-[var(--border)] bg-[var(--sidebar)] px-3 text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:inline-flex lg:w-48 [&>span]:w-full"
              >
                <span>Search</span>
                <Kbd className="ml-auto h-5 rounded-full border-[var(--border)] px-1.5 text-[0.625rem]">
                  {modifierKey}K
                </Kbd>
              </Button>
              <IconButton
                aria-label="Open command palette"
                icon={<Icon name="search" size={15} />}
                onClick={openCommandPalette}
                className="h-9 w-9 rounded-[2.25rem] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:hidden"
              />

              <div className="hidden lg:flex">
                <ThemeSwitcher />
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton
                    className="h-9 w-9 rounded-[2.25rem] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] lg:hidden"
                    aria-label="Change theme"
                    icon={<Icon name={resolvedTheme === 'light' ? 'sun' : 'moon'} size={15} />}
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-40 min-w-36 rounded-[var(--radius-xxl)] p-2"
                >
                  <DropdownMenuItem
                    onSelect={() => setMode('system')}
                    className="gap-2.5 rounded-[var(--radius-xl)] px-3 py-2"
                  >
                    <Icon name="themeAuto" size={16} />
                    <span className="flex-1">Auto</span>
                    {mode === 'system' ? <Icon name="check" size={15} /> : null}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => setMode('light')}
                    className="gap-2.5 rounded-[var(--radius-xl)] px-3 py-2"
                  >
                    <Icon name="sun" size={16} />
                    <span className="flex-1">Light</span>
                    {mode === 'light' ? <Icon name="check" size={15} /> : null}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => setMode('dark')}
                    className="gap-2.5 rounded-[var(--radius-xl)] px-3 py-2"
                  >
                    <Icon name="moon" size={16} />
                    <span className="flex-1">Dark</span>
                    {mode === 'dark' ? <Icon name="check" size={15} /> : null}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <NotificationInboxPopover config={config} />

              <IconButton
                aria-label="Help and shortcuts"
                icon={<Icon name="info" size={15} />}
                onClick={() => void navigate('/help')}
                className="h-9 w-9 rounded-[2.25rem] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              />

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant={
                      accessMode === 'authenticated' || accessMode === 'guest'
                        ? 'outline'
                        : 'primary'
                    }
                    size="sm"
                    aria-label={`${identity?.displayName ?? (accessMode === 'guest' ? 'Guest' : 'Sign in')} — Account menu`}
                    className={
                      accessMode === 'authenticated' && identity
                        ? 'size-9 min-h-0 shrink-0 justify-center rounded-full border-[var(--border)] bg-[var(--sidebar)] p-0 hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] sm:h-9 sm:w-auto sm:py-0 sm:pr-3 sm:pl-1 [&>span]:gap-0 sm:[&>span]:gap-2'
                        : accessMode === 'guest'
                          ? 'h-9 rounded-[2.25rem] border-[var(--border)] bg-[var(--sidebar)] px-3 hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]'
                          : 'h-9 rounded-[2.25rem] px-3.5'
                    }
                  >
                    {accessMode === 'authenticated' && identity ? (
                      <>
                        <Avatar
                          name={identity.displayName}
                          size="sm"
                          src={resolvedAvatar.src}
                          seed={resolvedAvatar.seed}
                          palette={resolvedAvatar.palette}
                          variant={resolvedAvatar.variant}
                        />
                        <span className="hidden max-w-[7rem] truncate sm:inline">
                          {identity.displayName}
                        </span>
                      </>
                    ) : accessMode === 'guest' ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="size-1.5 shrink-0 rounded-full bg-[var(--warning)]"
                        />
                        <span className="text-xs font-medium text-[var(--warning-foreground)]">
                          Guest
                        </span>
                      </>
                    ) : (
                      <span>Sign in</span>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-64 max-w-[calc(100vw-2rem)] rounded-[var(--radius-xxl)] p-2"
                >
                  {accessMode === 'authenticated' && identity ? (
                    <>
                      <div className="flex items-center gap-2.5 rounded-[var(--radius-xl)] bg-[var(--sidebar)] p-3">
                        <Avatar
                          name={identity.displayName}
                          size="lg"
                          src={resolvedAvatar.src}
                          seed={resolvedAvatar.seed}
                          palette={resolvedAvatar.palette}
                          variant={resolvedAvatar.variant}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-[var(--foreground)]">
                            {identity.displayName}
                          </p>
                          <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                            {identity.provider}
                          </p>
                        </div>
                      </div>
                      <div className="mt-1.5 space-y-0.5">
                        <DropdownMenuItem
                          onSelect={() => void navigate('/account')}
                          className="rounded-[var(--radius-xl)] px-3"
                        >
                          <Icon name="shield" size={14} /> Account & security
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onSelect={() => void navigate('/settings')}
                          className="rounded-[var(--radius-xl)] px-3"
                        >
                          <Icon name="settings" size={14} /> Preferences
                        </DropdownMenuItem>
                      </div>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        destructive
                        className="rounded-[var(--radius-xl)] px-3"
                        onSelect={() => {
                          void signOut().then(
                            () => void navigate('/auth/sign-in', { replace: true }),
                          );
                        }}
                      >
                        <Icon name="signOut" size={14} /> Sign out
                      </DropdownMenuItem>
                    </>
                  ) : accessMode === 'guest' ? (
                    <>
                      <div className="relative overflow-hidden rounded-[var(--radius-xl)] bg-[var(--sidebar)] p-3">
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0"
                          style={{
                            backgroundImage:
                              'radial-gradient(circle, color-mix(in srgb, var(--foreground) 18%, transparent) 1px, transparent 1px)',
                            backgroundSize: '10px 10px',
                            maskImage:
                              'linear-gradient(270deg, rgb(0 0 0 / 0.9) 0%, rgb(0 0 0 / 0.45) 38%, transparent 78%)',
                            WebkitMaskImage:
                              'linear-gradient(270deg, rgb(0 0 0 / 0.9) 0%, rgb(0 0 0 / 0.45) 38%, transparent 78%)',
                          }}
                        />
                        <div className="relative z-10">
                          <div className="flex items-center gap-2.5">
                            <span className="grid size-7 shrink-0 place-items-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)]">
                              <Icon name="user" size={14} />
                            </span>
                            <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
                              <p className="truncate text-xs font-semibold text-[var(--foreground)]">
                                Guest mode
                              </p>
                              <Badge
                                tone="warning"
                                size="compact"
                                className="shrink-0 bg-[var(--surface)]"
                              >
                                Local
                              </Badge>
                            </div>
                          </div>
                          <p className="mt-2 text-[0.6875rem] leading-relaxed text-[var(--foreground-muted)]">
                            Isolated locally from private workspaces.
                          </p>
                        </div>
                      </div>
                      <div className="mt-2">
                        <DropdownMenuItem
                          onSelect={() => void navigate('/auth/sign-in')}
                          className="group min-h-10 justify-between rounded-[2.25rem] bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition-colors data-[highlighted]:bg-[var(--primary-hover)] data-[highlighted]:text-[var(--primary-foreground)]"
                        >
                          <span className="inline-flex items-center gap-2">
                            <Icon name="signIn" size={14} />
                            <span>Sign in</span>
                          </span>
                          <Icon
                            name="arrowRight"
                            size={13}
                            className="opacity-80 motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] group-hover:translate-x-0.5 group-data-[highlighted]:translate-x-0.5"
                          />
                        </DropdownMenuItem>
                      </div>
                      <div className="mt-1">
                        <DropdownMenuItem
                          onSelect={() => void navigate('/settings')}
                          className="rounded-[var(--radius-xl)] px-3"
                        >
                          <Icon name="settings" size={14} /> Preferences
                        </DropdownMenuItem>
                      </div>
                    </>
                  ) : (
                    <>
                      <DropdownMenuItem
                        onSelect={() => void navigate('/auth/sign-in')}
                        className="group min-h-10 justify-between rounded-[2.25rem] bg-[var(--primary)] px-4 py-2 text-xs font-semibold text-[var(--primary-foreground)] transition-colors data-[highlighted]:bg-[var(--primary-hover)] data-[highlighted]:text-[var(--primary-foreground)]"
                      >
                        <span className="inline-flex items-center gap-2">
                          <Icon name="signIn" size={14} />
                          <span>
                            {isConfigured ? 'Sign in with Google' : 'Sign in / Guest mode'}
                          </span>
                        </span>
                        <Icon
                          name="arrowRight"
                          size={13}
                          className="opacity-80 motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] group-hover:translate-x-0.5 group-data-[highlighted]:translate-x-0.5"
                        />
                      </DropdownMenuItem>
                      <div className="mt-1">
                        <DropdownMenuItem
                          onSelect={() => void navigate('/settings')}
                          className="rounded-[var(--radius-lg)] hover:rounded-[2.25rem] px-3"
                        >
                          <Icon name="settings" size={14} /> Preferences
                        </DropdownMenuItem>
                      </div>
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
            {!browserOnline ? (
              <OfflineState
                variant="banner"
                reconnecting={apiHealth.state === 'checking'}
                onReconnect={apiHealth.check}
              />
            ) : null}
            <Suspense fallback={<RouteSkeleton variant={skeletonVariant} />}>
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
      <CreateWorkspaceDialog
        open={createWorkspaceOpen}
        onOpenChange={setCreateWorkspaceOpen}
        config={config}
      />
    </>
  );
}
