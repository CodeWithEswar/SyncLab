import { FORBIDDEN_DIFF_KEYS } from '@synclab/algorithms';
import type {
  DeviceConfigurationV1,
  DeviceProfile,
  DeviceTemplateV1,
  VirtualDeviceIdentity,
} from './contracts.js';

const FORBIDDEN_TEMPLATE_KEYS = [
  'token',
  'accessToken',
  'refreshToken',
  'password',
  'secret',
  'apiKey',
  'serviceRoleKey',
  'deviceId',
  'replicaId',
  'incarnationId',
  'operationId',
  'checkpoint',
  'filePath',
  'dbPath',
] as const;

const VALID_PROFILES: ReadonlySet<DeviceProfile> = new Set([
  'desktop',
  'laptop',
  'mobile',
  'tablet',
  'server',
  'custom',
]);

export const BUILTIN_DEVICE_TEMPLATES: readonly DeviceTemplateV1[] = [
  {
    templateId: 'tpl-desktop-workstation',
    configurationVersion: 1,
    name: 'Desktop Workstation',
    displayNamePattern: 'Desktop',
    description: 'Primary workstation profile with automatic sync enabled.',
    profile: 'desktop',
    initialTransportMode: 'enabled',
    maxQueuedOperations: 500,
    autoSyncEnabled: true,
  },
  {
    templateId: 'tpl-laptop-roaming',
    configurationVersion: 1,
    name: 'Roaming Laptop',
    displayNamePattern: 'Laptop',
    description: 'Intermittent-connectivity laptop profile.',
    profile: 'laptop',
    initialTransportMode: 'enabled',
    maxQueuedOperations: 500,
    autoSyncEnabled: true,
  },
  {
    templateId: 'tpl-mobile-offline',
    configurationVersion: 1,
    name: 'Mobile Field Client',
    displayNamePattern: 'Mobile',
    description: 'Starts intentionally isolated for offline-first workflows.',
    profile: 'mobile',
    initialTransportMode: 'isolated',
    maxQueuedOperations: 250,
    autoSyncEnabled: true,
  },
];

/**
 * Generates cryptographically random, scope-bound virtual device identities (`DEV-001`, `DEV-008`).
 * Never derived from display names, array indices, or tab order (`DEV-002`).
 */
export function allocateDeviceIdentity(scope: {
  readonly workspaceId: string;
  readonly projectId: string;
}): VirtualDeviceIdentity {
  const deviceId = globalThis.crypto.randomUUID();
  const incarnationId = globalThis.crypto.randomUUID();
  const replicaId = `rep-${deviceId.slice(0, 12)}`;
  return {
    deviceId,
    replicaId,
    incarnationId,
    workspaceId: scope.workspaceId,
    projectId: scope.projectId,
  };
}

/**
 * Validates versioned device templates and rejects forbidden secrets, credentials,
 * active identities, live checkpoints, and filesystem paths (`DEV-033`, `DEV-034`).
 */
export function validateDeviceTemplate(raw: unknown): DeviceTemplateV1 {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Device template must be a plain object.');
  }
  const obj = raw as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_DIFF_KEYS.has(key)) {
      throw new Error(`Forbidden prototype key "${key}" in device template.`);
    }
    if ((FORBIDDEN_TEMPLATE_KEYS as readonly string[]).includes(key)) {
      throw new Error(
        `Forbidden secret/identity field "${key}" rejected in device template (DEV-033).`,
      );
    }
  }

  const profile = obj['profile'] as DeviceProfile;
  if (!VALID_PROFILES.has(profile)) {
    throw new Error(`Unsupported device profile "${String(obj['profile'])}".`);
  }
  const name = obj['name'];
  const pattern = obj['displayNamePattern'];
  const maxQ = obj['maxQueuedOperations'];
  const mode = obj['initialTransportMode'];

  if (typeof name !== 'string' || name.trim().length === 0 || name.length > 80) {
    throw new Error('Template name must be 1..80 characters.');
  }
  if (typeof pattern !== 'string' || pattern.trim().length === 0 || pattern.length > 60) {
    throw new Error('Template displayNamePattern must be 1..60 characters.');
  }
  if (mode !== 'enabled' && mode !== 'isolated') {
    throw new Error('initialTransportMode must be "enabled" or "isolated".');
  }
  if (typeof maxQ !== 'number' || !Number.isInteger(maxQ) || maxQ < 10 || maxQ > 10_000) {
    throw new Error('maxQueuedOperations must be an integer between 10 and 10,000.');
  }
  if (obj['configurationVersion'] !== 1) {
    throw new Error('Unsupported device template configurationVersion (expected 1).');
  }

  return {
    templateId:
      typeof obj['templateId'] === 'string' && obj['templateId'].length > 0
        ? obj['templateId']
        : `tpl-${globalThis.crypto.randomUUID().slice(0, 8)}`,
    configurationVersion: 1,
    name: name.trim(),
    displayNamePattern: pattern.trim(),
    description: typeof obj['description'] === 'string' ? obj['description'].slice(0, 300) : '',
    profile,
    initialTransportMode: mode,
    maxQueuedOperations: maxQ,
    autoSyncEnabled: obj['autoSyncEnabled'] !== false,
  };
}

export function validateDeviceConfiguration(raw: unknown): DeviceConfigurationV1 {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new Error('Device configuration must be a plain object.');
  }
  const obj = raw as Record<string, unknown>;
  const displayName = obj['displayName'];
  if (
    typeof displayName !== 'string' ||
    displayName.trim().length === 0 ||
    displayName.length > 80
  ) {
    throw new Error('displayName must be 1..80 characters.');
  }
  const profile = obj['profile'] as DeviceProfile;
  if (!VALID_PROFILES.has(profile)) {
    throw new Error(`Unsupported device profile "${String(obj['profile'])}".`);
  }
  const mode = obj['initialTransportMode'];
  if (mode !== 'enabled' && mode !== 'isolated') {
    throw new Error('initialTransportMode must be "enabled" or "isolated".');
  }
  const maxQ = obj['maxQueuedOperations'];
  if (typeof maxQ !== 'number' || !Number.isInteger(maxQ) || maxQ < 10 || maxQ > 10_000) {
    throw new Error('maxQueuedOperations must be an integer between 10 and 10,000.');
  }
  return {
    configurationVersion: 1,
    displayName: displayName.trim(),
    description: typeof obj['description'] === 'string' ? obj['description'].slice(0, 300) : '',
    profile,
    initialTransportMode: mode,
    maxQueuedOperations: maxQ,
    autoSyncEnabled: obj['autoSyncEnabled'] !== false,
  };
}
