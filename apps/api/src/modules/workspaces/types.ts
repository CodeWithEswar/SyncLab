import type {
  AssignableRole,
  InvitationStatus,
  MembershipStatus,
  ProjectStatus,
  WorkspaceAvatarConfig,
  WorkspaceRole,
  WorkspaceStatus,
  WorkspaceType,
} from '@synclab/permissions';

export interface InvitationSummaryRecord {
  readonly status: InvitationStatus;
  readonly role: AssignableRole;
  readonly expiresAt: string;
  readonly emailMasked: string;
  readonly workspace: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
    readonly type: WorkspaceType;
    readonly status: WorkspaceStatus;
    readonly avatarConfig: WorkspaceAvatarConfig | null;
  };
  readonly inviter: {
    readonly displayName: string;
    readonly avatarUrl: string | null;
  };
}

export interface WorkspaceRecord {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly type: WorkspaceType;
  readonly status: WorkspaceStatus;
  readonly avatarConfig: WorkspaceAvatarConfig | null;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
}

export interface MemberPreviewRecord {
  readonly userId: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
}

export interface WorkspaceSummary extends WorkspaceRecord {
  readonly role: WorkspaceRole;
  readonly projectCount: number;
  readonly memberCount: number;
  readonly memberPreviews?: readonly MemberPreviewRecord[];
}

export interface MemberRecord {
  readonly workspaceId: string;
  readonly userId: string;
  readonly role: WorkspaceRole;
  readonly status: MembershipStatus;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly joinedAt: string;
  readonly updatedAt: string;
}

export interface InvitationRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly emailNormalized: string;
  readonly role: AssignableRole;
  readonly invitedBy: string;
  readonly status: InvitationStatus;
  readonly expiresAt: string;
  readonly acceptedBy: string | null;
  readonly acceptedAt: string | null;
  readonly createdAt: string;
}

export interface ProjectRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly status: ProjectStatus;
  readonly createdBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
}

export interface WorkspaceAuditEventRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly actorId: string | null;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string | null;
  readonly outcome: 'success' | 'denied' | 'failure';
  readonly metadata: Record<string, unknown>;
  readonly requestId: string;
  readonly createdAt: string;
}

export interface WorkspaceSlugAvailability {
  readonly slug: string;
  readonly available: boolean;
  readonly scope: 'global' | 'visible';
}

export interface ProjectSyncSummary {
  readonly totalOperations: number | null;
  readonly pendingOperations: number | null;
  readonly appliedOperations: number | null;
  readonly conflictedOperations: number | null;
  readonly rejectedOperations: number | null;
  readonly checkpoints: number | null;
  readonly lastSuccessfulSyncAt: string | null;
  readonly openConflicts: number | null;
  readonly totalConflicts: number | null;
}

export interface ProjectResourcesSummary {
  readonly collections: number | null;
  readonly records: number | null;
  readonly devices: number | null;
  readonly activeDevices: number | null;
  readonly scenarios: number | null;
  readonly simulationRuns: number | null;
  readonly failedSimulationRuns: number | null;
  readonly consistencyRuns: number | null;
  readonly crdtStates: number | null;
  readonly topologyLayouts: number | null;
  readonly networkPolicies: number | null;
  readonly benchmarks: number | null;
}

export interface ProjectSummaryRecord {
  readonly projectId: string;
  readonly workspaceId: string;
  readonly generatedAt: string;
  readonly resources: ProjectResourcesSummary;
  readonly sync: ProjectSyncSummary;
  readonly auditPermission: boolean;
  readonly recentActivityStatus: 'ok' | 'restricted' | 'unavailable';
  readonly recentActivity: WorkspaceAuditEventRecord[];
}

export interface AuditEventQueryOptions {
  readonly limit?: number | undefined;
  readonly cursor?: string | undefined;
  readonly outcome?: 'success' | 'denied' | 'failure' | undefined;
  readonly category?: 'workspace' | 'project' | 'membership' | 'invitation' | undefined;
  readonly resourceType?: string | undefined;
  readonly projectId?: string | undefined;
}

