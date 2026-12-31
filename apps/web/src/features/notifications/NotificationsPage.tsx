import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router';
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  IconButton,
  SearchInput,
  SegmentedControl,
  Select,
  Separator,
  Sheet,
  SheetClose,
  SheetContent,
  SheetTrigger,
  Skeleton,
  SyncLabLogo,
  ThemeSwitcher,
  Timestamp,
  Tooltip,
  useTheme,
  useToast,
  type SegmentedOption,
  type SelectOption,
  type SyncLabIconName,
} from '@synclab/ui';
import {
  NOTIFICATION_CATEGORY_META,
  resolveNotificationRoute,
  type NotificationBulkAction,
  type NotificationCategory,
  type NotificationGroupBy,
  type NotificationSort,
  type NotificationView,
} from '@synclab/permissions';
import type { WebConfig } from '../../env';
import { useAuth } from '../auth/providers/AuthProvider';
import { useCloseFilterSheetOnDesktop } from '../workspaces/useCloseFilterSheetOnDesktop';
import { SyncedWorkspaceAvatar } from '../workspaces/SyncedWorkspaceAvatar';
import { apiRequest, type WorkspaceSummaryDto } from '../workspaces/workspace-api';
import type { NotificationDto } from './notification-api';
import { NotificationEmptyState, type NotificationEmptyVariant } from './NotificationEmptyState';
import { NotificationResourceAvatar, NotificationStatusIcon } from './NotificationResourceAvatar';
import { PendingNotificationsDialog } from './PendingNotificationsDialog';
import {
  useNotificationCountsQuery,
  useNotificationMutations,
  useNotificationRealtimeSync,
  useNotificationsListQuery,
} from './useNotifications';

const VIEW_ITEMS: readonly {
  readonly id: NotificationView;
  readonly label: string;
  readonly icon: SyncLabIconName;
}[] = [
  { id: 'inbox', label: 'Inbox', icon: 'inbox' },
  { id: 'unread', label: 'Unread', icon: 'inboxUnread' },
  { id: 'saved', label: 'Saved', icon: 'bookmark' },
  { id: 'done', label: 'Done', icon: 'archive' },
];

const QUICK_MODE_OPTIONS: readonly SegmentedOption<NotificationView>[] = [
  { value: 'inbox', label: 'All' },
  { value: 'unread', label: 'Unread' },
];

const SORT_OPTIONS: readonly SelectOption[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
];

const GROUP_OPTIONS: readonly SelectOption[] = [
  { value: 'date', label: 'Group: Date' },
  { value: 'workspace', label: 'Group: Workspace' },
  { value: 'project', label: 'Group: Project' },
  { value: 'category', label: 'Group: Category' },
  { value: 'none', label: 'Group: None' },
];

const GROUP_PREF_KEY = 'synclab-notifications-group-by';
const SORT_PREF_KEY = 'synclab-notifications-sort';

function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw && allowed.includes(raw as T) ? (raw as T) : fallback;
  } catch {
    return fallback;
  }
}

function savePref(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors.
  }
}

function dateGroupLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Earlier';
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const ts = d.getTime();
  if (ts >= todayStart) return 'Today';
  if (ts >= todayStart - 86_400_000) return 'Yesterday';
  if (ts >= todayStart - 6 * 86_400_000) return 'This week';
  return 'Earlier';
}

function categoryLabel(category: NotificationCategory): string {
  return NOTIFICATION_CATEGORY_META.find((c) => c.id === category)?.label ?? category;
}

function groupNotifications(
  items: readonly NotificationDto[],
  groupBy: NotificationGroupBy,
): { key: string; label: string; items: NotificationDto[] }[] {
  if (groupBy === 'none') {
    return items.length > 0 ? [{ key: 'all', label: '', items: [...items] }] : [];
  }
  const map = new Map<string, { label: string; items: NotificationDto[] }>();
  for (const item of items) {
    let key = 'other';
    let label = 'Other';
    if (groupBy === 'date') {
      label = dateGroupLabel(item.createdAt);
      key = label;
    } else if (groupBy === 'workspace') {
      key = item.workspaceId ?? 'global';
      label = item.workspaceName ?? 'Account';
    } else if (groupBy === 'project') {
      key = item.projectId ?? 'no-project';
      label = item.projectName ?? 'Workspace-wide';
    } else if (groupBy === 'category') {
      key = item.category;
      label = categoryLabel(item.category);
    }
    const existing = map.get(key);
    if (existing) existing.items.push(item);
    else map.set(key, { label, items: [item] });
  }
  return [...map.entries()].map(([key, group]) => ({ key, ...group }));
}

