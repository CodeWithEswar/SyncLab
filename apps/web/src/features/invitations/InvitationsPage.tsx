import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useOutletContext, useParams } from 'react-router';
import {
  Alert,
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  Badge,
  Button,
  CopyableValue,
  EmptyState,
  ErrorState,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  LoadingState,
  PanelBody,
  PanelHeader,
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
import { getAssignableRoles, roleHasPermission, type AssignableRole } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RoleBadge } from '../permissions/PermissionGate';
import {
  WorkspaceAuthRequiredView,
  WorkspaceSubnav,
  useInvitationsQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ApiClientError, apiRequest, type InvitationDto } from '../workspaces/workspace-api';

export default function InvitationsPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;

  const canRead = Boolean(
    workspace && workspace.type === 'team' && roleHasPermission(workspace.role, 'invitation:read'),
  );
  const invitationsQuery = useInvitationsQuery(workspace?.id, canRead);

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AssignableRole>('editor');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issuedLink, setIssuedLink] = useState<string | null>(null);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Invitations" />;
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

  if (workspace.type !== 'team') {
    return (
      <PageLayout variant="wide">
        <PageHeader
          title="Invitations"
          status={<RoleBadge role={workspace.role} />}
          tabs={
            <WorkspaceSubnav
              workspaceSlug={workspace.slug}
              role={workspace.role}
              workspaceType={workspace.type}
              active="invitations"
            />
          }
        />
        <EmptyState
          titleAs="h2"
          icon="shield"
          title="Invitations unavailable for personal workspaces"
          description="Create a team workspace to collaborate with additional members."
        />
      </PageLayout>
    );
  }

  const assignableRoles = getAssignableRoles(workspace.role);
  const canInvite =
    workspace.status === 'active' && roleHasPermission(workspace.role, 'member:invite');
  const invitations = invitationsQuery.data ?? [];

  const invalidate = async () => {
    await queryClient.invalidateQueries({
      queryKey: ['invitations', identity?.userId, workspace.id],
    });
  };

  const buildInviteUrl = (rawToken: string) =>
    `${config.VITE_APP_URL}/invitations/accept?token=${encodeURIComponent(rawToken)}`;

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canInvite || busy) return;
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setBusy(true);
    setError(null);
    setIssuedLink(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await apiRequest<{
        invitation: InvitationDto;
        inviteToken: string;
        emailDeliveryConfigured: boolean;
      }>(config.VITE_API_BASE_URL, `/v1/workspaces/${workspace.id}/invitations`, token, {
        method: 'POST',
        body: JSON.stringify({ email: trimmed, role, expiresInHours: 72 }),
      });
      setIssuedLink(buildInviteUrl(res.inviteToken));
      setEmail('');
      await invalidate();
      notify({
        title: 'Invitation created',
        description: 'Copy the one-time invite link below. Email delivery is not configured.',
        variant: 'info',
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (invitationId: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/invitations/${invitationId}/revoke`,
        token,
        { method: 'POST' },
      );
      await invalidate();
      notify({ title: 'Invitation revoked', variant: 'info' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to revoke invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleReissue = async (invitationId: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setIssuedLink(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await apiRequest<{
        invitation: InvitationDto;
        inviteToken: string;
      }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/invitations/${invitationId}/reissue`,
        token,
        { method: 'POST' },
      );
      setIssuedLink(buildInviteUrl(res.inviteToken));
      await invalidate();
      notify({
        title: 'Invitation token rotated',
        description: 'The previous link is now invalid. Copy the new link below.',
        variant: 'info',
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to reissue invitation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Invitations"
        description="Issue single-use, email-bound workspace invitation links (SHA-256 hashed at rest)."
        status={<RoleBadge role={workspace.role} />}
        tabs={
          <WorkspaceSubnav
            workspaceSlug={workspace.slug}
            role={workspace.role}
            workspaceType={workspace.type}
            active="invitations"
          />
        }
      />

      {!canRead ? (
        <EmptyState
          titleAs="h2"
          icon="shield"
          title="Restricted to owners and admins"
          description="Your current role cannot manage workspace invitations."
        />
      ) : (
        <div className="space-y-6">
          <Alert
            tone="info"
            title="Email delivery is not configured"
            description="No outbound email provider is wired in this environment. Created invitations return a one-time link that you must share securely with the recipient."
          />

          {canInvite ? (
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Create invitation
                </span>
              </PanelHeader>
              <PanelBody className="space-y-4">
                <form
                  className="grid gap-4 sm:grid-cols-[1fr_10rem_auto] sm:items-end"
                  onSubmit={(e) => void handleCreate(e)}
                >
                  <FormField>
                    <FieldLabel htmlFor="invite-email" required>
                      Recipient email
                    </FieldLabel>
                    <Input
                      id="invite-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="engineer@company.com"
                    />
                  </FormField>
                  <FormField>
                    <FieldLabel htmlFor="invite-role">Role</FieldLabel>
                    <Select
                      id="invite-role"
                      value={role}
                      onValueChange={(v) => setRole(v as AssignableRole)}
                      options={assignableRoles.map((r) => ({
                        value: r,
                        label: r.charAt(0).toUpperCase() + r.slice(1),
                      }))}
                    />
                  </FormField>
                  <Button
                    type="submit"
                    size="sm"
                    loading={busy}
                    leadingIcon={<Icon name="add" size={14} />}
                  >
                    Generate link
                  </Button>
                </form>

                {error ? <FieldError>{error}</FieldError> : null}

                {issuedLink ? (
                  <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--background)] p-3">
                    <p className="text-xs font-medium text-[var(--foreground)]">
                      One-time invitation link (shown once)
                    </p>
                    <CopyableValue value={issuedLink} className="w-full break-all" />
                    <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                      The recipient must sign in with the exact invited Google email to accept. Only
                      the SHA-256 hash is stored on the server.
                    </p>
                  </div>
                ) : null}
              </PanelBody>
            </ContentPanel>
          ) : null}

          {invitationsQuery.isLoading ? (
            <LoadingState label="Loading invitations…" />
          ) : invitationsQuery.isError ? (
            <ErrorState
              titleAs="h2"
              title="Unable to load invitations"
              description="Check API connectivity and try again."
              onRetry={() => void invitationsQuery.refetch()}
            />
          ) : invitations.length === 0 ? (
            <EmptyState
              titleAs="h2"
              icon="clock"
              title="No invitations yet"
              description="Generated invitation links will appear here."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Email</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Expires</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invitations.map((invite) => {
                  const isPending = invite.status === 'pending';
                  const canManageInvite =
                    workspace.status === 'active' &&
                    isPending &&
                    (workspace.role === 'owner' || invite.role !== 'admin');

                  return (
                    <TableRow key={invite.id}>
                      <TableCell className="font-mono text-xs text-[var(--foreground)]">
                        {invite.emailNormalized}
                      </TableCell>
                      <TableCell>
                        <RoleBadge role={invite.role} />
                      </TableCell>
                      <TableCell>
                        <Badge
                          tone={
                            invite.status === 'accepted'
                              ? 'success'
                              : invite.status === 'pending'
                                ? 'info'
                                : 'neutral'
                          }
                          className="capitalize"
                        >
                          {invite.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Timestamp value={invite.expiresAt} />
                      </TableCell>
                      <TableCell className="text-right">
                        {canManageInvite ? (
                          <div className="flex justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="compact"
                              disabled={busy}
                              onClick={() => void handleReissue(invite.id)}
                            >
                              Reissue
                            </Button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button variant="ghost" size="compact" disabled={busy}>
                                  Revoke
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent
                                title="Revoke invitation?"
                                description={`The invite link for ${invite.emailNormalized} will stop working immediately.`}
                                confirmLabel="Revoke"
                                destructive
                                onConfirm={() => void handleRevoke(invite.id)}
                              />
                            </AlertDialog>
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      )}
    </PageLayout>
  );
}
