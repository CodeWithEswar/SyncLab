/**
 * Canonical read-only RBAC permission registry derived directly from
 * `ROLE_PERMISSIONS` and `evaluateAuthorization()`.
 *
 * UI components (PermissionMatrix, MemberPermissionsSheet) and API endpoints
 * consume this single registry so displayed permissions never drift from
 * enforced Fastify authorization logic.
 */
import type {
  MembershipStatus,
  Permission,
  ResourceType,
  WorkspaceRole,
  WorkspaceStatus,
  WorkspaceType,
} from './index.js';
import { WORKSPACE_ROLES, evaluateAuthorization } from './index.js';

export type PermissionCategoryId =
  'workspace' | 'members' | 'invitations' | 'projects' | 'studios' | 'audit';

export type PermissionCellState = 'allowed' | 'conditional' | 'denied';

export type PermissionEnforcementLayer =
  'api_and_rls' | 'api_and_rpc' | 'api_privileged' | 'api_contract_guard';

export interface PermissionRegistryCategory {
  readonly id: PermissionCategoryId;
  readonly label: string;
  readonly description: string;
}

export const PERMISSION_CATEGORIES: readonly PermissionRegistryCategory[] = [
  {
    id: 'workspace',
    label: 'Workspace management',
    description: 'Settings, identity, lifecycle, and ownership controls.',
  },
  {
    id: 'members',
    label: 'Members & ownership',
    description: 'Directory access, role assignment, removal, and leaving.',
  },
  {
    id: 'invitations',
    label: 'Invitations',
    description: 'Team invitation inspection, issuance, reissue, and revocation.',
  },
  {
    id: 'projects',
    label: 'Projects',
    description: 'Project visibility, editing, lifecycle, and deletion.',
  },
  {
    id: 'studios',
    label: 'Studios & sync',
    description: 'Devices, datasets, sync, conflicts, chaos, topology, and network controls.',
  },
  {
    id: 'audit',
    label: 'Audit & observability',
    description: 'Immutable workspace activity logs and telemetry inspection.',
  },
];

export interface PermissionRegistryEntry {
  /** Unique row key (supports splitting role-scoped variants of one Permission ID). */
  readonly id: string;
  /** Canonical `@synclab/permissions` identifier enforced by Fastify. */
  readonly permission: Permission;
  readonly label: string;
  readonly category: PermissionCategoryId;
  readonly resourceType: ResourceType;
  readonly enforcement: PermissionEnforcementLayer;
  /** Optional target role context when evaluating role assignment / invite rows. */
  readonly targetRole?: WorkspaceRole;
  /** Optional current target role when evaluating manage/remove rows. */
  readonly currentTargetRole?: WorkspaceRole;
  /** Optional explanation shown for conditional allowances. */
  readonly conditionNote?: string;
  /** Honest note if live Supabase RLS is broader than Fastify API enforcement. */
  readonly dbParityNote?: string;
}

