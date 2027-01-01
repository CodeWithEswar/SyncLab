/**
 * Framework-independent authorization, RBAC, multi-tenancy, slug, and
 * redirect-safety contracts shared between `@synclab/api` and `@synclab/web`.
 *
 * Guest is an isolated local access mode, NOT a workspace membership role.
 */
export type WorkspaceRole = 'owner' | 'admin' | 'editor' | 'viewer';
export type AssignableRole = Exclude<WorkspaceRole, 'owner'>;
export type WorkspaceType = 'personal' | 'team';
export type WorkspaceStatus = 'active' | 'archived' | 'pending_deletion';
export type MembershipStatus = 'active' | 'removed';
export type InvitationStatus = 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired';
export type ProjectStatus = 'active' | 'archived';

export type AccessMode = 'authenticated' | 'guest';

export type ResourceType =
  | 'profile'
  | 'workspace'
  | 'member'
  | 'invitation'
  | 'project'
  | 'device'
  | 'dataset'
  | 'simulation'
  | 'benchmark'
  | 'sync'
  | 'audit';

export type Permission =
  | 'profile:read'
  | 'profile:update'
  | 'workspace:read'
  | 'workspace:update'
  | 'workspace:archive'
  | 'workspace:restore'
  | 'workspace:delete'
  | 'workspace:transfer_ownership'
  | 'member:read'
  | 'member:invite'
  | 'member:update'
  | 'member:remove'
  | 'member:leave'
  | 'invitation:read'
  | 'invitation:revoke'
  | 'invitation:resend'
  | 'project:read'
  | 'project:create'
  | 'project:update'
  | 'project:archive'
  | 'project:restore'
  | 'project:delete'
  | 'device:read'
  | 'device:create'
  | 'device:update'
  | 'device:delete'
  | 'device:start'
  | 'device:pause'
  | 'device:stop'
  | 'device:restart'
  | 'device:isolate'
  | 'device:clone'
  | 'device:inspect-state'
  | 'device:inspect-payload'
  | 'device:run-diagnostics'
  | 'device:retire'
  | 'device:delete-local-storage'
  | 'device:manage-templates'
  | 'device:export-diagnostics'
  | 'dataset:read'
  | 'dataset:write'
  | 'simulation:read'
  | 'simulation:run'
  | 'simulation:cancel'
  | 'benchmark:read'
  | 'benchmark:run'
  | 'benchmark:create'
  | 'benchmark:update'
  | 'benchmark:execute'
  | 'benchmark:cancel'
  | 'benchmark:inspect'
  | 'benchmark:compare'
  | 'benchmark:manage-baseline'
  | 'benchmark:manage-limits'
  | 'benchmark:export'
  | 'sync:push'
  | 'sync:pull'
  | 'sync:bootstrap'
  | 'sync:resynchronize'
  | 'sync:inspect'
  | 'sync:inspect-payload'
  | 'sync:inspect-receipt'
  | 'sync:inspect-change-log'
  | 'sync:inspect-checkpoint'
  | 'sync:inspect-conflicts'
  | 'sync:inspect-idempotency'
  | 'sync:inspect-integrity'
  | 'sync:manage-retention'
  | 'sync:reconcile'
  | 'recovery:read'
  | 'recovery:inspect-operation'
  | 'recovery:inspect-payload'
  | 'recovery:retry'
  | 'recovery:pause'
  | 'recovery:resume'
  | 'recovery:manage-policy'
  | 'recovery:inspect-circuit'
  | 'recovery:inspect-dead-letter'
  | 'recovery:resolve-dead-letter'
  | 'recovery:export-diagnostics'
  | 'reliability:read'
  | 'reliability:inspect-journal'
  | 'reliability:inspect-session'
  | 'reliability:run-diagnostics'
  | 'reliability:resume-recovery'
  | 'reliability:restart-worker'
  | 'reliability:reconcile-operation'
  | 'reliability:export-diagnostics'
  | 'reliability:manage-policy'
  | 'causality:read'
  | 'causality:inspect-events'
  | 'causality:inspect-metadata'
  | 'causality:compare-versions'
  | 'causality:run-laboratory'
  | 'causality:run-diagnostics'
  | 'causality:export-diagnostics'
  | 'conflicts:read'
  | 'conflicts:inspect-evidence'
  | 'conflicts:inspect-payload'
  | 'conflicts:inspect-dependencies'
  | 'conflicts:run-diagnostics'
  | 'conflicts:run-laboratory'
  | 'conflicts:export'
  | 'conflicts:preview-resolution'
  | 'conflicts:resolve'
  | 'conflicts:resolve-sensitive'
  | 'conflicts:inspect-resolution-history'
  | 'conflicts:inspect-history'
  | 'conflicts:bulk-preview'
  | 'conflicts:bulk-resolve'
  | 'operations:read'
  | 'operations:inspect-payload'
  | 'operations:inspect-attempts'
  | 'operations:inspect-requests'
  | 'operations:inspect-receipts'
  | 'operations:inspect-traces'
  | 'operations:inspect-dependencies'
  | 'operations:inspect-checkpoints'
  | 'operations:request-retry'
  | 'operations:reconcile'
  | 'operations:preview-recovery'
  | 'operations:execute-recovery'
  | 'operations:export-diagnostics'
  | 'operations:manage-diagnostic-capture'
  | 'experiments:read'
  | 'experiments:record'
  | 'experiments:inspect-events'
  | 'experiments:inspect-payload'
  | 'experiments:inspect-snapshots'
  | 'experiments:replay'
  | 'experiments:fork'
  | 'experiments:verify'
  | 'experiments:reproduce'
  | 'experiments:export'
  | 'experiments:import'
  | 'experiments:manage-retention'
  | 'observability:read'
  | 'observability:inspect-metrics'
  | 'observability:inspect-traces'
  | 'observability:inspect-logs'
  | 'observability:inspect-payload'
  | 'observability:inspect-health'
  | 'observability:manage-alerts'
  | 'observability:acknowledge-alerts'
  | 'observability:manage-objectives'
  | 'observability:manage-capture'
  | 'observability:export'
  | 'resolution-policies:read'
  | 'resolution-policies:update'
  | 'resolution-strategies:inspect'
  | 'resolution-lab:execute'
  | 'crdt:read'
  | 'crdt:mutate'
  | 'crdt:inspect-state'
  | 'crdt:inspect-causal-context'
  | 'crdt:configure'
  | 'crdt:inspect-history'
  | 'crdt:execute-laboratory'
  | 'crdt:export-diagnostics'
  | 'consistency:read'
  | 'consistency:verify'
  | 'consistency:inspect-manifest'
  | 'consistency:inspect-state'
  | 'consistency:inspect-findings'
  | 'consistency:reconcile'
  | 'consistency:manage-policy'
  | 'consistency:export-diagnostics'
  | 'topology:read'
  | 'topology:edit-layout'
  | 'topology:save-layout'
  | 'topology:manage-shared-layout'
  | 'topology:inspect-traffic'
  | 'topology:inspect-payload'
  | 'topology:export'
  | 'topology:import'
  | 'network:read-policy'
  | 'network:create-policy'
  | 'network:update-policy'
  | 'network:apply-faults'
  | 'network:disable-faults'
  | 'network:manage-presets'
  | 'network:inspect-events'
  | 'network:export-diagnostics'
  | 'network:run-laboratory'
  | 'chaos:read-scenarios'
  | 'chaos:create-scenario'
  | 'chaos:update-scenario'
  | 'chaos:publish-scenario'
  | 'chaos:archive-scenario'
  | 'chaos:run-experiment'
  | 'chaos:pause-experiment'
  | 'chaos:cancel-experiment'
  | 'chaos:recover-experiment'
  | 'chaos:inspect-evidence'
  | 'chaos:export-report'
  | 'chaos:manage-templates'
  | 'datasets:read'
  | 'datasets:create'
  | 'datasets:update'
  | 'datasets:archive'
  | 'datasets:reset'
  | 'datasets:clone'
  | 'schemas:read'
  | 'schemas:create'
  | 'schemas:publish'
  | 'schemas:migrate'
  | 'records:read'
  | 'records:create'
  | 'records:update'
  | 'records:delete'
  | 'transactions:execute'
  | 'transactions:inspect'
  | 'transactions:reverse'
  | 'datasets:generate'
  | 'datasets:import'
  | 'datasets:export'
  | 'datasets:inspect-invariants'
  | 'sync:diagnostics'
  | 'sync:export'
  | 'audit:read';

