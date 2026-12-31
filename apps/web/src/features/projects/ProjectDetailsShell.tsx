import { useEffect, useRef, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge, Button, Icon, ProjectAvatar, Tooltip, cn } from '@synclab/ui';
import { WorkspaceDetailsShell } from '../workspaces/WorkspaceDetailsShell';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';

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

export interface ProjectDetailsShellProps {
  readonly workspace: WorkspaceSummaryDto;
  readonly project: ProjectDto;
  readonly active: ProjectNavTab;
  readonly extraTab?: ProjectExtraTab | undefined;
  readonly actions?: ReactNode;
  readonly children: ReactNode;
}

/**
 * Unified shell shared by all project detail routes inside a workspace
 * (`Overview`, core engineering resource tabs, hosted studios, and `Settings`).
 */
export function ProjectDetailsShell({
  workspace,
  project,
  active,
  extraTab,
  actions,
  children,
}: ProjectDetailsShellProps) {
  const navigate = useNavigate();
  const activeTabRef = useRef<HTMLAnchorElement | null>(null);
  const base = `/w/${encodeURIComponent(workspace.slug)}`;
  const projectBase = `${base}/p/${encodeURIComponent(project.slug)}`;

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
    { id: 'settings', label: 'Settings', to: `${projectBase}/settings` },
  ];

  useEffect(() => {
    const el = activeTabRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [active]);

  return (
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
        </nav>
      </div>

      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </WorkspaceDetailsShell>
  );
}
