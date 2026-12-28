import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams } from 'react-router';
import {
  Alert,
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  Badge,
  Button,
  ErrorState,
  FieldError,
  FieldLabel,
  FormField,
  Input,
  LoadingState,
  PanelBody,
  PanelHeader,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Timestamp,
  useToast,
} from '@synclab/ui';
import { roleHasPermission } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { PermissionMatrix, RoleBadge } from '../permissions/PermissionGate';
import {
  WorkspaceAuthRequiredView,
  WorkspaceSubnav,
  useAuditEventsQuery,
  useWorkspaceQuery,
} from './useWorkspaceQueries';
import { ApiClientError, apiRequest } from './workspace-api';

export default function WorkspaceSettingsPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const canReadAudit = Boolean(workspace && roleHasPermission(workspace.role, 'audit:read'));
  const auditQuery = useAuditEventsQuery(workspace?.id, canReadAudit);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (workspace) {
      setName(workspace.name);
      setDescription(workspace.description ?? '');
    }
  }, [workspace]);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Workspace settings" />;
  }

  if (workspaceQuery.isLoading) {
    return (
      <PageLayout variant="settings">
        <LoadingState label="Loading settings…" />
      </PageLayout>
    );
  }

  if (workspaceQuery.isError || !workspace) {
    return (
      <PageLayout variant="settings">
        <ErrorState
          titleAs="h1"
          title="Workspace unavailable"
          description="This workspace does not exist or you do not have access."
          onRetry={() => void workspaceQuery.refetch()}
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

  const invalidateWorkspace = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] }),
      queryClient.invalidateQueries({ queryKey: ['workspace', identity?.userId, workspace.slug] }),
      queryClient.invalidateQueries({ queryKey: ['audit-events', identity?.userId, workspace.id] }),
    ]);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canUpdate || saving) return;
    if (name.trim().length === 0) {
      setError('Workspace name is required.');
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
          name: name.trim(),
          description: description.trim() || null,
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
    setLifecycleBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/${action}`,
        token,
        { method: 'POST' },
      );
      await invalidateWorkspace();
      notify({
        title: action === 'archive' ? 'Workspace archived' : 'Workspace restored',
        variant: 'info',
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : `Unable to ${action} workspace.`);
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!canDelete || lifecycleBusy) return;
    setLifecycleBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}`, token, {
        method: 'DELETE',
      });
      await queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] });
      notify({ title: 'Workspace deleted', variant: 'info' });
      void navigate('/workspaces', { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to delete workspace.');
      setLifecycleBusy(false);
    }
  };

  return (
    <PageLayout variant="settings">
      <PageHeader
        title="Workspace settings"
        description="Manage identity, role permissions, lifecycle state, and audit history."
        status={<RoleBadge role={workspace.role} />}
        tabs={
          <WorkspaceSubnav
            workspaceSlug={workspace.slug}
            role={workspace.role}
            workspaceType={workspace.type}
            active="settings"
          />
        }
      />

      {error ? <FieldError>{error}</FieldError> : null}

      <Tabs defaultValue="general">
        <TabsList>
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="permissions">Permissions</TabsTrigger>
          {canReadAudit ? <TabsTrigger value="activity">Activity</TabsTrigger> : null}
          <TabsTrigger value="lifecycle">Lifecycle</TabsTrigger>
        </TabsList>

        <TabsContent value="general">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">General details</span>
            </PanelHeader>
            <PanelBody>
              <form className="space-y-4" onSubmit={(e) => void handleSave(e)}>
                <FormField>
                  <FieldLabel htmlFor="ws-settings-name" required>
                    Workspace name
                  </FieldLabel>
                  <Input
                    id="ws-settings-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={80}
                    disabled={!canUpdate}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="ws-settings-slug">Slug</FieldLabel>
                  <Input
                    id="ws-settings-slug"
                    value={workspace.slug}
                    readOnly
                    className="font-mono"
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="ws-settings-desc">Description</FieldLabel>
                  <Textarea
                    id="ws-settings-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={400}
                    disabled={!canUpdate}
                  />
                </FormField>
                {canUpdate ? (
                  <Button type="submit" size="sm" loading={saving}>
                    Save changes
                  </Button>
                ) : (
                  <p className="text-xs text-[var(--foreground-muted)]">
                    {workspace.status !== 'active'
                      ? 'Archived workspaces are read-only.'
                      : 'Only workspace owners and admins can edit settings.'}
                  </p>
                )}
              </form>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="permissions">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Role permission matrix
              </span>
            </PanelHeader>
            <PanelBody className="space-y-3">
              <p className="text-xs text-[var(--foreground-muted)]">
                Authorization is enforced independently by Fastify and PostgreSQL Row Level
                Security. Guest sessions are isolated locally and hold no workspace role.
              </p>
              <PermissionMatrix currentRole={workspace.role} />
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        {canReadAudit ? (
          <TabsContent value="activity">
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Recent governance events
                </span>
              </PanelHeader>
              <PanelBody>
                {auditQuery.isLoading ? (
                  <LoadingState label="Loading activity…" />
                ) : (auditQuery.data ?? []).length === 0 ? (
                  <p className="text-xs text-[var(--foreground-muted)]">
                    No audit events recorded.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--border)]">
                    {(auditQuery.data ?? []).slice(0, 15).map((event) => (
                      <li
                        key={event.id}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <Badge
                            tone={
                              event.outcome === 'success'
                                ? 'success'
                                : event.outcome === 'denied'
                                  ? 'warning'
                                  : 'danger'
                            }
                          >
                            {event.outcome}
                          </Badge>
                          <span className="truncate font-mono text-[var(--foreground)]">
                            {event.action}
                          </span>
                        </div>
                        <Timestamp
                          value={event.createdAt}
                          className="text-[var(--foreground-subtle)]"
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </PanelBody>
            </ContentPanel>
          </TabsContent>
        ) : null}

        <TabsContent value="lifecycle" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Workspace lifecycle
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[var(--foreground)]">
                    Status: <span className="capitalize">{workspace.status.replace('_', ' ')}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                    Archived workspaces become read-only until restored by the owner.
                  </p>
                </div>
                {canArchive ? (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="outline" size="sm" loading={lifecycleBusy}>
                        Archive workspace
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent
                      title="Archive workspace?"
                      description="This workspace will become read-only. Members will not be able to create or edit projects until it is restored."
                      confirmLabel="Archive"
                      onConfirm={() => void handleArchiveToggle('archive')}
                    />
                  </AlertDialog>
                ) : null}
                {canRestore ? (
                  <Button
                    variant="outline"
                    size="sm"
                    loading={lifecycleBusy}
                    onClick={() => void handleArchiveToggle('restore')}
                  >
                    Restore workspace
                  </Button>
                ) : null}
              </div>

              {workspace.type === 'team' && workspace.role === 'owner' ? (
                <Alert
                  tone="info"
                  title="Ownership transfer"
                  description="Transfer ownership atomically to another active member from the Members page."
                  action={
                    <Button
                      size="compact"
                      variant="outline"
                      onClick={() =>
                        void navigate(`/w/${encodeURIComponent(workspace.slug)}/members`)
                      }
                    >
                      Open members
                    </Button>
                  }
                />
              ) : null}

              {canDelete ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-4">
                  <div>
                    <p className="text-sm font-medium text-[var(--foreground)]">Delete workspace</p>
                    <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
                      Permanently deletes this workspace and all associated projects, memberships,
                      and invitations. This cannot be undone.
                    </p>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="destructive" size="sm" loading={lifecycleBusy}>
                        Delete permanently
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent
                      title={`Delete "${workspace.name}"?`}
                      description="All projects, memberships, invitations, and settings in this workspace will be permanently deleted. This action cannot be undone."
                      confirmLabel="Delete workspace"
                      destructive
                      onConfirm={() => void handleDelete()}
                    />
                  </AlertDialog>
                </div>
              ) : (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Only the workspace owner can archive, restore, or delete this workspace.
                </p>
              )}
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