export const WORKSPACE_ROLES: readonly WorkspaceRole[] = ['owner', 'admin', 'editor', 'viewer'];
export const ASSIGNABLE_ROLES: readonly AssignableRole[] = ['admin', 'editor', 'viewer'];

export const ROLE_DESCRIPTIONS: Readonly<Record<WorkspaceRole, string>> = {
  owner: 'Full workspace control, ownership transfer, archiving, and destructive actions.',
  admin: 'Manage settings, projects, invitations, and editor/viewer memberships.',
  editor: 'Create and edit projects, modify engineering resources, and run experiments.',
  viewer: 'Read-only access to projects, member directory, and engineering results.',
};

export const ROLE_PERMISSIONS: Readonly<Record<WorkspaceRole, ReadonlySet<Permission>>> = {
  owner: new Set<Permission>([
    'workspace:read',
    'workspace:update',
    'workspace:archive',
    'workspace:restore',
    'workspace:delete',
    'workspace:transfer_ownership',
    'member:read',
    'member:invite',
    'member:update',
    'member:remove',
    'invitation:read',
    'invitation:revoke',
    'invitation:resend',
    'project:read',
    'project:create',
    'project:update',
    'project:archive',
    'project:restore',
    'project:delete',
    'device:read',
    'device:create',
    'device:update',
    'device:delete',
    'device:start',
    'device:pause',
    'device:stop',
    'device:restart',
    'device:isolate',
    'device:clone',
    'device:inspect-state',
    'device:inspect-payload',
    'device:run-diagnostics',
    'device:retire',
    'device:delete-local-storage',
    'device:manage-templates',
    'device:export-diagnostics',
    'dataset:read',
    'dataset:write',
    'simulation:read',
    'simulation:run',
    'simulation:cancel',
    'benchmark:read',
    'benchmark:run',
    'sync:push',
    'sync:pull',
    'sync:bootstrap',
    'sync:resynchronize',
    'sync:inspect',
    'sync:inspect-payload',
    'sync:inspect-receipt',
    'sync:inspect-change-log',
    'sync:inspect-checkpoint',
    'sync:inspect-conflicts',
    'sync:inspect-idempotency',
    'sync:inspect-integrity',
    'sync:manage-retention',
    'sync:reconcile',
    'recovery:read',
    'recovery:inspect-operation',
    'recovery:inspect-payload',
    'recovery:retry',
    'recovery:pause',
    'recovery:resume',
    'recovery:manage-policy',
    'recovery:inspect-circuit',
    'recovery:inspect-dead-letter',
    'recovery:resolve-dead-letter',
    'recovery:export-diagnostics',
    'reliability:read',
    'reliability:inspect-journal',
    'reliability:inspect-session',
    'reliability:run-diagnostics',
    'reliability:resume-recovery',
    'reliability:restart-worker',
    'reliability:reconcile-operation',
    'reliability:export-diagnostics',
    'reliability:manage-policy',
    'causality:read',
    'causality:inspect-events',
    'causality:inspect-metadata',
    'causality:compare-versions',
    'causality:run-laboratory',
    'causality:run-diagnostics',
    'causality:export-diagnostics',
    'conflicts:read',
    'conflicts:inspect-evidence',
    'conflicts:inspect-payload',
    'conflicts:inspect-dependencies',
    'conflicts:run-diagnostics',
    'conflicts:run-laboratory',
    'conflicts:export',
    'conflicts:preview-resolution',
    'conflicts:resolve',
    'conflicts:resolve-sensitive',
    'conflicts:inspect-resolution-history',
    'conflicts:inspect-history',
    'conflicts:bulk-preview',
    'conflicts:bulk-resolve',
    'operations:read',
    'operations:inspect-payload',
    'operations:inspect-attempts',
    'operations:inspect-requests',
    'operations:inspect-receipts',
    'operations:inspect-traces',
    'operations:inspect-dependencies',
    'operations:inspect-checkpoints',
    'experiments:read',
    'experiments:inspect-events',
    'experiments:inspect-snapshots',
    'experiments:verify',
    'operations:request-retry',
    'operations:reconcile',
    'operations:preview-recovery',
    'experiments:record',
    'experiments:replay',
    'experiments:fork',
    'operations:execute-recovery',
    'operations:export-diagnostics',
    'experiments:reproduce',
    'experiments:export',
    'experiments:import',
    'operations:manage-diagnostic-capture',
    'experiments:inspect-payload',
    'experiments:manage-retention',
    'observability:read',
    'observability:inspect-metrics',
    'observability:inspect-traces',
    'observability:inspect-logs',
    'observability:inspect-payload',
    'observability:inspect-health',
    'observability:manage-alerts',
    'observability:acknowledge-alerts',
    'observability:manage-objectives',
    'observability:manage-capture',
    'observability:export',
    'benchmark:create',
    'benchmark:update',
    'benchmark:execute',
    'benchmark:cancel',
    'benchmark:inspect',
    'benchmark:compare',
    'benchmark:manage-baseline',
    'benchmark:manage-limits',
    'benchmark:export',
    'resolution-policies:read',
    'resolution-policies:update',
    'resolution-strategies:inspect',
    'resolution-lab:execute',
    'crdt:read',
    'crdt:mutate',
    'crdt:inspect-state',
    'crdt:inspect-causal-context',
    'crdt:configure',
    'crdt:inspect-history',
    'crdt:execute-laboratory',
    'crdt:export-diagnostics',
    'consistency:read',
    'consistency:verify',
    'consistency:inspect-manifest',
    'consistency:inspect-state',
    'consistency:inspect-findings',
    'consistency:reconcile',
    'consistency:manage-policy',
    'consistency:export-diagnostics',
    'topology:read',
    'topology:edit-layout',
    'topology:save-layout',
    'topology:manage-shared-layout',
    'topology:inspect-traffic',
    'topology:inspect-payload',
    'topology:export',
    'topology:import',
    'network:read-policy',
    'network:create-policy',
    'network:update-policy',
    'network:apply-faults',
    'network:disable-faults',
    'network:manage-presets',
    'network:inspect-events',
    'network:export-diagnostics',
    'network:run-laboratory',
    'chaos:read-scenarios',
    'chaos:create-scenario',
    'chaos:update-scenario',
    'chaos:publish-scenario',
    'chaos:archive-scenario',
    'chaos:run-experiment',
    'chaos:pause-experiment',
    'chaos:cancel-experiment',
    'chaos:recover-experiment',
    'chaos:inspect-evidence',
    'chaos:export-report',
    'chaos:manage-templates',
    'datasets:read',
    'datasets:create',
    'datasets:update',
    'datasets:archive',
    'datasets:reset',
    'datasets:clone',
    'schemas:read',
    'schemas:create',
    'schemas:publish',
    'schemas:migrate',
    'records:read',
    'records:create',
    'records:update',
    'records:delete',
    'transactions:execute',
    'transactions:inspect',
    'transactions:reverse',
    'datasets:generate',
    'datasets:import',
    'datasets:export',
    'datasets:inspect-invariants',
    'sync:diagnostics',
    'sync:export',
    'audit:read',
  ]),
  admin: new Set<Permission>([
    'workspace:read',
    'workspace:update',
    'member:read',
    'member:invite',
    'member:update',
    'member:remove',
    'member:leave',
    'invitation:read',
    'invitation:revoke',
    'invitation:resend',
    'project:read',
    'project:create',
    'project:update',
    'project:archive',
    'project:restore',
    'project:delete',
    'device:read',
    'device:create',
    'device:update',
    'device:delete',
    'device:start',
    'device:pause',
    'device:stop',
    'device:restart',
    'device:isolate',
    'device:clone',
    'device:inspect-state',
    'device:inspect-payload',
    'device:run-diagnostics',
    'device:retire',
    'device:delete-local-storage',
    'device:manage-templates',
    'device:export-diagnostics',
    'dataset:read',
    'dataset:write',
    'simulation:read',
    'simulation:run',
    'simulation:cancel',
    'benchmark:read',
    'benchmark:run',
    'sync:push',
    'sync:pull',
    'sync:bootstrap',
    'sync:resynchronize',
    'sync:inspect',
    'sync:inspect-payload',
    'sync:inspect-receipt',
    'sync:inspect-change-log',
    'sync:inspect-checkpoint',
    'sync:inspect-conflicts',
    'sync:inspect-idempotency',
    'sync:inspect-integrity',
    'sync:reconcile',
    'recovery:read',
    'recovery:inspect-operation',
    'recovery:retry',
    'recovery:pause',
    'recovery:resume',
    'recovery:inspect-circuit',
    'recovery:inspect-dead-letter',
    'recovery:resolve-dead-letter',
    'reliability:read',
    'reliability:inspect-journal',
    'reliability:inspect-session',
    'reliability:run-diagnostics',
    'reliability:resume-recovery',
    'reliability:restart-worker',
    'reliability:reconcile-operation',
    'reliability:export-diagnostics',
    'causality:read',
    'causality:inspect-events',
    'causality:inspect-metadata',
    'causality:compare-versions',
    'causality:run-laboratory',
    'causality:run-diagnostics',
    'causality:export-diagnostics',
    'conflicts:read',
    'conflicts:inspect-evidence',
    'conflicts:inspect-payload',
    'conflicts:inspect-dependencies',
    'conflicts:run-diagnostics',
    'conflicts:run-laboratory',
    'conflicts:export',
    'conflicts:preview-resolution',
    'conflicts:resolve',
    'conflicts:inspect-resolution-history',
    'conflicts:inspect-history',
    'conflicts:bulk-preview',
    'conflicts:bulk-resolve',
    'operations:read',
    'operations:inspect-attempts',
    'operations:inspect-requests',
    'operations:inspect-receipts',
    'operations:inspect-traces',
    'operations:inspect-dependencies',
    'operations:inspect-checkpoints',
    'experiments:read',
    'experiments:inspect-events',
    'experiments:inspect-snapshots',
    'experiments:verify',
    'operations:request-retry',
    'operations:reconcile',
    'operations:preview-recovery',
    'experiments:record',
    'experiments:replay',
    'experiments:fork',
    'operations:execute-recovery',
    'operations:export-diagnostics',
    'experiments:reproduce',
    'experiments:export',
    'experiments:import',
    'resolution-policies:read',
    'resolution-policies:update',
    'resolution-strategies:inspect',
    'resolution-lab:execute',
    'crdt:read',
    'crdt:mutate',
    'crdt:inspect-state',
    'crdt:inspect-causal-context',
    'crdt:configure',
    'crdt:inspect-history',
    'crdt:execute-laboratory',
    'crdt:export-diagnostics',
    'consistency:read',
    'consistency:verify',
    'consistency:inspect-manifest',
    'consistency:inspect-state',
    'consistency:inspect-findings',
    'consistency:reconcile',
    'consistency:export-diagnostics',
    'topology:read',
    'topology:edit-layout',
    'topology:save-layout',
    'topology:manage-shared-layout',
    'topology:inspect-traffic',
    'topology:export',
    'topology:import',
    'network:read-policy',
    'network:create-policy',
    'network:update-policy',
    'network:apply-faults',
    'network:disable-faults',
    'network:inspect-events',
    'network:run-laboratory',
    'chaos:read-scenarios',
    'chaos:create-scenario',
    'chaos:update-scenario',
    'chaos:publish-scenario',
    'chaos:run-experiment',
    'chaos:pause-experiment',
    'chaos:cancel-experiment',
    'chaos:recover-experiment',
    'chaos:inspect-evidence',
    'chaos:export-report',
    'datasets:read',
    'datasets:create',
    'datasets:update',
    'datasets:archive',
    'datasets:clone',
    'schemas:read',
    'schemas:create',
    'schemas:publish',
    'schemas:migrate',
    'records:read',
    'records:create',
    'records:update',
    'records:delete',
    'transactions:execute',
    'transactions:inspect',
    'transactions:reverse',
    'datasets:generate',
    'datasets:import',
    'datasets:export',
    'datasets:inspect-invariants',
    'observability:read',
    'observability:inspect-metrics',
    'observability:inspect-traces',
    'observability:inspect-logs',
    'observability:inspect-health',
    'observability:manage-alerts',
    'observability:acknowledge-alerts',
    'observability:manage-objectives',
    'observability:export',
    'benchmark:create',
    'benchmark:update',
    'benchmark:execute',
    'benchmark:cancel',
    'benchmark:inspect',
    'benchmark:compare',
    'benchmark:manage-baseline',
    'benchmark:export',
    'sync:diagnostics',
    'audit:read',
  ]),
  editor: new Set<Permission>([
    'workspace:read',
    'member:read',
    'member:leave',
    'project:read',
    'project:create',
    'project:update',
    'device:read',
    'device:create',
    'device:update',
    'device:start',
    'device:pause',
    'device:stop',
    'device:restart',
    'device:isolate',
    'device:clone',
    'device:inspect-state',
    'device:run-diagnostics',
    'dataset:read',
    'dataset:write',
    'simulation:read',
    'simulation:run',
    'simulation:cancel',
    'benchmark:read',
    'benchmark:run',
    'sync:push',
    'sync:pull',
    'sync:bootstrap',
    'sync:inspect',
    'sync:inspect-receipt',
    'sync:inspect-change-log',
    'sync:inspect-checkpoint',
    'sync:inspect-conflicts',
    'sync:inspect-idempotency',
    'sync:reconcile',
    'recovery:read',
    'recovery:inspect-operation',
    'recovery:retry',
    'recovery:inspect-circuit',
    'recovery:inspect-dead-letter',
    'reliability:read',
    'reliability:inspect-journal',
    'reliability:inspect-session',
    'reliability:run-diagnostics',
    'reliability:reconcile-operation',
    'causality:read',
    'causality:inspect-events',
    'causality:inspect-metadata',
    'causality:compare-versions',
    'causality:run-laboratory',
    'causality:run-diagnostics',
    'conflicts:read',
    'conflicts:inspect-evidence',
    'conflicts:inspect-dependencies',
    'conflicts:run-laboratory',
    'conflicts:preview-resolution',
    'conflicts:resolve',
    'conflicts:inspect-resolution-history',
    'conflicts:inspect-history',
    'conflicts:bulk-preview',
    'operations:read',
    'operations:inspect-attempts',
    'operations:inspect-receipts',
    'operations:inspect-traces',
    'operations:inspect-dependencies',
    'operations:inspect-checkpoints',
    'experiments:read',
    'experiments:inspect-events',
    'experiments:inspect-snapshots',
    'experiments:verify',
    'operations:request-retry',
    'operations:reconcile',
    'operations:preview-recovery',
    'experiments:record',
    'experiments:replay',
    'experiments:fork',
    'resolution-policies:read',
    'resolution-strategies:inspect',
    'resolution-lab:execute',
    'crdt:read',
    'crdt:mutate',
    'crdt:inspect-state',
    'crdt:inspect-history',
    'crdt:execute-laboratory',
    'consistency:read',
    'consistency:verify',
    'consistency:inspect-manifest',
    'consistency:inspect-findings',
    'consistency:reconcile',
    'topology:read',
    'topology:edit-layout',
    'topology:save-layout',
    'topology:inspect-traffic',
    'topology:export',
    'network:read-policy',
    'network:apply-faults',
    'network:disable-faults',
    'network:inspect-events',
    'network:run-laboratory',
    'chaos:read-scenarios',
    'chaos:create-scenario',
    'chaos:run-experiment',
    'chaos:cancel-experiment',
    'chaos:inspect-evidence',
    'datasets:read',
    'datasets:create',
    'datasets:update',
    'datasets:clone',
    'schemas:read',
    'schemas:create',
    'records:read',
    'records:create',
    'records:update',
    'records:delete',
    'transactions:execute',
    'transactions:inspect',
    'datasets:generate',
    'datasets:import',
    'datasets:export',
    'datasets:inspect-invariants',
    'observability:read',
    'observability:inspect-metrics',
    'observability:inspect-traces',
    'observability:inspect-logs',
    'observability:inspect-health',
    'observability:acknowledge-alerts',
    'benchmark:create',
    'benchmark:execute',
    'benchmark:cancel',
    'benchmark:inspect',
    'benchmark:compare',
  ]),
  viewer: new Set<Permission>([
    'workspace:read',
    'member:read',
    'member:leave',
    'project:read',
    'device:read',
    'device:run-diagnostics',
    'dataset:read',
    'simulation:read',
    'benchmark:read',
    'sync:pull',
    'sync:bootstrap',
    'sync:inspect',
    'sync:inspect-change-log',
    'sync:inspect-checkpoint',
    'sync:inspect-conflicts',
    'recovery:read',
    'recovery:inspect-circuit',
    'reliability:read',
    'reliability:inspect-session',
    'causality:read',
    'causality:inspect-events',
    'causality:compare-versions',
    'conflicts:read',
    'conflicts:inspect-dependencies',
    'conflicts:inspect-resolution-history',
    'conflicts:inspect-history',
    'operations:read',
    'operations:inspect-attempts',
    'operations:inspect-receipts',
    'operations:inspect-checkpoints',
    'experiments:read',
    'experiments:inspect-events',
    'experiments:inspect-snapshots',
    'experiments:verify',
    'resolution-policies:read',
    'resolution-strategies:inspect',
    'crdt:read',
    'crdt:inspect-history',
    'crdt:execute-laboratory',
    'consistency:read',
    'consistency:inspect-manifest',
    'consistency:inspect-findings',
    'topology:read',
    'topology:inspect-traffic',
    'network:read-policy',
    'network:inspect-events',
    'chaos:read-scenarios',
    'chaos:inspect-evidence',
    'datasets:read',
    'schemas:read',
    'records:read',
    'transactions:inspect',
    'datasets:inspect-invariants',
    'observability:read',
    'observability:inspect-metrics',
    'observability:inspect-health',
    'benchmark:inspect',
  ]),
};

