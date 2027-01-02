/**
 * Centralized typed notification event registry, categories, state helpers,
 * preference defaults, safe metadata allowlist, and allowlisted internal route
 * builder shared between `@synclab/api` and `@synclab/web` (`NOTIF-001`–`NOTIF-012`).
 *
 * Only real, implemented authoritative event producers are registered here.
 * Audit logs (`workspace_audit_events`) remain immutable and separate from
 * per-recipient notification state (`read_at`, `saved_at`, `done_at`).
 */

export const NOTIFICATION_CATEGORIES = [
  'workspace',
  'project',
  'membership',
  'invitation',
  'permissions',
  'operations',
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_SEVERITIES = [
  'info',
  'success',
  'attention',
  'warning',
  'critical',
] as const;

export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

export const NOTIFICATION_VIEWS = ['inbox', 'unread', 'saved', 'done'] as const;
export type NotificationView = (typeof NOTIFICATION_VIEWS)[number];

export const NOTIFICATION_SORTS = ['newest', 'oldest'] as const;
export type NotificationSort = (typeof NOTIFICATION_SORTS)[number];

export const NOTIFICATION_GROUP_BY = ['date', 'workspace', 'project', 'category', 'none'] as const;
export type NotificationGroupBy = (typeof NOTIFICATION_GROUP_BY)[number];

export const NOTIFICATION_BULK_ACTIONS = [
  'read',
  'unread',
  'save',
  'unsave',
  'done',
  'restore',
] as const;
export type NotificationBulkAction = (typeof NOTIFICATION_BULK_ACTIONS)[number];

export interface NotificationCategoryMeta {
  readonly id: NotificationCategory;
  readonly label: string;
  readonly description: string;
  readonly mandatory: boolean;
}

export const NOTIFICATION_CATEGORY_META: readonly NotificationCategoryMeta[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    description: 'Settings updates, archival, and restoration in your workspaces.',
    mandatory: false,
  },
  {
    id: 'project',
    label: 'Projects',
    description: 'Project creation, updates, archival, restoration, and deletion.',
    mandatory: false,
  },
  {
    id: 'membership',
    label: 'Membership',
    description: 'Members joining, leaving, or being removed from shared workspaces.',
    mandatory: false,
  },
  {
    id: 'invitation',
    label: 'Invitations',
    description: 'Invitation acceptances, declines, and revocations for teams you manage.',
    mandatory: false,
  },
  {
    id: 'permissions',
    label: 'Permissions & security',
    description: 'Role changes, ownership transfers, and access revocation alerts.',
    mandatory: true,
  },
  {
    id: 'operations',
    label: 'Operations & alerts',
    description: 'Local storage failures, sync errors, conflicts, protocol mismatches, and alerts.',
    mandatory: false,
  },
];

