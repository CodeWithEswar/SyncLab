import { randomUUID } from 'node:crypto';
import type {
  AssignableRole,
  ProjectStatus,
  WorkspaceStatus,
  WorkspaceType,
} from '@synclab/permissions';
import { AppError } from '../../errors.js';
import type {
  GovernanceRepository,
  InvitationRecord,
  MemberRecord,
  ProjectRecord,
  WorkspaceAuditEventRecord,
  WorkspaceRecord,
  WorkspaceSummary,
} from './types.js';

interface StoredInvitation extends InvitationRecord {
  tokenHash: string;
}

/**
 * Deterministic in-memory repository implementing Phase 05 transactional invariants
 * for unit, tenant-isolation, invitation-replay, and concurrency tests.
 * Never used in production when Supabase is configured.
 */
export class InMemoryGovernanceRepository implements GovernanceRepository {
  private readonly workspaces = new Map<string, WorkspaceRecord>();
  private readonly members = new Map<string, Map<string, MemberRecord>>();
  private readonly invitations = new Map<string, StoredInvitation>();
  private readonly projects = new Map<string, ProjectRecord>();
  private readonly auditEvents: WorkspaceAuditEventRecord[] = [];
  private readonly displayNames = new Map<string, string>();

  public seedUser(userId: string, displayName: string): void {
    this.displayNames.set(userId, displayName);
  }

  private pushAudit(
    workspaceId: string,
    actorId: string | null,
    action: string,
    resourceType: string,
    resourceId: string | null,
    outcome: 'success' | 'denied' | 'failure',
    requestId: string,
    metadata: Record<string, unknown> = {},
  ): void {
    this.auditEvents.unshift({
      id: randomUUID(),
      workspaceId,
      actorId,
      action,
      resourceType,
      resourceId,
      outcome,
      metadata,
      requestId,
      createdAt: new Date().toISOString(),
    });
  }

  public async listWorkspacesForUser(_t: string, userId: string): Promise<WorkspaceSummary[]> {
    const result: WorkspaceSummary[] = [];
    for (const ws of this.workspaces.values()) {
      const m = this.members.get(ws.id)?.get(userId);
      if (!m || m.status !== 'active') continue;
      const memberCount = [...(this.members.get(ws.id)?.values() ?? [])].filter(
        (item) => item.status === 'active',
      ).length;
      const projectCount = [...this.projects.values()].filter(
        (p) => p.workspaceId === ws.id,
      ).length;
      result.push({ ...ws, role: m.role, memberCount, projectCount });
    }
    return result;
  }

  public async getWorkspaceByIdOrSlug(
    _t: string,
    idOrSlug: string,
  ): Promise<WorkspaceRecord | null> {
    const byId = this.workspaces.get(idOrSlug);
    if (byId) return byId;
    for (const ws of this.workspaces.values()) {
      if (ws.slug === idOrSlug) return ws;
    }
    return null;
  }

  public async getMembership(
    _t: string,
    workspaceId: string,
    userId: string,
  ): Promise<MemberRecord | null> {
    return this.members.get(workspaceId)?.get(userId) ?? null;
  }