const READ_ONLY_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  'workspace:read',
  'workspace:restore',
  'workspace:delete',
  'member:read',
  'member:leave',
  'invitation:read',
  'project:read',
  'device:read',
  'dataset:read',
  'simulation:read',
  'benchmark:read',
  'benchmark:inspect',
  'sync:pull',
  'sync:bootstrap',
  'sync:inspect',
  'sync:inspect-receipt',
  'sync:inspect-change-log',
  'sync:inspect-checkpoint',
  'sync:inspect-conflicts',
  'sync:diagnostics',
  'datasets:read',
  'schemas:read',
  'records:read',
  'transactions:inspect',
  'datasets:inspect-invariants',
  'audit:read',
]);

export interface AuthorizationRequest {
  readonly actorId: string | null;
  readonly accessMode: AccessMode;
  readonly action: Permission;
  readonly resourceType: ResourceType;
  readonly resourceId?: string;
  readonly ownerId?: string;
  readonly workspaceId?: string;
  readonly workspaceType?: WorkspaceType;
  readonly workspaceStatus?: WorkspaceStatus;
  readonly workspaceRole?: WorkspaceRole;
  readonly membershipStatus?: MembershipStatus;
  readonly projectStatus?: ProjectStatus;
  readonly targetUserId?: string;
  readonly targetRole?: WorkspaceRole;
  readonly currentTargetRole?: WorkspaceRole;
}