export interface AuditEventPage {
  readonly events: WorkspaceAuditEventRecord[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export interface GovernanceRepository {
  listWorkspacesForUser: (accessToken: string, userId: string) => Promise<WorkspaceSummary[]>;
  checkWorkspaceSlugAvailability: (
    accessToken: string,
    slug: string,
    excludeWorkspaceId?: string,
  ) => Promise<WorkspaceSlugAvailability>;
  getWorkspaceByIdOrSlug: (
    accessToken: string,
    idOrSlug: string,
  ) => Promise<WorkspaceRecord | null>;
  getMembership: (
    accessToken: string,
    workspaceId: string,
    userId: string,
  ) => Promise<MemberRecord | null>;
  createWorkspace: (
    accessToken: string,
    input: {
      readonly actorId: string;
      readonly name: string;
      readonly slug: string;
      readonly description: string | null;
      readonly type: WorkspaceType;
      readonly avatarConfig?: WorkspaceAvatarConfig | null | undefined;
      readonly requestId: string;
    },
  ) => Promise<WorkspaceSummary>;
  updateWorkspace: (
    accessToken: string,
    workspaceId: string,
    patch: {
      readonly name?: string;
      readonly description?: string | null;
      readonly avatarConfig?: WorkspaceAvatarConfig | null;
    },
    actorId: string,
    requestId: string,
  ) => Promise<WorkspaceRecord>;
  setWorkspaceStatus: (
    accessToken: string,
    workspaceId: string,
    status: WorkspaceStatus,
    actorId: string,
    requestId: string,
  ) => Promise<WorkspaceRecord>;
  deleteWorkspace: (
    accessToken: string,
    workspaceId: string,
    actorId: string,
    requestId: string,
  ) => Promise<void>;

  listMembers: (accessToken: string, workspaceId: string) => Promise<MemberRecord[]>;
  updateMemberRole: (
    accessToken: string,
    workspaceId: string,
    targetUserId: string,
    nextRole: AssignableRole,
    actorId: string,
    requestId: string,
  ) => Promise<MemberRecord>;
  removeMember: (
    accessToken: string,
    workspaceId: string,
    targetUserId: string,
    actorId: string,
    action: 'member.removed' | 'member.left',
    requestId: string,
  ) => Promise<void>;
  transferOwnership: (
    accessToken: string,
    workspaceId: string,
    actorId: string,
    targetUserId: string,
    requestId: string,
  ) => Promise<void>;

  listInvitations: (accessToken: string, workspaceId: string) => Promise<InvitationRecord[]>;
  getInvitationById: (
    accessToken: string,
    workspaceId: string,
    invitationId: string,
  ) => Promise<InvitationRecord | null>;
  createInvitation: (
    accessToken: string,
    input: {
      readonly workspaceId: string;
      readonly emailNormalized: string;
      readonly role: AssignableRole;
      readonly tokenHash: string;
      readonly invitedBy: string;
      readonly expiresAt: string;
      readonly requestId: string;
    },
  ) => Promise<InvitationRecord>;
  revokeInvitation: (
    accessToken: string,
    workspaceId: string,
    invitationId: string,
    actorId: string,
    requestId: string,
  ) => Promise<InvitationRecord>;
  reissueInvitation: (
    accessToken: string,
    workspaceId: string,
    invitationId: string,
    newTokenHash: string,
    newExpiresAt: string,
    actorId: string,
    requestId: string,
  ) => Promise<InvitationRecord>;
  acceptInvitation: (
    accessToken: string,
    input: {
      readonly tokenHash: string;
      readonly verifiedEmail: string;
      readonly actorId: string;
      readonly requestId: string;
    },
  ) => Promise<{ readonly workspaceId: string; readonly workspaceSlug?: string | undefined }>;
  getInvitationSummary?: (tokenHash: string) => Promise<InvitationSummaryRecord | null>;
  declineInvitation?: (
    accessToken: string,
    input: {
      readonly tokenHash: string;
      readonly verifiedEmail: string;
      readonly actorId: string;
      readonly requestId: string;
    },
  ) => Promise<{ readonly ok: true; readonly workspaceName: string }>;

  listProjects: (accessToken: string, workspaceId: string) => Promise<ProjectRecord[]>;
  checkProjectSlugAvailability: (
    accessToken: string,
    workspaceId: string,
    slug: string,
    excludeProjectId?: string,
  ) => Promise<{ readonly slug: string; readonly available: boolean }>;
  getProjectByIdOrSlug: (
    accessToken: string,
    workspaceId: string,
    idOrSlug: string,
  ) => Promise<ProjectRecord | null>;
  createProject: (
    accessToken: string,
    input: {
      readonly workspaceId: string;
      readonly name: string;
      readonly slug: string;
      readonly description: string | null;
      readonly createdBy: string;
      readonly requestId: string;
    },
  ) => Promise<ProjectRecord>;
  updateProject: (
    accessToken: string,
    workspaceId: string,
    projectId: string,
    patch: { readonly name?: string; readonly description?: string | null },
    actorId: string,
    requestId: string,
  ) => Promise<ProjectRecord>;
  setProjectStatus: (
    accessToken: string,
    workspaceId: string,
    projectId: string,
    status: ProjectStatus,
    actorId: string,
    requestId: string,
  ) => Promise<ProjectRecord>;
  deleteProject: (
    accessToken: string,
    workspaceId: string,
    projectId: string,
    actorId: string,
    requestId: string,
  ) => Promise<void>;
  getProjectSummary?: (
    accessToken: string,
    workspaceId: string,
    projectId: string,
    options: { readonly includeAudit: boolean },
  ) => Promise<ProjectSummaryRecord>;

  listAuditEvents: (
    accessToken: string,
    workspaceId: string,
    options?: AuditEventQueryOptions,
  ) => Promise<WorkspaceAuditEventRecord[]>;
  listAuditEventsPage?: (
    accessToken: string,
    workspaceId: string,
    options?: AuditEventQueryOptions,
  ) => Promise<AuditEventPage>;
}
