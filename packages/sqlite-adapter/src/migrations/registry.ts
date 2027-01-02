export interface LocalMigration {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

export const LOCAL_SCHEMA_VERSION = 21;

/**
 * Shared, ordered, idempotent local SQLite migrations executed inside
 * single transactions by both Browser WASM and Node adapters (OFF-008).
 */
export const LOCAL_MIGRATIONS: readonly LocalMigration[] = [
  {
    id: '0001-initial-schema',
    version: 1,
    name: 'Create local_migrations and local_metadata',
    sql: `
      CREATE TABLE IF NOT EXISTS local_migrations (
        id TEXT PRIMARY KEY,
        version INTEGER NOT NULL UNIQUE CHECK (version >= 1),
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_metadata (
        database_id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    id: '0002-local-collections',
    version: 2,
    name: 'Create local_collections metadata table',
    sql: `
      CREATE TABLE IF NOT EXISTS local_collections (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
        slug TEXT NOT NULL UNIQUE CHECK (length(trim(slug)) BETWEEN 1 AND 64),
        schema_definition TEXT NOT NULL DEFAULT '{}' CHECK (length(schema_definition) <= 32768),
        schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
        conflict_strategy TEXT NOT NULL DEFAULT 'last_write_wins'
          CHECK (conflict_strategy IN ('last_write_wins', 'manual', 'server_wins', 'reject')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        archived_at TEXT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_collections_active
        ON local_collections (updated_at DESC)
        WHERE archived_at IS NULL;
    `,
  },
  {
    id: '0003-local-records',
    version: 3,
    name: 'Create local_records and local_record_versions tables',
    sql: `
      CREATE TABLE IF NOT EXISTS local_records (
        id TEXT PRIMARY KEY,
        collection_id TEXT NOT NULL REFERENCES local_collections (id) ON DELETE RESTRICT,
        payload TEXT NOT NULL DEFAULT '{}' CHECK (length(payload) <= 65536),
        local_revision INTEGER NOT NULL DEFAULT 1 CHECK (local_revision >= 1),
        server_revision INTEGER NOT NULL DEFAULT 0 CHECK (server_revision >= 0),
        schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        deleted_at TEXT NULL,
        last_operation_id TEXT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_records_collection_active
        ON local_records (collection_id, updated_at DESC, id)
        WHERE deleted_at IS NULL;

      CREATE TABLE IF NOT EXISTS local_record_versions (
        id TEXT PRIMARY KEY,
        record_id TEXT NOT NULL REFERENCES local_records (id) ON DELETE RESTRICT,
        local_revision INTEGER NOT NULL CHECK (local_revision >= 1),
        payload_snapshot TEXT NOT NULL CHECK (length(payload_snapshot) <= 65536),
        schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
        change_type TEXT NOT NULL CHECK (change_type IN ('insert', 'update', 'delete')),
        created_at TEXT NOT NULL,
        UNIQUE (record_id, local_revision)
      );
    `,
  },
  {
    id: '0004-local-outbox-and-sequence',
    version: 4,
    name: 'Create local_sequence_state and immutable local_outbox table',
    sql: `
      CREATE TABLE IF NOT EXISTS local_sequence_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        last_sequence INTEGER NOT NULL DEFAULT 0 CHECK (last_sequence >= 0)
      );

      INSERT INTO local_sequence_state (id, last_sequence)
      VALUES (1, 0)
      ON CONFLICT (id) DO NOTHING;

      CREATE TABLE IF NOT EXISTS local_outbox (
        operation_id TEXT PRIMARY KEY,
        collection_id TEXT NOT NULL REFERENCES local_collections (id) ON DELETE RESTRICT,
        record_id TEXT NOT NULL,
        operation_type TEXT NOT NULL CHECK (operation_type IN ('create', 'update', 'delete')),
        protocol_version INTEGER NOT NULL CHECK (protocol_version >= 1),
        canonical_envelope TEXT NOT NULL CHECK (length(canonical_envelope) <= 65536),
        fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
        local_sequence INTEGER NOT NULL UNIQUE CHECK (local_sequence >= 1),
        predecessor_operation_id TEXT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status = 'pending'),
        result_local_revision INTEGER NOT NULL CHECK (result_local_revision >= 1),
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_outbox_record_seq
        ON local_outbox (record_id, local_sequence ASC);
    `,
  },
  {
    id: '0005-persistent-queues-and-inbox',
    version: 5,
    name: 'Extend local_outbox for delivery state machine and create leases, queue events, fencing, and inbox tables',
    sql: `
      CREATE TABLE local_outbox_v5 (
        operation_id TEXT PRIMARY KEY,
        collection_id TEXT NOT NULL REFERENCES local_collections (id) ON DELETE RESTRICT,
        record_id TEXT NOT NULL,
        operation_type TEXT NOT NULL CHECK (operation_type IN ('create', 'update', 'delete')),
        protocol_version INTEGER NOT NULL CHECK (protocol_version >= 1),
        canonical_envelope TEXT NOT NULL CHECK (length(canonical_envelope) <= 65536),
        fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
        local_sequence INTEGER NOT NULL UNIQUE CHECK (local_sequence >= 1),
        predecessor_operation_id TEXT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (
          status IN (
            'pending', 'claimed', 'in_flight', 'acknowledged',
            'retry_waiting', 'outcome_unknown', 'conflict', 'rejected', 'dead_letter'
          )
        ),
        result_local_revision INTEGER NOT NULL CHECK (result_local_revision >= 1),
        created_at TEXT NOT NULL,
        priority INTEGER NOT NULL DEFAULT 10 CHECK (priority >= 0 AND priority <= 100),
        claim_owner TEXT NULL,
        lease_id TEXT NULL,
        lease_expires_at TEXT NULL,
        fencing_token INTEGER NOT NULL DEFAULT 0 CHECK (fencing_token >= 0),
        dispatch_attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (dispatch_attempt_count >= 0),
        next_eligible_at TEXT NULL,
        last_error_code TEXT NULL,
        last_error_category TEXT NULL CHECK (
          last_error_category IS NULL OR last_error_category IN (
            'validation', 'authorization', 'transport', 'conflict', 'storage', 'unknown', 'operator'
          )
        ),
        last_transition_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      INSERT INTO local_outbox_v5 (
        operation_id, collection_id, record_id, operation_type, protocol_version,
        canonical_envelope, fingerprint, local_sequence, predecessor_operation_id,
        status, result_local_revision, created_at,
        priority, claim_owner, lease_id, lease_expires_at, fencing_token,
        dispatch_attempt_count, next_eligible_at, last_error_code, last_error_category,
        last_transition_at, updated_at
      )
      SELECT
        operation_id, collection_id, record_id, operation_type, protocol_version,
        canonical_envelope, fingerprint, local_sequence, predecessor_operation_id,
        status, result_local_revision, created_at,
        10, NULL, NULL, NULL, 0,
        0, NULL, NULL, NULL,
        created_at, created_at
      FROM local_outbox;

      DROP TABLE local_outbox;
      ALTER TABLE local_outbox_v5 RENAME TO local_outbox;

      CREATE INDEX idx_local_outbox_record_seq
        ON local_outbox (record_id, local_sequence ASC);

      CREATE INDEX idx_local_outbox_schedulable
        ON local_outbox (status, priority ASC, local_sequence ASC);

      CREATE INDEX idx_local_outbox_lease
        ON local_outbox (lease_id)
        WHERE lease_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS local_fencing_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        last_token INTEGER NOT NULL DEFAULT 0 CHECK (last_token >= 0)
      );

      INSERT INTO local_fencing_state (id, last_token)
      VALUES (1, 0)
      ON CONFLICT (id) DO NOTHING;

      CREATE TABLE IF NOT EXISTS local_leases (
        lease_id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        fencing_token INTEGER NOT NULL UNIQUE CHECK (fencing_token >= 1),
        operation_ids_json TEXT NOT NULL CHECK (length(operation_ids_json) <= 65536),
        acquired_at TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        released_at TEXT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'released', 'expired', 'recovered'))
      );

      CREATE INDEX IF NOT EXISTS idx_local_leases_active_expiry
        ON local_leases (status, expires_at ASC)
        WHERE status = 'active';

      CREATE TABLE IF NOT EXISTS local_queue_events (
        id TEXT PRIMARY KEY,
        operation_id TEXT NOT NULL REFERENCES local_outbox (operation_id) ON DELETE RESTRICT,
        from_status TEXT NULL,
        to_status TEXT NOT NULL,
        actor TEXT NOT NULL,
        fencing_token INTEGER NULL,
        reason TEXT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_queue_events_op
        ON local_queue_events (operation_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS local_inbox (
        id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        stream_id TEXT NOT NULL,
        change_sequence TEXT NOT NULL,
        record_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
        canonical_envelope TEXT NOT NULL CHECK (length(canonical_envelope) <= 65536),
        status TEXT NOT NULL CHECK (
          status IN ('received', 'validated', 'ready', 'applied', 'blocked', 'quarantined')
        ),
        error_code TEXT NULL,
        received_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (workspace_id, project_id, stream_id, change_sequence)
      );

      CREATE INDEX IF NOT EXISTS idx_local_inbox_stream_status
        ON local_inbox (stream_id, status);
    `,
  },
  {
    id: '0006-local-sync-receipts-and-reconciliation',
    version: 6,
    name: 'Create local_operation_receipts for authoritative reconciliation and stale-worker evidence preservation',
    sql: `
      CREATE TABLE IF NOT EXISTS local_operation_receipts (
        operation_id TEXT PRIMARY KEY,
        fingerprint TEXT NOT NULL CHECK (length(fingerprint) = 64),
        receipt_id TEXT NULL,
        outcome TEXT NOT NULL CHECK (
          outcome IN ('applied', 'duplicate', 'conflict', 'rejected', 'retryable', 'dependency_blocked', 'unknown')
        ),
        result_revision TEXT NULL,
        change_log_sequence TEXT NULL,
        applied_to_queue INTEGER NOT NULL CHECK (applied_to_queue IN (0, 1)),
        recorded_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_receipts_recorded_at
        ON local_operation_receipts (recorded_at DESC);
    `,
  },
  {
    id: '0007-pull-checkpoints-shadow-and-conflicts',
    version: 7,
    name: 'Create local_authoritative_records, local_sync_checkpoints, local_sync_conflicts, and local_snapshots tables',
    sql: `
      CREATE TABLE IF NOT EXISTS local_authoritative_records (
        record_id TEXT PRIMARY KEY,
        collection_id TEXT NOT NULL,
        payload TEXT NOT NULL DEFAULT '{}' CHECK (length(payload) <= 65536),
        server_revision TEXT NOT NULL,
        schema_version INTEGER NOT NULL DEFAULT 1 CHECK (schema_version >= 1),
        last_change_sequence TEXT NOT NULL,
        deleted_at TEXT NULL,
        origin TEXT NOT NULL CHECK (
          origin IN ('remote_authoritative', 'snapshot_bootstrap', 'acknowledgement_reconciliation')
        ),
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_sync_checkpoints (
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        stream_id TEXT NOT NULL,
        cursor_sequence TEXT NOT NULL DEFAULT '0',
        last_reported_sequence TEXT NULL,
        execution_generation TEXT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (
          status IN ('active', 'recovery_required', 'bootstrapping')
        ),
        recovery_reason TEXT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (workspace_id, project_id, device_id, stream_id)
      );

      CREATE TABLE IF NOT EXISTS local_sync_conflicts (
        id TEXT PRIMARY KEY,
        record_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        server_revision TEXT NOT NULL,
        local_revision INTEGER NOT NULL,
        conflict_type TEXT NOT NULL CHECK (
          conflict_type IN ('concurrent_update', 'delete_update', 'incompatible_revision')
        ),
        server_payload TEXT NULL,
        local_payload TEXT NULL,
        change_sequence TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
        detected_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_snapshots (
        snapshot_id TEXT NOT NULL,
        record_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        record_revision TEXT NOT NULL,
        schema_version INTEGER NOT NULL DEFAULT 1,
        deleted_at TEXT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (snapshot_id, record_id)
      );
    `,
  },
  {
    id: '0008-retry-scheduling-metadata',
    version: 8,
    name: 'Extend local_outbox with durable retry policy, backoff, classification, and blocked-reason columns',
    sql: `
      ALTER TABLE local_outbox ADD COLUMN retry_policy_version TEXT NOT NULL DEFAULT 'retry-v1';
      ALTER TABLE local_outbox ADD COLUMN previous_backoff_delay_ms INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE local_outbox ADD COLUMN first_attempt_at TEXT NULL;
      ALTER TABLE local_outbox ADD COLUMN last_error_classification TEXT NULL;
      ALTER TABLE local_outbox ADD COLUMN blocked_reason TEXT NULL;
      ALTER TABLE local_outbox ADD COLUMN retry_state TEXT NOT NULL DEFAULT 'eligible';

      CREATE INDEX IF NOT EXISTS idx_local_outbox_retry_due
        ON local_outbox (status, next_eligible_at ASC);
    `,
  },
  {
    id: '0009-execution-journal-and-recovery-sessions',
    version: 9,
    name: 'Create local_execution_sessions, local_execution_journal, and local_recovery_sessions tables',
    sql: `
      CREATE TABLE IF NOT EXISTS local_execution_sessions (
        session_id TEXT PRIMARY KEY,
        execution_generation INTEGER NOT NULL CHECK (execution_generation >= 1),
        database_scope TEXT NOT NULL,
        runtime_type TEXT NOT NULL CHECK (runtime_type IN ('browser', 'node', 'worker', 'test')),
        started_at TEXT NOT NULL,
        last_heartbeat_at TEXT NOT NULL,
        shutdown_state TEXT NOT NULL CHECK (shutdown_state IN ('active', 'clean', 'interrupted_detected')),
        last_durable_transition TEXT NULL,
        ended_at TEXT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_exec_sessions_state
        ON local_execution_sessions (shutdown_state, started_at DESC);

      CREATE TABLE IF NOT EXISTS local_execution_journal (
        journal_entry_id TEXT PRIMARY KEY,
        execution_session_id TEXT NOT NULL,
        execution_generation INTEGER NOT NULL CHECK (execution_generation >= 1),
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        operation_id TEXT NULL,
        operation_fingerprint TEXT NULL CHECK (operation_fingerprint IS NULL OR length(operation_fingerprint) = 64),
        event_type TEXT NOT NULL,
        durability_class TEXT NOT NULL CHECK (durability_class IN ('authoritative_durable', 'observational_diagnostic')),
        previous_state TEXT NULL,
        next_state TEXT NULL,
        execution_owner TEXT NULL,
        fencing_token INTEGER NULL CHECK (fencing_token IS NULL OR fencing_token >= 0),
        correlation_id TEXT NULL,
        event_sequence INTEGER NOT NULL CHECK (event_sequence >= 1),
        recorded_at TEXT NOT NULL,
        metadata_version INTEGER NOT NULL DEFAULT 1 CHECK (metadata_version >= 1),
        safe_metadata TEXT NOT NULL DEFAULT '{}' CHECK (length(safe_metadata) <= 4096)
      );

      CREATE INDEX IF NOT EXISTS idx_local_journal_session_seq
        ON local_execution_journal (execution_session_id, event_sequence ASC);

      CREATE INDEX IF NOT EXISTS idx_local_journal_operation
        ON local_execution_journal (operation_id, event_sequence ASC)
        WHERE operation_id IS NOT NULL;

      CREATE TABLE IF NOT EXISTS local_recovery_sessions (
        recovery_session_id TEXT PRIMARY KEY,
        execution_session_id TEXT NOT NULL,
        scope_json TEXT NOT NULL CHECK (length(scope_json) <= 1024),
        recovery_generation INTEGER NOT NULL CHECK (recovery_generation >= 1),
        trigger_reason TEXT NOT NULL,
        status TEXT NOT NULL CHECK (
          status IN ('running', 'completed', 'degraded', 'blocked', 'failed', 'interrupted')
        ),
        started_at TEXT NOT NULL,
        completed_at TEXT NULL,
        current_step TEXT NULL,
        completed_steps_json TEXT NOT NULL DEFAULT '[]' CHECK (length(completed_steps_json) <= 8192),
        blocking_reason TEXT NULL,
        verification_summary_json TEXT NOT NULL DEFAULT '{}' CHECK (length(verification_summary_json) <= 4096)
      );

      CREATE INDEX IF NOT EXISTS idx_local_recovery_sessions_started
        ON local_recovery_sessions (started_at DESC);
    `,
  },
  {
    id: '0010-logical-clock-state',
    version: 10,
    name: 'Create durable local_replica_clocks and local_causal_events tables',
    sql: `
      CREATE TABLE IF NOT EXISTS local_replica_clocks (
        replica_id TEXT PRIMARY KEY,
        causal_domain_id TEXT NOT NULL,
        clock_schema_version INTEGER NOT NULL DEFAULT 1 CHECK (clock_schema_version = 1),
        lamport_counter TEXT NOT NULL DEFAULT '0',
        vector_context TEXT NOT NULL DEFAULT '{}' CHECK (length(vector_context) <= 16384),
        hlc_physical TEXT NOT NULL DEFAULT '0',
        hlc_logical TEXT NOT NULL DEFAULT '0',
        state_revision INTEGER NOT NULL DEFAULT 0 CHECK (state_revision >= 0),
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_causal_events (
        event_id TEXT PRIMARY KEY,
        causal_domain_id TEXT NOT NULL,
        replica_id TEXT NOT NULL,
        operation_id TEXT NULL,
        record_id TEXT NULL,
        event_kind TEXT NOT NULL CHECK (event_kind IN ('local_mutation', 'remote_applied', 'message_sent', 'message_received')),
        clock_version INTEGER NOT NULL DEFAULT 1 CHECK (clock_version = 1),
        lamport_counter TEXT NOT NULL,
        vector_context TEXT NOT NULL CHECK (length(vector_context) <= 16384),
        hlc_physical TEXT NOT NULL,
        hlc_logical TEXT NOT NULL,
        recorded_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_causal_events_record
        ON local_causal_events (record_id, recorded_at ASC)
        WHERE record_id IS NOT NULL;
    `,
  },
  {
    id: '0011-durable-conflict-registry',
    version: 11,
    name: 'Create immutable local_conflict_cases and local_conflict_observations tables with deduplication constraint',
    sql: `
      CREATE TABLE IF NOT EXISTS local_conflict_cases (
        conflict_id TEXT PRIMARY KEY,
        conflict_fingerprint TEXT NOT NULL UNIQUE,
        classification TEXT NOT NULL,
        classification_version TEXT NOT NULL,
        detector_version TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        record_id TEXT NOT NULL,
        local_operation_id TEXT NOT NULL,
        remote_operation_id TEXT NULL,
        local_fingerprint TEXT NOT NULL,
        remote_fingerprint TEXT NULL,
        base_revision TEXT NULL,
        authoritative_revision TEXT NULL,
        causal_relationship TEXT NOT NULL,
        changed_field_paths_json TEXT NOT NULL DEFAULT '[]',
        overlapping_field_paths_json TEXT NOT NULL DEFAULT '[]',
        contributing_reasons_json TEXT NOT NULL DEFAULT '[]',
        evidence_completeness TEXT NOT NULL,
        retry_disposition TEXT NOT NULL,
        lifecycle_state TEXT NOT NULL CHECK (
          lifecycle_state IN ('detected', 'open', 'awaiting_evidence', 'blocked', 'ready_for_resolution', 'superseded', 'resolved')
        ),
        explanation TEXT NOT NULL,
        observation_count INTEGER NOT NULL DEFAULT 1 CHECK (observation_count >= 1),
        detected_at TEXT NOT NULL,
        last_observed_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_conflict_cases_record
        ON local_conflict_cases (record_id, lifecycle_state);

      CREATE TABLE IF NOT EXISTS local_conflict_observations (
        observation_id TEXT PRIMARY KEY,
        conflict_id TEXT NOT NULL REFERENCES local_conflict_cases (conflict_id) ON DELETE RESTRICT,
        observed_by TEXT NOT NULL,
        observed_at TEXT NOT NULL,
        note TEXT NULL
      );
    `,
  },
  {
    id: '0012-conflict-resolutions-and-policies',
    version: 12,
    name: 'Create local_conflict_resolutions and local_resolution_policies tables with idempotency constraints',
    sql: `
      CREATE TABLE IF NOT EXISTS local_conflict_resolutions (
        resolution_id TEXT PRIMARY KEY,
        resolution_request_id TEXT NOT NULL UNIQUE,
        conflict_id TEXT NOT NULL REFERENCES local_conflict_cases (conflict_id) ON DELETE RESTRICT,
        plan_fingerprint TEXT NOT NULL,
        strategy_id TEXT NOT NULL,
        strategy_version INTEGER NOT NULL CHECK (strategy_version >= 1),
        policy_version INTEGER NOT NULL CHECK (policy_version >= 1),
        actor_id TEXT NOT NULL,
        outcome TEXT NOT NULL CHECK (outcome IN ('applied', 'no_change')),
        previous_revision TEXT NULL,
        result_revision TEXT NULL,
        proposed_payload_json TEXT NULL,
        proposed_deleted INTEGER NOT NULL CHECK (proposed_deleted IN (0, 1)),
        superseded_operation_ids_json TEXT NOT NULL DEFAULT '[]',
        reason TEXT NOT NULL,
        committed_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_conflict_resolutions_conflict
        ON local_conflict_resolutions (conflict_id, committed_at DESC);

      CREATE TABLE IF NOT EXISTS local_resolution_policies (
        policy_id TEXT PRIMARY KEY,
        collection_id TEXT NULL,
        policy_version INTEGER NOT NULL CHECK (policy_version >= 1),
        policy_json TEXT NOT NULL CHECK (length(policy_json) <= 16384),
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    id: '0013-durable-crdt-state',
    version: 13,
    name: 'Create local_crdt_states and local_crdt_commands tables for idempotent state-based CRDT persistence',
    sql: `
      CREATE TABLE IF NOT EXISTS local_crdt_states (
        record_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        crdt_type TEXT NOT NULL,
        crdt_version INTEGER NOT NULL CHECK (crdt_version = 1),
        record_incarnation TEXT NOT NULL,
        state_json TEXT NOT NULL CHECK (length(state_json) <= 65536),
        projected_json TEXT NOT NULL CHECK (length(projected_json) <= 65536),
        local_revision INTEGER NOT NULL DEFAULT 1 CHECK (local_revision >= 1),
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_crdt_commands (
        command_id TEXT PRIMARY KEY,
        record_id TEXT NOT NULL,
        replica_id TEXT NOT NULL,
        event_id TEXT NOT NULL UNIQUE,
        applied_at TEXT NOT NULL
      );
    `,
  },
  {
    id: '0014-consistency-verification-reports',
    version: 14,
    name: 'Create immutable consistency runs, manifests, findings, reconciliation runs, and action tables',
    sql: `
      CREATE TABLE IF NOT EXISTS local_consistency_runs (
        verification_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        comparison_mode TEXT NOT NULL,
        comparison_boundary TEXT NULL,
        lifecycle TEXT NOT NULL,
        status TEXT NOT NULL,
        quiescence_status TEXT NOT NULL,
        visited_nodes INTEGER NOT NULL DEFAULT 0 CHECK (visited_nodes >= 0),
        excluded_branches INTEGER NOT NULL DEFAULT 0 CHECK (excluded_branches >= 0),
        compared_records INTEGER NOT NULL DEFAULT 0 CHECK (compared_records >= 0),
        finding_count INTEGER NOT NULL DEFAULT 0 CHECK (finding_count >= 0),
        stale INTEGER NOT NULL DEFAULT 0 CHECK (stale IN (0, 1)),
        summary TEXT NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_consistency_runs_started
        ON local_consistency_runs (started_at DESC);

      CREATE TABLE IF NOT EXISTS local_consistency_manifests (
        manifest_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        replica_id TEXT NOT NULL,
        comparison_mode TEXT NOT NULL,
        schema_version INTEGER NOT NULL,
        state_format_version INTEGER NOT NULL,
        hash_format_version INTEGER NOT NULL,
        tree_format_version INTEGER NOT NULL,
        captured_checkpoint TEXT NOT NULL,
        captured_generation INTEGER NOT NULL,
        record_count INTEGER NOT NULL CHECK (record_count >= 0),
        tombstone_count INTEGER NOT NULL CHECK (tombstone_count >= 0),
        root_fingerprint TEXT NOT NULL CHECK (length(root_fingerprint) = 64),
        captured_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_consistency_findings (
        finding_id TEXT PRIMARY KEY,
        verification_id TEXT NOT NULL REFERENCES local_consistency_runs (verification_id) ON DELETE RESTRICT,
        classification TEXT NOT NULL,
        severity TEXT NOT NULL,
        collection_id TEXT NULL,
        record_id TEXT NULL,
        explanation TEXT NOT NULL,
        recommended_action TEXT NOT NULL,
        safe_to_auto_reconcile INTEGER NOT NULL CHECK (safe_to_auto_reconcile IN (0, 1))
      );

      CREATE TABLE IF NOT EXISTS local_reconciliation_runs (
        plan_id TEXT PRIMARY KEY,
        verification_id TEXT NOT NULL REFERENCES local_consistency_runs (verification_id) ON DELETE RESTRICT,
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        requires_manual_review INTEGER NOT NULL CHECK (requires_manual_review IN (0, 1)),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_reconciliation_actions (
        action_id TEXT PRIMARY KEY,
        plan_id TEXT NOT NULL REFERENCES local_reconciliation_runs (plan_id) ON DELETE RESTRICT,
        kind TEXT NOT NULL,
        required_permission TEXT NOT NULL,
        reason TEXT NOT NULL,
        safe_auto_executable INTEGER NOT NULL CHECK (safe_auto_executable IN (0, 1)),
        target_service TEXT NOT NULL
      );
    `,
  },
  {
    id: '0015-virtual-device-registry',
    version: 15,
    name: 'Create local_virtual_devices and local_device_events tables for recoverable device restoration',
    sql: `
      CREATE TABLE IF NOT EXISTS local_virtual_devices (
        device_id TEXT PRIMARY KEY,
        replica_id TEXT NOT NULL UNIQUE,
        incarnation_id TEXT NOT NULL,
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        display_name TEXT NOT NULL CHECK (length(trim(display_name)) BETWEEN 1 AND 80),
        profile TEXT NOT NULL,
        configuration_version INTEGER NOT NULL DEFAULT 1 CHECK (configuration_version >= 1),
        configuration_json TEXT NOT NULL CHECK (length(configuration_json) <= 16384),
        registration_status TEXT NOT NULL CHECK (registration_status IN ('registered', 'retired')),
        transport_mode TEXT NOT NULL CHECK (transport_mode IN ('enabled', 'isolated')),
        execution_generation INTEGER NOT NULL DEFAULT 1 CHECK (execution_generation >= 1),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        retired_at TEXT NULL
      );

      CREATE TABLE IF NOT EXISTS local_device_events (
        event_id TEXT PRIMARY KEY,
        device_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        execution_generation INTEGER NOT NULL,
        correlation_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        occurred_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_device_events_occurred
        ON local_device_events (occurred_at DESC);
    `,
  },
  {
    id: '0016-topology-layouts',
    version: 16,
    name: 'Create local_topology_layouts table for versioned presentation coordinates',
    sql: `
      CREATE TABLE IF NOT EXISTS local_topology_layouts (
        layout_id TEXT PRIMARY KEY,
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
        format_version INTEGER NOT NULL CHECK (format_version = 1),
        revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
        layout_mode TEXT NOT NULL CHECK (
          layout_mode IN ('manual', 'layered-horizontal', 'layered-vertical', 'radial')
        ),
        nodes_json TEXT NOT NULL CHECK (length(nodes_json) <= 131072),
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_topology_layouts_scope
        ON local_topology_layouts (workspace_id, project_id, updated_at DESC);
    `,
  },
  {
    id: '0017-network-condition-policies',
    version: 17,
    name: 'Create local_network_policies and local_fault_decisions tables for reproducible fault configs',
    sql: `
      CREATE TABLE IF NOT EXISTS local_network_policies (
        policy_id TEXT PRIMARY KEY,
        device_id TEXT NOT NULL UNIQUE,
        version INTEGER NOT NULL CHECK (version = 1),
        revision INTEGER NOT NULL DEFAULT 1 CHECK (revision >= 1),
        name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
        enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
        blackout INTEGER NOT NULL CHECK (blackout IN (0, 1)),
        seed TEXT NOT NULL CHECK (length(seed) BETWEEN 1 AND 128),
        policy_json TEXT NOT NULL CHECK (length(policy_json) <= 16384),
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_fault_decisions (
        decision_id TEXT PRIMARY KEY,
        execution_id TEXT NOT NULL,
        device_id TEXT NOT NULL,
        correlation_id TEXT NOT NULL,
        policy_version INTEGER NOT NULL,
        direction TEXT NOT NULL CHECK (direction IN ('outbound', 'inbound')),
        outcome TEXT NOT NULL,
        injected_delay_ms INTEGER NOT NULL DEFAULT 0,
        copy_index INTEGER NOT NULL DEFAULT 0,
        seed TEXT NOT NULL,
        reason TEXT NOT NULL,
        observed_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_fault_decisions_observed
        ON local_fault_decisions (observed_at DESC);
    `,
  },
  {
    id: '0018-chaos-scenarios-and-reports',
    version: 18,
    name: 'Create local_chaos_scenarios and local_experiment_reports tables for immutable revisions and reports',
    sql: `
      CREATE TABLE IF NOT EXISTS local_chaos_scenarios (
        scenario_id TEXT NOT NULL,
        revision INTEGER NOT NULL CHECK (revision >= 1),
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
        lifecycle TEXT NOT NULL CHECK (lifecycle IN ('draft', 'validated', 'published', 'archived')),
        scenario_json TEXT NOT NULL CHECK (length(scenario_json) <= 131072),
        updated_at TEXT NOT NULL,
        PRIMARY KEY (scenario_id, revision)
      );

      CREATE TABLE IF NOT EXISTS local_experiment_reports (
        run_id TEXT PRIMARY KEY,
        scenario_id TEXT NOT NULL,
        scenario_revision INTEGER NOT NULL,
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        plan_fingerprint TEXT NOT NULL CHECK (length(plan_fingerprint) = 64),
        execution_mode TEXT NOT NULL,
        lifecycle TEXT NOT NULL,
        verdict TEXT NOT NULL,
        report_json TEXT NOT NULL CHECK (length(report_json) <= 131072),
        completed_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_experiment_reports_completed
        ON local_experiment_reports (completed_at DESC);
    `,
  },
  {
    id: '0019-datasets-and-domain-ledger',
    version: 19,
    name: 'Create local schema versions, inventory movements, double-entry journal tables, snapshots, and bulk jobs',
    sql: `
      CREATE TABLE IF NOT EXISTS local_collection_schemas (
        collection_id TEXT NOT NULL,
        schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
        workspace_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        domain_type TEXT NOT NULL,
        lifecycle TEXT NOT NULL CHECK (lifecycle IN ('draft', 'validated', 'published', 'deprecated', 'archived')),
        schema_json TEXT NOT NULL CHECK (length(schema_json) <= 131072),
        published_at TEXT NULL,
        PRIMARY KEY (collection_id, schema_version)
      );

      CREATE TABLE IF NOT EXISTS local_inventory_movements (
        movement_id TEXT PRIMARY KEY,
        operation_id TEXT NOT NULL,
        command_type TEXT NOT NULL,
        product_id TEXT NOT NULL,
        warehouse_id TEXT NOT NULL,
        quantity_delta INTEGER NOT NULL,
        transfer_group_id TEXT NULL,
        reverses_movement_id TEXT NULL,
        reason TEXT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_local_inv_movements_pos
        ON local_inventory_movements (product_id, warehouse_id, created_at ASC);

      CREATE TABLE IF NOT EXISTS local_journal_transactions (
        transaction_id TEXT PRIMARY KEY,
        operation_id TEXT NOT NULL UNIQUE,
        currency TEXT NOT NULL CHECK (length(currency) = 3),
        description TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('posted', 'reversed')),
        reverses_transaction_id TEXT NULL,
        posted_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_journal_entries (
        entry_id TEXT PRIMARY KEY,
        transaction_id TEXT NOT NULL REFERENCES local_journal_transactions (transaction_id) ON DELETE RESTRICT,
        account_id TEXT NOT NULL,
        direction TEXT NOT NULL CHECK (direction IN ('debit', 'credit')),
        amount_minor TEXT NOT NULL CHECK (length(amount_minor) BETWEEN 1 AND 30)
      );

      CREATE TABLE IF NOT EXISTS local_dataset_snapshots (
        snapshot_id TEXT PRIMARY KEY,
        dataset_id TEXT NOT NULL,
        collection_id TEXT NOT NULL,
        schema_version INTEGER NOT NULL CHECK (schema_version >= 1),
        consistency_boundary TEXT NOT NULL CHECK (consistency_boundary IN ('device_local', 'authoritative_checkpoint')),
        record_count INTEGER NOT NULL CHECK (record_count >= 0),
        checksum_sha256 TEXT NOT NULL CHECK (length(checksum_sha256) = 64),
        snapshot_json TEXT NOT NULL CHECK (length(snapshot_json) <= 524288),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS local_bulk_jobs (
        job_id TEXT PRIMARY KEY,
        atomicity_mode TEXT NOT NULL,
        lifecycle TEXT NOT NULL,
        total_items INTEGER NOT NULL CHECK (total_items >= 0),
        committed_count INTEGER NOT NULL CHECK (committed_count >= 0),
        rejected_count INTEGER NOT NULL CHECK (rejected_count >= 0),
        snapshot_json TEXT NOT NULL CHECK (length(snapshot_json) <= 131072),
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    id: '0020-local-encryption-config',
    version: 20,
    name: 'Create local_encryption_config metadata table for payload AES-256-GCM encryption',
    sql: `
      CREATE TABLE IF NOT EXISTS local_encryption_config (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        key_id TEXT NOT NULL,
        algorithm TEXT NOT NULL CHECK (algorithm = 'A256GCM'),
        kdf TEXT NOT NULL CHECK (kdf = 'PBKDF2-SHA256'),
        kdf_iterations INTEGER NOT NULL CHECK (kdf_iterations >= 100000),
        salt_b64 TEXT NOT NULL,
        wrap_iv_b64 TEXT NOT NULL,
        wrapped_key_b64 TEXT NOT NULL,
        canary_iv_b64 TEXT NOT NULL,
        canary_ct_b64 TEXT NOT NULL,
        enabled_at TEXT NOT NULL,
        rotated_at TEXT NULL
      );
    `,
  },
  {
    id: '0021-crdt-command-fingerprint',
    version: 21,
    name: 'Bind new CRDT command receipts to the canonical command payload',
    sql: 'ALTER TABLE local_crdt_commands ADD COLUMN command_sha256 TEXT CHECK (command_sha256 IS NULL OR length(command_sha256) = 64);',
  },
];