export type AuthorizationDenialReason =
  | 'AUTH_REQUIRED'
  | 'MISSING_RESOURCE_OWNER'
  | 'NOT_RESOURCE_OWNER'
  | 'MEMBERSHIP_REQUIRED'
  | 'MEMBERSHIP_INACTIVE'
  | 'INSUFFICIENT_ROLE'
  | 'INVALID_RESOURCE_STATE'
  | 'CANNOT_MANAGE_OWNER_ROLE'
  | 'TARGET_ROLE_RESTRICTED'
  | 'SELF_PROMOTION_DENIED'
  | 'PERSONAL_WORKSPACE_RESTRICTED'
  | 'UNKNOWN_ROLE_OR_PERMISSION';

export type AuthorizationDecision =
  | { readonly allowed: true; readonly reason: string }
  | { readonly allowed: false; readonly reason: AuthorizationDenialReason };

/**
 * Pure, context-aware, deny-by-default authorization policy evaluator.
 * Server endpoints must supply authoritative actor, owner, lifecycle, and membership facts.
 */
export function evaluateAuthorization(request: AuthorizationRequest): AuthorizationDecision {
  if (!request.actorId || request.accessMode !== 'authenticated') {
    return { allowed: false, reason: 'AUTH_REQUIRED' };
  }

  // Self-profile permissions (Phase 04 scope).
  if (request.action === 'profile:read' || request.action === 'profile:update') {
    if (request.resourceType !== 'profile' || !request.ownerId) {
      return { allowed: false, reason: 'MISSING_RESOURCE_OWNER' };
    }
    if (request.ownerId !== request.actorId) {
      return { allowed: false, reason: 'NOT_RESOURCE_OWNER' };
    }
    return { allowed: true, reason: 'SELF_PROFILE_ACCESS' };
  }

  // Workspace-scoped permissions require active authoritative membership.
  if (!request.workspaceId || !request.workspaceRole) {
    return { allowed: false, reason: 'MEMBERSHIP_REQUIRED' };
  }
  if (request.membershipStatus && request.membershipStatus !== 'active') {
    return { allowed: false, reason: 'MEMBERSHIP_INACTIVE' };
  }

  const allowedSet = ROLE_PERMISSIONS[request.workspaceRole];
  if (!allowedSet) {
    return { allowed: false, reason: 'UNKNOWN_ROLE_OR_PERMISSION' };
  }
  if (!allowedSet.has(request.action)) {
    return { allowed: false, reason: 'INSUFFICIENT_ROLE' };
  }

  // Personal workspace invariants: no invitations, no ownership transfer, owner cannot leave.
  if (request.workspaceType === 'personal') {
    if (
      request.action === 'member:invite' ||
      request.action === 'invitation:read' ||
      request.action === 'invitation:revoke' ||
      request.action === 'invitation:resend' ||
      request.action === 'workspace:transfer_ownership' ||
      request.action === 'member:leave'
    ) {
      return { allowed: false, reason: 'PERSONAL_WORKSPACE_RESTRICTED' };
    }
  }

  // Lifecycle enforcement: archived/pending_deletion workspaces allow read/restore/delete only.
  const wsStatus = request.workspaceStatus ?? 'active';
  if (wsStatus !== 'active' && !READ_ONLY_PERMISSIONS.has(request.action)) {
    return { allowed: false, reason: 'INVALID_RESOURCE_STATE' };
  }
  if (request.action === 'workspace:restore' && wsStatus === 'active') {
    return { allowed: false, reason: 'INVALID_RESOURCE_STATE' };
  }
  if (request.action === 'workspace:archive' && wsStatus !== 'active') {
    return { allowed: false, reason: 'INVALID_RESOURCE_STATE' };
  }

  // Archived project restricts engineering edits (allows restore/delete by owner/admin).
  if (
    request.projectStatus === 'archived' &&
    (request.action === 'project:update' ||
      request.action === 'project:archive' ||
      request.action === 'dataset:write' ||
      request.action === 'datasets:create' ||
      request.action === 'datasets:update' ||
      request.action === 'datasets:reset' ||
      request.action === 'records:create' ||
      request.action === 'records:update' ||
      request.action === 'records:delete' ||
      request.action === 'transactions:execute' ||
      request.action === 'transactions:reverse' ||
      request.action === 'datasets:generate' ||
      request.action === 'datasets:import' ||
      request.action === 'simulation:run' ||
      request.action === 'sync:push' ||
      request.action === 'sync:reconcile')
  ) {
    return { allowed: false, reason: 'INVALID_RESOURCE_STATE' };
  }

  // Contextual member/invitation role safeguards.
  if (
    request.action === 'member:invite' ||
    request.action === 'member:update' ||
    request.action === 'member:remove' ||
    request.action === 'invitation:resend'
  ) {
    if (request.targetRole === 'owner' || request.currentTargetRole === 'owner') {
      return { allowed: false, reason: 'CANNOT_MANAGE_OWNER_ROLE' };
    }
    if (
      request.action === 'member:update' &&
      request.targetUserId &&
      request.targetUserId === request.actorId
    ) {
      return { allowed: false, reason: 'SELF_PROMOTION_DENIED' };
    }
    if (request.workspaceRole === 'admin') {
      if (request.targetRole === 'admin' || request.currentTargetRole === 'admin') {
        return { allowed: false, reason: 'TARGET_ROLE_RESTRICTED' };
      }
    }
  }

  // Owner cannot leave without transferring ownership first.
  if (request.action === 'member:leave' && request.workspaceRole === 'owner') {
    return { allowed: false, reason: 'CANNOT_MANAGE_OWNER_ROLE' };
  }

  return { allowed: true, reason: 'ROLE_PERMISSION_GRANTED' };
}

