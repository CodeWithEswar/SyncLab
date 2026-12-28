import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AssignableRole,
  ProjectStatus,
  WorkspaceStatus,
  WorkspaceType,
} from '@synclab/permissions';
import type { ApiConfig } from '../../env.js';
import { AppError } from '../../errors.js';
import { createUserSupabaseClient } from '../../infrastructure/supabase/client.js';
import type {
  GovernanceRepository,
  InvitationRecord,
  MemberRecord,
  ProjectRecord,
  WorkspaceAuditEventRecord,
  WorkspaceRecord,
  WorkspaceSummary,
} from './types.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapWorkspace(row: Record<string, unknown>): WorkspaceRecord {
  return {
    id: String(row['id']),
    name: String(row['name']),
    slug: String(row['slug']),
    description: typeof row['description'] === 'string' ? row['description'] : null,
    type: row['type'] as WorkspaceType,
    status: row['status'] as WorkspaceStatus,
    createdBy: String(row['created_by']),
    createdAt: String(row['created_at']),
    updatedAt: String(row['updated_at']),
    archivedAt: typeof row['archived_at'] === 'string' ? row['archived_at'] : null,
  };
}

function mapProject(row: Record<string, unknown>): ProjectRecord {
  return {
    id: String(row['id']),
    workspaceId: String(row['workspace_id']),
    name: String(row['name']),
    slug: String(row['slug']),
    description: typeof row['description'] === 'string' ? row['description'] : null,
    status: row['status'] as ProjectStatus,
    createdBy: String(row['created_by']),
    createdAt: String(row['created_at']),
    updatedAt: String(row['updated_at']),
    archivedAt: typeof row['archived_at'] === 'string' ? row['archived_at'] : null,
  };
}

function mapInvitation(row: Record<string, unknown>): InvitationRecord {
  return {
    id: String(row['id']),
    workspaceId: String(row['workspace_id']),
    emailNormalized: String(row['email_normalized']),
    role: row['role'] as AssignableRole,
    invitedBy: String(row['invited_by']),
    status: row['status'] as InvitationRecord['status'],
    expiresAt: String(row['expires_at']),
    acceptedBy: typeof row['accepted_by'] === 'string' ? row['accepted_by'] : null,
    acceptedAt: typeof row['accepted_at'] === 'string' ? row['accepted_at'] : null,
    createdAt: String(row['created_at']),
  };
}

function mapMember(row: Record<string, unknown>): MemberRecord {
  return {
    workspaceId: String(row['workspace_id']),
    userId: String(row['user_id']),
    role: row['role'] as MemberRecord['role'],
    status: row['status'] as MemberRecord['status'],
    displayName: typeof row['display_name'] === 'string' ? row['display_name'] : 'SyncLab User',
    avatarUrl: typeof row['avatar_url'] === 'string' ? row['avatar_url'] : null,
    joinedAt: String(row['joined_at']),
    updatedAt: String(row['updated_at']),
  };
}

/**
 * User-scoped Supabase repository forwarding verified bearer tokens so RLS
 * defends every query independently. Privileged client is used strictly for
 * append-only audit events and server-verified membership mutations.
 */
export class SupabaseGovernanceRepository implements GovernanceRepository {
  private readonly config: ApiConfig;
  private readonly privileged: SupabaseClient | null;

  constructor(config: ApiConfig, privileged: SupabaseClient | null) {
    this.config = config;
    this.privileged = privileged;
  }

  private userClient(token: string): SupabaseClient {
    return createUserSupabaseClient(this.config, token);
  }

  private requirePrivileged(): SupabaseClient {
    if (!this.privileged) {
      throw new AppError(
        503,
        'DATABASE_UNAVAILABLE',
        'Privileged server database client is not configured.',
      );
    }
    return this.privileged;
  }

  private async writeAudit(
    workspaceId: string,
    actorId: string,
    action: string,
    resourceType: string,
    resourceId: string | null,
    requestId: string,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    if (!this.privileged) return;
    await this.privileged.from('workspace_audit_events').insert({
      workspace_id: workspaceId,
      actor_id: actorId,
      action,
      resource_type: resourceType,
      resource_id: resourceId,
      outcome: 'success',
      metadata,
      request_id: requestId,
    });
  }

