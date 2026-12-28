export type DeviceProfile = 'desktop' | 'laptop' | 'mobile' | 'tablet' | 'server' | 'custom';

export type DeviceLifecycleState =
  | 'registered'
  | 'provisioning'
  | 'initializing'
  | 'ready'
  | 'starting'
  | 'running'
  | 'pausing'
  | 'paused'
  | 'stopping'
  | 'stopped'
  | 'restarting'
  | 'recovering'
  | 'degraded'
  | 'failed'
  | 'retiring'
  | 'retired';

export type DeviceRegistrationDimension = 'registered' | 'retired';
export type DeviceStorageDimension = 'unopened' | 'opening' | 'ready' | 'degraded' | 'failed';
export type DeviceTransportDimension = 'enabled' | 'isolated';
export type DeviceReachabilityDimension = 'reachable' | 'unreachable' | 'unknown';
export type DeviceSyncDimension = 'idle' | 'pushing' | 'pulling' | 'waiting' | 'recovering';
export type DeviceConsistencyDimension = 'equivalent' | 'lagging' | 'divergent' | 'unknown';

export interface VirtualDeviceIdentity {
  readonly deviceId: string;
  readonly replicaId: string;
  readonly incarnationId: string;
  readonly workspaceId: string;
  readonly projectId: string;
}

export interface DeviceResourcePolicy {
  readonly defaultLabDevices: number;
  readonly maxRegisteredDevices: number;
  readonly maxActiveRuntimes: number;
  readonly maxQueuedOperationsPerDevice: number;
  readonly maxConcurrentRequestsPerDevice: number;
}

export const DEFAULT_DEVICE_RESOURCE_POLICY: DeviceResourcePolicy = {
  defaultLabDevices: 3,
  maxRegisteredDevices: 10,
  maxActiveRuntimes: 3,
  maxQueuedOperationsPerDevice: 500,
  maxConcurrentRequestsPerDevice: 2,
};

export interface DeviceConfigurationV1 {
  readonly configurationVersion: 1;
  readonly displayName: string;
  readonly description: string;
  readonly profile: DeviceProfile;
  readonly initialTransportMode: DeviceTransportDimension;
  readonly maxQueuedOperations: number;
  readonly autoSyncEnabled: boolean;
}

export interface DeviceTemplateV1 {
  readonly templateId: string;
  readonly configurationVersion: 1;
  readonly name: string;
  readonly displayNamePattern: string;
  readonly description: string;
  readonly profile: DeviceProfile;
  readonly initialTransportMode: DeviceTransportDimension;
  readonly maxQueuedOperations: number;
  readonly autoSyncEnabled: boolean;
}

export interface DeviceStateDimensions {
  readonly registration: DeviceRegistrationDimension;
  readonly runtime: DeviceLifecycleState;
  readonly storage: DeviceStorageDimension;
  readonly transport: DeviceTransportDimension;
  readonly reachability: DeviceReachabilityDimension;
  readonly synchronization: DeviceSyncDimension;
  readonly consistency: DeviceConsistencyDimension;
}

export interface DeviceDiagnosticsSnapshot {
  readonly identity: VirtualDeviceIdentity;
  readonly displayName: string;
  readonly profile: DeviceProfile;
  readonly executionGeneration: number;
  readonly dimensions: DeviceStateDimensions;
  readonly schemaVersion: number | null;
  readonly pendingOperationCount: number;
  readonly unknownOutcomeCount: number;
  readonly unresolvedConflictCount: number;
  readonly inboxCount: number;
  readonly localRecordCount: number;
  readonly durableCheckpoint: string | null;
  readonly lastVerifiedAt: string | null;
  readonly lastActivityAt: string;
  readonly lastError: string | null;
}

export type DeviceEventType =
  | 'device.registered'
  | 'device.initialization_started'
  | 'device.initialization_completed'
  | 'device.started'
  | 'device.paused'
  | 'device.resumed'
  | 'device.stopped'
  | 'device.restart_requested'
  | 'device.recovered'
  | 'device.transport_isolated'
  | 'device.transport_enabled'
  | 'device.configuration_updated'
  | 'device.clone_created'
  | 'device.retired'
  | 'device.storage_unavailable'
  | 'device.resource_limit_reached';

export interface DeviceLifecycleEvent {
  readonly eventId: string;
  readonly eventType: DeviceEventType;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly deviceId: string;
  readonly executionGeneration: number;
  readonly correlationId: string;
  readonly summary: string;
  readonly occurredAt: string;
}

export interface DeviceRetirementImpact {
  readonly deviceId: string;
  readonly pendingOperationCount: number;
  readonly unknownOutcomeCount: number;
  readonly unresolvedConflictCount: number;
  readonly hasUnsynchronizedWork: boolean;
  readonly requiresExplicitAck: boolean;
  readonly warnings: readonly string[];
}

export type DeviceCloneMode =
  'configuration-only' | 'authoritative-snapshot' | 'laboratory-dataset';
