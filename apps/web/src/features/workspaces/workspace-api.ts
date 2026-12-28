import type {
  AssignableRole,
  InvitationStatus,
  MembershipStatus,
  ProjectStatus,
  WorkspaceRole,
  WorkspaceStatus,
  WorkspaceType,
} from '@synclab/permissions';

export interface WorkspaceSummaryDto {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly type: WorkspaceType;
  readonly status: WorkspaceStatus;
  readonly role: WorkspaceRole;
  readonly memberCount: number;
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

export interface MemberDto {
  readonly workspaceId: string;
  readonly userId: string;
  readonly role: WorkspaceRole;
  readonly status: MembershipStatus;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly joinedAt: string;
}

export interface InvitationDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly emailNormalized: string;
  readonly role: AssignableRole;
  readonly status: InvitationStatus;
  readonly expiresAt: string;
  readonly createdAt: string;
}

export interface AuditEventDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly actorId: string | null;
  readonly action: string;
  readonly resourceType: string;
  readonly resourceId: string | null;
  readonly outcome: 'success' | 'denied' | 'failure';
  readonly requestId: string;
  readonly createdAt: string;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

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
    const errObj =
      typeof data === 'object' && data !== null && 'error' in data
        ? (data as { error?: { code?: string; message?: string } }).error
        : undefined;
    throw new ApiClientError(
      response.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? 'Request could not be completed.',
    );
  }
  return data as T;
}
