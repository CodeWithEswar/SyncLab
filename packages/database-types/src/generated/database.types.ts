/**
 * Schema-derived TypeScript database type mirror for SyncLab PostgreSQL migrations
 * (Phases 04–06).
 *
 * DO NOT diverge manually from SQL migrations in `supabase/migrations/`.
 * When Supabase CLI is connected to a live project, regenerate with:
 *   supabase gen types typescript --project-id <project-id> > packages/database-types/src/generated/database.types.ts
 *
 * Never expose internal privileged tables (`project_change_cursors`, `idempotency_keys`)
 * through public browser SDK exports.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type WorkspaceTypeEnum = 'personal' | 'team';
export type WorkspaceStatusEnum = 'active' | 'archived' | 'pending_deletion';
export type WorkspaceRoleEnum = 'owner' | 'admin' | 'editor' | 'viewer';
export type MembershipStatusEnum = 'active' | 'removed';
export type InvitationStatusEnum = 'pending' | 'accepted' | 'revoked' | 'expired';
export type ProjectStatusEnum = 'active' | 'archived';

export type DeviceTypeEnum = 'virtual' | 'browser' | 'node' | 'mobile' | 'external';
export type DeviceStatusEnum = 'active' | 'paused' | 'decommissioned';
export type ConflictStrategyEnum = 'last_write_wins' | 'manual' | 'server_wins' | 'reject';
export type OperationTypeEnum = 'create' | 'update' | 'delete';
export type OperationStatusEnum = 'pending' | 'applied' | 'conflicted' | 'rejected';
export type ChangeTypeEnum = 'insert' | 'update' | 'delete';
export type ConflictTypeEnum =
  'concurrent_update' | 'delete_update' | 'update_delete' | 'schema_mismatch';
export type ConflictStatusEnum = 'open' | 'resolved' | 'dismissed';
export type SimulationRunStatusEnum = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface ProjectSettingsRow {
  readonly workspace_id: string;
  readonly project_id: string;
  readonly settings: Json;
  readonly schema_version: number;
  readonly updated_at: string;
}

export interface DeviceRow {
  readonly id: string;
  readonly workspace_id: string;
  readonly project_id: string;
  readonly name: string;
  readonly device_type: DeviceTypeEnum;
  readonly registration_key: string | null;
  readonly replica_id: string | null;
  readonly incarnation_id: string | null;
  readonly device_profile: 'desktop' | 'mobile' | 'tablet' | 'laptop' | 'custom' | 'server';
  readonly configuration_version: number;
  readonly retired_at: string | null;
  readonly status: DeviceStatusEnum;
  readonly metadata: Json;
  readonly created_by: string;
  readonly created_at: string;
  readonly updated_at: string;
  readonly last_seen_at: string | null;
}

export interface CollectionRow {
  readonly id: string;
  readonly workspace_id: string;
  readonly project_id: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly schema_definition: Json;
  readonly schema_version: number;
  readonly conflict_strategy: ConflictStrategyEnum;
  readonly created_by: string;
  readonly created_at: string;
  readonly updated_at: string;
  readonly archived_at: string | null;
}

export interface RecordRow {
  readonly id: string;
  readonly workspace_id: string;
  readonly project_id: string;
  readonly collection_id: string;
  readonly payload: Json;
  readonly revision: string;
  readonly schema_version: number;
  readonly created_by_device_id: string | null;
  readonly updated_by_device_id: string | null;
  readonly last_operation_id: string | null;
  readonly created_at: string;
  readonly updated_at: string;
  readonly deleted_at: string | null;
}

export interface RecordVersionRow {
  readonly id: string;
  readonly workspace_id: string;
  readonly project_id: string;
  readonly collection_id: string;
  readonly record_id: string;
  readonly revision: string;
  readonly payload_snapshot: Json;
  readonly operation_id: string | null;
  readonly device_id: string | null;
  readonly schema_version: number;
  readonly change_type: ChangeTypeEnum;
  readonly created_at: string;
}

export interface SyncOperationRow {
  readonly operation_id: string;
  readonly workspace_id: string;
  readonly project_id: string;
  readonly collection_id: string;
  readonly record_id: string;
  readonly device_id: string | null;
  readonly operation_type: OperationTypeEnum;
  readonly base_revision: string | null;
  readonly payload: Json;
  readonly payload_hash: string;
  readonly protocol_version: number;
  readonly status: OperationStatusEnum;
  readonly result_revision: string | null;
  readonly received_at: string;
  readonly processed_at: string | null;
  readonly error_code: string | null;
}

export interface ChangeLogRow {
  readonly workspace_id: string;
  readonly project_id: string;
  readonly sequence: string;
  readonly collection_id: string;
  readonly record_id: string;
  readonly operation_id: string | null;
  readonly change_type: ChangeTypeEnum;
  readonly record_revision: string;
  readonly payload: Json;
  readonly schema_version: number;
  readonly committed_at: string;
}

export interface SyncCheckpointRow {
  readonly workspace_id: string;
  readonly project_id: string;
  readonly device_id: string;
  readonly stream_id: string;
  readonly last_acknowledged_sequence: string;
  readonly protocol_version: number;
  readonly updated_at: string;
  readonly last_successful_sync_at: string | null;
}

export interface SyncConflictRow {
  readonly id: string;
  readonly workspace_id: string;
  readonly project_id: string;
  readonly collection_id: string;
  readonly record_id: string;
  readonly operation_id: string | null;
  readonly device_id: string | null;
  readonly conflict_type: ConflictTypeEnum;
  readonly base_revision: string | null;
  readonly server_revision: string;
  readonly base_payload: Json | null;
  readonly local_payload: Json | null;
  readonly remote_payload: Json | null;
  readonly status: ConflictStatusEnum;
  readonly resolution_strategy: ConflictStrategyEnum | null;
  readonly resolved_by: string | null;
  readonly created_at: string;
  readonly resolved_at: string | null;
}

export interface FailureScenarioRow {
  readonly id: string;
  readonly workspace_id: string;
  readonly project_id: string;
  readonly name: string;
  readonly description: string | null;
  readonly config: Json;
  readonly schema_version: number;
  readonly created_by: string;
  readonly created_at: string;
  readonly updated_at: string;
}

export interface SimulationRunRow {
  readonly id: string;
  readonly workspace_id: string;
  readonly project_id: string;
  readonly scenario_id: string;
  readonly seed: string;
  readonly status: SimulationRunStatusEnum;
  readonly summary: Json;
  readonly virtual_duration_ms: number | null;
  readonly started_at: string | null;
  readonly completed_at: string | null;
  readonly created_by: string;
  readonly created_at: string;
}

export interface SimulationEventRow {
  readonly workspace_id: string;
  readonly project_id: string;
  readonly simulation_run_id: string;
  readonly sequence: string;
  readonly virtual_time_ms: number;
  readonly event_type: string;
  readonly payload: Json;
  readonly recorded_at: string;
}

export interface BenchmarkResultRow {
  readonly id: string;
  readonly workspace_id: string;
  readonly project_id: string;
  readonly simulation_run_id: string | null;
  readonly benchmark_type: string;
  readonly configuration: Json;
  readonly environment_metadata: Json;
  readonly metrics: Json;
  readonly schema_version: number;
  readonly created_by: string;
  readonly created_at: string;
}

/**
 * Required public tables checked by operational readiness diagnostics.
 * Excludes internal tables from public SDK exposure.
 */
export const REQUIRED_DATA_FOUNDATION_TABLES = [
  'profiles',
  'workspaces',
  'workspace_members',
  'projects',
  'project_settings',
  'devices',
  'collections',
  'records',
  'record_versions',
  'sync_operations',
  'project_change_cursors',
  'change_log',
  'sync_checkpoints',
  'idempotency_keys',
  'sync_conflicts',
  'failure_scenarios',
  'simulation_runs',
  'simulation_events',
  'benchmark_results',
] as const;
