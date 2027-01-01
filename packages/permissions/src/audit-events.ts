/**
 * Centralized typed audit event registry & safe metadata allowlist shared
 * between `@synclab/api` and `@synclab/web`.
 *
 * Every registered action matches an authoritative database/RPC/trigger producer
 * in SyncLab. High-frequency telemetry and global security failures remain
 * separated from `public.workspace_audit_events`.
 */

export const AUDIT_EVENT_CATEGORIES = ['workspace', 'project', 'membership', 'invitation'] as const;

export type AuditEventCategory = (typeof AUDIT_EVENT_CATEGORIES)[number];

export type AuditEventOutcome = 'success' | 'denied' | 'failure';

export type AuditEventScope = 'workspace' | 'project';

export type AuditEventIconKey =
  | 'sparkles'
  | 'settings'
  | 'lock'
  | 'recovery'
  | 'delete'
  | 'shield'
  | 'add'
  | 'edit'
  | 'user'
  | 'signOut'
  | 'check'
  | 'close'
  | 'refresh'
  | 'clock'
  | 'activity';

export interface AuditEventDefinition {
  readonly id: string;
  readonly category: AuditEventCategory;
  readonly scope: AuditEventScope;
  readonly verb: string;
  readonly icon: AuditEventIconKey;
  readonly visibility: 'admin_owner';
  readonly retention: 'workspace_lifecycle';
}

export const AUDIT_EVENT_REGISTRY: readonly AuditEventDefinition[] = [
  {
    id: 'workspace.created',
    category: 'workspace',
    scope: 'workspace',
    verb: 'created this workspace',
    icon: 'sparkles',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'workspace.updated',
    category: 'workspace',
    scope: 'workspace',
    verb: 'updated workspace settings',
    icon: 'settings',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'workspace.avatar_updated',
    category: 'workspace',
    scope: 'workspace',
    verb: 'updated workspace avatar',
    icon: 'edit',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'workspace.archived',
    category: 'workspace',
    scope: 'workspace',
    verb: 'archived this workspace',
    icon: 'lock',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'workspace.restored',
    category: 'workspace',
    scope: 'workspace',
    verb: 'restored this workspace',
    icon: 'recovery',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'ownership.transferred',
    category: 'membership',
    scope: 'workspace',
    verb: 'transferred workspace ownership',
    icon: 'shield',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'device.registered',
    category: 'project',
    scope: 'project',
    verb: 'registered a virtual device',
    icon: 'add',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'device.updated',
    category: 'project',
    scope: 'project',
    verb: 'updated a virtual device',
    icon: 'edit',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'project.device_quota_reached',
    category: 'project',
    scope: 'project',
    verb: 'reached the virtual device quota',
    icon: 'add',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'project.created',
    category: 'project',
    scope: 'project',
    verb: 'created the project',
    icon: 'add',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'project.updated',
    category: 'project',
    scope: 'project',
    verb: 'updated the project',
    icon: 'edit',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'project.archived',
    category: 'project',
    scope: 'project',
    verb: 'archived the project',
    icon: 'lock',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'project.restored',
    category: 'project',
    scope: 'project',
    verb: 'restored the project',
    icon: 'recovery',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'project.deleted',
    category: 'project',
    scope: 'project',
    verb: 'deleted the project',
    icon: 'delete',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'member.joined',
    category: 'membership',
    scope: 'workspace',
    verb: 'joined the workspace',
    icon: 'user',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'member.role_changed',
    category: 'membership',
    scope: 'workspace',
    verb: 'changed a member role',
    icon: 'shield',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'member.removed',
    category: 'membership',
    scope: 'workspace',
    verb: 'removed a member',
    icon: 'signOut',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'member.left',
    category: 'membership',
    scope: 'workspace',
    verb: 'left the workspace',
    icon: 'signOut',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'invitation.created',
    category: 'invitation',
    scope: 'workspace',
    verb: 'created an invitation',
    icon: 'add',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'invitation.accepted',
    category: 'invitation',
    scope: 'workspace',
    verb: 'accepted an invitation',
    icon: 'check',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'invitation.declined',
    category: 'invitation',
    scope: 'workspace',
    verb: 'declined an invitation',
    icon: 'close',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'invitation.revoked',
    category: 'invitation',
    scope: 'workspace',
    verb: 'revoked an invitation',
    icon: 'close',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'invitation.reissued',
    category: 'invitation',
    scope: 'workspace',
    verb: 'reissued an invitation',
    icon: 'refresh',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
  {
    id: 'invitation.expired',
    category: 'invitation',
    scope: 'workspace',
    verb: 'expired an invitation',
    icon: 'clock',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  },
];

const REGISTRY_BY_ID: ReadonlyMap<string, AuditEventDefinition> = new Map(
  AUDIT_EVENT_REGISTRY.map((entry) => [entry.id, entry]),
);

const ACTIONS_BY_CATEGORY: Readonly<Record<AuditEventCategory, readonly string[]>> = {
  workspace: AUDIT_EVENT_REGISTRY.filter((e) => e.category === 'workspace').map((e) => e.id),
  project: AUDIT_EVENT_REGISTRY.filter((e) => e.category === 'project').map((e) => e.id),
  membership: AUDIT_EVENT_REGISTRY.filter((e) => e.category === 'membership').map((e) => e.id),
  invitation: AUDIT_EVENT_REGISTRY.filter((e) => e.category === 'invitation').map((e) => e.id),
};

export function getAuditActionsForCategory(category: AuditEventCategory): readonly string[] {
  return ACTIONS_BY_CATEGORY[category];
}

export function getAuditEventDefinition(action: string): AuditEventDefinition {
  const known = REGISTRY_BY_ID.get(action);
  if (known) return known;
  const cleaned = action.replace(/[._]/g, ' ').trim();
  const category: AuditEventCategory = action.startsWith('project.')
    ? 'project'
    : action.startsWith('member.') || action.startsWith('ownership.')
      ? 'membership'
      : action.startsWith('invitation.')
        ? 'invitation'
        : 'workspace';
  return {
    id: action,
    category,
    scope: category === 'project' ? 'project' : 'workspace',
    verb: cleaned.length > 0 ? `performed ${cleaned}` : 'recorded an event',
    icon: 'activity',
    visibility: 'admin_owner',
    retention: 'workspace_lifecycle',
  };
}

/** Strict metadata allowlist excluding emails, tokens, secrets, headers, and payloads. */
const SAFE_METADATA_KEYS = new Set<string>([
  'name',
  'slug',
  'role',
  'fromRole',
  'toRole',
  'previous_owner_new_role',
  'status',
  'geometry',
  'palette',
  'variation',
  'projectId',
  'deviceId',
  'replicaId',
  'deviceProfile',
  'count',
  'limit',
]);

export type SafeAuditMetadata = Readonly<Record<string, string | number | boolean>>;

export function sanitizeAuditMetadata(raw: unknown): SafeAuditMetadata {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {};
  }
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!SAFE_METADATA_KEYS.has(key)) continue;
    if (typeof value === 'string') {
      clean[key] = value.slice(0, 120);
    } else if (typeof value === 'number' && Number.isFinite(value)) {
      clean[key] = value;
    } else if (typeof value === 'boolean') {
      clean[key] = value;
    }
  }
  return clean;
}