export interface NotificationPreferencesMap {
  readonly workspace: boolean;
  readonly project: boolean;
  readonly membership: boolean;
  readonly invitation: boolean;
  readonly permissions: boolean;
  readonly operations: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferencesMap = {
  workspace: true,
  project: true,
  membership: true,
  invitation: true,
  permissions: true,
  operations: true,
};

export type NotificationRecipientPolicy =
  | 'none'
  | 'workspace_members_except_actor'
  | 'workspace_admins_except_actor'
  | 'affected_user_and_admins_except_actor'
  | 'affected_user_only';

export interface NotificationEventDefinition {
  readonly eventType: string;
  readonly category: NotificationCategory;
  readonly severity: NotificationSeverity;
  readonly recipientPolicy: NotificationRecipientPolicy;
  readonly mandatorySecurity: boolean;
  readonly suppressSelf: boolean;
  readonly suppressionReason?: string;
}

/**
 * Authoritative registry mapping every `workspace_audit_events.action` to its
 * notification delivery policy. Routine/noisy events are explicitly suppressed.
 */
export const NOTIFICATION_EVENT_REGISTRY: readonly NotificationEventDefinition[] = [
  {
    eventType: 'workspace.created',
    category: 'workspace',
    severity: 'info',
    recipientPolicy: 'none',
    mandatorySecurity: false,
    suppressSelf: true,
    suppressionReason: 'Creator already sees immediate creation confirmation and workspace view.',
  },
  {
    eventType: 'workspace.updated',
    category: 'workspace',
    severity: 'info',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'workspace.avatar_updated',
    category: 'workspace',
    severity: 'info',
    recipientPolicy: 'none',
    mandatorySecurity: false,
    suppressSelf: true,
    suppressionReason: 'Routine cosmetic avatar customization does not warrant inbox noise.',
  },
  {
    eventType: 'workspace.archived',
    category: 'workspace',
    severity: 'warning',
    recipientPolicy: 'workspace_members_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'workspace.restored',
    category: 'workspace',
    severity: 'success',
    recipientPolicy: 'workspace_members_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'ownership.transferred',
    category: 'permissions',
    severity: 'critical',
    recipientPolicy: 'affected_user_and_admins_except_actor',
    mandatorySecurity: true,
    suppressSelf: false,
  },
  {
    eventType: 'project.device_quota_reached',
    category: 'project',
    severity: 'warning',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'project.created',
    category: 'project',
    severity: 'info',
    recipientPolicy: 'workspace_members_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'project.updated',
    category: 'project',
    severity: 'info',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'project.archived',
    category: 'project',
    severity: 'warning',
    recipientPolicy: 'workspace_members_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'project.restored',
    category: 'project',
    severity: 'success',
    recipientPolicy: 'workspace_members_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'project.deleted',
    category: 'project',
    severity: 'warning',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'member.joined',
    category: 'membership',
    severity: 'success',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'member.left',
    category: 'membership',
    severity: 'info',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'member.removed',
    category: 'permissions',
    severity: 'warning',
    recipientPolicy: 'affected_user_and_admins_except_actor',
    mandatorySecurity: true,
    suppressSelf: true,
  },
  {
    eventType: 'member.role_changed',
    category: 'permissions',
    severity: 'attention',
    recipientPolicy: 'affected_user_and_admins_except_actor',
    mandatorySecurity: true,
    suppressSelf: true,
  },
  {
    eventType: 'invitation.created',
    category: 'invitation',
    severity: 'info',
    recipientPolicy: 'none',
    mandatorySecurity: false,
    suppressSelf: true,
    suppressionReason:
      'Invitations are shared manually via single-use URL/QR; no email delivery or account-existence probing is performed.',
  },
  {
    eventType: 'invitation.reissued',
    category: 'invitation',
    severity: 'info',
    recipientPolicy: 'none',
    mandatorySecurity: false,
    suppressSelf: true,
    suppressionReason: 'Initiator immediately sees the regenerated share dialog.',
  },
  {
    eventType: 'invitation.accepted',
    category: 'invitation',
    severity: 'success',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'invitation.declined',
    category: 'invitation',
    severity: 'info',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'invitation.revoked',
    category: 'invitation',
    severity: 'warning',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'invitation.expired',
    category: 'invitation',
    severity: 'info',
    recipientPolicy: 'none',
    mandatorySecurity: false,
    suppressSelf: true,
    suppressionReason: 'Passive expiration is derived live in the Invitations table.',
  },
  {
    eventType: 'protocol.version_incompatible',
    category: 'operations',
    severity: 'warning',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: false,
  },
  {
    eventType: 'protocol.fingerprint_mismatch',
    category: 'operations',
    severity: 'critical',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: false,
  },
  {
    eventType: 'storage.initialization_failed',
    category: 'operations',
    severity: 'warning',
    recipientPolicy: 'affected_user_only',
    mandatorySecurity: false,
    suppressSelf: false,
  },
  {
    eventType: 'storage.pool_exhausted',
    category: 'operations',
    severity: 'critical',
    recipientPolicy: 'affected_user_only',
    mandatorySecurity: false,
    suppressSelf: false,
  },
  {
    eventType: 'storage.recovery_completed',
    category: 'operations',
    severity: 'success',
    recipientPolicy: 'affected_user_only',
    mandatorySecurity: false,
    suppressSelf: false,
  },
  {
    eventType: 'sync.push_failed',
    category: 'operations',
    severity: 'warning',
    recipientPolicy: 'affected_user_only',
    mandatorySecurity: false,
    suppressSelf: false,
  },
  {
    eventType: 'sync.outcome_unknown',
    category: 'operations',
    severity: 'warning',
    recipientPolicy: 'affected_user_only',
    mandatorySecurity: false,
    suppressSelf: false,
  },
  {
    eventType: 'sync.recovered',
    category: 'operations',
    severity: 'success',
    recipientPolicy: 'affected_user_only',
    mandatorySecurity: false,
    suppressSelf: false,
  },
  {
    eventType: 'conflict.resolution_required',
    category: 'operations',
    severity: 'attention',
    recipientPolicy: 'workspace_members_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'conflict.resolved',
    category: 'operations',
    severity: 'info',
    recipientPolicy: 'workspace_members_except_actor',
    mandatorySecurity: false,
    suppressSelf: true,
  },
  {
    eventType: 'observability.alert_opened',
    category: 'operations',
    severity: 'critical',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: false,
  },
  {
    eventType: 'observability.alert_resolved',
    category: 'operations',
    severity: 'success',
    recipientPolicy: 'workspace_admins_except_actor',
    mandatorySecurity: false,
    suppressSelf: false,
  },
];

const EVENT_BY_TYPE: ReadonlyMap<string, NotificationEventDefinition> = new Map(
  NOTIFICATION_EVENT_REGISTRY.map((entry) => [entry.eventType, entry]),
);

export function getNotificationEventDefinition(
  eventType: string,
): NotificationEventDefinition | undefined {
  return EVENT_BY_TYPE.get(eventType);
}

export function isMandatorySecurityNotification(eventType: string): boolean {
  return EVENT_BY_TYPE.get(eventType)?.mandatorySecurity ?? false;
}

const SAFE_NOTIF_METADATA_KEYS = new Set<string>([
  'workspaceName',
  'workspaceSlug',
  'projectName',
  'projectSlug',
  'role',
  'fromRole',
  'toRole',
  'status',
  'name',
  'slug',
  'component',
  'errorCode',
  'deviceName',
]);

export type SafeNotificationMetadata = Readonly<Record<string, string | number | boolean>>;

/** Strict metadata sanitizer stripping emails, tokens, secrets, headers, and arbitrary URLs. */
export function sanitizeNotificationMetadata(raw: unknown): SafeNotificationMetadata {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const clean: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!SAFE_NOTIF_METADATA_KEYS.has(key)) continue;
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

export function sanitizeNotificationPreferences(raw: unknown): NotificationPreferencesMap {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return DEFAULT_NOTIFICATION_PREFERENCES;
  }
  const obj = raw as Record<string, unknown>;
  return {
    workspace: typeof obj['workspace'] === 'boolean' ? obj['workspace'] : true,
    project: typeof obj['project'] === 'boolean' ? obj['project'] : true,
    membership: typeof obj['membership'] === 'boolean' ? obj['membership'] : true,
    invitation: typeof obj['invitation'] === 'boolean' ? obj['invitation'] : true,
    // Security & permission notifications are mandatory and cannot be muted.
    permissions: true,
    operations: typeof obj['operations'] === 'boolean' ? obj['operations'] : true,
  };
}