  public async listWorkspacesForUser(token: string, userId: string): Promise<WorkspaceSummary[]> {
    const client = this.userClient(token);
    const { data, error } = await client
      .from('workspace_members')
      .select('role, workspaces(*)')
      .eq('user_id', userId)
      .eq('status', 'active');
    if (error) throw new Error('Failed to load workspaces.', { cause: error });
    return (data ?? [])
      .filter((row) => row.workspaces !== null)
      .map((row) => {
        const ws = mapWorkspace(row.workspaces as unknown as Record<string, unknown>);
        return {
          ...ws,
          role: row.role as WorkspaceSummary['role'],
          projectCount: 0,
          memberCount: 0,
        };
      });
  }

  public async getWorkspaceByIdOrSlug(
    token: string,
    idOrSlug: string,
  ): Promise<WorkspaceRecord | null> {
    const client = this.userClient(token);
    const col = UUID_REGEX.test(idOrSlug) ? 'id' : 'slug';
    const { data, error } = await client
      .from('workspaces')
      .select('*')
      .eq(col, idOrSlug)
      .maybeSingle();
    if (error) throw new Error('Failed to load workspace.', { cause: error });
    return data ? mapWorkspace(data as Record<string, unknown>) : null;
  }

  public async getMembership(
    token: string,
    workspaceId: string,
    userId: string,
  ): Promise<MemberRecord | null> {
    const client = this.userClient(token);
    const { data, error } = await client
      .from('workspace_member_directory')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('user_id', userId)
      .eq('status', 'active')
      .maybeSingle();
    if (error) throw new Error('Failed to load membership.', { cause: error });
    return data ? mapMember(data as Record<string, unknown>) : null;
  }

  public async createWorkspace(
    token: string,
    input: {
      readonly actorId: string;
      readonly name: string;
      readonly slug: string;
      readonly description: string | null;
      readonly type: WorkspaceType;
      readonly requestId: string;
    },
  ): Promise<WorkspaceSummary> {
    const client = this.userClient(token);
    const { data, error } = await client.rpc('create_workspace_tx', {
      p_name: input.name,
      p_slug: input.slug,
      p_description: input.description,
      p_type: input.type,
      p_request_id: input.requestId,
    });
    if (error) {
      if (error.code === '23505') {
        throw new AppError(
          409,
          'WORKSPACE_SLUG_CONFLICT',
          'Workspace slug or personal workspace already exists.',
        );
      }
      throw new Error('Failed to create workspace.', { cause: error });
    }
    return {
      ...mapWorkspace(data as Record<string, unknown>),
      role: 'owner',
      memberCount: 1,
      projectCount: 0,
    };
  }

