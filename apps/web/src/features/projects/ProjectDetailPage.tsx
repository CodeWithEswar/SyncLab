import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams } from 'react-router';
import {
  Alert,
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  Badge,
  Button,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  PanelBody,
  PanelHeader,
  ProjectAvatar,
  Textarea,
  cn,
  useToast,
} from '@synclab/ui';
import { isValidSlug, normalizeSlug, roleHasPermission } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { ContentPanel, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RequestFailure } from '../workspaces/RequestFailure';
import { WorkspaceDetailsLoading } from '../workspaces/WorkspaceDetailsShell';
import { ProjectDetailsShell } from './ProjectDetailsShell';
import { ProjectOverviewPanel } from './ProjectOverviewPanel';
import {
  WorkspaceAuthRequiredView,
  useProjectQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ApiClientError, apiRequest } from '../workspaces/workspace-api';

const PROJECT_NAME_MAX = 80;
const PROJECT_SLUG_MAX = 64;
const PROJECT_DESC_MAX = 400;

type SlugCheckState =
  | { readonly status: 'unchanged' }
  | { readonly status: 'invalid'; readonly slug: string }
  | { readonly status: 'checking'; readonly slug: string }
  | { readonly status: 'available'; readonly slug: string }
  | { readonly status: 'taken'; readonly slug: string }
  | { readonly status: 'error'; readonly slug: string };

function CharCounter({ current, max }: { readonly current: number; readonly max: number }) {
  const isAtMax = current >= max;
  const isNearMax = !isAtMax && current >= Math.floor(max * 0.9);
  return (
    <span
      aria-live="off"
      className={cn(
        'font-mono text-[0.6875rem] tabular-nums transition-colors duration-[var(--duration-fast)]',
        isAtMax
          ? 'font-medium text-[var(--danger-foreground)]'
          : isNearMax
            ? 'text-[var(--warning-foreground)]'
            : 'text-[var(--foreground-subtle)]',
      )}
    >
      {current}/{max}
    </span>
  );
}

