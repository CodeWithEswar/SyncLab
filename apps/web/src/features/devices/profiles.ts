import type { DeviceConfigurationV1, DeviceProfile } from '@synclab/core';
export const profiles: DeviceProfile[] = [
  'desktop',
  'laptop',
  'mobile',
  'tablet',
  'server',
  'custom',
];
export const defaults: DeviceConfigurationV1 = {
  configurationVersion: 1,
  displayName: '',
  profile: 'desktop',
  description: '',
  initialTransportMode: 'enabled',
  maxQueuedOperations: 500,
  autoSyncEnabled: false,
};