export interface NotificationsPageProps {
  readonly config: WebConfig;
}

export default function NotificationsPage({ config }: NotificationsPageProps) {
  const navigate = useNavigate();
  const { notify } = useToast();
  const { mode, resolvedTheme, setMode } = useTheme();
  const { accessMode, identity, getAccessToken, signOut } = useAuth();
  useNotificationRealtimeSync(config);
  const isAuthenticated = accessMode === 'authenticated';

  const [view, setView] = useState<NotificationView>('inbox');
  const [category, setCategory] = useState<NotificationCategory | undefined>(undefined);
  const [workspaceId, setWorkspaceId] = useState<string | undefined>(undefined);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<NotificationSort>(() =>
    readPref(SORT_PREF_KEY, ['newest', 'oldest'] as const, 'newest'),
  );
  const [groupBy, setGroupBy] = useState<NotificationGroupBy>(() =>
    readPref(GROUP_PREF_KEY, ['date', 'workspace', 'project', 'category', 'none'] as const, 'date'),
  );
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [accumulated, setAccumulated] = useState<NotificationDto[]>([]);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(() => new Set());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const filterTriggerRef = useCloseFilterSheetOnDesktop(filtersOpen, () => setFiltersOpen(false));
  const [pendingOpen, setPendingOpen] = useState(false);

  // Debounce search query cleanly.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reset pagination and selection whenever filter criteria change.
  useEffect(() => {
    setCursor(undefined);
    setAccumulated([]);
    setSelectedIds(new Set());
  }, [view, category, workspaceId, debouncedQuery, sort]);

  const countsQuery = useNotificationCountsQuery(config);
  const workspacesQuery = useQuery({
    queryKey: ['workspaces', identity?.userId],
    enabled: isAuthenticated && Boolean(identity?.userId),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('AUTH_REQUIRED');
      const res = await apiRequest<{ workspaces: readonly WorkspaceSummaryDto[] }>(
        config.VITE_API_BASE_URL,
        '/v1/workspaces',
        token,
        { signal },
      );
      return res.workspaces;
    },
  });
  const listQuery = useNotificationsListQuery(config, {
    view,
    category,
    workspaceId,
    q: debouncedQuery || undefined,
    sort,
    limit: 25,
    cursor,
  });
  const { itemAction, bulkAction, markAllRead } = useNotificationMutations(config);

  useEffect(() => {
    const pageItems = listQuery.data?.notifications;
    if (!pageItems) return;
    if (!cursor) {
      setAccumulated([...pageItems]);
    } else {
      setAccumulated((prev) => {
        const seen = new Set(prev.map((p) => p.id));
        const next = [...prev];
        for (const item of pageItems) {
          if (!seen.has(item.id)) next.push(item);
        }
        return next;
      });
    }
  }, [cursor, listQuery.data?.notifications]);

  const counts = countsQuery.data;
  const unreadCount = counts?.unread ?? 0;
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const unreadByWs = useMemo(() => {
    const m = new Map<string, number>();
    for (const entry of counts?.byWorkspace ?? []) {
      m.set(entry.workspaceId, entry.unreadCount);
    }
    return m;
  }, [counts?.byWorkspace]);

  const groups = useMemo(() => groupNotifications(accumulated, groupBy), [accumulated, groupBy]);
  const visibleIds = useMemo(() => accumulated.map((n) => n.id), [accumulated]);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const selectedCount = selectedIds.size;
  const hasFilters = Boolean(category || workspaceId || debouncedQuery);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      if (visibleIds.length > 0 && visibleIds.every((id) => prev.has(id))) return new Set();
      return new Set(visibleIds);
    });
  };

  const clearFilters = () => {
    setCategory(undefined);
    setWorkspaceId(undefined);
    setSearchInput('');
    setDebouncedQuery('');
  };

  const handleOpenNotification = (item: NotificationDto) => {
    const route = resolveNotificationRoute({
      eventType: item.eventType,
      workspaceSlug: item.workspaceSlug,
      projectSlug: item.projectSlug,
      resourceAvailable: item.resourceAvailable,
    });
    if (item.readAt === null) {
      itemAction.mutate({ id: item.id, action: 'read' });
    }
    if (!route) {
      notify({
        title: 'Resource unavailable',
        description: 'This resource was deleted or is no longer accessible.',
        variant: 'info',
      });
      return;
    }
    void navigate(route);
  };

  const runItemAction = async (id: string, action: NotificationBulkAction) => {
    try {
      await itemAction.mutateAsync({ id, action });
      if (action === 'done' || action === 'restore') {
        setSelectedIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
      }
    } catch {
      notify({ title: 'Unable to update notification', variant: 'error' });
    }
  };

  const runBulk = async (action: NotificationBulkAction) => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;
    try {
      await bulkAction.mutateAsync({ ids, action });
      setSelectedIds(new Set());
      notify({
        title: `Updated ${ids.length} ${ids.length === 1 ? 'notification' : 'notifications'}`,
        variant: 'success',
      });
    } catch {
      notify({ title: 'Unable to complete bulk action', variant: 'error' });
    }
  };

  const resolveEmptyVariant = (): NotificationEmptyVariant => {
    if (debouncedQuery) return 'search';
    if (category || workspaceId) return 'filtered';
    return view;
  };

  const renderContextualSidebar = (onPicked?: () => void) => (
    <div className="flex flex-col gap-5">
      <nav aria-label="Notification views" className="flex flex-col gap-0.5">
        {VIEW_ITEMS.map((item) => {
          const active = view === item.id;
          const count = counts ? counts[item.id] : undefined;
          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                setView(item.id);
                onPicked?.();
              }}
              className={`flex h-9 w-full items-center justify-between gap-2 rounded-[10px] px-2.5 text-[0.8125rem] font-medium transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] ${
                active
                  ? 'bg-[var(--selected-background)] text-[var(--interactive-foreground)]'
                  : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon name={item.icon} size={15} />
                <span className="truncate">{item.label}</span>
              </span>
              {typeof count === 'number' && count > 0 ? (
                <span className="rounded-full bg-[var(--card)] px-1.5 py-0.5 text-[0.625rem] font-semibold tabular-nums text-[var(--foreground-muted)]">
                  {count > 99 ? '99+' : count}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div className="space-y-1.5">
        <p className="px-2.5 text-[0.6875rem] font-medium uppercase tracking-[0.04em] text-[var(--foreground-subtle)]">
          Categories
        </p>
        <div className="flex flex-col gap-0.5">
          {NOTIFICATION_CATEGORY_META.map((cat) => {
            const active = category === cat.id;
            const catUnread = counts?.byCategory[cat.id] ?? 0;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setCategory(active ? undefined : cat.id);
                  onPicked?.();
                }}
                className={`flex h-8 w-full items-center justify-between gap-2 rounded-[10px] px-2.5 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--surface-hover)] text-[var(--foreground)]'
                    : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]'
                }`}
              >
                <span className="truncate">{cat.label}</span>
                {catUnread > 0 ? (
                  <span className="text-[0.625rem] font-semibold tabular-nums text-[var(--foreground-subtle)]">
                    {catUnread > 99 ? '99+' : catUnread}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {workspaces.length > 0 ? (
        <div className="space-y-1.5">
          <p className="px-2.5 text-[0.6875rem] font-medium uppercase tracking-[0.04em] text-[var(--foreground-subtle)]">
            Workspaces
          </p>
          <div className="flex flex-col gap-0.5">
            {workspaces.map((ws) => {
              const active = workspaceId === ws.id;
              const wsUnread = unreadByWs.get(ws.id) ?? 0;
              return (
                <button
                  key={ws.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setWorkspaceId(active ? undefined : ws.id);
                    onPicked?.();
                  }}
                  className={`flex h-8 w-full items-center justify-between gap-2 rounded-[10px] px-2 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--surface-hover)] text-[var(--foreground)]'
                      : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <SyncedWorkspaceAvatar
                      workspaceId={ws.id}
                      name={ws.name}
                      avatarConfig={ws.avatarConfig}
                      size="xs"
                    />
                    <span className="truncate">{ws.name}</span>
                  </span>
                  {wsUnread > 0 ? (
                    <span className="text-[0.625rem] font-semibold tabular-nums text-[var(--foreground-subtle)]">
                      {wsUnread > 99 ? '99+' : wsUnread}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );

  const renderTopBar = () => (
    <header className="flex h-[3.25rem] shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--background)] px-2.5 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <Tooltip content="Back to Overview">
          <IconButton
            aria-label="Back to Overview"
            icon={<Icon name="arrowLeft" size={16} />}
            onClick={() => void navigate('/overview')}
            className="h-9 w-9 rounded-full border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
          />
        </Tooltip>
        <Separator orientation="vertical" className="hidden h-4 sm:block" />
        <Link
          to="/overview"
          aria-label="SyncLab home"
          className="hidden shrink-0 items-center rounded-[10px] p-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:inline-flex"
        >
          <SyncLabLogo compact variant="monochrome" size={22} />
        </Link>
        <span aria-hidden="true" className="hidden text-[var(--border-strong)] sm:inline">
          /
        </span>
        <h1 className="truncate font-sans text-[0.9375rem] font-bold tracking-[-0.015em] text-[var(--foreground)] sm:text-base">
          Notifications
        </h1>
        {isAuthenticated && countsQuery.isSuccess && unreadCount > 0 ? (
          <Badge tone="info" size="sm" className="shrink-0 tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </Badge>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {isAuthenticated && unreadCount > 0 ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPendingOpen(true)}
            className="hidden h-9 whitespace-nowrap sm:inline-flex"
          >
            Review pending
          </Button>
        ) : null}

        <div className="hidden md:flex">
          <ThemeSwitcher />
        </div>
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <IconButton
              aria-label="Change theme"
              icon={<Icon name={resolvedTheme === 'light' ? 'sun' : 'moon'} size={15} />}
              className="h-9 w-9 rounded-[2.25rem] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] md:hidden"
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-36 rounded-[var(--radius-xxl)] p-1.5">
            <DropdownMenuItem onSelect={() => setMode('system')} className="gap-2 rounded-[10px]">
              <Icon name="themeAuto" size={15} />
              <span className="flex-1">Auto</span>
              {mode === 'system' ? <Icon name="check" size={14} /> : null}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setMode('light')} className="gap-2 rounded-[10px]">
              <Icon name="sun" size={15} />
              <span className="flex-1">Light</span>
              {mode === 'light' ? <Icon name="check" size={14} /> : null}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setMode('dark')} className="gap-2 rounded-[10px]">
              <Icon name="moon" size={15} />
              <span className="flex-1">Dark</span>
              {mode === 'dark' ? <Icon name="check" size={14} /> : null}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Tooltip content="Notification preferences">
          <IconButton
            aria-label="Notification preferences"
            icon={<Icon name="settings" size={15} />}
            onClick={() => void navigate('/settings?tab=notifications')}
            className="h-9 w-9 rounded-[2.25rem] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
          />
        </Tooltip>

        {isAuthenticated && identity ? (
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`${identity.displayName} — Account menu`}
                className="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0.5 transition-colors hover:border-[var(--border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <Avatar
                  name={identity.displayName}
                  src={identity.avatarUrl}
                  seed={identity.userId}
                  size="sm"
                />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="min-w-[12rem] rounded-[var(--radius-xxl)] p-1.5"
            >
              <div className="px-2.5 py-1.5">
                <p className="truncate text-xs font-semibold text-[var(--foreground)]">
                  {identity.displayName}
                </p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => void navigate('/overview')}>
                <Icon name="dashboard" size={14} />
                Overview
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void navigate('/workspaces')}>
                <Icon name="layers" size={14} />
                Workspaces
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void navigate('/account')}>
                <Icon name="user" size={14} />
                Account
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                destructive
                onSelect={() => {
                  void signOut().then(() => void navigate('/'));
                }}
              >
                <Icon name="signOut" size={14} />
                Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <Button
            type="button"
            size="sm"
            onClick={() => void navigate('/auth/sign-in?returnTo=%2Fnotifications')}
            className="h-9 whitespace-nowrap"
          >
            Sign in
          </Button>
        )}
      </div>
    </header>
  );

  if (!isAuthenticated) {
    return (
      <div className="flex h-dvh w-full flex-col overflow-hidden bg-[var(--background)]">
        {renderTopBar()}
        <main className="scrollbar-premium flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-4 sm:p-6">
          <div className="w-full max-w-md">
            <NotificationEmptyState
              variant="guest"
              action={
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void navigate('/auth/sign-in?returnTo=%2Fnotifications')}
                >
                  Sign in with Google
                </Button>
              }
            />
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="@container/notif flex h-dvh w-full flex-col overflow-hidden bg-[var(--background)]">
      {renderTopBar()}

      {/* Full-window GitHub-inspired two-column workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Independently scrollable left contextual rail */}
        <aside className="hidden w-60 shrink-0 flex-col border-r border-[var(--border)] bg-[var(--sidebar)] @4xl/notif:flex">
          <div className="scrollbar-premium min-h-0 flex-1 overflow-y-auto p-3">
            {renderContextualSidebar()}
          </div>
          <div className="shrink-0 border-t border-[var(--border)] p-3">
            <button
              type="button"
              onClick={() => void navigate('/settings?tab=notifications')}
              className="flex h-9 w-full items-center gap-2 rounded-[10px] px-2.5 text-xs font-medium text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] cursor-pointer"
            >
              <Icon name="settings" size={14} />
              <span className="truncate">Manage notifications</span>
            </button>
          </div>
        </aside>

        {/* Full-width independently scrollable main pane */}
        <main className="scrollbar-premium min-w-0 flex-1 overflow-y-auto p-3 sm:p-5 lg:p-6">
          <div className="flex min-w-0 flex-col gap-3">
            {/* Mobile/tablet full-width view switcher (zero right-side gap) */}
            <div
              role="tablist"
              aria-label="Notification views"
              className="grid w-full grid-cols-4 gap-1.5 @4xl/notif:hidden"
            >
              {VIEW_ITEMS.map((item) => {
                const active = view === item.id;
                const count = counts ? counts[item.id] : 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setView(item.id)}
                    className={`inline-flex h-9 min-w-0 items-center justify-center gap-1 rounded-full border px-1.5 text-[0.6875rem] font-medium whitespace-nowrap transition-colors cursor-pointer min-[400px]:gap-1.5 min-[400px]:px-2.5 min-[400px]:text-xs ${
                      active
                        ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)] text-[var(--interactive-foreground)]'
                        : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground-muted)] hover:text-[var(--foreground)]'
                    }`}
                  >
                    <Icon name={item.icon} size={13} className="hidden min-[440px]:block" />
                    <span className="truncate">{item.label}</span>
                    {count > 0 ? (
                      <span className="shrink-0 tabular-nums opacity-80">
                        {count > 99 ? '99+' : count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <section className="flex min-w-0 flex-1 flex-col gap-3">
              {/* Unified single-row toolbar */}
              <div className="flex min-w-0 flex-nowrap items-center gap-2">
                {view === 'inbox' || view === 'unread' ? (
                  <SegmentedControl
                    aria-label="Notification read filter"
                    value={view}
                    onValueChange={(next) => setView(next === 'unread' ? 'unread' : 'inbox')}
                    options={QUICK_MODE_OPTIONS}
                    className="hidden shrink-0 @4xl/notif:inline-flex"
                  />
                ) : null}
                <div className="min-w-0 flex-1">
                  <SearchInput
                    aria-label="Search notifications"
                    placeholder="Search notifications..."
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    onClear={() => {
                      setSearchInput('');
                      setDebouncedQuery('');
                    }}
                    className="h-9 w-full"
                  />
                </div>
                <div className="hidden items-center gap-2 @3xl/notif:flex">
                  <Select
                    aria-label="Sort notifications"
                    value={sort}
                    onValueChange={(v) => {
                      const next = v as NotificationSort;
                      setSort(next);
                      savePref(SORT_PREF_KEY, next);
                    }}
                    options={SORT_OPTIONS}
                    className="h-9 w-[8.75rem]"
                  />
                  <Select
                    aria-label="Group notifications"
                    value={groupBy}
                    onValueChange={(v) => {
                      const next = v as NotificationGroupBy;
                      setGroupBy(next);
                      savePref(GROUP_PREF_KEY, next);
                    }}
                    options={GROUP_OPTIONS}
                    className="h-9 w-[10.25rem]"
                  />
                </div>
                <div ref={filterTriggerRef} className="flex @3xl/notif:hidden">
                  <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
                    <SheetTrigger asChild>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-label="Notification filters"
                        className="relative h-9 shrink-0 gap-1.5 max-sm:size-9 max-sm:min-h-0 max-sm:p-0"
                      >
                        <Icon name="filter" size={14} />
                        <span className="hidden sm:inline">Filters</span>
                        {(category ? 1 : 0) + (workspaceId ? 1 : 0) > 0 ? (
                          <Badge
                            tone="info"
                            size="sm"
                            className="min-h-4 px-1.5 max-sm:absolute max-sm:-top-1 max-sm:-right-1"
                          >
                            {(category ? 1 : 0) + (workspaceId ? 1 : 0)}
                          </Badge>
                        ) : null}
                      </Button>
                    </SheetTrigger>
                    <SheetContent
                      side="bottom"
                      title="Filter & sort notifications"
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
                      <div className="space-y-5">
                        <div className="grid grid-cols-2 gap-2">
                          <Select
                            aria-label="Sort notifications"
                            value={sort}
                            onValueChange={(v) => {
                              const next = v as NotificationSort;
                              setSort(next);
                              savePref(SORT_PREF_KEY, next);
                            }}
                            options={SORT_OPTIONS}
                          />
                          <Select
                            aria-label="Group notifications"
                            value={groupBy}
                            onValueChange={(v) => {
                              const next = v as NotificationGroupBy;
                              setGroupBy(next);
                              savePref(GROUP_PREF_KEY, next);
                            }}
                            options={GROUP_OPTIONS}
                          />
                        </div>
                        {renderContextualSidebar(() => setFiltersOpen(false))}
                      </div>
                    </SheetContent>
                  </Sheet>
                </div>
              </div>

              {/* Active filter pills */}
              {hasFilters ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {category ? (
                    <Badge tone="neutral" size="sm" className="gap-1">
                      {categoryLabel(category)}
                      <button
                        type="button"
                        aria-label={`Remove ${categoryLabel(category)} filter`}
                        onClick={() => setCategory(undefined)}
                        className="cursor-pointer opacity-70 hover:opacity-100"
                      >
                        <Icon name="close" size={11} />
                      </button>
                    </Badge>
                  ) : null}
                  {workspaceId ? (
                    <Badge tone="neutral" size="sm" className="gap-1">
                      {workspaces.find((w) => w.id === workspaceId)?.name ?? 'Workspace'}
                      <button
                        type="button"
                        aria-label="Remove workspace filter"
                        onClick={() => setWorkspaceId(undefined)}
                        className="cursor-pointer opacity-70 hover:opacity-100"
                      >
                        <Icon name="close" size={11} />
                      </button>
                    </Badge>
                  ) : null}
                  <Button
                    type="button"
                    variant="ghost"
                    size="compact"
                    onClick={clearFilters}
                    className="h-6 px-2 text-xs"
                  >
                    Clear filters
                  </Button>
                </div>
              ) : null}

              {/* Contextual bulk action bar */}
              {selectedCount > 0 ? (
                <div className="flex flex-col gap-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-medium text-[var(--foreground)]">
                      <Checkbox
                        aria-label="Select all visible notifications"
                        checked={allSelected}
                        onCheckedChange={toggleSelectAll}
                      />
                      <span className="tabular-nums">{selectedCount} selected</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      onClick={() => setSelectedIds(new Set())}
                      className="h-7 px-2 text-xs text-[var(--foreground-muted)] sm:hidden"
                    >
                      Cancel
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      disabled={bulkAction.isPending}
                      leadingIcon={<Icon name="mailOpen" size={13} />}
                      onClick={() => void runBulk('read')}
                      className="h-8 justify-center rounded-full border border-[var(--success-border)] bg-[var(--success-bg)] px-3 text-xs font-medium text-[var(--success-foreground)] hover:bg-[var(--success-bg)] hover:brightness-110"
                    >
                      Mark read
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      disabled={bulkAction.isPending}
                      leadingIcon={<Icon name="inboxUnread" size={13} />}
                      onClick={() => void runBulk('unread')}
                      className="h-8 justify-center rounded-full border border-[var(--information-border)] bg-[var(--information-bg)] px-3 text-xs font-medium text-[var(--information-foreground)] hover:bg-[var(--information-bg)] hover:brightness-110"
                    >
                      Mark unread
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      disabled={bulkAction.isPending}
                      leadingIcon={<Icon name="bookmark" size={13} />}
                      onClick={() => void runBulk('save')}
                      className="h-8 justify-center rounded-full border border-[var(--warning-border)] bg-[var(--warning-bg)] px-3 text-xs font-medium text-[var(--warning-foreground)] hover:bg-[var(--warning-bg)] hover:brightness-110"
                    >
                      Save
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      disabled={bulkAction.isPending}
                      leadingIcon={
                        <Icon name={view === 'done' ? 'recovery' : 'archive'} size={13} />
                      }
                      onClick={() => void runBulk(view === 'done' ? 'restore' : 'done')}
                      className="h-8 justify-center rounded-full border border-[var(--border-strong)] bg-[var(--card)] px-3 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                    >
                      {view === 'done' ? 'Restore' : 'Mark done'}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="compact"
                      onClick={() => setSelectedIds(new Set())}
                      className="hidden h-8 px-2.5 text-xs text-[var(--foreground-muted)] sm:inline-flex"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* Unified notification list */}
              {listQuery.isLoading && accumulated.length === 0 ? (
                <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-3 px-4 py-3.5">
                      <Skeleton className="size-4 shrink-0 rounded" />
                      <Skeleton className="size-8 shrink-0 rounded-[9px]" />
                      <div className="flex-1 space-y-1.5">
                        <Skeleton className="h-3.5 w-2/3 rounded-full" />
                        <Skeleton className="h-3 w-full max-w-md rounded-full" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : listQuery.isError ? (
                <div className="flex flex-col items-center gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] px-6 py-10 text-center">
                  <Icon name="warning" size={20} className="text-[var(--warning-foreground)]" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[var(--foreground)]">
                      Unable to load notifications
                    </p>
                    <p className="text-xs text-[var(--foreground-muted)]">
                      Check your API connection and try again.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void listQuery.refetch()}
                  >
                    Retry
                  </Button>
                </div>
              ) : accumulated.length === 0 ? (
                <NotificationEmptyState
                  variant={resolveEmptyVariant()}
                  onClearFilters={hasFilters ? clearFilters : undefined}
                />
              ) : (
                <div className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
                  {/* List header bar */}
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--sidebar)] px-4 py-2">
                    <div className="flex items-center gap-2.5">
                      <Checkbox
                        aria-label="Select all notifications on this page"
                        checked={allSelected}
                        onCheckedChange={toggleSelectAll}
                      />
                      <span className="text-xs font-medium text-[var(--foreground-muted)] tabular-nums">
                        {accumulated.length}{' '}
                        {accumulated.length === 1 ? 'notification' : 'notifications'}
                      </span>
                    </div>
                    {unreadCount > 0 && (view === 'inbox' || view === 'unread') ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="compact"
                        disabled={markAllRead.isPending}
                        onClick={() =>
                          void markAllRead
                            .mutateAsync({ workspaceId, category })
                            .then(() =>
                              notify({
                                title: 'Marked matching notifications as read',
                                variant: 'success',
                              }),
                            )
                            .catch(() =>
                              notify({
                                title: 'Unable to mark notifications as read',
                                variant: 'error',
                              }),
                            )
                        }
                        className="h-7 px-2 text-xs"
                      >
                        Mark all read
                      </Button>
                    ) : null}
                  </div>

                  {groups.map((group) => (
                    <div key={group.key}>
                      {group.label ? (
                        <div className="border-b border-[var(--border)] bg-[var(--sidebar)]/55 px-4 py-1.5 text-[0.6875rem] font-medium uppercase tracking-[0.04em] text-[var(--foreground-subtle)]">
                          {group.label}
                        </div>
                      ) : null}
                      <div className="divide-y divide-[var(--border)]">
                        {group.items.map((item) => {
                          const isUnread = item.readAt === null;
                          const isSaved = item.savedAt !== null;
                          const isDone = item.doneAt !== null;
                          const checked = selectedIds.has(item.id);
                          const contextLabel = [item.workspaceName, item.projectName]
                            .filter(Boolean)
                            .join(' / ');

                          return (
                            <div
                              key={item.id}
                              className={`group flex min-w-0 flex-col gap-2 px-3.5 py-3 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] sm:flex-row sm:items-center sm:gap-3 sm:px-4 ${
                                isUnread ? 'bg-[var(--selected-background)]/12' : ''
                              }`}
                            >
                              <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center sm:gap-3">
                                {/* Unread dot + selection checkbox */}
                                <div className="flex shrink-0 items-center gap-1.5 pt-1 sm:gap-2 sm:pt-0">
                                  <span
                                    aria-hidden="true"
                                    className={`size-2 rounded-full ${
                                      isUnread
                                        ? 'bg-[var(--interactive-outline)]'
                                        : 'bg-transparent'
                                    }`}
                                  />
                                  <span className="sr-only">{isUnread ? 'Unread' : 'Read'}</span>
                                  <Checkbox
                                    aria-label={`Select "${item.title}"`}
                                    checked={checked}
                                    onCheckedChange={() => toggleSelect(item.id)}
                                  />
                                </div>

                                {/* Clickable main body */}
                                <button
                                  type="button"
                                  onClick={() => handleOpenNotification(item)}
                                  className="flex min-w-0 flex-1 items-start gap-2.5 rounded-[10px] text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] sm:items-center sm:gap-3"
                                >
                                  <NotificationResourceAvatar notification={item} size="default" />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                                      <NotificationStatusIcon severity={item.severity} size={13} />
                                      {contextLabel ? (
                                        <span className="truncate font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                                          {contextLabel}
                                        </span>
                                      ) : null}
                                    </div>
                                    <p
                                      className={`mt-0.5 line-clamp-2 text-[0.8125rem] leading-snug sm:truncate ${
                                        isUnread
                                          ? 'font-semibold text-[var(--foreground)]'
                                          : 'font-medium text-[var(--foreground-secondary)]'
                                      }`}
                                    >
                                      {item.title}
                                    </p>
                                    <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-[var(--foreground-muted)] sm:line-clamp-1">
                                      {item.message}
                                    </p>
                                  </div>
                                </button>

                                {/* Mobile top-right overflow trigger */}
                                <div className="shrink-0 sm:hidden">
                                  <DropdownMenu modal={false}>
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        aria-label={`Actions for "${item.title}"`}
                                        className="size-8 min-h-0 p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                                      >
                                        <Icon name="more" size={15} />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="min-w-[11rem]">
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          void runItemAction(item.id, isUnread ? 'read' : 'unread')
                                        }
                                      >
                                        <Icon name="mailOpen" size={14} />
                                        {isUnread ? 'Mark as read' : 'Mark as unread'}
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          void runItemAction(item.id, isSaved ? 'unsave' : 'save')
                                        }
                                      >
                                        <Icon name="bookmark" size={14} />
                                        {isSaved ? 'Remove from saved' : 'Save notification'}
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          void runItemAction(item.id, isDone ? 'restore' : 'done')
                                        }
                                      >
                                        <Icon name={isDone ? 'recovery' : 'archive'} size={14} />
                                        {isDone ? 'Restore to inbox' : 'Mark as done'}
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </div>

                              {/* Mobile full-width footer: actor avatar + category + time */}
                              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)]/60 pl-[2.125rem] pt-2 text-[0.6875rem] text-[var(--foreground-subtle)] sm:hidden">
                                <div className="flex min-w-0 items-center gap-1.5">
                                  {item.actorId && item.actorDisplayName ? (
                                    <>
                                      <Avatar
                                        name={item.actorDisplayName}
                                        src={item.actorAvatarUrl}
                                        seed={item.actorId}
                                        size="xs"
                                        className="size-5 text-[0.5625rem]"
                                      />
                                      <span className="truncate font-medium text-[var(--foreground-muted)]">
                                        {item.actorDisplayName}
                                      </span>
                                    </>
                                  ) : (
                                    <span className="capitalize">{item.category}</span>
                                  )}
                                </div>
                                <div className="flex shrink-0 items-center gap-1.5">
                                  <Badge tone="neutral" size="sm" className="capitalize">
                                    {item.category}
                                  </Badge>
                                  <Timestamp
                                    value={item.createdAt}
                                    mode="relative"
                                    className="tabular-nums"
                                  />
                                </div>
                              </div>

                              {/* Desktop right metadata & compact actions */}
                              <div className="hidden shrink-0 items-center gap-2 sm:flex">
                                {item.actorId && item.actorDisplayName ? (
                                  <Tooltip content={item.actorDisplayName}>
                                    <span className="hidden @3xl/notif:inline-flex">
                                      <Avatar
                                        name={item.actorDisplayName}
                                        src={item.actorAvatarUrl}
                                        seed={item.actorId}
                                        size="xs"
                                      />
                                    </span>
                                  </Tooltip>
                                ) : null}
                                <Badge
                                  tone="neutral"
                                  size="sm"
                                  className="hidden capitalize @3xl/notif:inline-flex"
                                >
                                  {item.category}
                                </Badge>
                                <Timestamp
                                  value={item.createdAt}
                                  mode="relative"
                                  className="w-16 text-right text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums"
                                />
                                <div className="flex items-center gap-0.5">
                                  <Tooltip content={isSaved ? 'Remove bookmark' : 'Save'}>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      aria-label={
                                        isSaved
                                          ? `Remove "${item.title}" from saved`
                                          : `Save "${item.title}"`
                                      }
                                      onClick={() =>
                                        void runItemAction(item.id, isSaved ? 'unsave' : 'save')
                                      }
                                      className={`size-8 min-h-0 p-0 ${
                                        isSaved
                                          ? 'text-[var(--interactive-foreground)]'
                                          : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]'
                                      }`}
                                    >
                                      <Icon name="bookmark" size={14} />
                                    </Button>
                                  </Tooltip>
                                  <DropdownMenu modal={false}>
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        aria-label={`Actions for "${item.title}"`}
                                        className="size-8 min-h-0 p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
                                      >
                                        <Icon name="more" size={15} />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="min-w-[11rem]">
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          void runItemAction(item.id, isUnread ? 'read' : 'unread')
                                        }
                                      >
                                        <Icon name="mailOpen" size={14} />
                                        {isUnread ? 'Mark as read' : 'Mark as unread'}
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          void runItemAction(item.id, isSaved ? 'unsave' : 'save')
                                        }
                                      >
                                        <Icon name="bookmark" size={14} />
                                        {isSaved ? 'Remove from saved' : 'Save notification'}
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onSelect={() =>
                                          void runItemAction(item.id, isDone ? 'restore' : 'done')
                                        }
                                      >
                                        <Icon name={isDone ? 'recovery' : 'archive'} size={14} />
                                        {isDone ? 'Restore to inbox' : 'Mark as done'}
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {listQuery.data?.hasMore && listQuery.data.nextCursor ? (
                <div className="flex justify-center pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    loading={listQuery.isFetching}
                    onClick={() => setCursor(listQuery.data?.nextCursor ?? undefined)}
                  >
                    Load more notifications
                  </Button>
                </div>
              ) : null}
            </section>
          </div>
        </main>
      </div>

      <PendingNotificationsDialog
        config={config}
        open={pendingOpen}
        onOpenChange={setPendingOpen}
      />
    </div>
  );
}