export default function ProjectDetailPage({
  mode = 'overview',
}: {
  readonly mode?: 'overview' | 'settings';
}) {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug: string;
    projectSlug: string;
  }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectQuery = useProjectQuery(workspace?.id, projectSlug);
  const project = projectQuery.data;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slugCheck, setSlugCheck] = useState<SlugCheckState>({ status: 'unchanged' });
  const getAccessTokenRef = useRef(getAccessToken);

  useEffect(() => {
    getAccessTokenRef.current = getAccessToken;
  }, [getAccessToken]);

  useEffect(() => {
    if (project) {
      setName(project.name);
      setDescription(project.description ?? '');
      setSlugCheck({ status: 'unchanged' });
    }
  }, [project]);

  const workspaceId = workspace?.id;
  const projectId = project?.id;
  const projectSlugCurrent = project?.slug ?? '';
  const projectNameCurrent = project?.name ?? '';
  const canCheckSlug =
    mode === 'settings' &&
    Boolean(workspaceId) &&
    Boolean(projectId) &&
    workspace?.status === 'active' &&
    project?.status === 'active' &&
    Boolean(workspace && roleHasPermission(workspace.role, 'project:update'));
  const trimmedName = name.trim();
  const candidateSlug = normalizeSlug(trimmedName).slice(0, PROJECT_SLUG_MAX);
  const isNameChanged = project !== undefined && trimmedName !== projectNameCurrent.trim();

  useEffect(() => {
    if (
      !canCheckSlug ||
      !workspaceId ||
      !projectId ||
      !isNameChanged ||
      candidateSlug === projectSlugCurrent
    ) {
      setSlugCheck((prev) => (prev.status === 'unchanged' ? prev : { status: 'unchanged' }));
      return undefined;
    }
    if (candidateSlug.length === 0 || !isValidSlug(candidateSlug)) {
      setSlugCheck((prev) =>
        prev.status === 'invalid' && prev.slug === candidateSlug
          ? prev
          : { status: 'invalid', slug: candidateSlug },
      );
      return undefined;
    }

    const controller = new AbortController();
    setSlugCheck((prev) =>
      prev.status === 'checking' && prev.slug === candidateSlug
        ? prev
        : { status: 'checking', slug: candidateSlug },
    );

    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const token = await getAccessTokenRef.current();
          if (!token || controller.signal.aborted) return;
          const res = await apiRequest<{ slug: string; available: boolean }>(
            config.VITE_API_BASE_URL,
            `/v1/workspaces/${encodeURIComponent(workspaceId)}/projects/slug-availability?slug=${encodeURIComponent(candidateSlug)}&excludeId=${encodeURIComponent(projectId)}`,
            token,
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          setSlugCheck(
            res.available
              ? { status: 'available', slug: res.slug }
              : { status: 'taken', slug: res.slug },
          );
        } catch {
          if (controller.signal.aborted) return;
          setSlugCheck({ status: 'error', slug: candidateSlug });
        }
      })();
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    canCheckSlug,
    candidateSlug,
    config.VITE_API_BASE_URL,
    isNameChanged,
    projectId,
    projectSlugCurrent,
    workspaceId,
  ]);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Project" />;
  }

  if (workspaceQuery.isLoading || projectQuery.isLoading) {
    return <WorkspaceDetailsLoading />;
  }

  if (workspaceQuery.isError || !workspace || projectQuery.isError || !project) {
    return (
      <PageLayout variant="full" className="gap-4 px-3 py-4 sm:px-6">
        {workspaceQuery.isError ? (
          <RequestFailure
            error={workspaceQuery.error}
            retry={() => void workspaceQuery.refetch()}
            busy={workspaceQuery.isFetching}
          />
        ) : (
          <RequestFailure
            error={projectQuery.error}
            retry={() => void projectQuery.refetch()}
            busy={projectQuery.isFetching}
          />
        )}
      </PageLayout>
    );
  }

  const base = `/w/${encodeURIComponent(workspace.slug)}`;
  const isWritable = workspace.status === 'active' && project.status === 'active';
  const canUpdate = isWritable && roleHasPermission(workspace.role, 'project:update');
  const canArchive = isWritable && roleHasPermission(workspace.role, 'project:archive');
  const canRestore =
    workspace.status === 'active' &&
    project.status === 'archived' &&
    roleHasPermission(workspace.role, 'project:restore');
  const canDelete =
    workspace.status === 'active' && roleHasPermission(workspace.role, 'project:delete');

  const trimmedDescription = description.trim();
  const hasDetailChanges =
    trimmedName !== project.name.trim() ||
    (trimmedDescription || null) !== (project.description?.trim() || null);
  const slugBlocksSave =
    isNameChanged &&
    (slugCheck.status === 'checking' ||
      slugCheck.status === 'taken' ||
      slugCheck.status === 'invalid');

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['projects', identity?.userId, workspace.id] }),
      queryClient.invalidateQueries({
        queryKey: ['project', identity?.userId, workspace.id, project.slug],
      }),
      queryClient.invalidateQueries({ queryKey: ['workspace', identity?.userId, workspace.slug] }),
      queryClient.invalidateQueries({ queryKey: ['audit-events', identity?.userId, workspace.id] }),
    ]);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canUpdate || busy || !hasDetailChanges) return;
    if (trimmedName.length === 0) {
      setError('Project name is required.');
      return;
    }
    if (trimmedName.length > PROJECT_NAME_MAX) {
      setError(`Project name must be ${PROJECT_NAME_MAX} characters or fewer.`);
      return;
    }
    if (trimmedDescription.length > PROJECT_DESC_MAX) {
      setError(`Description must be ${PROJECT_DESC_MAX} characters or fewer.`);
      return;
    }
    if (slugCheck.status === 'invalid') {
      setError('Enter a name that produces a valid slug (letters, numbers, and hyphens).');
      return;
    }
    if (slugCheck.status === 'checking') {
      setError('Please wait while slug availability is checked.');
      return;
    }
    if (slugCheck.status === 'taken') {
      setError(`Slug "${slugCheck.slug}" is already taken in this workspace.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}`,
        token,
        {
          method: 'PATCH',
          body: JSON.stringify({
            name: trimmedName,
            description: trimmedDescription || null,
          }),
        },
      );
      await invalidate();
      notify({ title: 'Project updated', variant: 'success' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update project.');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (action: 'archive' | 'restore') => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}/${action}`,
        token,
        { method: 'POST' },
      );
      await invalidate();
      notify({
        title: action === 'archive' ? 'Project archived' : 'Project restored',
        variant: 'info',
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : `Unable to ${action} project.`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!canDelete || busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}`,
        token,
        { method: 'DELETE' },
      );
      await queryClient.invalidateQueries({
        queryKey: ['projects', identity?.userId, workspace.id],
      });
      notify({ title: 'Project deleted', variant: 'info' });
      void navigate(`${base}/projects`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to delete project.');
      setBusy(false);
    }
  };

  return (
    <ProjectDetailsShell workspace={workspace} project={project} active={mode}>
      {error ? <FieldError>{error}</FieldError> : null}

      {project.status === 'archived' ? (
        <Alert
          tone="warning"
          title="Project is archived"
          description="Engineering mutations are disabled until an owner or admin restores this project."
        />
      ) : null}

      {mode === 'overview' ? (
        <ProjectOverviewPanel workspace={workspace} project={project} />
      ) : (
        <div className="flex min-w-0 flex-col gap-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">Project avatar</span>
            </PanelHeader>
            <PanelBody>
              <div className="flex flex-wrap items-center gap-4">
                <ProjectAvatar name={name.trim() || project.name} size="2xl" />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-semibold text-[var(--foreground)]">
                    Auto-generated identity
                  </p>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Built automatically from up to two space-separated initials with a signature 3D
                    gradient. Project avatars are not editable.
                  </p>
                </div>
              </div>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">General settings</span>
            </PanelHeader>
            <PanelBody>
              <form className="space-y-4" onSubmit={(e) => void handleSave(e)}>
                <FormField>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="proj-edit-name" required>
                      Name
                    </FieldLabel>
                    <CharCounter current={name.length} max={PROJECT_NAME_MAX} />
                  </div>
                  <Input
                    id="proj-edit-name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError(null);
                    }}
                    maxLength={PROJECT_NAME_MAX}
                    invalid={slugCheck.status === 'taken' || slugCheck.status === 'invalid'}
                    disabled={!canUpdate}
                  />
                </FormField>

                <FormField>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <FieldLabel htmlFor="proj-edit-slug">Slug</FieldLabel>
                    {isNameChanged && slugCheck.status === 'checking' ? (
                      <Badge tone="neutral" className="gap-1.5">
                        <Icon name="loading" size={12} className="animate-spin" />
                        Checking…
                      </Badge>
                    ) : slugCheck.status === 'available' ? (
                      <Badge tone="success">
                        <Icon name="check" size={12} className="mr-1" />
                        Available
                      </Badge>
                    ) : slugCheck.status === 'taken' ? (
                      <Badge tone="danger">
                        <Icon name="close" size={12} className="mr-1" />
                        Unavailable
                      </Badge>
                    ) : slugCheck.status === 'invalid' ? (
                      <Badge tone="danger">Invalid slug</Badge>
                    ) : slugCheck.status === 'error' ? (
                      <Badge tone="warning">Check unavailable</Badge>
                    ) : (
                      <Badge tone="neutral">Read-only</Badge>
                    )}
                  </div>
                  <Input id="proj-edit-slug" value={project.slug} readOnly className="font-mono" />
                  {slugCheck.status === 'taken' ? (
                    <FieldError>
                      Slug <span className="font-mono">{slugCheck.slug}</span> is already taken in
                      this workspace. Choose a different project name.
                    </FieldError>
                  ) : slugCheck.status === 'invalid' ? (
                    <FieldError>
                      Enter a project name that produces a valid slug (letters, numbers, and
                      hyphens).
                    </FieldError>
                  ) : slugCheck.status === 'available' ? (
                    <FieldDescription>
                      Derived slug <span className="font-mono">{slugCheck.slug}</span> is available.
                      Project URL remains{' '}
                      <span className="font-mono">
                        /w/{workspace.slug}/p/{project.slug}
                      </span>
                      .
                    </FieldDescription>
                  ) : slugCheck.status === 'error' ? (
                    <FieldDescription>
                      Could not check availability right now. Changes can still be saved.
                    </FieldDescription>
                  ) : (
                    <FieldDescription>
                      Project URL{' '}
                      <span className="font-mono">
                        /w/{workspace.slug}/p/{project.slug}
                      </span>{' '}
                      cannot be edited.
                    </FieldDescription>
                  )}
                </FormField>

                <FormField>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="proj-edit-desc">Description</FieldLabel>
                    <CharCounter current={description.length} max={PROJECT_DESC_MAX} />
                  </div>
                  <Textarea
                    id="proj-edit-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={PROJECT_DESC_MAX}
                    disabled={!canUpdate}
                  />
                </FormField>
                {canUpdate ? (
                  <Button
                    type="submit"
                    size="sm"
                    loading={busy}
                    disabled={!hasDetailChanges || slugBlocksSave}
                  >
                    Save changes
                  </Button>
                ) : (
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Editing requires Owner, Admin, or Editor role on an active project.
                  </p>
                )}
              </form>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">Lifecycle</span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              {canArchive ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--foreground)]">Archive project</p>
                    <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                      Makes this project read-only until restored.
                    </p>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="sm" loading={busy}>
                        Archive
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent
                      title={`Archive "${project.name}"?`}
                      description="Members will retain read access, but edits will be blocked until restored."
                      confirmLabel="Archive project"
                      onConfirm={() => void handleStatusChange('archive')}
                    />
                  </AlertDialog>
                </div>
              ) : null}

              {canRestore ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-[var(--foreground)]">Restore project</p>
                    <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                      Returns this project to active status.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    loading={busy}
                    onClick={() => void handleStatusChange('restore')}
                  >
                    Restore
                  </Button>
                </div>
              ) : null}

              {canDelete ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-4">
                  <div>
                    <p className="text-sm font-medium text-[var(--foreground)]">Delete project</p>
                    <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                      Permanently deletes this project from the workspace.
                    </p>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="destructive" size="sm" loading={busy}>
                        Delete permanently
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent
                      title={`Delete "${project.name}"?`}
                      description="This action cannot be undone."
                      confirmLabel="Delete project"
                      destructive
                      onConfirm={() => void handleDelete()}
                    />
                  </AlertDialog>
                </div>
              ) : !canArchive && !canRestore ? (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Archiving and deleting projects requires Owner or Admin role.
                </p>
              ) : null}
            </PanelBody>
          </ContentPanel>
        </div>
      )}
    </ProjectDetailsShell>
  );
}