export function roleHasPermission(role: WorkspaceRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function getAssignableRoles(actorRole: WorkspaceRole): readonly AssignableRole[] {
  if (actorRole === 'owner') return ['admin', 'editor', 'viewer'];
  if (actorRole === 'admin') return ['editor', 'viewer'];
  return [];
}

export function canManageMember(
  actorRole: WorkspaceRole,
  targetRole: WorkspaceRole,
  isSelf: boolean,
): boolean {
  if (isSelf || targetRole === 'owner') return false;
  if (actorRole === 'owner') return true;
  if (actorRole === 'admin') return targetRole === 'editor' || targetRole === 'viewer';
  return false;
}

export function canAssignRole(
  actorRole: WorkspaceRole,
  currentTargetRole: WorkspaceRole,
  nextRole: WorkspaceRole,
  isSelf: boolean,
): boolean {
  if (nextRole === 'owner' || currentTargetRole === 'owner' || isSelf) return false;
  if (actorRole === 'owner') return true;
  if (actorRole === 'admin') {
    return (
      (currentTargetRole === 'editor' || currentTargetRole === 'viewer') &&
      (nextRole === 'editor' || nextRole === 'viewer')
    );
  }
  return false;
}

/**
 * Normalizes a display name into a URL-safe lowercase slug.
 */
export function normalizeSlug(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function isValidSlug(slug: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(slug);
}

/**
 * Validates and normalizes an internal post-authentication return path.
 * Strictly blocks protocol-relative URLs, external origins, backslashes,
 * control characters, and unsafe URI schemes.
 */
export function sanitizeReturnPath(raw: string | null | undefined, fallback = '/'): string {
  if (!raw || typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > 512) return fallback;
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.includes('\\')) return fallback;
  if (Array.from(trimmed).some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127)) {
    return fallback;
  }
  if (/^\/[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return fallback;

  const pathOnly = trimmed.split('?')[0]?.split('#')[0] ?? '/';
  // Normalize dot segments and encoded separators before checking the callback boundary.
  try {
    const decoded = decodeURIComponent(pathOnly);
    if (
      /[/]{2}|[\\\\]|%[0-9a-f]{2}/i.test(decoded) ||
      decoded.split('/').some((segment) => segment === '.' || segment === '..') ||
      Array.from(decoded).some((ch) => ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127) ||
      /^\/auth(?:\/|$)/i.test(decoded)
    )
      return fallback;
  } catch {
    return fallback;
  }

  return trimmed;
}

export {
  AUDIT_EVENT_CATEGORIES,
  AUDIT_EVENT_REGISTRY,
  getAuditActionsForCategory,
  getAuditEventDefinition,
  sanitizeAuditMetadata,
  type AuditEventCategory,
  type AuditEventDefinition,
  type AuditEventIconKey,
  type AuditEventOutcome,
  type AuditEventScope,
  type SafeAuditMetadata,
} from './audit-events.js';

export {
  DEFAULT_WORKSPACE_AVATAR_CONFIG,
  WORKSPACE_AVATAR_GEOMETRY_IDS,
  WORKSPACE_AVATAR_PALETTE_IDS,
  WORKSPACE_AVATAR_VARIATION_MAX,
  isDefaultWorkspaceAvatarConfig,
  parseWorkspaceAvatarConfig,
  type WorkspaceAvatarConfig,
  type WorkspaceAvatarGeometryId,
  type WorkspaceAvatarPaletteId,
} from './workspace-avatar.js';

export {
  PERMISSION_CATEGORIES,
  PERMISSION_REGISTRY,
  buildCanonicalPermissionMatrix,
  evaluateEffectiveMemberPermissions,
  evaluateRoleMatrixCell,
  type EffectiveMemberPermissionItem,
  type EvaluatedPermissionCell,
  type PermissionCategoryId,
  type PermissionCellState,
  type PermissionEnforcementLayer,
  type PermissionRegistryCategory,
  type PermissionRegistryEntry,
} from './permission-registry.js';

export {
  DEFAULT_NOTIFICATION_PREFERENCES,
  NOTIFICATION_BULK_ACTIONS,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORY_META,
  NOTIFICATION_EVENT_REGISTRY,
  NOTIFICATION_GROUP_BY,
  NOTIFICATION_SEVERITIES,
  NOTIFICATION_SORTS,
  NOTIFICATION_VIEWS,
  getNotificationEventDefinition,
  isMandatorySecurityNotification,
  resolveNotificationRoute,
  sanitizeNotificationMetadata,
  sanitizeNotificationPreferences,
  type NotificationBulkAction,
  type NotificationCategory,
  type NotificationCategoryMeta,
  type NotificationDestinationInput,
  type NotificationEventDefinition,
  type NotificationGroupBy,
  type NotificationPreferencesMap,
  type NotificationRecipientPolicy,
  type NotificationSeverity,
  type NotificationSort,
  type NotificationView,
  type SafeNotificationMetadata,
} from './notifications.js';

export {
  BoundedEventDeduplicator,
  REALTIME_ALLOWED_TABLES,
  REALTIME_CONNECTION_STATES,
  REALTIME_EVENT_TYPES,
  REALTIME_EXECUTION_SCOPES,
  REALTIME_SCHEMA_VERSION,
  REALTIME_SCOPES,
  computeReconnectBackoffMs,
  isAllowedRealtimeTable,
  mapPostgresChangeToRealtimeEvent,
  parseCrossTabMessage,
  type PostgresChangeInput,
  type PostgresChangeVerb,
  type RealtimeAllowedTable,
  type RealtimeConnectionState,
  type RealtimeEventScope,
  type RealtimeEventType,
  type RealtimeExecutionScope,
  type RealtimeSignalEnvelope,
} from './realtime-events.js';
