import type {
  AssignableRole,
  EffectiveMemberPermissionItem,
  InvitationStatus,
  MembershipStatus,
  ProjectStatus,
  WorkspaceAvatarConfig,
  WorkspaceRole,
  WorkspaceStatus,
  WorkspaceType,
} from '@synclab/permissions';

export interface MemberPreviewDto {
  readonly userId: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
}

export interface WorkspaceSummaryDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly type: WorkspaceType;
  readonly status: WorkspaceStatus;
  readonly avatarConfig?: WorkspaceAvatarConfig | null;
  readonly role: WorkspaceRole;
  readonly memberCount: number;
  readonly memberPreviews?: readonly MemberPreviewDto[];
  readonly projectCount: number;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly status: ProjectStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProjectSyncSummaryDto {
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

export interface ProjectResourcesSummaryDto {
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

export interface ProjectSummaryDto {
  readonly projectId: string;
  readonly workspaceId: string;
  readonly generatedAt: string;
  readonly resources: ProjectResourcesSummaryDto;
  readonly sync: ProjectSyncSummaryDto;
  readonly auditPermission: boolean;
  readonly recentActivityStatus: 'ok' | 'restricted' | 'unavailable';
  readonly recentActivity: readonly AuditEventDto[];
}

export interface MemberDto {
  readonly workspaceId: string;
  readonly userId: string;
  readonly role: WorkspaceRole;
  readonly status: MembershipStatus;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly joinedAt: string;
}

export interface MemberPermissionsDto {
  readonly member: {
    readonly userId: string;
    readonly displayName: string;
    readonly avatarUrl: string | null;
    readonly role: WorkspaceRole;
    readonly status: MembershipStatus;
  };
  readonly workspaceType: WorkspaceType;
  readonly workspaceStatus: WorkspaceStatus;
  readonly permissions: readonly EffectiveMemberPermissionItem[];
}

export interface InvitationDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly emailNormalized: string;
  readonly role: AssignableRole;
  readonly invitedBy?: string;
  readonly status: InvitationStatus;
  readonly expiresAt: string;
  readonly createdAt: string;
}

export interface InvitationSummaryDto {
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

export interface AuditEventDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly actorId: string | null;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string | null;
  readonly outcome: 'success' | 'denied' | 'failure';
  readonly metadata?: Readonly<Record<string, string | number | boolean>>;
  readonly requestId: string;
  readonly createdAt: string;
}

export interface AuditEventsPageDto {
  readonly events: readonly AuditEventDto[];
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

export function retryDeadline(value: string | null, now = Date.now()): number | undefined {
  if (!value?.trim()) return undefined;
  const date = /^\d+$/.test(value.trim()) ? now + Number(value) * 1000 : Date.parse(value);
  return Number.isSafeInteger(date) && date > now ? date : undefined;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  readonly retryAt: number | undefined;
  constructor(status: number, code: string, message: string, retryAt?: number) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.retryAt = retryAt;
    this.code = code;
  }
}

const SAFE_ERROR_MESSAGES: Readonly<Record<string, string>> = {
  AUTH_REQUIRED: 'Sign in to continue.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  VALIDATION_ERROR: 'Please check your input and try again.',
  DATABASE_UNAVAILABLE: 'Database service is unavailable on the API server.',
  WORKSPACE_ARCHIVED: 'Archived workspaces are read-only.',
  WORKSPACE_SLUG_CONFLICT: 'That workspace slug is already in use.',
  INVITATION_INVALID:
    'Invitation is invalid or a pending invitation already exists for this email.',
  INVITATION_REVOKED: 'This invitation has been revoked.',
  INVITATION_EXPIRED: 'This invitation has expired.',
  INVITATION_IDENTITY_MISMATCH: 'Signed-in account email does not match this invitation.',
  MEMBERSHIP_ALREADY_EXISTS: 'You are already a member of this workspace.',
};

export async function apiRequest<T>(
  baseUrl: string,
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      Accept: 'application/json',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      Authorization: `Bearer ${token}`,
      ...(init.headers ?? {}),
    },
  });

  if (response.status === 204) return undefined as T;

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const details =
      typeof data === 'object' && data !== null && 'error' in data ? data.error : null;
    const code =
      typeof details === 'object' &&
      details !== null &&
      'code' in details &&
      typeof details.code === 'string' &&
      /^[A-Z0-9_]{1,64}$/.test(details.code)
        ? details.code
        : 'REQUEST_FAILED';
    throw new ApiClientError(
      response.status,
      code,
      SAFE_ERROR_MESSAGES[code] ?? 'Request could not be completed.',
      retryDeadline(response.headers.get('Retry-After')),
    );
  }
  return data as T;
}