  public async updateWorkspace(
    token: string,
    workspaceId: string,
    patch: { readonly name?: string; readonly description?: string | null },
    actorId: string,
    requestId: string,
  ): Promise<WorkspaceRecord> {
    const client = this.userClient(token);
    const body: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) body['name'] = patch.name;
    if (patch.description !== undefined) body['description'] = patch.description;
    const { data, error } = await client
      .from('workspaces')
      .update(body)
      .eq('id', workspaceId)
      .select('*')
      .single();
    if (error) throw new Error('Failed to update workspace.', { cause: error });
    await this.writeAudit(
      workspaceId,
      actorId,
      'workspace.updated',
      'workspace',
      workspaceId,
      requestId,
    );
    return mapWorkspace(data as Record<string, unknown>);
  }

  public async setWorkspaceStatus(
    token: string,
    workspaceId: string,
    status: WorkspaceStatus,
    actorId: string,
    requestId: string,
  ): Promise<WorkspaceRecord> {
    const client = this.userClient(token);
    const now = new Date().toISOString();
    const { data, error } = await client
      .from('workspaces')
      .update({ status, archived_at: status === 'archived' ? now : null, updated_at: now })
      .eq('id', workspaceId)
      .select('*')
      .single();
    if (error) throw new Error('Failed to update workspace lifecycle.', { cause: error });
    await this.writeAudit(
      workspaceId,
      actorId,
      status === 'archived' ? 'workspace.archived' : 'workspace.restored',
      'workspace',
      workspaceId,
      requestId,
    );
    return mapWorkspace(data as Record<string, unknown>);
  }

  public async deleteWorkspace(
    _token: string,
    workspaceId: string,
    _actorId: string,
    _requestId: string,
  ): Promise<void> {
    const { error } = await this.requirePrivileged()
      .from('workspaces')
      .delete()
      .eq('id', workspaceId);
    if (error) throw new Error('Failed to delete workspace.', { cause: error });
  }

  public async listMembers(token: string, workspaceId: string): Promise<MemberRecord[]> {
    const { data, error } = await this.userClient(token)
      .from('workspace_member_directory')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq('status', 'active')
      .order('joined_at', { ascending: true });
    if (error) throw new Error('Failed to load members.', { cause: error });
    return (data ?? []).map((r) => mapMember(r as Record<string, unknown>));
  }

  public async updateMemberRole(
    _token: string,
    workspaceId: string,
    targetUserId: string,
    nextRole: AssignableRole,
    actorId: string,
    requestId: string,
  ): Promise<MemberRecord> {
    const priv = this.requirePrivileged();
    const { data, error } = await priv
      .from('workspace_members')
      .update({ role: nextRole, updated_at: new Date().toISOString() })
      .eq('workspace_id', workspaceId)
      .eq('user_id', targetUserId)
      .eq('status', 'active')
      .select('*')
      .single();
    if (error) throw new Error('Failed to update member role.', { cause: error });
    await this.writeAudit(
      workspaceId,
      actorId,
      'member.role_changed',
      'member',
      targetUserId,
      requestId,
      {
        toRole: nextRole,
      },
    );
    return mapMember(data as Record<string, unknown>);
  }

  public async removeMember(
    _token: string,
    workspaceId: string,
    targetUserId: string,
    actorId: string,
    action: 'member.removed' | 'member.left',
    requestId: string,
  ): Promise<void> {
    const { error } = await this.requirePrivileged()
      .from('workspace_members')
      .update({ status: 'removed', updated_at: new Date().toISOString() })
      .eq('workspace_id', workspaceId)
      .eq('user_id', targetUserId)
      .eq('status', 'active');
    if (error) throw new Error('Failed to remove member.', { cause: error });
    await this.writeAudit(workspaceId, actorId, action, 'member', targetUserId, requestId);
  }

  public async transferOwnership(
    token: string,
    workspaceId: string,
    _actorId: string,
    targetUserId: string,
    requestId: string,
  ): Promise<void> {
    const { error } = await this.userClient(token).rpc('transfer_workspace_ownership_tx', {
      p_workspace_id: workspaceId,
      p_target_user_id: targetUserId,
      p_request_id: requestId,
    });
    if (error) throw new AppError(409, 'WORKSPACE_ACCESS_DENIED', error.message);
  }

  public async listInvitations(token: string, workspaceId: string): Promise<InvitationRecord[]> {
    const { data, error } = await this.userClient(token)
      .from('workspace_invitations')
      .select(
        'id, workspace_id, email_normalized, role, invited_by, status, expires_at, accepted_by, accepted_at, created_at',
      )
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false });
    if (error) throw new Error('Failed to load invitations.', { cause: error });
    return (data ?? []).map((r) => mapInvitation(r as Record<string, unknown>));
  }

  public async getInvitationById(
    token: string,
    workspaceId: string,
    invitationId: string,
  ): Promise<InvitationRecord | null> {
    const { data, error } = await this.userClient(token)
      .from('workspace_invitations')
      .select(
        'id, workspace_id, email_normalized, role, invited_by, status, expires_at, accepted_by, accepted_at, created_at',
      )
      .eq('workspace_id', workspaceId)
      .eq('id', invitationId)
      .maybeSingle();
    if (error) throw new Error('Failed to load invitation.', { cause: error });
    return data ? mapInvitation(data as Record<string, unknown>) : null;
  }

  public async createInvitation(
    _token: string,
    input: {
      readonly workspaceId: string;
      readonly emailNormalized: string;
      readonly role: AssignableRole;
      readonly tokenHash: string;
      readonly invitedBy: string;
      readonly expiresAt: string;
      readonly requestId: string;
    },
  ): Promise<InvitationRecord> {
    const { data, error } = await this.requirePrivileged()
      .from('workspace_invitations')
      .insert({
        workspace_id: input.workspaceId,
        email_normalized: input.emailNormalized,
        role: input.role,
        token_hash: input.tokenHash,
        invited_by: input.invitedBy,
        expires_at: input.expiresAt,
      })
      .select(
        'id, workspace_id, email_normalized, role, invited_by, status, expires_at, accepted_by, accepted_at, created_at',
      )
      .single();
    if (error) {
      if (error.code === '23505') {
        throw new AppError(
          409,
          'INVITATION_INVALID',
          'A pending invitation already exists for this email.',
        );
      }
      throw new Error('Failed to create invitation.', { cause: error });
    }
    const record = mapInvitation(data as Record<string, unknown>);
    await this.writeAudit(
      input.workspaceId,
      input.invitedBy,
      'invitation.created',
      'invitation',
      record.id,
      input.requestId,
      { role: input.role },
    );
    return record;
  }

  public async revokeInvitation(
    _token: string,
    workspaceId: string,
    invitationId: string,
    actorId: string,
    requestId: string,
  ): Promise<InvitationRecord> {
    const { data, error } = await this.requirePrivileged()
      .from('workspace_invitations')
      .update({ status: 'revoked' })
      .eq('workspace_id', workspaceId)
      .eq('id', invitationId)
      .select(
        'id, workspace_id, email_normalized, role, invited_by, status, expires_at, accepted_by, accepted_at, created_at',
      )
      .single();
    if (error) throw new Error('Failed to revoke invitation.', { cause: error });
    await this.writeAudit(
      workspaceId,
      actorId,
      'invitation.revoked',
      'invitation',
      invitationId,
      requestId,
    );
    return mapInvitation(data as Record<string, unknown>);
  }

  public async reissueInvitation(
    _token: string,
    workspaceId: string,
    invitationId: string,
    newTokenHash: string,
    newExpiresAt: string,
    actorId: string,
    requestId: string,
  ): Promise<InvitationRecord> {
    const { data, error } = await this.requirePrivileged()
      .from('workspace_invitations')
      .update({ token_hash: newTokenHash, expires_at: newExpiresAt, status: 'pending' })
      .eq('workspace_id', workspaceId)
      .eq('id', invitationId)
      .neq('status', 'accepted')
      .select(
        'id, workspace_id, email_normalized, role, invited_by, status, expires_at, accepted_by, accepted_at, created_at',
      )
      .single();
    if (error) throw new Error('Failed to reissue invitation.', { cause: error });
    await this.writeAudit(
      workspaceId,
      actorId,
      'invitation.reissued',
      'invitation',
      invitationId,
      requestId,
    );
    return mapInvitation(data as Record<string, unknown>);
  }

  public async acceptInvitation(
    token: string,
    input: {
      readonly tokenHash: string;
      readonly verifiedEmail: string;
      readonly actorId: string;
      readonly requestId: string;
    },
  ): Promise<{ readonly workspaceId: string }> {
    const { data, error } = await this.userClient(token).rpc('accept_workspace_invitation_tx', {
      p_token_hash: input.tokenHash,
      p_verified_email: input.verifiedEmail,
      p_request_id: input.requestId,
    });
    if (error) {
      throw new AppError(409, 'INVITATION_INVALID', error.message);
    }
    return { workspaceId: String(data) };
  }

  public async listProjects(token: string, workspaceId: string): Promise<ProjectRecord[]> {
    const { data, error } = await this.userClient(token)
      .from('projects')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('updated_at', { ascending: false });
    if (error) throw new Error('Failed to load projects.', { cause: error });
    return (data ?? []).map((r) => mapProject(r as Record<string, unknown>));
  }

  public async getProjectByIdOrSlug(
    token: string,
    workspaceId: string,
    idOrSlug: string,
  ): Promise<ProjectRecord | null> {
    const col = UUID_REGEX.test(idOrSlug) ? 'id' : 'slug';
    const { data, error } = await this.userClient(token)
      .from('projects')
      .select('*')
      .eq('workspace_id', workspaceId)
      .eq(col, idOrSlug)
      .maybeSingle();
    if (error) throw new Error('Failed to load project.', { cause: error });
    return data ? mapProject(data as Record<string, unknown>) : null;
  }

  public async createProject(
    token: string,
    input: {
      readonly workspaceId: string;
      readonly name: string;
      readonly slug: string;
      readonly description: string | null;
      readonly createdBy: string;
      readonly requestId: string;
    },
  ): Promise<ProjectRecord> {
    const { data, error } = await this.userClient(token)
      .from('projects')
      .insert({
        workspace_id: input.workspaceId,
        name: input.name,
        slug: input.slug,
        description: input.description,
        created_by: input.createdBy,
      })
      .select('*')
      .single();
    if (error) {
      if (error.code === '23505') {
        throw new AppError(409, 'PROJECT_SLUG_CONFLICT', 'Project slug already exists.');
      }
      throw new Error('Failed to create project.', { cause: error });
    }
    const project = mapProject(data as Record<string, unknown>);
    await this.writeAudit(
      input.workspaceId,
      input.createdBy,
      'project.created',
      'project',
      project.id,
      input.requestId,
    );
    return project;
  }

  public async updateProject(
    token: string,
    workspaceId: string,
    projectId: string,
    patch: { readonly name?: string; readonly description?: string | null },
    actorId: string,
    requestId: string,
  ): Promise<ProjectRecord> {
    const body: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) body['name'] = patch.name;
    if (patch.description !== undefined) body['description'] = patch.description;
    const { data, error } = await this.userClient(token)
      .from('projects')
      .update(body)
      .eq('workspace_id', workspaceId)
      .eq('id', projectId)
      .select('*')
      .single();
    if (error) throw new Error('Failed to update project.', { cause: error });
    await this.writeAudit(workspaceId, actorId, 'project.updated', 'project', projectId, requestId);
    return mapProject(data as Record<string, unknown>);
  }

  public async setProjectStatus(
    token: string,
    workspaceId: string,
    projectId: string,
    status: ProjectStatus,
    actorId: string,
    requestId: string,
  ): Promise<ProjectRecord> {
    const now = new Date().toISOString();
    const { data, error } = await this.userClient(token)
      .from('projects')
      .update({ status, archived_at: status === 'archived' ? now : null, updated_at: now })
      .eq('workspace_id', workspaceId)
      .eq('id', projectId)
      .select('*')
      .single();
    if (error) throw new Error('Failed to update project status.', { cause: error });
    await this.writeAudit(
      workspaceId,
      actorId,
      status === 'archived' ? 'project.archived' : 'project.restored',
      'project',
      projectId,
      requestId,
    );
    return mapProject(data as Record<string, unknown>);
  }

  public async deleteProject(
    token: string,
    workspaceId: string,
    projectId: string,
    actorId: string,
    requestId: string,
  ): Promise<void> {
    const { error } = await this.userClient(token)
      .from('projects')
      .delete()
      .eq('workspace_id', workspaceId)
      .eq('id', projectId);
    if (error) throw new Error('Failed to delete project.', { cause: error });
    await this.writeAudit(workspaceId, actorId, 'project.deleted', 'project', projectId, requestId);
  }

  public async listAuditEvents(
    token: string,
    workspaceId: string,
  ): Promise<WorkspaceAuditEventRecord[]> {
    const { data, error } = await this.userClient(token)
      .from('workspace_audit_events')
      .select('*')
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw new Error('Failed to load audit events.', { cause: error });
    return (data ?? []).map((row) => ({
      id: String(row['id']),
      workspaceId: String(row['workspace_id']),
      actorId: typeof row['actor_id'] === 'string' ? row['actor_id'] : null,
      action: String(row['action']),
      resourceType: String(row['resource_type']),
      resourceId: typeof row['resource_id'] === 'string' ? row['resource_id'] : null,
      outcome: row['outcome'] as WorkspaceAuditEventRecord['outcome'],
      metadata: (row['metadata'] as Record<string, unknown> | null) ?? {},
      requestId: String(row['request_id']),
      createdAt: String(row['created_at']),
    }));
  }
}
