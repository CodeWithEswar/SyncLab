import {
  Suspense,
  createContext,
  lazy,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router';
import { Badge, Button, Icon, ProjectAvatar, Tooltip, cn } from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { useProjectRealtimeScope } from '../../lib/realtime/useRealtimeSync';
import { WorkspaceDetailsShell } from '../workspaces/WorkspaceDetailsShell';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import type { ProjectSettingsSectionId } from './settings/settings-registry';

const LazyProjectSettingsDialog = lazy(() =>
  import('./settings/ProjectSettingsDialog').then((mod) => ({
    default: mod.ProjectSettingsDialog,
  })),
);

export type ProjectNavTab =
  | 'overview'
  | 'data'
  | 'storage'
  | 'queues'
  | 'sync'
  | 'devices'
  | 'datasets'
  | 'conflicts'
  | 'chaos'
  | 'convergence'
  | 'playground'
  | 'benchmarks'
  | 'settings'
  | 'studio';

export interface ProjectExtraTab {
  readonly id: string;
  readonly label: string;
  readonly to: string;
}

export interface ProjectSettingsDialogController {
  readonly open: boolean;
  readonly section: ProjectSettingsSectionId;
  readonly openSettings: (section?: ProjectSettingsSectionId) => void;
  readonly closeSettings: () => void;
}

const ProjectSettingsDialogContext = createContext<ProjectSettingsDialogController | null>(null);

/**
 * Allows any project studio or contextual action inside `ProjectDetailsShell`
 * to open the centralized Project Settings Dialog directly to a section without
 * unmounting the active simulation, topology canvas, or benchmark state.
 */
export function useProjectSettingsDialog(): ProjectSettingsDialogController | null {
  return useContext(ProjectSettingsDialogContext);
}

export interface ProjectDetailsShellProps {
  readonly workspace: WorkspaceSummaryDto;
  readonly project: ProjectDto;
  readonly active: ProjectNavTab;
  readonly extraTab?: ProjectExtraTab | undefined;
  readonly actions?: ReactNode;
  /** Controlled open state used by the `/settings` deep-link compatibility route. */
  readonly settingsOpen?: boolean;
  readonly onSettingsOpenChange?: (open: boolean) => void;
  readonly settingsSection?: ProjectSettingsSectionId;
  readonly onSettingsSectionChange?: (section: ProjectSettingsSectionId) => void;
  readonly children: ReactNode;
}

/**
 * Unified shell shared by all project detail routes inside a workspace
 * (`Overview`, core engineering resource tabs, hosted studios, and centralized
 * `Settings` dialog trigger).
 */
export function ProjectDetailsShell({
  workspace,
  project,
  active,
  extraTab,
  actions,
  settingsOpen,
  onSettingsOpenChange,
  settingsSection,
  onSettingsSectionChange,
  children,
}: ProjectDetailsShellProps) {
  const navigate = useNavigate();
  const { config } = useOutletContext<ShellOutletContext>();
  useProjectRealtimeScope(config, workspace.id, project.id);
  const activeTabRef = useRef<HTMLAnchorElement | null>(null);
  const base = `/w/${encodeURIComponent(workspace.slug)}`;
  const projectBase = `${base}/p/${encodeURIComponent(project.slug)}`;

  const [internalOpen, setInternalOpen] = useState(false);
  const [internalSection, setInternalSection] = useState<ProjectSettingsSectionId>('general');

  const isControlledOpen = settingsOpen !== undefined;
  const dialogOpen = isControlledOpen ? settingsOpen : internalOpen;
  const dialogSection = settingsSection ?? internalSection;

  const setDialogOpen = useCallback(
    (next: boolean) => {
      if (isControlledOpen) {
        onSettingsOpenChange?.(next);
      } else {
        setInternalOpen(next);
      }
    },
    [isControlledOpen, onSettingsOpenChange],
  );

  const setDialogSection = useCallback(
    (next: ProjectSettingsSectionId) => {
      if (settingsSection !== undefined && onSettingsSectionChange) {
        onSettingsSectionChange(next);
      } else {
        setInternalSection(next);
      }
    },
    [onSettingsSectionChange, settingsSection],
  );

  const openSettings = useCallback(
    (section?: ProjectSettingsSectionId) => {
      if (section) setDialogSection(section);
      setDialogOpen(true);
    },
    [setDialogOpen, setDialogSection],
  );

  const closeSettings = useCallback(() => {
    setDialogOpen(false);
  }, [setDialogOpen]);

  const controller = useMemo<ProjectSettingsDialogController>(
    () => ({
      open: dialogOpen,
      section: dialogSection,
      openSettings,
      closeSettings,
    }),
    [closeSettings, dialogOpen, dialogSection, openSettings],
  );

  const coreLinks: readonly { id: string; label: string; to: string }[] = [
    { id: 'overview', label: 'Overview', to: projectBase },
    { id: 'data', label: 'Data foundation', to: `${projectBase}/data` },
    { id: 'storage', label: 'Local storage', to: `${projectBase}/storage` },
    { id: 'queues', label: 'Queues', to: `${projectBase}/queues` },
    { id: 'sync', label: 'Push sync', to: `${projectBase}/sync` },
    { id: 'devices', label: 'Devices', to: `${projectBase}/devices` },
    { id: 'datasets', label: 'Datasets', to: `${projectBase}/datasets` },
    { id: 'conflicts', label: 'Conflicts', to: `${projectBase}/conflicts` },
    { id: 'chaos', label: 'Chaos', to: `${projectBase}/chaos` },
    { id: 'convergence', label: 'Convergence', to: `${projectBase}/convergence` },
    { id: 'playground', label: 'Topology', to: `${projectBase}/playground` },
    { id: 'benchmarks', label: 'Benchmarks', to: `${projectBase}/benchmarks` },
  ];

  const coreTabIds = new Set(coreLinks.map((item) => item.id));
  const includeExtraTab = Boolean(
    extraTab && extraTab.id !== 'settings' && !coreTabIds.has(extraTab.id),
  );

  const projectLinks: readonly { id: string; label: string; to: string }[] = [
    ...coreLinks,
    ...(includeExtraTab && extraTab ? [extraTab] : []),
  ];

  useEffect(() => {
    const el = activeTabRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [active]);

  return (
    <ProjectSettingsDialogContext.Provider value={controller}>
      <WorkspaceDetailsShell workspace={workspace} active="projects">
        <div className="flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
          <div className="flex min-w-0 flex-col gap-2.5 p-4 pb-3 sm:p-5 sm:pb-3">
            <div className="flex min-w-0 flex-nowrap items-center justify-between gap-3">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <ProjectAvatar
                  name={project.name}
                  size="lg"
                  className="size-10 shrink-0 sm:size-11"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 flex-nowrap items-center gap-2">
                    <Tooltip content={project.name}>
                      <h2 className="min-w-0 truncate text-base font-bold tracking-[-0.02em] text-[var(--foreground)] sm:text-lg">
                        {project.name}
                      </h2>
                    </Tooltip>
                    <Badge
                      tone={project.status === 'active' ? 'success' : 'warning'}
                      size="sm"
                      className="shrink-0 capitalize"
                    >
                      {project.status}
                    </Badge>
                  </div>
                  <p className="truncate font-mono text-xs text-[var(--foreground-subtle)]">
                    /{workspace.slug}/p/{project.slug}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {actions}
                <Tooltip content="All projects">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    aria-label="All projects"
                    leadingIcon={<Icon name="arrowLeft" size={14} />}
                    onClick={() => void navigate(`${base}/projects`)}
                    className="size-9 min-h-0 shrink-0 rounded-full p-0 sm:h-9 sm:w-auto sm:px-3.5"
                  >
                    <span className="hidden sm:inline">All projects</span>
                  </Button>
                </Tooltip>
              </div>
            </div>

            {project.description?.trim() ? (
              <p className="max-w-3xl text-xs leading-relaxed text-[var(--foreground-muted)] sm:text-sm">
                {project.description.trim()}
              </p>
            ) : null}
          </div>

          <nav
            aria-label="Project navigation"
            className="scrollbar-none flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain border-t border-[var(--border)] px-3 sm:gap-2 sm:px-4"
          >
            {projectLinks.map((item) => {
              const isActive = item.id === active;
              return (
                <Link
                  key={item.id}
                  ref={isActive ? activeTabRef : undefined}
                  to={item.to}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'relative inline-flex h-10 shrink-0 items-center px-2.5 text-[0.8125rem] font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:rounded-[var(--radius-sm)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                    isActive
                      ? 'text-[var(--foreground)] after:absolute after:inset-x-1 after:bottom-0 after:h-[2px] after:rounded-full after:bg-[var(--foreground)]'
                      : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
                  )}
                >
                  {item.label}
                </Link>
              );
            })}

            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={dialogOpen}
              onClick={() => openSettings('general')}
              className={cn(
                'relative inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 px-2.5 text-[0.8125rem] font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:rounded-[var(--radius-sm)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                dialogOpen || active === 'settings'
                  ? 'text-[var(--foreground)] after:absolute after:inset-x-1 after:bottom-0 after:h-[2px] after:rounded-full after:bg-[var(--foreground)]'
                  : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
              )}
            >
              <Icon name="settings" size={14} className="shrink-0" />
              <span>Settings</span>
            </button>
          </nav>
        </div>

        <div className="flex min-w-0 flex-col gap-4">{children}</div>
      </WorkspaceDetailsShell>

      {dialogOpen ? (
        <Suspense fallback={null}>
          <LazyProjectSettingsDialog
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            activeSection={dialogSection}
            onSectionChange={setDialogSection}
            workspace={workspace}
            project={project}
            config={config}
          />
        </Suspense>
      ) : null}
    </ProjectSettingsDialogContext.Provider>
  );
}
