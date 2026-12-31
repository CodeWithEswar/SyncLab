import { Link, useNavigate } from 'react-router';
import {
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  ProjectAvatar,
  Timestamp,
  Tooltip,
  useCopyToClipboard,
  useToast,
} from '@synclab/ui';
import { roleHasPermission, type WorkspaceRole, type WorkspaceStatus } from '@synclab/permissions';
import type { ProjectDto } from '../workspaces/workspace-api';

function ProjectActionsMenu({
  workspaceSlug,
  workspaceStatus,
  role,
  project,
  onToggleArchive,
  onRequestDelete,
}: {
  readonly workspaceSlug: string;
  readonly workspaceStatus: WorkspaceStatus;
  readonly role: WorkspaceRole;
  readonly project: ProjectDto;
  readonly onToggleArchive?: ((project: ProjectDto) => void) | undefined;
  readonly onRequestDelete?: ((project: ProjectDto) => void) | undefined;
}) {
  const navigate = useNavigate();
  const { copy } = useCopyToClipboard();
  const { notify } = useToast();
  const projectHref = `/w/${encodeURIComponent(workspaceSlug)}/p/${encodeURIComponent(project.slug)}`;

  const canArchive =
    Boolean(onToggleArchive) &&
    workspaceStatus === 'active' &&
    project.status === 'active' &&
    roleHasPermission(role, 'project:archive');
  const canRestore =
    Boolean(onToggleArchive) &&
    workspaceStatus === 'active' &&
    project.status === 'archived' &&
    roleHasPermission(role, 'project:restore');
  const canDelete = Boolean(onRequestDelete) && roleHasPermission(role, 'project:delete');

  return (
    <DropdownMenu modal={false}>
      <Tooltip content="Project actions">
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Actions for ${project.name}`}
            className="relative z-10 size-8 min-h-0 shrink-0 p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
          >
            <Icon name="more" size={16} />
          </Button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent align="end" className="min-w-[11rem]">
        <DropdownMenuItem onSelect={() => void navigate(projectHref)}>
          <Icon name="externalLink" size={14} />
          Open project
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            void copy(project.slug).then((ok) => {
              if (ok) {
                notify({
                  title: 'Slug copied',
                  description: `/${project.slug}`,
                  variant: 'success',
                });
              }
            });
          }}
        >
          <Icon name="copy" size={14} />
          Copy slug
        </DropdownMenuItem>
        {canArchive && onToggleArchive ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onToggleArchive(project)}>
              <Icon name="lock" size={14} />
              Archive project
            </DropdownMenuItem>
          </>
        ) : null}
        {canRestore && onToggleArchive ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onToggleArchive(project)}>
              <Icon name="recovery" size={14} />
              Restore project
            </DropdownMenuItem>
          </>
        ) : null}
        {canDelete && onRequestDelete ? (
          <>
            {!canArchive && !canRestore ? <DropdownMenuSeparator /> : null}
            <DropdownMenuItem destructive onSelect={() => onRequestDelete(project)}>
              <Icon name="delete" size={14} />
              Delete project
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ProjectGridCard({
  workspaceSlug,
  workspaceStatus,
  role,
  project,
  onToggleArchive,
  onRequestDelete,
}: {
  readonly workspaceSlug: string;
  readonly workspaceStatus: WorkspaceStatus;
  readonly role: WorkspaceRole;
  readonly project: ProjectDto;
  readonly onToggleArchive?: (project: ProjectDto) => void;
  readonly onRequestDelete?: (project: ProjectDto) => void;
}) {
  const href = `/w/${encodeURIComponent(workspaceSlug)}/p/${encodeURIComponent(project.slug)}`;
  const description = project.description?.trim() ?? '';

  return (
    <article className="group relative flex min-h-[144px] min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] focus-within:border-[var(--interactive-outline)]">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <ProjectAvatar name={project.name} size="lg" />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-[0.9375rem] font-semibold leading-snug tracking-[-0.015em] text-[var(--foreground)]">
              <Link
                to={href}
                className="outline-none after:absolute after:inset-0 after:rounded-[var(--radius-card)] focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-[var(--focus-ring)]"
              >
                {project.name}
              </Link>
            </h3>
            <p className="truncate font-mono text-[0.75rem] text-[var(--foreground-subtle)]">
              /{project.slug}
            </p>
          </div>
        </div>
        <ProjectActionsMenu
          workspaceSlug={workspaceSlug}
          workspaceStatus={workspaceStatus}
          role={role}
          project={project}
          onToggleArchive={onToggleArchive}
          onRequestDelete={onRequestDelete}
        />
      </div>

      {description ? (
        <p className="line-clamp-2 text-[0.8125rem] leading-relaxed text-[var(--foreground-muted)]">
          {description}
        </p>
      ) : null}

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-2.5">
        <Badge
          tone={project.status === 'active' ? 'success' : 'warning'}
          size="sm"
          className="capitalize"
        >
          {project.status}
        </Badge>
        <Timestamp
          value={project.updatedAt}
          mode="relative"
          className="text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums"
        />
      </div>
    </article>
  );
}

export function ProjectListRow({
  workspaceSlug,
  workspaceStatus,
  role,
  project,
  onToggleArchive,
  onRequestDelete,
}: {
  readonly workspaceSlug: string;
  readonly workspaceStatus: WorkspaceStatus;
  readonly role: WorkspaceRole;
  readonly project: ProjectDto;
  readonly onToggleArchive?: (project: ProjectDto) => void;
  readonly onRequestDelete?: (project: ProjectDto) => void;
}) {
  const href = `/w/${encodeURIComponent(workspaceSlug)}/p/${encodeURIComponent(project.slug)}`;

  return (
    <div className="group relative flex min-h-[68px] min-w-0 items-center justify-between gap-3 px-4 py-3 transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] focus-within:bg-[var(--surface-hover)] @2xl/wsd:grid @2xl/wsd:grid-cols-[minmax(0,2fr)_6.5rem_9rem_2.25rem] @2xl/wsd:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <ProjectAvatar name={project.name} size="default" />
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-sm font-semibold tracking-[-0.01em] text-[var(--foreground)]">
            <Link
              to={href}
              className="outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-[var(--focus-ring)]"
            >
              {project.name}
            </Link>
          </h3>
          <p className="truncate font-mono text-[0.75rem] text-[var(--foreground-subtle)]">
            /{project.slug}
          </p>
          <div className="mt-1.5 flex items-center gap-2 @2xl/wsd:hidden">
            <Badge
              tone={project.status === 'active' ? 'success' : 'warning'}
              size="sm"
              className="capitalize"
            >
              {project.status}
            </Badge>
            <Timestamp
              value={project.updatedAt}
              mode="relative"
              className="text-[0.6875rem] text-[var(--foreground-subtle)]"
            />
          </div>
        </div>
      </div>

      <div className="hidden @2xl/wsd:flex @2xl/wsd:items-center">
        <Badge
          tone={project.status === 'active' ? 'success' : 'warning'}
          size="sm"
          className="capitalize"
        >
          {project.status}
        </Badge>
      </div>

      <div className="hidden text-xs text-[var(--foreground-subtle)] tabular-nums @2xl/wsd:flex @2xl/wsd:items-center">
        <Timestamp value={project.updatedAt} mode="relative" />
      </div>

      <div className="flex shrink-0 items-center justify-end">
        <ProjectActionsMenu
          workspaceSlug={workspaceSlug}
          workspaceStatus={workspaceStatus}
          role={role}
          project={project}
          onToggleArchive={onToggleArchive}
          onRequestDelete={onRequestDelete}
        />
      </div>
    </div>
  );
}