export const PERMISSION_REGISTRY: readonly PermissionRegistryEntry[] = [
  // Workspace management
  {
    id: 'workspace:read',
    permission: 'workspace:read',
    label: 'View workspace',
    category: 'workspace',
    resourceType: 'workspace',
    enforcement: 'api_and_rls',
  },
  {
    id: 'workspace:update',
    permission: 'workspace:update',
    label: 'Update workspace details & avatar',
    category: 'workspace',
    resourceType: 'workspace',
    enforcement: 'api_and_rls',
    conditionNote: 'Requires an active workspace. Covers name, description, and avatar.',
  },
  {
    id: 'workspace:archive',
    permission: 'workspace:archive',
    label: 'Archive workspace',
    category: 'workspace',
    resourceType: 'workspace',
    enforcement: 'api_and_rls',
    conditionNote: 'Only while active. Archived workspaces become read-only.',
  },
  {
    id: 'workspace:restore',
    permission: 'workspace:restore',
    label: 'Restore workspace',
    category: 'workspace',
    resourceType: 'workspace',
    enforcement: 'api_and_rls',
    conditionNote: 'Only while archived.',
  },
  {
    id: 'workspace:delete',
    permission: 'workspace:delete',
    label: 'Delete workspace',
    category: 'workspace',
    resourceType: 'workspace',
    enforcement: 'api_privileged',
  },
  {
    id: 'workspace:transfer_ownership',
    permission: 'workspace:transfer_ownership',
    label: 'Transfer ownership',
    category: 'workspace',
    resourceType: 'workspace',
    enforcement: 'api_and_rpc',
    conditionNote: 'Team workspaces only. Atomic swap downgrades previous owner to admin.',
  },

  // Members & ownership
  {
    id: 'member:read',
    permission: 'member:read',
    label: 'View members',
    category: 'members',
    resourceType: 'member',
    enforcement: 'api_and_rls',
  },
  {
    id: 'member:invite:admin',
    permission: 'member:invite',
    label: 'Invite admins',
    category: 'members',
    resourceType: 'invitation',
    enforcement: 'api_privileged',
    targetRole: 'admin',
    conditionNote: 'Active team workspaces only. Admins cannot invite other admins.',
  },
  {
    id: 'member:invite:editor_viewer',
    permission: 'member:invite',
    label: 'Invite editors & viewers',
    category: 'members',
    resourceType: 'invitation',
    enforcement: 'api_privileged',
    targetRole: 'editor',
    conditionNote: 'Active team workspaces only.',
  },
  {
    id: 'member:update:admin',
    permission: 'member:update',
    label: 'Manage admin roles',
    category: 'members',
    resourceType: 'member',
    enforcement: 'api_privileged',
    currentTargetRole: 'admin',
    targetRole: 'editor',
    conditionNote: 'Cannot modify self or owner.',
  },
  {
    id: 'member:update:editor_viewer',
    permission: 'member:update',
    label: 'Manage editor & viewer roles',
    category: 'members',
    resourceType: 'member',
    enforcement: 'api_privileged',
    currentTargetRole: 'editor',
    targetRole: 'viewer',
    conditionNote:
      'Admins can reassign editors/viewers only; cannot modify self or promote to admin.',
  },
  {
    id: 'member:remove:admin',
    permission: 'member:remove',
    label: 'Remove admins',
    category: 'members',
    resourceType: 'member',
    enforcement: 'api_privileged',
    currentTargetRole: 'admin',
    conditionNote: 'Cannot remove owner or self via remove action.',
  },
  {
    id: 'member:remove:editor_viewer',
    permission: 'member:remove',
    label: 'Remove editors & viewers',
    category: 'members',
    resourceType: 'member',
    enforcement: 'api_privileged',
    currentTargetRole: 'editor',
    conditionNote: 'Admins can remove editors/viewers only.',
  },
  {
    id: 'member:leave',
    permission: 'member:leave',
    label: 'Leave workspace',
    category: 'members',
    resourceType: 'member',
    enforcement: 'api_privileged',
    conditionNote: 'Team workspaces only. Owner must transfer ownership before leaving.',
  },

  // Invitations
  {
    id: 'invitation:read',
    permission: 'invitation:read',
    label: 'View invitations',
    category: 'invitations',
    resourceType: 'invitation',
    enforcement: 'api_and_rls',
    conditionNote: 'Team workspaces only.',
  },
  {
    id: 'invitation:resend',
    permission: 'invitation:resend',
    label: 'Reissue invitations',
    category: 'invitations',
    resourceType: 'invitation',
    enforcement: 'api_privileged',
    targetRole: 'editor',
    conditionNote: 'Active team workspaces only. Admins cannot reissue admin invitations.',
  },
  {
    id: 'invitation:revoke',
    permission: 'invitation:revoke',
    label: 'Revoke invitations',
    category: 'invitations',
    resourceType: 'invitation',
    enforcement: 'api_privileged',
    conditionNote: 'Active team workspaces only.',
  },

  // Projects
  {
    id: 'project:read',
    permission: 'project:read',
    label: 'View projects',
    category: 'projects',
    resourceType: 'project',
    enforcement: 'api_and_rls',
  },
  {
    id: 'project:create',
    permission: 'project:create',
    label: 'Create projects',
    category: 'projects',
    resourceType: 'project',
    enforcement: 'api_and_rls',
    conditionNote: 'Requires an active workspace.',
  },
  {
    id: 'project:update',
    permission: 'project:update',
    label: 'Update projects',
    category: 'projects',
    resourceType: 'project',
    enforcement: 'api_and_rls',
    conditionNote: 'Requires an active workspace and active project.',
  },
  {
    id: 'project:archive',
    permission: 'project:archive',
    label: 'Archive projects',
    category: 'projects',
    resourceType: 'project',
    enforcement: 'api_and_rls',
    conditionNote: 'Requires an active workspace and active project.',
  },
  {
    id: 'project:restore',
    permission: 'project:restore',
    label: 'Restore projects',
    category: 'projects',
    resourceType: 'project',
    enforcement: 'api_and_rls',
    conditionNote: 'Requires an active workspace.',
  },
  {
    id: 'project:delete',
    permission: 'project:delete',
    label: 'Delete projects',
    category: 'projects',
    resourceType: 'project',
    enforcement: 'api_and_rls',
  },

  // Engineering studios & sync
  {
    id: 'device:create',
    permission: 'device:create',
    label: 'Manage virtual devices',
    category: 'studios',
    resourceType: 'device',
    enforcement: 'api_contract_guard',
    conditionNote:
      'Active workspace only. Live PG mutations return 503 when DATABASE_URL is unset.',
  },
  {
    id: 'datasets:create',
    permission: 'datasets:create',
    label: 'Manage datasets & records',
    category: 'studios',
    resourceType: 'dataset',
    enforcement: 'api_contract_guard',
    conditionNote: 'Active workspace and project only.',
  },
  {
    id: 'sync:push',
    permission: 'sync:push',
    label: 'Push sync operations',
    category: 'studios',
    resourceType: 'sync',
    enforcement: 'api_contract_guard',
    conditionNote: 'Active workspace and project only.',
  },
  {
    id: 'sync:pull',
    permission: 'sync:pull',
    label: 'Pull & inspect sync state',
    category: 'studios',
    resourceType: 'sync',
    enforcement: 'api_contract_guard',
  },
  {
    id: 'conflicts:resolve',
    permission: 'conflicts:resolve',
    label: 'Resolve sync conflicts',
    category: 'studios',
    resourceType: 'sync',
    enforcement: 'api_contract_guard',
    conditionNote: 'Active workspace only.',
  },
  {
    id: 'chaos:run-experiment',
    permission: 'chaos:run-experiment',
    label: 'Run chaos experiments',
    category: 'studios',
    resourceType: 'simulation',
    enforcement: 'api_contract_guard',
    conditionNote: 'Active workspace only.',
  },

  // Audit & observability
  {
    id: 'audit:read',
    permission: 'audit:read',
    label: 'View workspace audit logs',
    category: 'audit',
    resourceType: 'audit',
    enforcement: 'api_and_rls',
  },
  {
    id: 'observability:read',
    permission: 'observability:read',
    label: 'Inspect observability metrics',
    category: 'audit',
    resourceType: 'sync',
    enforcement: 'api_contract_guard',
  },
];

