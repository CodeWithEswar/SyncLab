import { RequestFailure } from '../workspaces/RequestFailure';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams } from 'react-router';
import {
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
  Textarea,
  Tooltip,
  WorkspaceAvatar,
  cn,
  useToast,
} from '@synclab/ui';
import { isValidSlug, normalizeSlug, roleHasPermission } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { ContentPanel, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { crossTabBus } from '../../lib/realtime/cross-tab-bus';
import { PermissionMatrix } from '../permissions/PermissionGate';
import { WorkspaceAvatarDialog } from './WorkspaceAvatarDialog';
import { WorkspaceDetailsLoading, WorkspaceDetailsShell } from './WorkspaceDetailsShell';
import {
  avatarConfigToPreferences,
  preferencesToAvatarConfig,
  resolveWorkspaceAvatar,
  useWorkspaceAvatarPreferences,
  type WorkspaceAvatarPreferences,
} from './useWorkspaceAvatarPreferences';
import { WorkspaceAuthRequiredView, useWorkspaceQuery } from './useWorkspaceQueries';
import { ApiClientError, apiRequest } from './workspace-api';

const WORKSPACE_NAME_MAX = 80;
const WORKSPACE_SLUG_MAX = 64;
const WORKSPACE_DESC_MAX = 400;

type SlugCheckState =
  | { readonly status: 'unchanged' }
  | { readonly status: 'invalid'; readonly slug: string }
  | { readonly status: 'checking'; readonly slug: string }
  | { readonly status: 'available'; readonly slug: string; readonly scope: 'global' | 'visible' }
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

export default function WorkspaceSettingsPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [pendingLifecycle, setPendingLifecycle] = useState<
    'archive' | 'restore' | 'leave' | 'delete' | null
  >(null);
  const lifecycleBusy = pendingLifecycle !== null;
  const [error, setError] = useState<string | null>(null);
  const [avatarDialogOpen, setAvatarDialogOpen] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const avatarReturnFocusRef = useRef<HTMLElement | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [slugCheck, setSlugCheck] = useState<SlugCheckState>({ status: 'unchanged' });
  const getAccessTokenRef = useRef(getAccessToken);
  useEffect(() => {
    getAccessTokenRef.current = getAccessToken;
  }, [getAccessToken]);
  const { prefs: avatarPrefs, update: updateAvatarPrefs } = useWorkspaceAvatarPreferences(
    workspace?.id,
  );

  useEffect(() => {
    if (workspace) {
      setName(workspace.name);
      setDescription(workspace.description ?? '');
      setSlugCheck({ status: 'unchanged' });
    }
  }, [workspace]);

  const workspaceId = workspace?.id;
  const workspaceSlugCurrent = workspace?.slug ?? '';
  const workspaceNameCurrent = workspace?.name ?? '';
  const canCheckSlug =
    Boolean(workspaceId) &&
    workspace?.status === 'active' &&
    Boolean(workspace && roleHasPermission(workspace.role, 'workspace:update'));
  const trimmedName = name.trim();
  const candidateSlug = normalizeSlug(trimmedName).slice(0, WORKSPACE_SLUG_MAX);
  const isNameChanged = workspace !== undefined && trimmedName !== workspaceNameCurrent.trim();

  useEffect(() => {
    if (!canCheckSlug || !workspaceId || !isNameChanged || candidateSlug === workspaceSlugCurrent) {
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
          const res = await apiRequest<{
            slug: string;
            available: boolean;
            scope: 'global' | 'visible';
          }>(
            config.VITE_API_BASE_URL,
            `/v1/workspaces/slug-availability?slug=${encodeURIComponent(candidateSlug)}&excludeId=${encodeURIComponent(workspaceId)}`,
            token,
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          setSlugCheck(
            res.available
              ? { status: 'available', slug: res.slug, scope: res.scope }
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
    workspaceId,
    workspaceSlugCurrent,
  ]);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Workspace settings" />;
  }

  if (workspaceQuery.isLoading) {
    return <WorkspaceDetailsLoading />;
  }

  if (workspaceQuery.isError || !workspace) {
    return (
      <PageLayout variant="full" className="gap-4 px-3 py-4 sm:px-6">
        <RequestFailure
          error={workspaceQuery.error}
          retry={() => void workspaceQuery.refetch()}
          busy={workspaceQuery.isFetching}
        />
      </PageLayout>
    );
  }

  const canUpdate =
    roleHasPermission(workspace.role, 'workspace:update') && workspace.status === 'active';
  const canArchive =
    roleHasPermission(workspace.role, 'workspace:archive') && workspace.status === 'active';
  const canRestore =
    roleHasPermission(workspace.role, 'workspace:restore') && workspace.status !== 'active';
  const canDelete = roleHasPermission(workspace.role, 'workspace:delete');
  const canLeave =
    workspace.type === 'team' &&
    workspace.status === 'active' &&
    roleHasPermission(workspace.role, 'member:leave');
  const effectiveAvatarPrefs =
    workspace.avatarConfig !== undefined
      ? avatarConfigToPreferences(workspace.avatarConfig)
      : avatarPrefs;
  const resolvedAvatar = resolveWorkspaceAvatar({
    workspaceId: workspace.id,
    name: workspace.name,
    prefs: effectiveAvatarPrefs,
  });

  const handleAvatarDialogOpenChange = (nextOpen: boolean) => {
    if (nextOpen) setAvatarError(null);
    setAvatarDialogOpen(nextOpen);
  };

  const invalidateWorkspace = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] }),
      queryClient.invalidateQueries({ queryKey: ['workspace', identity?.userId, workspace.slug] }),
      queryClient.invalidateQueries({ queryKey: ['audit-events', identity?.userId, workspace.id] }),
    ]);
  };

  const handleSaveAvatar = async (next: WorkspaceAvatarPreferences) => {
    if (!canUpdate || avatarSaving) return;
    setAvatarSaving(true);
    setAvatarError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setAvatarError('Sign in to update the workspace avatar.');
        return;
      }
      await apiRequest(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          avatarConfig: preferencesToAvatarConfig(next),
        }),
      });
      updateAvatarPrefs(next);
      await invalidateWorkspace();
      notify({
        title: 'Workspace avatar updated',
        description: 'Synced to your workspace.',
        variant: 'success',
      });
      setAvatarDialogOpen(false);
    } catch (err) {
      setAvatarError(
        err instanceof ApiClientError ? err.message : 'Unable to save workspace avatar.',
      );
    } finally {
      setAvatarSaving(false);
    }
  };

  const trimmedDescription = description.trim();
  const hasDetailChanges =
    trimmedName !== workspace.name.trim() ||
    (trimmedDescription || null) !== (workspace.description?.trim() || null);
  const slugBlocksSave =
    isNameChanged &&
    (slugCheck.status === 'checking' ||
      slugCheck.status === 'taken' ||
      slugCheck.status === 'invalid');

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canUpdate || saving || !hasDetailChanges) return;
    if (trimmedName.length === 0) {
      setError('Workspace name is required.');
      return;
    }
    if (trimmedName.length > WORKSPACE_NAME_MAX) {
      setError(`Workspace name must be ${WORKSPACE_NAME_MAX} characters or fewer.`);
      return;
    }
    if (trimmedDescription.length > WORKSPACE_DESC_MAX) {
      setError(`Description must be ${WORKSPACE_DESC_MAX} characters or fewer.`);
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
      setError(`Slug "${slugCheck.slug}" is already taken. Choose a different workspace name.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}`, token, {
        method: 'PATCH',
        body: JSON.stringify({
          name: trimmedName,
          description: trimmedDescription || null,
        }),
      });
      await invalidateWorkspace();
      notify({ title: 'Workspace updated', variant: 'success' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update workspace.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async (action: 'archive' | 'restore') => {
    if (lifecycleBusy) return;
    setPendingLifecycle(action);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in to update this workspace.');
        return;
      }
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/${action}`,
        token,
        { method: 'POST' },
      );
      await invalidateWorkspace();
      if (identity?.userId) {
        crossTabBus.publish({
          eventType: action === 'archive' ? 'workspace.archived' : 'workspace.restored',
          scope: 'workspace',
          entityType: 'workspace',
          accountId: identity.userId,
          workspaceId: workspace.id,
          entityId: workspace.id,
          executionScope: 'live',
        });
      }
      setArchiveOpen(false);
      notify({
        title: action === 'archive' ? 'Workspace archived' : 'Workspace restored',
        variant: 'info',
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : `Unable to ${action} workspace.`);
    } finally {
      setPendingLifecycle(null);
    }
  };

  const handleDelete = async () => {
    if (!canDelete || lifecycleBusy) return;
    setPendingLifecycle('delete');
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in to delete this workspace.');
        setPendingLifecycle(null);
        return;
      }
      await apiRequest(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}`, token, {
        method: 'DELETE',
      });
      await queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] });
      if (identity?.userId) {
        crossTabBus.publish({
          eventType: 'workspace.updated',
          scope: 'workspace',
          entityType: 'workspace',
          accountId: identity.userId,
          workspaceId: workspace.id,
          entityId: workspace.id,
          executionScope: 'live',
        });
      }
      setDeleteOpen(false);
      notify({ title: 'Workspace deleted', variant: 'info' });
      void navigate('/workspaces', { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to delete workspace.');
      setPendingLifecycle(null);
    }
  };

  const handleLeave = async () => {
    if (!canLeave || lifecycleBusy) return;
    setPendingLifecycle('leave');
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setLeaveOpen(false);
        setError('Sign in to leave this workspace.');
        return;
      }
      await apiRequest(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}/leave`, token, {
        method: 'POST',
      });
      await queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] });
      setLeaveOpen(false);
      notify({ title: 'Left workspace', description: workspace.name, variant: 'info' });
      void navigate('/workspaces', { replace: true });
    } catch (err) {
      setLeaveOpen(false);
      const message = err instanceof ApiClientError ? err.message : 'Unable to leave workspace.';
      setError(message);
      notify({ title: 'Unable to leave workspace', description: message, variant: 'error' });
    } finally {
      setPendingLifecycle(null);
    }
  };

  return (
    <WorkspaceDetailsShell workspace={workspace} active="settings">
      {error ? <FieldError>{error}</FieldError> : null}

      <div className="flex min-w-0 flex-col gap-4">
        <ContentPanel>
          <PanelHeader>
            <span className="text-xs font-medium text-[var(--foreground)]">Workspace identity</span>
          </PanelHeader>
          <PanelBody>
            <div className="flex min-w-0 items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3.5">
                {canUpdate ? (
                  <Tooltip content="Customize avatar">
                    <button
                      type="button"
                      aria-label="Customize avatar"
                      onClick={(event) => {
                        avatarReturnFocusRef.current = event.currentTarget;
                        handleAvatarDialogOpenChange(true);
                      }}
                      className="group relative shrink-0 cursor-pointer rounded-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <WorkspaceAvatar
                        name={workspace.name}
                        size="xl"
                        src={resolvedAvatar.src}
                        seed={resolvedAvatar.seed}
                        palette={resolvedAvatar.palette}
                        geometry={resolvedAvatar.geometry}
                        variant={resolvedAvatar.variant}
                      />
                      <span
                        aria-hidden="true"
                        className="absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full border border-[var(--border-strong)] bg-[var(--card)] text-[var(--foreground)] shadow-sm transition-transform duration-[var(--duration-fast)] group-hover:scale-105"
                      >
                        <Icon name="edit" size={12} />
                      </span>
                    </button>
                  </Tooltip>
                ) : (
                  <WorkspaceAvatar
                    name={workspace.name}
                    size="xl"
                    src={resolvedAvatar.src}
                    seed={resolvedAvatar.seed}
                    palette={resolvedAvatar.palette}
                    geometry={resolvedAvatar.geometry}
                    variant={resolvedAvatar.variant}
                  />
                )}
                <div className="min-w-0 space-y-0.5">
                  <h2 className="truncate text-base font-bold tracking-[-0.02em] text-[var(--foreground)]">
                    {workspace.name}
                  </h2>
                  <p className="truncate font-mono text-xs text-[var(--foreground-subtle)]">
                    /{workspace.slug}
                  </p>
                </div>
              </div>

              {canUpdate ? (
                <Tooltip content="Customize avatar">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label="Edit workspace avatar"
                    onClick={(event) => {
                      avatarReturnFocusRef.current = event.currentTarget;
                      handleAvatarDialogOpenChange(true);
                    }}
                    className="size-9 min-h-0 shrink-0 p-0"
                  >
                    <Icon name="edit" size={14} />
                  </Button>
                </Tooltip>
              ) : null}
            </div>
          </PanelBody>
        </ContentPanel>

        <WorkspaceAvatarDialog
          open={avatarDialogOpen}
          onOpenChange={handleAvatarDialogOpenChange}
          workspaceId={workspace.id}
          workspaceName={workspace.name}
          initialPrefs={effectiveAvatarPrefs}
          canUpdate={canUpdate}
          saving={avatarSaving}
          error={avatarError}
          onSave={handleSaveAvatar}
          returnFocusRef={avatarReturnFocusRef}
        />

        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2 lg:items-stretch">
          <ContentPanel className="flex h-full min-w-0 flex-col">
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">General details</span>
            </PanelHeader>
            <PanelBody className="flex flex-1 flex-col">
              <form className="flex flex-1 flex-col gap-4" onSubmit={(e) => void handleSave(e)}>
                <FormField>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="ws-settings-name" required>
                      Workspace name
                    </FieldLabel>
                    <CharCounter current={name.length} max={WORKSPACE_NAME_MAX} />
                  </div>
                  <Input
                    id="ws-settings-name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError(null);
                    }}
                    maxLength={WORKSPACE_NAME_MAX}
                    invalid={slugCheck.status === 'taken' || slugCheck.status === 'invalid'}
                    disabled={!canUpdate}
                  />
                </FormField>
                <FormField>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <FieldLabel htmlFor="ws-settings-slug">Slug</FieldLabel>
                    {isNameChanged && slugCheck.status === 'checking' ? (
                      <Badge tone="neutral" className="gap-1.5">
                        <Icon name="loading" size={12} className="animate-spin" />
                        Checking…
                      </Badge>
                    ) : slugCheck.status === 'available' ? (
                      <Badge tone={slugCheck.scope === 'global' ? 'success' : 'info'}>
                        <Icon name="check" size={12} className="mr-1" />
                        {slugCheck.scope === 'global'
                          ? 'Available'
                          : 'Available in your workspaces'}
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
                      <Badge tone="outline">Read-only</Badge>
                    )}
                  </div>
                  <Input
                    id="ws-settings-slug"
                    value={workspace.slug}
                    readOnly
                    className="font-mono"
                  />
                  {slugCheck.status === 'taken' ? (
                    <FieldError>
                      Slug <span className="font-mono">{slugCheck.slug}</span> is already taken.
                      Choose a different workspace name.
                    </FieldError>
                  ) : slugCheck.status === 'invalid' ? (
                    <FieldError>
                      Enter a workspace name that produces a valid slug (letters, numbers, and
                      hyphens).
                    </FieldError>
                  ) : slugCheck.status === 'available' ? (
                    <FieldDescription>
                      Derived slug <span className="font-mono">{slugCheck.slug}</span> is{' '}
                      {slugCheck.scope === 'global'
                        ? 'available.'
                        : 'available among your visible workspaces.'}{' '}
                      Your workspace URL remains{' '}
                      <span className="font-mono">/w/{workspace.slug}</span>.
                    </FieldDescription>
                  ) : slugCheck.status === 'error' ? (
                    <FieldDescription>
                      Could not check availability right now. Changes can still be saved.
                    </FieldDescription>
                  ) : (
                    <FieldDescription>
                      Workspace URL <span className="font-mono">/w/{workspace.slug}</span> cannot be
                      edited.
                    </FieldDescription>
                  )}
                </FormField>
                <FormField>
                  <div className="flex items-center justify-between gap-2">
                    <FieldLabel htmlFor="ws-settings-desc">Description</FieldLabel>
                    <CharCounter current={description.length} max={WORKSPACE_DESC_MAX} />
                  </div>
                  <Textarea
                    id="ws-settings-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={WORKSPACE_DESC_MAX}
                    disabled={!canUpdate}
                  />
                </FormField>
                <div className="mt-auto flex justify-end pt-1">
                  {canUpdate ? (
                    <Button
                      type="submit"
                      size="sm"
                      loading={saving}
                      disabled={!hasDetailChanges || slugBlocksSave}
                    >
                      Save changes
                    </Button>
                  ) : (
                    <p className="w-full text-xs text-[var(--foreground-muted)]">
                      {workspace.status !== 'active'
                        ? 'Archived workspaces are read-only.'
                        : 'Only workspace owners and admins can edit settings.'}
                    </p>
                  )}
                </div>
              </form>
            </PanelBody>
          </ContentPanel>

          <ContentPanel className="flex h-full min-w-0 flex-col">
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Workspace lifecycle
              </span>
            </PanelHeader>
            <PanelBody className="flex flex-1 flex-col gap-3">
              {/* Status / Archive / Restore */}
              <div className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'grid size-9 shrink-0 place-items-center rounded-[11px] border',
                      workspace.status === 'active'
                        ? 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]'
                        : 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
                    )}
                  >
                    <Icon name={workspace.status === 'active' ? 'check' : 'lock'} size={16} />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        Workspace status
                      </p>
                      <Badge
                        size="compact"
                        tone={workspace.status === 'active' ? 'success' : 'warning'}
                        className="capitalize"
                      >
                        {workspace.status.replace('_', ' ')}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                      Archived workspaces become read-only until restored by the owner.
                    </p>
                  </div>
                </div>
                {canArchive ? (
                  <div className="flex shrink-0 justify-end">
                    <AlertDialog
                      open={archiveOpen}
                      onOpenChange={(open) => {
                        if (open) {
                          setError(null);
                          setArchiveOpen(true);
                        } else if (pendingLifecycle !== 'archive') {
                          setArchiveOpen(false);
                        }
                      }}
                    >
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          loading={pendingLifecycle === 'archive'}
                          loadingText="Archiving…"
                          disabled={lifecycleBusy && pendingLifecycle !== 'archive'}
                          leadingIcon={<Icon name="lock" size={14} />}
                        >
                          Archive workspace
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent
                        title="Archive workspace?"
                        description="This workspace will become read-only. Members will not be able to create or edit projects until it is restored."
                        confirmLabel="Archive"
                        loadingText="Archiving…"
                        loading={pendingLifecycle === 'archive'}
                        preventCloseOnConfirm
                        onConfirm={() => void handleArchiveToggle('archive')}
                      />
                    </AlertDialog>
                  </div>
                ) : null}
                {canRestore ? (
                  <div className="flex shrink-0 justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      loading={pendingLifecycle === 'restore'}
                      loadingText="Restoring…"
                      disabled={lifecycleBusy && pendingLifecycle !== 'restore'}
                      leadingIcon={<Icon name="recovery" size={14} />}
                      onClick={() => void handleArchiveToggle('restore')}
                    >
                      Restore workspace
                    </Button>
                  </div>
                ) : null}
              </div>

              {/* Ownership transfer */}
              {workspace.type === 'team' && workspace.role === 'owner' ? (
                <div className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--interactive-outline)]/40 bg-[var(--selected-background)]/25 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-9 shrink-0 place-items-center rounded-[11px] border border-[var(--interactive-outline)]/50 bg-[var(--selected-background)]/50 text-[var(--interactive-foreground)]"
                    >
                      <Icon name="shield" size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        Ownership transfer
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                        Transfer ownership atomically to another active member from the Members
                        page.
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      trailingIcon={<Icon name="arrowRight" size={14} />}
                      onClick={() =>
                        void navigate(`/w/${encodeURIComponent(workspace.slug)}/members`)
                      }
                    >
                      Open members
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* Leave workspace (for admin, editor, viewer) */}
              {canLeave ? (
                <div className="relative flex flex-col gap-3 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundImage:
                        'radial-gradient(circle, color-mix(in srgb, var(--danger-foreground) 22%, transparent) 1px, transparent 1px)',
                      backgroundSize: '12px 12px',
                      maskImage:
                        'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.35) 42%, transparent 80%)',
                      WebkitMaskImage:
                        'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.35) 42%, transparent 80%)',
                    }}
                  />
                  <div className="relative z-10 flex min-w-0 items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-9 shrink-0 place-items-center rounded-[11px] border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]"
                    >
                      <Icon name="signOut" size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        Leave workspace
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                        You will immediately lose access to this workspace and its projects. You can
                        only rejoin with a new invitation.
                      </p>
                    </div>
                  </div>
                  <div className="relative z-10 flex shrink-0 justify-end">
                    <AlertDialog
                      open={leaveOpen}
                      onOpenChange={(open) => {
                        if (open) setLeaveOpen(true);
                        else if (!lifecycleBusy) setLeaveOpen(false);
                      }}
                    >
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="destructive"
                          size="sm"
                          loading={pendingLifecycle === 'leave'}
                          loadingText="Leaving…"
                          disabled={lifecycleBusy && pendingLifecycle !== 'leave'}
                          leadingIcon={<Icon name="signOut" size={14} />}
                        >
                          Leave workspace
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent
                        title={`Leave "${workspace.name}"?`}
                        description="You will immediately lose access to this workspace and its projects. You can only rejoin with a new invitation."
                        confirmLabel="Leave workspace"
                        loadingText="Leaving…"
                        destructive
                        loading={pendingLifecycle === 'leave'}
                        preventCloseOnConfirm
                        onConfirm={() => void handleLeave()}
                      />
                    </AlertDialog>
                  </div>
                </div>
              ) : null}

              {/* Delete workspace (dotted grid pattern) */}
              {canDelete ? (
                <div className="relative flex flex-col gap-3 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-4 sm:flex-row sm:items-center sm:justify-between">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0"
                    style={{
                      backgroundImage:
                        'radial-gradient(circle, color-mix(in srgb, var(--danger-foreground) 22%, transparent) 1px, transparent 1px)',
                      backgroundSize: '12px 12px',
                      maskImage:
                        'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.35) 42%, transparent 80%)',
                      WebkitMaskImage:
                        'linear-gradient(270deg, rgb(0 0 0 / 0.85) 0%, rgb(0 0 0 / 0.35) 42%, transparent 80%)',
                    }}
                  />
                  <div className="relative z-10 flex min-w-0 items-start gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-9 shrink-0 place-items-center rounded-[11px] border border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]"
                    >
                      <Icon name="delete" size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        Delete workspace
                      </p>
                      <p className="mt-0.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
                        Permanently deletes this workspace and all associated projects, memberships,
                        and invitations. This cannot be undone.
                      </p>
                    </div>
                  </div>
                  <div className="relative z-10 flex shrink-0 justify-end">
                    <AlertDialog
                      open={deleteOpen}
                      onOpenChange={(open) => {
                        if (open) {
                          setError(null);
                          setDeleteOpen(true);
                        } else if (pendingLifecycle !== 'delete') {
                          setDeleteOpen(false);
                        }
                      }}
                    >
                      <AlertDialogTrigger asChild>
                        <Button
                          variant="destructive"
                          size="sm"
                          loading={pendingLifecycle === 'delete'}
                          loadingText="Deleting…"
                          disabled={lifecycleBusy && pendingLifecycle !== 'delete'}
                          leadingIcon={<Icon name="delete" size={14} />}
                        >
                          Delete permanently
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent
                        title={`Delete "${workspace.name}"?`}
                        description="All projects, memberships, invitations, and settings in this workspace will be permanently deleted. This action cannot be undone."
                        confirmLabel="Delete workspace"
                        loadingText="Deleting…"
                        destructive
                        loading={pendingLifecycle === 'delete'}
                        preventCloseOnConfirm
                        onConfirm={() => void handleDelete()}
                      />
                    </AlertDialog>
                  </div>
                </div>
              ) : (
                <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] px-4 py-3">
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Only the workspace owner can archive, restore, or delete this workspace.
                    {workspace.type === 'team' && workspace.status !== 'active'
                      ? ' Leaving is unavailable while this workspace is archived.'
                      : ''}
                  </p>
                </div>
              )}
            </PanelBody>
          </ContentPanel>
        </div>

        <ContentPanel>
          <PanelHeader className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[var(--foreground)]">
              Role permission matrix
            </span>
            <Tooltip content="Generated directly from the canonical RBAC registry for active team workspaces. Enforced independently by Fastify and PostgreSQL RLS/lifecycle triggers. Guest sessions remain isolated locally.">
              <button
                type="button"
                aria-label="About role permission matrix"
                className="inline-flex size-6 shrink-0 cursor-help items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="info" size={14} />
              </button>
            </Tooltip>
          </PanelHeader>
          <PanelBody>
            <PermissionMatrix currentRole={workspace.role} />
          </PanelBody>
        </ContentPanel>
      </div>
    </WorkspaceDetailsShell>
  );
}
