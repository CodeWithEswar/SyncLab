import type { SupabaseClient } from '@supabase/supabase-js';
import {
  getAuditActionsForCategory,
  isDefaultWorkspaceAvatarConfig,
  parseWorkspaceAvatarConfig,
  sanitizeAuditMetadata,
  type AssignableRole,
  type ProjectStatus,
  type WorkspaceAvatarConfig,
  type WorkspaceStatus,
  type WorkspaceType,
} from '@synclab/permissions';
import type { ApiConfig } from '../../env.js';
import { AppError } from '../../errors.js';
import { createUserSupabaseClient } from '../../infrastructure/supabase/client.js';
import type {
  AuditEventPage,
  AuditEventQueryOptions,
  GovernanceRepository,
  InvitationRecord,
  InvitationSummaryRecord,
  MemberRecord,
  ProjectRecord,
  ProjectSummaryRecord,
  WorkspaceAuditEventRecord,
  WorkspaceRecord,
  WorkspaceSlugAvailability,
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
    avatarConfig: parseWorkspaceAvatarConfig(row['avatar_config']),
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
    const rows = (data ?? []).filter((row) => row.workspaces !== null);
    if (rows.length === 0) return [];

    const workspaceIds = rows.map((row) =>
      String((row.workspaces as unknown as Record<string, unknown>)['id']),
    );
    const countsByWs = new Map<string, number>();
    const projectCountsByWs = new Map<string, number>();
    const previewsByWs = new Map<
      string,
      { userId: string; displayName: string; avatarUrl: string | null }[]
    >();

    // Parallel batched reads under caller RLS (zero N+1 queries).
    const [{ data: memberRows }, { data: projectRows, error: projectsError }] = await Promise.all([
      client
        .from('workspace_member_directory')
        .select('workspace_id, user_id, display_name, avatar_url, joined_at')
        .in('workspace_id', workspaceIds)
        .eq('status', 'active')
        .order('joined_at', { ascending: true }),
      client.from('projects').select('workspace_id').in('workspace_id', workspaceIds),
    ]);
    if (projectsError) {
      throw new Error('Failed to load workspace project counts.', { cause: projectsError });
    }

    for (const p of projectRows ?? []) {
      const wsId = String(p['workspace_id']);
      projectCountsByWs.set(wsId, (projectCountsByWs.get(wsId) ?? 0) + 1);
    }

    for (const m of memberRows ?? []) {
      const wsId = String(m['workspace_id']);
      countsByWs.set(wsId, (countsByWs.get(wsId) ?? 0) + 1);
      const list = previewsByWs.get(wsId) ?? [];
      if (list.length < 4) {
        list.push({
          userId: String(m['user_id']),
          displayName:
            typeof m['display_name'] === 'string' && m['display_name'].trim().length > 0
              ? m['display_name']
              : 'SyncLab User',
          avatarUrl: typeof m['avatar_url'] === 'string' ? m['avatar_url'] : null,
        });
        previewsByWs.set(wsId, list);
      }
    }

    return rows.map((row) => {
      const ws = mapWorkspace(row.workspaces as unknown as Record<string, unknown>);
      return {
        ...ws,
        role: row.role as WorkspaceSummary['role'],
        projectCount: projectCountsByWs.get(ws.id) ?? 0,
        memberCount: countsByWs.get(ws.id) ?? 1,
        memberPreviews: previewsByWs.get(ws.id) ?? [],
      };
    });
  }

  public async checkWorkspaceSlugAvailability(
    token: string,
    slug: string,
    excludeWorkspaceId?: string,
  ): Promise<WorkspaceSlugAvailability> {
    const normalized = slug.trim().toLowerCase();
    const isGlobal = this.privileged !== null;
    const client = this.privileged ?? this.userClient(token);
    const { data, error } = await client
      .from('workspaces')
      .select('id')
      .eq('slug', normalized)
      .maybeSingle();
    if (error) throw new Error('Failed to check workspace slug availability.', { cause: error });
    const available =
      !data || (excludeWorkspaceId !== undefined && String(data.id) === excludeWorkspaceId);
    return {
      slug: normalized,
      available,
      scope: isGlobal ? 'global' : 'visible',
    };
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
      readonly avatarConfig?: WorkspaceAvatarConfig | null | undefined;
      readonly requestId: string;
    },
  ): Promise<WorkspaceSummary> {
    const client = this.userClient(token);
    const normalizedAvatar = isDefaultWorkspaceAvatarConfig(input.avatarConfig)
      ? null
      : (input.avatarConfig ?? null);
    const { data, error } = await client.rpc('create_workspace_tx', {
      p_name: input.name,
      p_slug: input.slug,
      p_description: input.description,
      p_type: input.type,
      p_request_id: input.requestId,
      p_avatar_config: normalizedAvatar,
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
    patch: {
      readonly name?: string;
      readonly description?: string | null;
      readonly avatarConfig?: WorkspaceAvatarConfig | null;
    },
    _actorId: string,
    _requestId: string,
  ): Promise<WorkspaceRecord> {
    const client = this.userClient(token);
    const body: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) body['name'] = patch.name;
    if (patch.description !== undefined) body['description'] = patch.description;
    if (patch.avatarConfig !== undefined) {
      body['avatar_config'] = isDefaultWorkspaceAvatarConfig(patch.avatarConfig)
        ? null
        : patch.avatarConfig;
    }
    const { data, error } = await client
      .from('workspaces')
      .update(body)
      .eq('id', workspaceId)
      .select('*')
      .single();
    if (error) throw new Error('Failed to update workspace.', { cause: error });
    return mapWorkspace(data as Record<string, unknown>);
  }

  public async setWorkspaceStatus(
    token: string,
    workspaceId: string,
    status: WorkspaceStatus,
    _actorId: string,
    _requestId: string,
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
    token: string,
    workspaceId: string,
    targetUserId: string,
    _actorId: string,
    action: 'member.removed' | 'member.left',
    requestId: string,
  ): Promise<void> {
    const { error } = await this.userClient(token).rpc('remove_workspace_member_tx', {
      p_workspace_id: workspaceId,
      p_target_user_id: targetUserId,
      p_action: action,
      p_request_id: requestId,
    });
    if (error) {
      if (error.code === 'P0002') {
        throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found.');
      }
      if (error.code === '42501') {
        if (error.message.includes('WORKSPACE_ARCHIVED')) {
          throw new AppError(409, 'WORKSPACE_ARCHIVED', 'Archived workspaces are read-only.');
        }
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.');
      }
      throw new Error('Failed to remove member.', { cause: error });
    }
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
    token: string,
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
    const { data, error } = await this.userClient(token).rpc('create_workspace_invitation_tx', {
      p_workspace_id: input.workspaceId,
      p_email_normalized: input.emailNormalized,
      p_role: input.role,
      p_token_hash: input.tokenHash,
      p_expires_at: input.expiresAt,
      p_request_id: input.requestId,
    });
    if (error) {
      if (error.code === '23505') {
        throw new AppError(
          409,
          'INVITATION_INVALID',
          'A pending invitation already exists for this email.',
        );
      }
      if (error.code === '42501') {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to create this invite.');
      }
      throw new Error('Failed to create invitation.', { cause: error });
    }
    return mapInvitation(data as Record<string, unknown>);
  }

  public async revokeInvitation(
    token: string,
    workspaceId: string,
    invitationId: string,
    _actorId: string,
    requestId: string,
  ): Promise<InvitationRecord> {
    const { data, error } = await this.userClient(token).rpc('revoke_workspace_invitation_tx', {
      p_workspace_id: workspaceId,
      p_invitation_id: invitationId,
      p_request_id: requestId,
    });
    if (error) {
      if (error.code === '42501') {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to revoke this invite.');
      }
      if (error.code === 'P0002') {
        throw new AppError(404, 'INVITATION_INVALID', 'Invitation not found.');
      }
      throw new Error('Failed to revoke invitation.', { cause: error });
    }
    return mapInvitation(data as Record<string, unknown>);
  }

  public async reissueInvitation(
    token: string,
    workspaceId: string,
    invitationId: string,
    newTokenHash: string,
    newExpiresAt: string,
    _actorId: string,
    requestId: string,
  ): Promise<InvitationRecord> {
    const { data, error } = await this.userClient(token).rpc('reissue_workspace_invitation_tx', {
      p_workspace_id: workspaceId,
      p_invitation_id: invitationId,
      p_new_token_hash: newTokenHash,
      p_new_expires_at: newExpiresAt,
      p_request_id: requestId,
    });
    if (error) {
      if (error.code === '42501') {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to reissue this invite.');
      }
      if (error.code === 'P0002') {
        throw new AppError(404, 'INVITATION_INVALID', 'Invitation not found.');
      }
      throw new Error('Failed to reissue invitation.', { cause: error });
    }
    return mapInvitation(data as Record<string, unknown>);
  }

  public async getInvitationSummary(tokenHash: string): Promise<InvitationSummaryRecord | null> {
    const { data, error } = await createUserSupabaseClient(this.config).rpc(
      'get_invitation_summary_by_token_hash',
      { p_token_hash: tokenHash },
    );
    if (error || !data || typeof data !== 'object') return null;
    const raw = data as Record<string, unknown>;
    const ws = (raw['workspace'] ?? {}) as Record<string, unknown>;
    const inviter = (raw['inviter'] ?? {}) as Record<string, unknown>;
    return {
      status: raw['status'] as InvitationSummaryRecord['status'],
      role: raw['role'] as AssignableRole,
      expiresAt: String(raw['expires_at']),
      emailMasked: String(raw['email_masked'] ?? ''),
      workspace: {
        id: typeof ws['id'] === 'string' ? ws['id'] : '',
        name: String(ws['name'] ?? 'Workspace'),
        slug: String(ws['slug'] ?? ''),
        type: ws['type'] as WorkspaceType,
        status: ws['status'] as WorkspaceStatus,
        avatarConfig: parseWorkspaceAvatarConfig(ws['avatar_config']),
      },
      inviter: {
        displayName:
          typeof inviter['display_name'] === 'string' ? inviter['display_name'] : 'SyncLab Member',
        avatarUrl: typeof inviter['avatar_url'] === 'string' ? inviter['avatar_url'] : null,
      },
    };
  }

  public async declineInvitation(
    token: string,
    input: {
      readonly tokenHash: string;
      readonly verifiedEmail: string;
      readonly actorId: string;
      readonly requestId: string;
    },
  ): Promise<{ readonly ok: true; readonly workspaceName: string }> {
    const { data, error } = await this.userClient(token).rpc('decline_workspace_invitation_tx', {
      p_token_hash: input.tokenHash,
      p_verified_email: input.verifiedEmail,
      p_request_id: input.requestId,
    });
    if (error) {
      if (error.code === '42501') {
        throw new AppError(
          403,
          'INVITATION_IDENTITY_MISMATCH',
          'Signed-in account email does not match this invitation.',
        );
      }
      if (error.message.includes('REVOKED')) {
        throw new AppError(409, 'INVITATION_REVOKED', 'Invitation has been revoked.');
      }
      if (error.message.includes('EXPIRED')) {
        throw new AppError(410, 'INVITATION_EXPIRED', 'Invitation has expired.');
      }
      throw new AppError(409, 'INVITATION_INVALID', 'Invitation is no longer active.');
    }
    const raw = (data ?? {}) as Record<string, unknown>;
    return {
      ok: true,
      workspaceName:
        typeof raw['workspace_name'] === 'string' ? raw['workspace_name'] : 'Workspace',
    };
  }

  public async acceptInvitation(
    token: string,
    input: {
      readonly tokenHash: string;
      readonly verifiedEmail: string;
      readonly actorId: string;
      readonly requestId: string;
    },
  ): Promise<{ readonly workspaceId: string; readonly workspaceSlug?: string | undefined }> {
    const { data, error } = await this.userClient(token).rpc('accept_workspace_invitation_tx', {
      p_token_hash: input.tokenHash,
      p_verified_email: input.verifiedEmail,
      p_request_id: input.requestId,
    });
    if (error) {
      if (error.message.includes('INVITATION_IDENTITY_MISMATCH')) {
        throw new AppError(
          403,
          'INVITATION_IDENTITY_MISMATCH',
          'Signed-in account email does not match this invitation.',
        );
      }
      if (error.message.includes('INVITATION_REVOKED')) {
        throw new AppError(409, 'INVITATION_REVOKED', 'Invitation has been revoked.');
      }
      if (error.message.includes('INVITATION_EXPIRED')) {
        throw new AppError(410, 'INVITATION_EXPIRED', 'Invitation has expired.');
      }
      if (error.message.includes('MEMBERSHIP_ALREADY_EXISTS')) {
        throw new AppError(409, 'MEMBERSHIP_ALREADY_EXISTS', 'Already a member of this workspace.');
      }
      throw new AppError(409, 'INVITATION_INVALID', error.message);
    }
    const workspaceId = String(data);
    const ws = await this.getWorkspaceByIdOrSlug(token, workspaceId).catch(() => null);
    return { workspaceId, workspaceSlug: ws?.slug };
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

  public async checkProjectSlugAvailability(
    token: string,
    workspaceId: string,
    slug: string,
    excludeProjectId?: string,
  ): Promise<{ readonly slug: string; readonly available: boolean }> {
    const normalized = slug.trim().toLowerCase();
    const { data, error } = await this.userClient(token)
      .from('projects')
      .select('id')
      .eq('workspace_id', workspaceId)
      .eq('slug', normalized)
      .maybeSingle();
    if (error) throw new Error('Failed to check project slug availability.', { cause: error });
    const available =
      !data || (excludeProjectId !== undefined && String(data.id) === excludeProjectId);
    return { slug: normalized, available };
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
    return mapProject(data as Record<string, unknown>);
  }

  public async updateProject(
    token: string,
    workspaceId: string,
    projectId: string,
    patch: { readonly name?: string; readonly description?: string | null },
    _actorId: string,
    _requestId: string,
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
    return mapProject(data as Record<string, unknown>);
  }

  public async setProjectStatus(
    token: string,
    workspaceId: string,
    projectId: string,
    status: ProjectStatus,
    _actorId: string,
    _requestId: string,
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
    return mapProject(data as Record<string, unknown>);
  }

  public async deleteProject(
    token: string,
    workspaceId: string,
    projectId: string,
    _actorId: string,
    _requestId: string,
  ): Promise<void> {
    const { error } = await this.userClient(token)
      .from('projects')
      .delete()
      .eq('workspace_id', workspaceId)
      .eq('id', projectId);
    if (error) throw new Error('Failed to delete project.', { cause: error });
  }

  public async getProjectSummary(
    token: string,
    workspaceId: string,
    projectId: string,
    options: { readonly includeAudit: boolean },
  ): Promise<ProjectSummaryRecord> {
    const client = this.userClient(token);

    const safeCount = async (
      table: string,
      extra?: readonly [string, string][],
    ): Promise<number | null> => {
      try {
        let q = client
          .from(table)
          .select('*', { count: 'exact', head: true })
          .eq('workspace_id', workspaceId)
          .eq('project_id', projectId);
        if (extra) {
          for (const [col, val] of extra) {
            q = q.eq(col, val);
          }
        }
        const { count, error } = await q;
        if (error || typeof count !== 'number') return null;
        return count;
      } catch {
        return null;
      }
    };

    const safeLatestSyncAt = async (): Promise<string | null> => {
      try {
        const { data, error } = await client
          .from('sync_checkpoints')
          .select('last_successful_sync_at')
          .eq('workspace_id', workspaceId)
          .eq('project_id', projectId)
          .not('last_successful_sync_at', 'is', null)
          .order('last_successful_sync_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error || !data) return null;
        const val = (data as Record<string, unknown>)['last_successful_sync_at'];
        return typeof val === 'string' ? val : null;
      } catch {
        return null;
      }
    };

    const safeAudit = async (): Promise<{
      status: 'ok' | 'restricted' | 'unavailable';
      events: WorkspaceAuditEventRecord[];
    }> => {
      if (!options.includeAudit) return { status: 'restricted', events: [] };
      try {
        const page = await this.listAuditEventsPage(token, workspaceId, {
          projectId,
          limit: 6,
        });
        return { status: 'ok', events: page.events };
      } catch {
        return { status: 'unavailable', events: [] };
      }
    };

    const [
      collections,
      records,
      devices,
      activeDevices,
      scenarios,
      simulationRuns,
      failedSimulationRuns,
      consistencyRuns,
      crdtStates,
      topologyLayouts,
      networkPolicies,
      benchmarks,
      totalOperations,
      pendingOperations,
      appliedOperations,
      conflictedOperations,
      rejectedOperations,
      checkpoints,
      lastSuccessfulSyncAt,
      openConflicts,
      totalConflicts,
      audit,
    ] = await Promise.all([
      safeCount('collections'),
      safeCount('records'),
      safeCount('devices', [['device_type', 'virtual']]),
      safeCount('devices', [
        ['device_type', 'virtual'],
        ['status', 'active'],
      ]),
      safeCount('failure_scenarios'),
      safeCount('simulation_runs'),
      safeCount('simulation_runs', [['status', 'failed']]),
      safeCount('consistency_runs'),
      safeCount('crdt_states'),
      safeCount('topology_layouts'),
      safeCount('network_condition_policies'),
      safeCount('benchmark_results'),
      safeCount('sync_operations'),
      safeCount('sync_operations', [['status', 'pending']]),
      safeCount('sync_operations', [['status', 'applied']]),
      safeCount('sync_operations', [['status', 'conflicted']]),
      safeCount('sync_operations', [['status', 'rejected']]),
      safeCount('sync_checkpoints'),
      safeLatestSyncAt(),
      safeCount('sync_conflicts', [['status', 'open']]),
      safeCount('sync_conflicts'),
      safeAudit(),
    ]);

    return {
      projectId,
      workspaceId,
      generatedAt: new Date().toISOString(),
      resources: {
        collections,
        records,
        devices,
        activeDevices,
        scenarios,
        simulationRuns,
        failedSimulationRuns,
        consistencyRuns,
        crdtStates,
        topologyLayouts,
        networkPolicies,
        benchmarks,
      },
      sync: {
        totalOperations,
        pendingOperations,
        appliedOperations,
        conflictedOperations,
        rejectedOperations,
        checkpoints,
        lastSuccessfulSyncAt,
        openConflicts,
        totalConflicts,
      },
      auditPermission: options.includeAudit,
      recentActivityStatus: audit.status,
      recentActivity: audit.events,
    };
  }

  public async listAuditEvents(
    token: string,
    workspaceId: string,
    options?: AuditEventQueryOptions,
  ): Promise<WorkspaceAuditEventRecord[]> {
    const page = await this.listAuditEventsPage(token, workspaceId, {
      ...options,
      limit: options?.limit ?? 100,
    });
    return page.events;
  }

  public async listAuditEventsPage(
    token: string,
    workspaceId: string,
    options: AuditEventQueryOptions = {},
  ): Promise<AuditEventPage> {
    const limit = Math.max(1, Math.min(100, options.limit ?? 20));
    let query = this.userClient(token)
      .from('workspace_audit_events')
      .select(
        'id, workspace_id, actor_id, action, resource_type, resource_id, outcome, metadata, request_id, created_at',
      )
      .eq('workspace_id', workspaceId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(limit + 1);

    if (options.outcome) {
      query = query.eq('outcome', options.outcome);
    }
    if (options.resourceType) {
      query = query.eq('resource_type', options.resourceType);
    }
    if (options.projectId && UUID_REGEX.test(options.projectId)) {
      query = query.or(
        `resource_id.eq.${options.projectId},metadata->>projectId.eq.${options.projectId}`,
      );
    }
    if (options.category) {
      query = query.in('action', [...getAuditActionsForCategory(options.category)]);
    }
    if (options.cursor) {
      const sep = options.cursor.indexOf('|');
      if (sep <= 0) throw new AppError(400, 'VALIDATION_ERROR', 'Invalid audit cursor.');
      const cursorIso = options.cursor.slice(0, sep);
      const cursorId = options.cursor.slice(sep + 1);
      if (Number.isNaN(Date.parse(cursorIso)) || !UUID_REGEX.test(cursorId)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid audit cursor.');
      }
      query = query.or(
        `created_at.lt.${cursorIso},and(created_at.eq.${cursorIso},id.lt.${cursorId})`,
      );
    }

    const { data, error } = await query;
    if (error) throw new Error('Failed to load audit events.', { cause: error });
    const rows = data ?? [];
    const hasMore = rows.length > limit;
    const events: WorkspaceAuditEventRecord[] = rows.slice(0, limit).map((row) => ({
      id: String(row['id']),
      workspaceId: String(row['workspace_id']),
      actorId: typeof row['actor_id'] === 'string' ? row['actor_id'] : null,
      action: String(row['action']),
      resourceType: String(row['resource_type']),
      resourceId: typeof row['resource_id'] === 'string' ? row['resource_id'] : null,
      outcome: row['outcome'] as WorkspaceAuditEventRecord['outcome'],
      metadata: { ...sanitizeAuditMetadata(row['metadata']) },
      requestId: String(row['request_id']),
      createdAt: String(row['created_at']),
    }));
    const last = events[events.length - 1];
    return {
      events,
      hasMore,
      nextCursor: hasMore && last ? `${last.createdAt}|${last.id}` : null,
    };
  }
}
