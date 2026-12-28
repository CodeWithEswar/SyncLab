import type { DatabaseSync } from 'node:sqlite';
import type {
  DeviceConfigurationV1,
  DeviceLifecycleEvent,
  DeviceProfile,
  DeviceRegistrationDimension,
  DeviceTransportDimension,
  VirtualDeviceIdentity,
} from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

export interface PersistedVirtualDeviceRow {
  readonly identity: VirtualDeviceIdentity;
  readonly config: DeviceConfigurationV1;
  readonly registrationStatus: DeviceRegistrationDimension;
  readonly transportMode: DeviceTransportDimension;
  readonly executionGeneration: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly retiredAt: string | null;
}

/**
 * Durable SQLite registry for virtual devices and lifecycle audit events (`DEV-008`, `DEV-029`, `DEV-035`).
 * Enables safe restoration across reloads without silently reinitializing missing databases.
 */
export class NodeSqliteDeviceRegistryStore {
  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  public upsertDevice(input: {
    readonly identity: VirtualDeviceIdentity;
    readonly config: DeviceConfigurationV1;
    readonly registrationStatus: DeviceRegistrationDimension;
    readonly transportMode: DeviceTransportDimension;
    readonly executionGeneration: number;
    readonly createdAt: string;
    readonly updatedAt: string;
    readonly retiredAt: string | null;
  }): void {
    this.adapter.transaction(() => {
      this.getDb()
        .prepare(
          `INSERT INTO local_virtual_devices (
             device_id, replica_id, incarnation_id, workspace_id, project_id,
             display_name, profile, configuration_version, configuration_json,
             registration_status, transport_mode, execution_generation,
             created_at, updated_at, retired_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (device_id) DO UPDATE SET
             display_name = excluded.display_name,
             profile = excluded.profile,
             configuration_json = excluded.configuration_json,
             registration_status = excluded.registration_status,
             transport_mode = excluded.transport_mode,
             execution_generation = excluded.execution_generation,
             updated_at = excluded.updated_at,
             retired_at = excluded.retired_at`,
        )
        .run(
          input.identity.deviceId,
          input.identity.replicaId,
          input.identity.incarnationId,
          input.identity.workspaceId,
          input.identity.projectId,
          input.config.displayName,
          input.config.profile,
          input.config.configurationVersion,
          JSON.stringify(input.config),
          input.registrationStatus,
          input.transportMode,
          input.executionGeneration,
          input.createdAt,
          input.updatedAt,
          input.retiredAt,
        );
    });
  }

  public appendEvent(event: DeviceLifecycleEvent): void {
    this.getDb()
      .prepare(
        `INSERT INTO local_device_events (
           event_id, device_id, event_type, execution_generation,
           correlation_id, summary, occurred_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        event.eventId,
        event.deviceId,
        event.eventType,
        event.executionGeneration,
        event.correlationId,
        event.summary,
        event.occurredAt,
      );
  }

  public listDevices(): readonly PersistedVirtualDeviceRow[] {
    const rows = this.getDb()
      .prepare(
        'SELECT * FROM local_virtual_devices WHERE workspace_id = ? AND project_id = ? ORDER BY created_at ASC',
      )
      .all(this.adapter.scope.workspaceId, this.adapter.scope.projectId) as Record<
      string,
      unknown
    >[];

    return rows.map((r) => ({
      identity: {
        deviceId: String(r['device_id']),
        replicaId: String(r['replica_id']),
        incarnationId: String(r['incarnation_id']),
        workspaceId: String(r['workspace_id']),
        projectId: String(r['project_id']),
      },
      config: JSON.parse(String(r['configuration_json'])) as DeviceConfigurationV1,
      registrationStatus: String(r['registration_status']) as DeviceRegistrationDimension,
      transportMode: String(r['transport_mode']) as DeviceTransportDimension,
      executionGeneration: Number(r['execution_generation']),
      createdAt: String(r['created_at']),
      updatedAt: String(r['updated_at']),
      retiredAt: r['retired_at'] === null ? null : String(r['retired_at']),
    }));
  }

  public listEvents(limit = 50): readonly DeviceLifecycleEvent[] {
    const rows = this.getDb()
      .prepare('SELECT * FROM local_device_events ORDER BY occurred_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];

    return rows.map((r) => ({
      eventId: String(r['event_id']),
      deviceId: String(r['device_id']),
      eventType: String(r['event_type']) as DeviceLifecycleEvent['eventType'],
      workspaceId: this.adapter.scope.workspaceId,
      projectId: this.adapter.scope.projectId,
      executionGeneration: Number(r['execution_generation']),
      correlationId: String(r['correlation_id']),
      summary: String(r['summary']),
      occurredAt: String(r['occurred_at']),
    }));
  }
}

export type { DeviceProfile };
