import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Badge,
  Button,
  CopyableValue,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  ProjectAvatar,
  Textarea,
  Timestamp,
  useToast,
} from '@synclab/ui';
import {
  ROLE_DESCRIPTIONS,
  isValidSlug,
  normalizeSlug,
  roleHasPermission,
} from '@synclab/permissions';
import type { WebConfig } from '../../../env';
import { useAuth } from '../../auth/providers/AuthProvider';
import { PermissionMatrix } from '../../permissions/PermissionGate';
import {
  ApiClientError,
  apiRequest,
  type ProjectDto,
  type WorkspaceSummaryDto,
} from '../../workspaces/workspace-api';
import {
  CharCounter,
  PolicyList,
  PolicyRow,
  SettingsSectionPanel,
  StudioLinkButton,
} from './SettingsPrimitives';
import { getSettingsSectionMeta } from './settings-registry';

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

export function GeneralSettingsSection({
  workspace,
  project,
  config,
  onDirtyChange,
}: {
  readonly workspace: WorkspaceSummaryDto;
  readonly project: ProjectDto;
  readonly config: WebConfig;
  readonly onDirtyChange?: (dirty: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { identity, getAccessToken } = useAuth();

  const [name, setName] = useState(project.name);
  const [description, setDescription] = useState(project.description ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [slugCheck, setSlugCheck] = useState<SlugCheckState>({ status: 'unchanged' });
  const getAccessTokenRef = useRef(getAccessToken);

  useEffect(() => {
    getAccessTokenRef.current = getAccessToken;
  }, [getAccessToken]);

  useEffect(() => {
    setName(project.name);
    setDescription(project.description ?? '');
    setSlugCheck({ status: 'unchanged' });
    setError(null);
  }, [project]);

  const isWritable = workspace.status === 'active' && project.status === 'active';
  const canUpdate = isWritable && roleHasPermission(workspace.role, 'project:update');
  const trimmedName = name.trim();
  const trimmedDescription = description.trim();
  const candidateSlug = normalizeSlug(trimmedName).slice(0, PROJECT_SLUG_MAX);
  const isNameChanged = trimmedName !== project.name.trim();
  const hasDetailChanges =
    isNameChanged || (trimmedDescription || null) !== (project.description?.trim() || null);

  useEffect(() => {
    onDirtyChange?.(hasDetailChanges);
  }, [hasDetailChanges, onDirtyChange]);

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  useEffect(() => {
    if (!canUpdate || !isNameChanged || candidateSlug === project.slug) {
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
            `/v1/workspaces/${encodeURIComponent(workspace.id)}/projects/slug-availability?slug=${encodeURIComponent(candidateSlug)}&excludeId=${encodeURIComponent(project.id)}`,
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
    canUpdate,
    candidateSlug,
    config.VITE_API_BASE_URL,
    isNameChanged,
    project.id,
    project.slug,
    workspace.id,
  ]);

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

  const handleDiscard = () => {
    setName(project.name);
    setDescription(project.description ?? '');
    setSlugCheck({ status: 'unchanged' });
    setError(null);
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

  const projectPath = `/w/${workspace.slug}/p/${project.slug}`;
  const shortId =
    project.id.length > 16 ? `${project.id.slice(0, 8)}…${project.id.slice(-4)}` : project.id;

  return (
    <SettingsSectionPanel meta={getSettingsSectionMeta('general')}>
      {error ? <FieldError>{error}</FieldError> : null}

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 p-4">
        <div className="flex min-w-0 items-center gap-3.5">
          <ProjectAvatar name={trimmedName || project.name} size="xl" className="shrink-0" />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                {trimmedName || project.name}
              </p>
              <Badge
                tone={project.status === 'active' ? 'success' : 'warning'}
                size="sm"
                className="capitalize"
              >
                {project.status}
              </Badge>
            </div>
            <p className="text-xs text-[var(--foreground-muted)]">
              Auto-generated 3D avatar from project initials.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CopyableValue
            label="Project ID"
            value={project.id}
            displayValue={shortId}
            className="rounded-full"
          />
        </div>
      </div>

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
              <Badge tone="neutral" size="sm" className="gap-1.5">
                <Icon name="loading" size={12} className="animate-spin" />
                Checking…
              </Badge>
            ) : slugCheck.status === 'available' ? (
              <Badge tone="success" size="sm">
                <Icon name="check" size={12} className="mr-1" />
                Available
              </Badge>
            ) : slugCheck.status === 'taken' ? (
              <Badge tone="danger" size="sm">
                <Icon name="close" size={12} className="mr-1" />
                Unavailable
              </Badge>
            ) : slugCheck.status === 'invalid' ? (
              <Badge tone="danger" size="sm">
                Invalid slug
              </Badge>
            ) : slugCheck.status === 'error' ? (
              <Badge tone="warning" size="sm">
                Check unavailable
              </Badge>
            ) : (
              <Badge tone="neutral" size="sm">
                Read-only
              </Badge>
            )}
          </div>
          <div className="flex min-w-0 items-center gap-2">
            <Input
              id="proj-edit-slug"
              value={project.slug}
              readOnly
              className="min-w-0 flex-1 font-mono"
            />
            <CopyableValue
              label="Project URL"
              value={projectPath}
              displayValue="Copy URL"
              className="shrink-0 rounded-full"
            />
          </div>
          {slugCheck.status === 'taken' ? (
            <FieldError>
              Slug <span className="font-mono">{slugCheck.slug}</span> is already taken in this
              workspace. Choose a different project name.
            </FieldError>
          ) : slugCheck.status === 'invalid' ? (
            <FieldError>
              Enter a project name that produces a valid slug (letters, numbers, and hyphens).
            </FieldError>
          ) : slugCheck.status === 'available' ? (
            <FieldDescription>
              Derived slug <span className="font-mono">{slugCheck.slug}</span> is available. Project
              URL remains <span className="font-mono">{projectPath}</span>.
            </FieldDescription>
          ) : slugCheck.status === 'error' ? (
            <FieldDescription>
              Could not check availability right now. Changes can still be saved.
            </FieldDescription>
          ) : (
            <FieldDescription>
              Immutable URL path <span className="font-mono">{projectPath}</span>.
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
            placeholder="Summarize what this project models or synchronizes."
          />
        </FormField>

        {canUpdate ? (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1 sm:justify-start">
            {hasDetailChanges ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={handleDiscard}
                className="order-1 sm:order-2"
              >
                Discard
              </Button>
            ) : null}
            <Button
              type="submit"
              size="sm"
              loading={busy}
              disabled={!hasDetailChanges || slugBlocksSave}
              className="order-2 sm:order-1"
            >
              Save changes
            </Button>
          </div>
        ) : (
          <p className="text-xs text-[var(--foreground-muted)]">
            Editing requires Owner, Admin, or Editor role on an active workspace and project.
          </p>
        )}
      </form>

      <PolicyList>
        <PolicyRow
          label="Workspace"
          value={workspace.name}
          badge={
            <Link
              to={`/w/${encodeURIComponent(workspace.slug)}/settings`}
              className="text-xs font-medium text-[var(--foreground-muted)] underline-offset-4 hover:text-[var(--foreground)] hover:underline"
            >
              Settings
            </Link>
          }
        />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
          <span className="text-sm font-medium text-[var(--foreground)]">Created</span>
          <Timestamp
            value={project.createdAt}
            mode="local"
            className="text-xs text-[var(--foreground-muted)]"
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
          <span className="text-sm font-medium text-[var(--foreground)]">Last updated</span>
          <Timestamp
            value={project.updatedAt}
            mode="relative"
            className="text-xs text-[var(--foreground-muted)]"
          />
        </div>
      </PolicyList>
    </SettingsSectionPanel>
  );
}

export function AccessPermissionsSection({
  workspace,
  project,
}: {
  readonly workspace: WorkspaceSummaryDto;
  readonly project: ProjectDto;
}) {
  const workspaceBase = `/w/${encodeURIComponent(workspace.slug)}`;
  const canReadMembers = roleHasPermission(workspace.role, 'member:read');

  return (
    <SettingsSectionPanel
      meta={getSettingsSectionMeta('access')}
      headerAction={
        canReadMembers ? (
          <StudioLinkButton to={`${workspaceBase}/members`} label="Workspace members" icon="user" />
        ) : null
      }
    >
      <div className="min-w-0 space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-semibold text-[var(--foreground)]">
            Your effective role
          </span>
          <Badge
            tone={project.status === 'active' ? 'success' : 'warning'}
            size="sm"
            className="shrink-0 capitalize"
          >
            Project {project.status}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="info" size="sm" className="capitalize">
            {workspace.role}
          </Badge>
          <Badge tone="neutral" size="sm" className="capitalize">
            {workspace.type} workspace
          </Badge>
        </div>
        <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
          {ROLE_DESCRIPTIONS[workspace.role]}
        </p>
      </div>

      {workspace.status !== 'active' || project.status !== 'active' ? (
        <Alert
          tone="warning"
          title="Read-only enforcement active"
          description="Archived workspaces and projects block mutating operations server-side regardless of role until restored."
        />
      ) : null}

      <p className="text-xs text-[var(--foreground-muted)]">
        Project access inherits directly from workspace membership. Fastify API handlers and
        PostgreSQL RLS policies enforce every rule server-side; UI gates are presentation-only.
      </p>

      <PermissionMatrix currentRole={workspace.role} />
    </SettingsSectionPanel>
  );
}
