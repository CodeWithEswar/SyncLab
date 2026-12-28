import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams } from 'react-router';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  Avatar,
  Badge,
  Button,
  EmptyState,
  ErrorState,
  FieldError,
  Icon,
  LoadingState,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Timestamp,
  useToast,
} from '@synclab/ui';
import {
  canManageMember,
  getAssignableRoles,
  roleHasPermission,
  type AssignableRole,
} from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RoleBadge } from '../permissions/PermissionGate';
import {
  WorkspaceAuthRequiredView,
  WorkspaceSubnav,
  useMembersQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ApiClientError, apiRequest } from '../workspaces/workspace-api';

export default function MembersPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const membersQuery = useMembersQuery(workspace?.id);

  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Members" />;
  }

  if (workspaceQuery.isLoading) {
    return (
      <PageLayout variant="wide">
        <LoadingState label="Loading workspace…" />
      </PageLayout>
    );
  }

  if (workspaceQuery.isError || !workspace) {
    return (
      <PageLayout variant="wide">
        <ErrorState
          titleAs="h1"
          title="Workspace unavailable"
          description="This workspace does not exist or you do not have access."
          onRetry={() => void workspaceQuery.refetch()}
        />
      </PageLayout>
    );
  }

  const members = membersQuery.data ?? [];
  const assignableRoles = getAssignableRoles(workspace.role);
  const isTeamActive = workspace.type === 'team' && workspace.status === 'active';
  const canLeave = isTeamActive && roleHasPermission(workspace.role, 'member:leave');
  const canInvite = isTeamActive && roleHasPermission(workspace.role, 'member:invite');

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['members', identity?.userId, workspace.id] }),
      queryClient.invalidateQueries({ queryKey: ['workspace', identity?.userId, workspace.slug] }),
      queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] }),
    ]);
  };

  const handleRoleChange = async (memberId: string, nextRole: AssignableRole) => {
    if (busyUserId) return;
    setBusyUserId(memberId);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/members/${memberId}`,
        token,
        { method: 'PATCH', body: JSON.stringify({ role: nextRole }) },
      );
      await invalidate();
      notify({ title: 'Member role updated', variant: 'success' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to update member role.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRemove = async (memberId: string) => {
    if (busyUserId) return;
    setBusyUserId(memberId);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/members/${memberId}`,
        token,
        { method: 'DELETE' },
      );
      await invalidate();
      notify({ title: 'Member removed', variant: 'info' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to remove member.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleTransferOwnership = async (targetUserId: string) => {
    if (busyUserId) return;
    setBusyUserId(targetUserId);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/ownership-transfer`,
        token,
        { method: 'POST', body: JSON.stringify({ targetUserId }) },
      );
      await invalidate();
      notify({
        title: 'Ownership transferred',
        description: 'Your role is now Admin.',
        variant: 'info',
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to transfer ownership.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleLeave = async () => {
    if (busyUserId) return;
    setBusyUserId(identity?.userId ?? 'self');
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}/leave`, token, {
        method: 'POST',
      });
      await queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] });
      notify({ title: 'Left workspace', variant: 'info' });
      void navigate('/workspaces', { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to leave workspace.');
      setBusyUserId(null);
    }
  };

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Members"
        description="Active workspace members. Private email addresses are omitted from the directory."
        status={<RoleBadge role={workspace.role} />}
        actions={
          <div className="flex flex-wrap gap-2">
            {canInvite ? (
              <Button
                size="sm"
                leadingIcon={<Icon name="add" size={14} />}
                onClick={() =>
                  void navigate(`/w/${encodeURIComponent(workspace.slug)}/invitations`)
                }
              >
                Invite member
              </Button>
            ) : null}
            {canLeave ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm" loading={busyUserId === identity?.userId}>
                    Leave workspace
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent
                  title={`Leave "${workspace.name}"?`}
                  description="You will immediately lose access to this workspace and its projects."
                  confirmLabel="Leave workspace"
                  destructive
                  onConfirm={() => void handleLeave()}
                />
              </AlertDialog>
            ) : null}
          </div>
        }
        tabs={
          <WorkspaceSubnav
            workspaceSlug={workspace.slug}
            role={workspace.role}
            workspaceType={workspace.type}
            active="members"
          />
        }
      />

      {error ? <FieldError>{error}</FieldError> : null}

      {membersQuery.isLoading ? (
        <LoadingState label="Loading members…" />
      ) : membersQuery.isError ? (
        <ErrorState
          titleAs="h2"
          title="Unable to load members"
          description="Check API connectivity and try again."
          onRetry={() => void membersQuery.refetch()}
        />
      ) : members.length === 0 ? (
        <EmptyState
          titleAs="h2"
          icon="shield"
          title="No active members"
          description="No active memberships were returned for this workspace."
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Member</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Joined</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((member) => {
              const isSelf = member.userId === identity?.userId;
              const manageable =
                isTeamActive && canManageMember(workspace.role, member.role, isSelf);
              const canTransferTo =
                isTeamActive && workspace.role === 'owner' && !isSelf && member.role !== 'owner';
              const isBusy = busyUserId === member.userId;

              return (
                <TableRow key={member.userId}>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={member.displayName} size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium text-[var(--foreground)]">
                            {member.displayName}
                          </span>
                          {isSelf ? <Badge tone="outline">You</Badge> : null}
                        </div>
                        <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                          {member.userId.slice(0, 8)}
                        </span>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    {manageable && assignableRoles.length > 0 ? (
                      <Select
                        aria-label={`Role for ${member.displayName}`}
                        value={member.role}
                        disabled={isBusy}
                        onValueChange={(next) =>
                          void handleRoleChange(member.userId, next as AssignableRole)
                        }
                        options={assignableRoles.map((r) => ({
                          value: r,
                          label: r.charAt(0).toUpperCase() + r.slice(1),
                        }))}
                        className="w-32"
                      />
                    ) : (
                      <RoleBadge role={member.role} />
                    )}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Timestamp value={member.joinedAt} />
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-1.5">
                      {canTransferTo ? (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="outline" size="compact" disabled={isBusy}>
                              Transfer ownership
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent
                            title={`Transfer ownership to ${member.displayName}?`}
                            description="Ownership transfer is atomic. They will become the sole Owner and your role will change to Admin."
                            confirmLabel="Transfer ownership"
                            onConfirm={() => void handleTransferOwnership(member.userId)}
                          />
                        </AlertDialog>
                      ) : null}
                      {manageable ? (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button variant="ghost" size="compact" disabled={isBusy}>
                              Remove
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent
                            title={`Remove ${member.displayName}?`}
                            description="Their workspace access will be revoked immediately."
                            confirmLabel="Remove member"
                            destructive
                            onConfirm={() => void handleRemove(member.userId)}
                          />
                        </AlertDialog>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </PageLayout>
  );
}