const SAFE_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

function safeSlug(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  return SAFE_SLUG_PATTERN.test(trimmed) ? trimmed : null;
}

export interface NotificationDestinationInput {
  readonly eventType: string;
  readonly workspaceSlug?: string | null | undefined;
  readonly projectSlug?: string | null | undefined;
  readonly resourceAvailable?: boolean | undefined;
}

/**
 * Allowlisted internal route builder for notification navigation (`NOTIF-006`).
 * Never trusts raw URLs from metadata and prevents open redirects.
 */
export function resolveNotificationRoute(input: NotificationDestinationInput): string | null {
  if (input.resourceAvailable === false) return null;
  if (input.eventType === 'member.removed') return '/workspaces';

  const ws = safeSlug(input.workspaceSlug);
  const proj = safeSlug(input.projectSlug);

  // Operational studio destinations (`NOTIF-006` allowlisted internal routes only)
  if (input.eventType.startsWith('storage.')) {
    return ws && proj ? `/w/${encodeURIComponent(ws)}/p/${encodeURIComponent(proj)}/storage` : '/storage';
  }
  if (input.eventType.startsWith('protocol.')) {
    return ws && proj
      ? `/protocol?ws=${encodeURIComponent(ws)}&project=${encodeURIComponent(proj)}`
      : '/protocol';
  }
  if (input.eventType.startsWith('sync.')) {
    return ws && proj
      ? `/sync?ws=${encodeURIComponent(ws)}&project=${encodeURIComponent(proj)}`
      : '/sync';
  }
  if (input.eventType.startsWith('conflict.')) {
    return ws && proj
      ? `/conflicts?ws=${encodeURIComponent(ws)}&project=${encodeURIComponent(proj)}`
      : '/conflicts';
  }
  if (input.eventType.startsWith('observability.')) {
    return ws && proj
      ? `/observability?ws=${encodeURIComponent(ws)}&project=${encodeURIComponent(proj)}`
      : '/observability';
  }

  if (!ws) return null;
  const base = `/w/${encodeURIComponent(ws)}`;

  if (input.eventType === 'project.deleted') {
    return `${base}/projects`;
  }
  if (input.eventType === 'project.device_quota_reached' && proj)
    return `${base}/p/${encodeURIComponent(proj)}/devices`;
  if (input.eventType.startsWith('project.') && proj) {
    return `${base}/p/${encodeURIComponent(proj)}`;
  }
  if (input.eventType.startsWith('invitation.')) {
    return `${base}/invitations`;
  }
  if (input.eventType.startsWith('member.') || input.eventType === 'ownership.transferred') {
    return `${base}/members`;
  }
  if (input.eventType === 'workspace.updated' || input.eventType.startsWith('workspace.')) {
    return base;
  }
  return base;
}
