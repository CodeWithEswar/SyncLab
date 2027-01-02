import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  Badge,
  Button,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ProjectAvatar,
  SearchInput,
  Skeleton,
  cn,
} from '@synclab/ui';
import { SyncedWorkspaceAvatar } from '../workspaces/SyncedWorkspaceAvatar';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';

export interface ProjectScopeSelectorProps {
  readonly workspaces: readonly WorkspaceSummaryDto[];
  readonly selectedWorkspace: WorkspaceSummaryDto | null;
  readonly projects: readonly ProjectDto[];
  readonly selectedProject: ProjectDto | null;
  readonly loading: boolean;
  readonly onSelectWorkspace: (workspace: WorkspaceSummaryDto) => void;
  readonly onSelectProject: (workspace: WorkspaceSummaryDto, project: ProjectDto) => void;
  readonly className?: string;
}

/**
 * Professional searchable workspace + project selector backed by real queries.
 * Displays `SyncedWorkspaceAvatar` and `ProjectAvatar` with flush-right chevron
 * alignment across mobile, tablet, and desktop.
 */
export function ProjectScopeSelector({
  workspaces,
  selectedWorkspace,
  projects,
  selectedProject,
  loading,
  onSelectWorkspace,
  onSelectProject,
  className,
}: ProjectScopeSelectorProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((proj) => {
      if (!q) return true;
      return proj.name.toLowerCase().includes(q) || proj.slug.toLowerCase().includes(q);
    });
  }, [projects, query]);

  const triggerLabel = loading
    ? 'Loading projects…'
    : selectedProject
      ? selectedProject.name
      : 'Select project';

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery('');
      }}
    >
      <PopoverTrigger asChild>
        <Button
          size="sm"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label={
            selectedProject && selectedWorkspace
              ? `Workspace ${selectedWorkspace.name}, Project ${selectedProject.name}`
              : 'Select project'
          }
          className={cn(
            'min-h-[2.375rem] min-w-0 justify-between gap-2 rounded-[var(--radius-xl)] border-[var(--border-strong)] bg-[var(--card)] px-2.5 py-1.5 font-normal text-[var(--foreground)] hover:border-[var(--interactive-outline)] hover:bg-[var(--surface-hover)]/60 [&>span]:w-full [&>span]:justify-between',
            className,
          )}
        >
          <span className="flex min-w-0 items-center gap-2">
            {selectedWorkspace ? (
              <SyncedWorkspaceAvatar
                workspaceId={selectedWorkspace.id}
                name={selectedWorkspace.name}
                avatarConfig={selectedWorkspace.avatarConfig}
                size="xs"
                className="shrink-0"
              />
            ) : null}
            {selectedWorkspace && selectedProject ? (
              <span
                aria-hidden="true"
                className="shrink-0 text-xs text-[var(--foreground-subtle)]"
              >
                /
              </span>
            ) : null}
            {selectedProject ? (
              <ProjectAvatar name={selectedProject.name} size="xs" className="shrink-0" />
            ) : !selectedWorkspace ? (
              <Icon name="folder" size={14} className="shrink-0 text-[var(--foreground-muted)]" />
            ) : null}
            <span className="min-w-0 truncate text-left text-xs font-medium text-[var(--foreground)]">
              {triggerLabel}
            </span>
            {selectedProject?.status === 'archived' ? (
              <Badge size="compact" tone="warning" className="shrink-0">
                Archived
              </Badge>
            ) : null}
          </span>
          <Icon name="chevronDown" size={14} className="shrink-0 text-[var(--foreground-muted)]" />
        </Button>
      </PopoverTrigger>

      <PopoverContent align="start" className="w-[min(22rem,calc(100dvw-1.5rem))] space-y-3 p-3">
        {workspaces.length > 0 ? (
          <div className="space-y-1.5">
            <span className="px-1 text-[0.6875rem] font-semibold tracking-wide text-[var(--foreground-subtle)] uppercase">
              Workspaces
            </span>
            <ul
              role="listbox"
              aria-label="Accessible workspaces"
              className="scrollbar-premium max-h-36 space-y-0.5 overflow-y-auto"
            >
              {workspaces.map((ws) => {
                const isWsActive = selectedWorkspace?.id === ws.id;
                return (
                  <li key={ws.id} role="option" aria-selected={isWsActive}>
                    <button
                      type="button"
                      onClick={() => onSelectWorkspace(ws)}
                      className={cn(
                        'flex w-full min-w-0 items-center justify-between gap-2.5 rounded-[var(--radius-navigation)] px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                        isWsActive
                          ? 'bg-[var(--selected-background)]/40 text-[var(--foreground)]'
                          : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                      )}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2.5">
                        <SyncedWorkspaceAvatar
                          workspaceId={ws.id}
                          name={ws.name}
                          avatarConfig={ws.avatarConfig}
                          size="xs"
                          className="shrink-0"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium text-[var(--foreground)]">
                            {ws.name}
                          </span>
                          <span className="block truncate text-[0.6875rem] capitalize text-[var(--foreground-muted)]">
                            {ws.type} · {ws.projectCount}{' '}
                            {ws.projectCount === 1 ? 'project' : 'projects'}
                          </span>
                        </span>
                      </span>
                      {isWsActive ? (
                        <Icon
                          name="check"
                          size={14}
                          className="shrink-0 text-[var(--interactive-outline)]"
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className="space-y-2 border-t border-[var(--border)] pt-2.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[0.6875rem] font-semibold tracking-wide text-[var(--foreground-subtle)] uppercase">
              Projects
            </span>
            {selectedWorkspace ? (
              <span className="truncate pl-2 text-[0.6875rem] text-[var(--foreground-muted)]">
                {selectedWorkspace.name}
              </span>
            ) : null}
          </div>

          <SearchInput
            aria-label="Search projects"
            placeholder="Search projects…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery('')}
          />

          {loading ? (
            <div className="space-y-2 py-1" role="status">
              <span className="sr-only">Loading projects</span>
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ) : filteredProjects.length === 0 ? (
            <div className="space-y-2 rounded-[var(--radius-panel)] border border-dashed border-[var(--border)] p-4 text-center text-xs text-[var(--foreground-muted)]">
              <p>
                {query.trim()
                  ? 'No matching projects found.'
                  : selectedWorkspace
                    ? `No accessible projects in ${selectedWorkspace.name}.`
                    : 'No accessible workspaces found.'}
              </p>
              <Button asChild size="compact" variant="outline">
                <Link
                  to={
                    selectedWorkspace
                      ? `/w/${encodeURIComponent(selectedWorkspace.slug)}/projects`
                      : '/workspaces'
                  }
                  onClick={() => setOpen(false)}
                >
                  {selectedWorkspace ? 'Manage projects' : 'Open workspaces'}
                </Link>
              </Button>
            </div>
          ) : (
            <ul
              role="listbox"
              aria-label="Accessible projects"
              className="scrollbar-premium max-h-56 space-y-0.5 overflow-y-auto"
            >
              {filteredProjects.map((proj) => {
                const isSelected =
                  selectedProject?.id === proj.id && selectedWorkspace?.id === proj.workspaceId;
                return (
                  <li key={proj.id} role="option" aria-selected={isSelected}>
                    <button
                      type="button"
                      onClick={() => {
                        if (!selectedWorkspace) return;
                        onSelectProject(selectedWorkspace, proj);
                        setOpen(false);
                      }}
                      className={cn(
                        'flex w-full min-w-0 items-center justify-between gap-2.5 rounded-[var(--radius-navigation)] px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                        isSelected
                          ? 'bg-[var(--selected-background)]/40 text-[var(--foreground)]'
                          : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                      )}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-2.5">
                        <ProjectAvatar name={proj.name} size="xs" className="shrink-0" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium text-[var(--foreground)]">
                            {proj.name}
                          </span>
                          <span className="block truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                            {proj.slug}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        {proj.status === 'archived' ? (
                          <Badge size="compact" tone="warning">
                            Archived
                          </Badge>
                        ) : null}
                        {isSelected ? (
                          <Icon
                            name="check"
                            size={14}
                            className="text-[var(--interactive-outline)]"
                          />
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
