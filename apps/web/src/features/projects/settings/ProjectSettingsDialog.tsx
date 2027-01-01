import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogContent,
  Dialog,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRawContent,
  DialogTitle,
  Icon,
  ProjectAvatar,
  Select,
  Tabs,
  TabsList,
  TabsTrigger,
  cn,
  type SelectOption,
} from '@synclab/ui';
import type { WebConfig } from '../../../env';
import type { ProjectDto, WorkspaceSummaryDto } from '../../workspaces/workspace-api';
import {
  DataConflictsSettingsSection,
  DevicesSettingsSection,
  LocalStorageSettingsSection,
  QueuesSettingsSection,
  SynchronizationSettingsSection,
} from './EnginePolicySections';
import { AccessPermissionsSection, GeneralSettingsSection } from './GeneralAccessSections';
import {
  AuditActivitySection,
  BenchmarksSettingsSection,
  DangerZoneSection,
  NotificationsSettingsSection,
  SimulationSettingsSection,
} from './GovernanceSections';
import {
  PROJECT_SETTINGS_GROUPS,
  PROJECT_SETTINGS_SECTIONS,
  getGroupForSection,
  getSectionsByGroup,
  parseSettingsSection,
  type ProjectSettingsGroupId,
  type ProjectSettingsSectionId,
} from './settings-registry';

export interface ProjectSettingsDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly activeSection: ProjectSettingsSectionId;
  readonly onSectionChange: (section: ProjectSettingsSectionId) => void;
  readonly workspace: WorkspaceSummaryDto;
  readonly project: ProjectDto;
  readonly config: WebConfig;
}

type PendingIntent =
  | { readonly type: 'close' }
  | { readonly type: 'section'; readonly section: ProjectSettingsSectionId }
  | null;

/**
 * Tracks active scroll state so `.scrollbar-premium` stays invisible by default
 * and reveals its thumb immediately while scrolling (no layout shift).
 */
function useAutoHideScrollbar(idleMs = 700) {
  const [scrolling, setScrolling] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    },
    [],
  );

  const onScroll = useCallback(() => {
    setScrolling(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setScrolling(false);
      timerRef.current = null;
    }, idleMs);
  }, [idleMs]);

  return {
    onScroll,
    className: scrolling
      ? 'scrollbar-premium'
      : 'scrollbar-premium [--scrollbar-thumb:transparent] [--scrollbar-track:transparent] hover:[--scrollbar-thumb:transparent]',
  };
}

/**
 * Centralized ChatGPT / Linear / Antigravity-style Project Settings Dialog.
 * - Desktop (`lg+`): centered dialog (`max-w-[1080px]`, `h-[min(85dvh,780px)]`) with left sidebar.
 * - Mobile / tablet (`<lg`): full-screen dialog (`100dvh`) with scrollable category tabs + section Select.
 * Preserves active engineering studio, simulation state, topology canvas, and benchmark results underneath.
 */
