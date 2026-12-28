export interface LocalMigration {
  readonly id: string;
  readonly version: number;
  readonly name: string;
  readonly sql: string;
}

export const LOCAL_SCHEMA_VERSION = 9;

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
];