export interface EvaluatedPermissionCell {
  readonly state: PermissionCellState;
  readonly reason: string;
}

const DENIAL_MESSAGES: Readonly<Record<string, string>> = {
  AUTH_REQUIRED: 'Authentication required.',
  MEMBERSHIP_REQUIRED: 'Active workspace membership required.',
  MEMBERSHIP_INACTIVE: 'Membership is no longer active.',
  INSUFFICIENT_ROLE: 'Not permitted for this role.',
  INVALID_RESOURCE_STATE: 'Unavailable in the current workspace or project status.',
  CANNOT_MANAGE_OWNER_ROLE: 'Owner role cannot be modified or removed directly.',
  TARGET_ROLE_RESTRICTED: 'Admins cannot manage or invite other admins.',
  SELF_PROMOTION_DENIED: 'Members cannot change their own role.',
  PERSONAL_WORKSPACE_RESTRICTED: 'Unavailable in personal workspaces.',
  UNKNOWN_ROLE_OR_PERMISSION: 'Denied by default.',
};

/**
 * Evaluates a canonical registry entry for a general role baseline (assuming an
 * active team workspace, distinguishing unconditional vs conditional access).
 */
export function evaluateRoleMatrixCell(
  role: WorkspaceRole,
  entry: PermissionRegistryEntry,
): EvaluatedPermissionCell {
  const decision = evaluateAuthorization({
    actorId: 'policy-preview-actor',
    accessMode: 'authenticated',
    action: entry.permission,
    resourceType: entry.resourceType,
    workspaceId: 'policy-preview-workspace',
    workspaceType: 'team',
    workspaceStatus: entry.permission === 'workspace:restore' ? 'archived' : 'active',
    workspaceRole: role,
    membershipStatus: 'active',
    ...(entry.targetRole ? { targetRole: entry.targetRole } : {}),
    ...(entry.currentTargetRole ? { currentTargetRole: entry.currentTargetRole } : {}),
  });

  if (!decision.allowed) {
    return {
      state: 'denied',
      reason: DENIAL_MESSAGES[decision.reason] ?? 'Not permitted.',
    };
  }

  // Flag roles that have genuine contextual restrictions (e.g., admin managing editor/viewer only).
  const isAdminConditional =
    role === 'admin' &&
    (entry.id === 'member:update:editor_viewer' ||
      entry.id === 'member:remove:editor_viewer' ||
      entry.id === 'invitation:resend');

  if (isAdminConditional || entry.conditionNote) {
    return {
      state: isAdminConditional ? 'conditional' : 'allowed',
      reason: entry.conditionNote ?? 'Allowed with contextual restrictions.',
    };
  }

  return {
    state: 'allowed',
    reason: 'Allowed for this role.',
  };
}