  public async createWorkspace(
    _t: string,
    input: {
      readonly actorId: string;
      readonly name: string;
      readonly slug: string;
      readonly description: string | null;
      readonly type: WorkspaceType;
      readonly requestId: string;
    },
  ): Promise<WorkspaceSummary> {
    for (const ws of this.workspaces.values()) {
      if (ws.slug === input.slug) {
        throw new AppError(409, 'WORKSPACE_SLUG_CONFLICT', 'Workspace slug is already in use.');
      }
      if (
        input.type === 'personal' &&
        ws.type === 'personal' &&
        ws.createdBy === input.actorId &&
        ws.status !== 'pending_deletion'
      ) {
        throw new AppError(
          409,
          'WORKSPACE_SLUG_CONFLICT',
          'A personal workspace already exists for this user.',
        );
      }
    }

    const now = new Date().toISOString();
    const id = randomUUID();
    const ws: WorkspaceRecord = {
      id,
      name: input.name,
      slug: input.slug,
      description: input.description,
      type: input.type,
      status: 'active',
      createdBy: input.actorId,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.workspaces.set(id, ws);
    const map = new Map<string, MemberRecord>();
    map.set(input.actorId, {
      workspaceId: id,
      userId: input.actorId,
      role: 'owner',
      status: 'active',
      displayName: this.displayNames.get(input.actorId) ?? 'SyncLab User',
      avatarUrl: null,
      joinedAt: now,
      updatedAt: now,
    });
    this.members.set(id, map);
    this.pushAudit(
      id,
      input.actorId,
      'workspace.created',
      'workspace',
      id,
      'success',
      input.requestId,
    );
    return { ...ws, role: 'owner', memberCount: 1, projectCount: 0 };
  }

  public async updateWorkspace(
    _t: string,
    workspaceId: string,
    patch: { readonly name?: string; readonly description?: string | null },
    actorId: string,
    requestId: string,
  ): Promise<WorkspaceRecord> {
    const existing = this.workspaces.get(workspaceId);
    if (!existing) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const next: WorkspaceRecord = {
      ...existing,
      name: patch.name ?? existing.name,
      description: patch.description !== undefined ? patch.description : existing.description,
      updatedAt: new Date().toISOString(),
    };
    this.workspaces.set(workspaceId, next);
    this.pushAudit(
      workspaceId,
      actorId,
      'workspace.updated',
      'workspace',
      workspaceId,
      'success',
      requestId,
    );
    return next;
  }

  public async setWorkspaceStatus(
    _t: string,
    workspaceId: string,
    status: WorkspaceStatus,
    actorId: string,
    requestId: string,
  ): Promise<WorkspaceRecord> {
    const existing = this.workspaces.get(workspaceId);
    if (!existing) throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    const now = new Date().toISOString();
    const next: WorkspaceRecord = {
      ...existing,
      status,
      archivedAt: status === 'archived' ? now : null,
      updatedAt: now,
    };
    this.workspaces.set(workspaceId, next);
    this.pushAudit(
      workspaceId,
      actorId,
      status === 'archived' ? 'workspace.archived' : 'workspace.restored',
      'workspace',
      workspaceId,
      'success',
      requestId,
    );
    return next;
  }

  public async deleteWorkspace(
    _t: string,
    workspaceId: string,
    _actorId: string,
    _requestId: string,
  ): Promise<void> {
    if (!this.workspaces.has(workspaceId)) {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    this.workspaces.delete(workspaceId);
    this.members.delete(workspaceId);
    for (const [id, project] of this.projects.entries()) {
      if (project.workspaceId === workspaceId) this.projects.delete(id);
    }
    for (const [id, inv] of this.invitations.entries()) {
      if (inv.workspaceId === workspaceId) this.invitations.delete(id);
    }
  }

  public async listMembers(_t: string, workspaceId: string): Promise<MemberRecord[]> {
    return [...(this.members.get(workspaceId)?.values() ?? [])].filter(
      (m) => m.status === 'active',
    );
  }

  public async updateMemberRole(
    _t: string,
    workspaceId: string,
    targetUserId: string,
    nextRole: AssignableRole,
    actorId: string,
    requestId: string,
  ): Promise<MemberRecord> {
    const member = this.members.get(workspaceId)?.get(targetUserId);
    if (!member || member.status !== 'active') {
      throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found.');
    }
    const updated: MemberRecord = {
      ...member,
      role: nextRole,
      updatedAt: new Date().toISOString(),
    };
    this.members.get(workspaceId)?.set(targetUserId, updated);
    this.pushAudit(
      workspaceId,
      actorId,
      'member.role_changed',
      'member',
      targetUserId,
      'success',
      requestId,
      { fromRole: member.role, toRole: nextRole },
    );
    return updated;
  }

  public async removeMember(
    _t: string,
    workspaceId: string,
    targetUserId: string,
    actorId: string,
    action: 'member.removed' | 'member.left',
    requestId: string,
  ): Promise<void> {
    const member = this.members.get(workspaceId)?.get(targetUserId);
    if (!member || member.status !== 'active') {
      throw new AppError(404, 'MEMBER_NOT_FOUND', 'Member not found.');
    }
    this.members.get(workspaceId)?.set(targetUserId, {
      ...member,
      status: 'removed',
      updatedAt: new Date().toISOString(),
    });
    this.pushAudit(workspaceId, actorId, action, 'member', targetUserId, 'success', requestId);
  }

  public async transferOwnership(
    _t: string,
    workspaceId: string,
    actorId: string,
    targetUserId: string,
    requestId: string,
  ): Promise<void> {
    const map = this.members.get(workspaceId);
    const currentOwner = map?.get(actorId);
    const target = map?.get(targetUserId);
    if (!currentOwner || currentOwner.role !== 'owner' || currentOwner.status !== 'active') {
      throw new AppError(
        403,
        'WORKSPACE_ACCESS_DENIED',
        'Only the current owner can transfer ownership.',
      );
    }
    if (!target || target.status !== 'active') {
      throw new AppError(404, 'MEMBER_NOT_FOUND', 'Target member not found.');
    }
    const now = new Date().toISOString();
    map?.set(actorId, { ...currentOwner, role: 'admin', updatedAt: now });
    map?.set(targetUserId, { ...target, role: 'owner', updatedAt: now });
    this.pushAudit(
      workspaceId,
      actorId,
      'ownership.transferred',
      'member',
      targetUserId,
      'success',
      requestId,
      { previousOwnerNewRole: 'admin' },
    );
  }

  public async listInvitations(_t: string, workspaceId: string): Promise<InvitationRecord[]> {
    return [...this.invitations.values()]
      .filter((inv) => inv.workspaceId === workspaceId)
      .map(({ tokenHash: _hash, ...pub }) => pub);
  }

  public async getInvitationById(
    _t: string,
    workspaceId: string,
    invitationId: string,
  ): Promise<InvitationRecord | null> {
    const inv = this.invitations.get(invitationId);
    if (!inv || inv.workspaceId !== workspaceId) return null;
    const { tokenHash: _hash, ...pub } = inv;
    return pub;
  }

  public async createInvitation(
    _t: string,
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
    for (const inv of this.invitations.values()) {
      if (
        inv.workspaceId === input.workspaceId &&
        inv.emailNormalized === input.emailNormalized &&
        inv.status === 'pending'
      ) {
        throw new AppError(
          409,
          'INVITATION_INVALID',
          'A pending invitation already exists for this email.',
        );
      }
    }
    const id = randomUUID();
    const stored: StoredInvitation = {
      id,
      workspaceId: input.workspaceId,
      emailNormalized: input.emailNormalized,
      role: input.role,
      tokenHash: input.tokenHash,
      invitedBy: input.invitedBy,
      status: 'pending',
      expiresAt: input.expiresAt,
      acceptedBy: null,
      acceptedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.invitations.set(id, stored);
    this.pushAudit(
      input.workspaceId,
      input.invitedBy,
      'invitation.created',
      'invitation',
      id,
      'success',
      input.requestId,
      { role: input.role },
    );
    const { tokenHash: _hash, ...pub } = stored;
    return pub;
  }

  public async revokeInvitation(
    _t: string,
    workspaceId: string,
    invitationId: string,
    actorId: string,
    requestId: string,
  ): Promise<InvitationRecord> {
    const inv = this.invitations.get(invitationId);
    if (!inv || inv.workspaceId !== workspaceId) {
      throw new AppError(404, 'INVITATION_INVALID', 'Invitation not found.');
    }
    const updated = { ...inv, status: 'revoked' as const };
    this.invitations.set(invitationId, updated);
    this.pushAudit(
      workspaceId,
      actorId,
      'invitation.revoked',
      'invitation',
      invitationId,
      'success',
      requestId,
    );
    const { tokenHash: _hash, ...pub } = updated;
    return pub;
  }

  public async reissueInvitation(
    _t: string,
    workspaceId: string,
    invitationId: string,
    newTokenHash: string,
    newExpiresAt: string,
    actorId: string,
    requestId: string,
  ): Promise<InvitationRecord> {
    const inv = this.invitations.get(invitationId);
    if (!inv || inv.workspaceId !== workspaceId || inv.status === 'accepted') {
      throw new AppError(404, 'INVITATION_INVALID', 'Invitation cannot be reissued.');
    }
    const updated = {
      ...inv,
      tokenHash: newTokenHash,
      expiresAt: newExpiresAt,
      status: 'pending' as const,
    };
    this.invitations.set(invitationId, updated);
    this.pushAudit(
      workspaceId,
      actorId,
      'invitation.reissued',
      'invitation',
      invitationId,
      'success',
      requestId,
    );
    const { tokenHash: _hash, ...pub } = updated;
    return pub;
  }

  public async acceptInvitation(
    _t: string,
    input: {
      readonly tokenHash: string;
      readonly verifiedEmail: string;
      readonly actorId: string;
      readonly requestId: string;
    },
  ): Promise<{ readonly workspaceId: string }> {
    const inv = [...this.invitations.values()].find((item) => item.tokenHash === input.tokenHash);
    if (!inv) throw new AppError(404, 'INVITATION_INVALID', 'Invitation is invalid.');
    if (inv.status === 'revoked') {
      throw new AppError(409, 'INVITATION_REVOKED', 'Invitation has been revoked.');
    }
    if (inv.status !== 'pending') {
      throw new AppError(409, 'INVITATION_INVALID', 'Invitation is no longer active.');
    }
    if (Date.parse(inv.expiresAt) <= Date.now()) {
      this.invitations.set(inv.id, { ...inv, status: 'expired' });
      throw new AppError(410, 'INVITATION_EXPIRED', 'Invitation has expired.');
    }
    if (input.verifiedEmail.trim().toLowerCase() !== inv.emailNormalized) {
      throw new AppError(
        403,
        'INVITATION_IDENTITY_MISMATCH',
        'Signed-in account email does not match this invitation.',
      );
    }
    const ws = this.workspaces.get(inv.workspaceId);
    if (!ws || ws.status !== 'active' || ws.type === 'personal') {
      throw new AppError(409, 'WORKSPACE_ARCHIVED', 'Workspace cannot accept invitations.');
    }
    const existing = this.members.get(inv.workspaceId)?.get(input.actorId);
    if (existing && existing.status === 'active') {
      throw new AppError(409, 'MEMBERSHIP_ALREADY_EXISTS', 'Already a member of this workspace.');
    }
    const now = new Date().toISOString();
    this.members.get(inv.workspaceId)?.set(input.actorId, {
      workspaceId: inv.workspaceId,
      userId: input.actorId,
      role: inv.role,
      status: 'active',
      displayName: this.displayNames.get(input.actorId) ?? 'SyncLab User',
      avatarUrl: null,
      joinedAt: now,
      updatedAt: now,
    });
    this.invitations.set(inv.id, {
      ...inv,
      status: 'accepted',
      acceptedBy: input.actorId,
      acceptedAt: now,
    });
    this.pushAudit(
      inv.workspaceId,
      input.actorId,
      'invitation.accepted',
      'invitation',
      inv.id,
      'success',
      input.requestId,
    );
    return { workspaceId: inv.workspaceId };
  }

  public async listProjects(_t: string, workspaceId: string): Promise<ProjectRecord[]> {
    return [...this.projects.values()].filter((p) => p.workspaceId === workspaceId);
  }

  public async getProjectByIdOrSlug(
    _t: string,
    workspaceId: string,
    idOrSlug: string,
  ): Promise<ProjectRecord | null> {
    const byId = this.projects.get(idOrSlug);
    if (byId && byId.workspaceId === workspaceId) return byId;
    for (const project of this.projects.values()) {
      if (project.workspaceId === workspaceId && project.slug === idOrSlug) return project;
    }
    return null;
  }

  public async createProject(
    _t: string,
    input: {
      readonly workspaceId: string;
      readonly name: string;
      readonly slug: string;
      readonly description: string | null;
      readonly createdBy: string;
      readonly requestId: string;
    },
  ): Promise<ProjectRecord> {
    for (const p of this.projects.values()) {
      if (p.workspaceId === input.workspaceId && p.slug === input.slug) {
        throw new AppError(
          409,
          'PROJECT_SLUG_CONFLICT',
          'Project slug already exists in workspace.',
        );
      }
    }
    const now = new Date().toISOString();
    const project: ProjectRecord = {
      id: randomUUID(),
      workspaceId: input.workspaceId,
      name: input.name,
      slug: input.slug,
      description: input.description,
      status: 'active',
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.projects.set(project.id, project);
    this.pushAudit(
      input.workspaceId,
      input.createdBy,
      'project.created',
      'project',
      project.id,
      'success',
      input.requestId,
    );
    return project;
  }

  public async updateProject(
    _t: string,
    workspaceId: string,
    projectId: string,
    patch: { readonly name?: string; readonly description?: string | null },
    actorId: string,
    requestId: string,
  ): Promise<ProjectRecord> {
    const project = this.projects.get(projectId);
    if (!project || project.workspaceId !== workspaceId) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }
    const next: ProjectRecord = {
      ...project,
      name: patch.name ?? project.name,
      description: patch.description !== undefined ? patch.description : project.description,
      updatedAt: new Date().toISOString(),
    };
    this.projects.set(projectId, next);
    this.pushAudit(
      workspaceId,
      actorId,
      'project.updated',
      'project',
      projectId,
      'success',
      requestId,
    );
    return next;
  }

  public async setProjectStatus(
    _t: string,
    workspaceId: string,
    projectId: string,
    status: ProjectStatus,
    actorId: string,
    requestId: string,
  ): Promise<ProjectRecord> {
    const project = this.projects.get(projectId);
    if (!project || project.workspaceId !== workspaceId) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }
    const now = new Date().toISOString();
    const next: ProjectRecord = {
      ...project,
      status,
      archivedAt: status === 'archived' ? now : null,
      updatedAt: now,
    };
    this.projects.set(projectId, next);
    this.pushAudit(
      workspaceId,
      actorId,
      status === 'archived' ? 'project.archived' : 'project.restored',
      'project',
      projectId,
      'success',
      requestId,
    );
    return next;
  }

  public async deleteProject(
    _t: string,
    workspaceId: string,
    projectId: string,
    actorId: string,
    requestId: string,
  ): Promise<void> {
    const project = this.projects.get(projectId);
    if (!project || project.workspaceId !== workspaceId) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }
    this.projects.delete(projectId);
    this.pushAudit(
      workspaceId,
      actorId,
      'project.deleted',
      'project',
      projectId,
      'success',
      requestId,
    );
  }

  public async listAuditEvents(
    _t: string,
    workspaceId: string,
  ): Promise<WorkspaceAuditEventRecord[]> {
    return this.auditEvents.filter((event) => event.workspaceId === workspaceId);
  }
}