export function ProjectSettingsDialog({
  open,
  onOpenChange,
  activeSection,
  onSectionChange,
  workspace,
  project,
  config,
}: ProjectSettingsDialogProps) {
  const [isDirty, setIsDirty] = useState(false);
  const [pendingIntent, setPendingIntent] = useState<PendingIntent>(null);
  const mobileTabsRef = useRef<HTMLDivElement | null>(null);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const sidebarScroll = useAutoHideScrollbar();
  const contentScroll = useAutoHideScrollbar();
  const projectBase = `/w/${encodeURIComponent(workspace.slug)}/p/${encodeURIComponent(project.slug)}`;

  const activeGroup = getGroupForSection(activeSection);
  const groupSections = useMemo(() => getSectionsByGroup(activeGroup), [activeGroup]);
  const mobileSectionOptions = useMemo<readonly SelectOption[]>(
    () => groupSections.map((s) => ({ value: s.id, label: s.label })),
    [groupSections],
  );

  const groupedSections = useMemo(
    () =>
      PROJECT_SETTINGS_GROUPS.map((group) => ({
        group,
        items: PROJECT_SETTINGS_SECTIONS.filter((item) => item.group === group.id),
      })),
    [],
  );

  useEffect(() => {
    if (!open) {
      setIsDirty(false);
      setPendingIntent(null);
    }
  }, [open]);

  useEffect(() => {
    const activeEl = mobileTabsRef.current?.querySelector<HTMLElement>('[data-state="active"]');
    if (activeEl && typeof activeEl.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [activeGroup, open]);

  useEffect(() => {
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [activeSection]);

  const handleDirtyChange = useCallback((dirty: boolean) => {
    setIsDirty(dirty);
  }, []);

  const requestClose = useCallback(() => {
    if (isDirty) {
      setPendingIntent({ type: 'close' });
      return;
    }
    onOpenChange(false);
  }, [isDirty, onOpenChange]);

  const requestSection = useCallback(
    (next: ProjectSettingsSectionId) => {
      if (next === activeSection) return;
      if (isDirty) {
        setPendingIntent({ type: 'section', section: next });
        return;
      }
      onSectionChange(next);
    },
    [activeSection, isDirty, onSectionChange],
  );

  const handleMobileGroupChange = (groupId: string) => {
    const nextSections = getSectionsByGroup(groupId as ProjectSettingsGroupId);
    const first = nextSections[0];
    if (first) requestSection(first.id);
  };

  const confirmDiscard = () => {
    const intent = pendingIntent;
    setPendingIntent(null);
    setIsDirty(false);
    if (!intent) return;
    if (intent.type === 'close') {
      onOpenChange(false);
    } else {
      onSectionChange(intent.section);
    }
  };

  const renderSection = () => {
    switch (activeSection) {
      case 'general':
        return (
          <GeneralSettingsSection
            workspace={workspace}
            project={project}
            config={config}
            onDirtyChange={handleDirtyChange}
          />
        );
      case 'access':
        return <AccessPermissionsSection workspace={workspace} project={project} />;
      case 'sync':
        return <SynchronizationSettingsSection projectBase={projectBase} />;
      case 'storage':
        return <LocalStorageSettingsSection projectBase={projectBase} />;
      case 'devices':
        return <DevicesSettingsSection projectBase={projectBase} />;
      case 'queues':
        return <QueuesSettingsSection projectBase={projectBase} />;
      case 'data':
        return <DataConflictsSettingsSection projectBase={projectBase} />;
      case 'simulation':
        return <SimulationSettingsSection projectBase={projectBase} />;
      case 'benchmarks':
        return <BenchmarksSettingsSection projectBase={projectBase} />;
      case 'notifications':
        return <NotificationsSettingsSection config={config} />;
      case 'audit':
        return <AuditActivitySection workspace={workspace} project={project} />;
      case 'danger':
        return <DangerZoneSection workspace={workspace} project={project} config={config} />;
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) requestClose();
          else onOpenChange(true);
        }}
      >
        <DialogPortal>
          <DialogOverlay className="fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)]" />
          <DialogRawContent
            onEscapeKeyDown={(e) => {
              if (isDirty) {
                e.preventDefault();
                setPendingIntent({ type: 'close' });
              }
            }}
            onPointerDownOutside={(e) => {
              if (isDirty) {
                e.preventDefault();
                setPendingIntent({ type: 'close' });
              }
            }}
            className={cn(
              'fixed z-[var(--z-modal)] flex flex-col overflow-hidden bg-[var(--popover)] shadow-[var(--shadow-popover)] focus:outline-none',
              // Mobile & tablet (<lg): true full-screen dialog with safe-area padding & zero gaps.
              'inset-0 h-[100dvh] w-full max-w-none rounded-none border-0 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
              // Desktop (lg+): centered spacious dialog inspired by ChatGPT / Linear / Antigravity.
              'lg:top-1/2 lg:right-auto lg:bottom-auto lg:left-1/2 lg:h-[min(85dvh,780px)] lg:w-[min(1080px,calc(100%-2rem))] lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-[var(--radius-dialog)] lg:border lg:border-[var(--border)] lg:pt-0 lg:pb-0',
            )}
          >
            {/* Fixed Dialog Header */}
            <header className="flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--card)] px-4 sm:px-6">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <ProjectAvatar name={project.name} size="lg" className="size-9 shrink-0" />
                <div className="min-w-0 flex-1">
                  <DialogTitle className="truncate text-sm font-bold tracking-[-0.015em] text-[var(--foreground)] sm:text-base">
                    Project settings
                  </DialogTitle>
                  <DialogDescription className="truncate text-xs text-[var(--foreground-muted)]">
                    {project.name}
                  </DialogDescription>
                </div>
              </div>

              <DialogClose
                aria-label="Close project settings"
                onClick={(e) => {
                  if (isDirty) {
                    e.preventDefault();
                    setPendingIntent({ type: 'close' });
                  }
                }}
                className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border border-[var(--border)] text-[var(--foreground-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="close" size={16} />
              </DialogClose>
            </header>

            {/* Mobile & Tablet (<lg) Navigation: Horizontal Category Tabs + Section Select */}
            <div className="flex shrink-0 flex-col gap-2.5 border-b border-[var(--border)] bg-[var(--card)] px-4 py-2.5 lg:hidden">
              <Tabs value={activeGroup} onValueChange={handleMobileGroupChange} className="min-w-0">
                <div
                  ref={mobileTabsRef}
                  className="scrollbar-none -mx-4 overflow-x-auto overscroll-x-contain px-4"
                >
                  <TabsList className="h-8 w-max min-w-0 gap-1 rounded-none border-0 bg-transparent p-0">
                    {PROJECT_SETTINGS_GROUPS.map((group) => (
                      <TabsTrigger
                        key={group.id}
                        value={group.id}
                        className="h-7 shrink-0 px-2.5 text-xs whitespace-nowrap"
                      >
                        {group.label}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                </div>
              </Tabs>

              {groupSections.length > 1 ? (
                <Select
                  aria-label="Settings section"
                  value={activeSection}
                  onValueChange={(value) => requestSection(parseSettingsSection(value))}
                  options={mobileSectionOptions}
                  className="h-9 w-full text-xs"
                />
              ) : null}
            </div>

            {/* Body: Desktop Left Sidebar + Independent Scrolling Content */}
            <div className="flex min-h-0 flex-1 overflow-hidden">
              <nav
                aria-label="Project settings sections"
                onScroll={sidebarScroll.onScroll}
                className={cn(
                  sidebarScroll.className,
                  'hidden w-[232px] shrink-0 flex-col gap-4 overflow-y-auto overscroll-contain border-r border-[var(--border)] bg-[var(--sidebar)]/60 p-3 lg:flex',
                )}
              >
                {groupedSections.map(({ group, items }) => (
                  <div key={group.id} className="space-y-1">
                    <p className="px-2.5 pb-0.5 text-[0.6875rem] font-semibold tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
                      {group.label}
                    </p>
                    <ul className="space-y-0.5">
                      {items.map((item) => {
                        const isActive = item.id === activeSection;
                        return (
                          <li key={item.id}>
                            <button
                              type="button"
                              aria-current={isActive ? 'page' : undefined}
                              onClick={() => requestSection(item.id)}
                              className={cn(
                                'relative flex w-full cursor-pointer items-center gap-2.5 rounded-[var(--radius-navigation)] px-2.5 py-2 text-left text-[0.8125rem] font-medium transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                                isActive
                                  ? item.destructive
                                    ? 'bg-[var(--danger-subtle)] text-[var(--danger-foreground)]'
                                    : 'bg-[var(--card)] text-[var(--foreground)] shadow-xs before:absolute before:inset-y-1.5 before:left-0 before:w-[2px] before:rounded-full before:bg-[var(--foreground)]'
                                  : item.destructive
                                    ? 'text-[var(--danger-foreground)]/85 hover:bg-[var(--danger-subtle)]/70 hover:text-[var(--danger-foreground)]'
                                    : 'text-[var(--foreground-muted)] hover:bg-[var(--card)]/70 hover:text-[var(--foreground)]',
                              )}
                            >
                              <Icon
                                name={item.icon}
                                size={16}
                                className={cn(
                                  'shrink-0',
                                  item.destructive
                                    ? 'text-[var(--danger-foreground)]'
                                    : isActive
                                      ? 'text-[var(--foreground)]'
                                      : 'text-[var(--foreground-subtle)]',
                                )}
                              />
                              <span className="min-w-0 truncate">{item.label}</span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </nav>

              <div
                ref={contentScrollRef}
                onScroll={contentScroll.onScroll}
                className={cn(
                  contentScroll.className,
                  'min-w-0 flex-1 overflow-y-auto overscroll-contain bg-[var(--background)] p-4 sm:p-6',
                )}
              >
                <div className="mx-auto w-full max-w-3xl min-w-0">{renderSection()}</div>
              </div>
            </div>
          </DialogRawContent>
        </DialogPortal>
      </Dialog>

      <AlertDialog
        open={pendingIntent !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingIntent(null);
        }}
      >
        <AlertDialogContent
          title="Discard unsaved changes?"
          description="You have unsaved edits in General settings. Leaving now will discard them."
          cancelLabel="Keep editing"
          confirmLabel="Discard changes"
          destructive
          onConfirm={confirmDiscard}
        />
      </AlertDialog>
    </>
  );
}