export interface EffectiveMemberPermissionItem {
  readonly id: string;
  readonly permission: Permission;
  readonly label: string;
  readonly category: PermissionCategoryId;
  readonly state: PermissionCellState;
  readonly reason: string;
  readonly enforcement: PermissionEnforcementLayer;
  readonly dbParityNote?: string | undefined;
}

/**
 * Evaluates effective permissions for a concrete workspace member taking active
 * membership status, workspace type (personal vs team), and lifecycle status into account.
 */
export function evaluateEffectiveMemberPermissions(context: {
  readonly memberId: string;
  readonly role: WorkspaceRole;
  readonly membershipStatus: MembershipStatus;
  readonly workspaceId: string;
  readonly workspaceType: WorkspaceType;
  readonly workspaceStatus: WorkspaceStatus;
}): readonly EffectiveMemberPermissionItem[] {
  return PERMISSION_REGISTRY.map((entry) => {
    const decision = evaluateAuthorization({
      actorId: context.memberId,
      accessMode: 'authenticated',
      action: entry.permission,
      resourceType: entry.resourceType,
      workspaceId: context.workspaceId,
      workspaceType: context.workspaceType,
      workspaceStatus: context.workspaceStatus,
      workspaceRole: context.role,
      membershipStatus: context.membershipStatus,
      ...(entry.targetRole ? { targetRole: entry.targetRole } : {}),
      ...(entry.currentTargetRole ? { currentTargetRole: entry.currentTargetRole } : {}),
    });

    if (!decision.allowed) {
      return {
        id: entry.id,
        permission: entry.permission,
        label: entry.label,
        category: entry.category,
        state: 'denied',
        reason: DENIAL_MESSAGES[decision.reason] ?? 'Not permitted.',
        enforcement: entry.enforcement,
        dbParityNote: entry.dbParityNote,
      };
    }

    const isConditional =
      (context.role === 'admin' &&
        (entry.id === 'member:update:editor_viewer' ||
          entry.id === 'member:remove:editor_viewer' ||
          entry.id === 'invitation:resend')) ||
      entry.id === 'workspace:transfer_ownership';

    return {
      id: entry.id,
      permission: entry.permission,
      label: entry.label,
      category: entry.category,
      state: isConditional ? 'conditional' : 'allowed',
      reason: entry.conditionNote ?? 'Allowed for this member.',
      enforcement: entry.enforcement,
      dbParityNote: entry.dbParityNote,
    };
  });
}

export function buildCanonicalPermissionMatrix() {
  return PERMISSION_REGISTRY.map((entry) => ({
    ...entry,
    roles: Object.fromEntries(
      WORKSPACE_ROLES.map((role) => [role, evaluateRoleMatrixCell(role, entry)]),
    ) as Record<WorkspaceRole, EvaluatedPermissionCell>,
  }));
}
