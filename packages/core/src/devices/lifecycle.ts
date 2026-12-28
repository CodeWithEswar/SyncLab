import type { DeviceLifecycleState } from './contracts.js';

/**
 * Explicit legal transition table for the virtual device lifecycle (`DEV-010`).
 * React components cannot assign arbitrary states directly.
 */
export const DEVICE_LIFECYCLE_TRANSITIONS: Readonly<
  Record<DeviceLifecycleState, readonly DeviceLifecycleState[]>
> = {
  registered: ['provisioning', 'initializing', 'retiring'],
  provisioning: ['initializing', 'failed', 'retiring'],
  initializing: ['ready', 'degraded', 'failed', 'stopping', 'retiring'],
  ready: ['starting', 'running', 'stopping', 'stopped', 'recovering', 'retiring'],
  starting: ['running', 'degraded', 'failed', 'stopping'],
  running: ['pausing', 'paused', 'stopping', 'restarting', 'recovering', 'degraded', 'failed'],
  pausing: ['paused', 'stopping', 'failed'],
  paused: ['running', 'stopping', 'restarting', 'recovering', 'retiring'],
  stopping: ['stopped', 'failed'],
  stopped: ['starting', 'initializing', 'recovering', 'restarting', 'retiring'],
  restarting: ['initializing', 'recovering', 'running', 'failed'],
  recovering: ['ready', 'running', 'degraded', 'failed', 'stopped'],
  degraded: ['recovering', 'running', 'paused', 'stopping', 'failed', 'retiring'],
  failed: ['recovering', 'restarting', 'stopped', 'retiring'],
  retiring: ['retired', 'failed'],
  retired: [],
};

export function canTransitionDeviceLifecycle(
  from: DeviceLifecycleState,
  to: DeviceLifecycleState,
): boolean {
  return DEVICE_LIFECYCLE_TRANSITIONS[from].includes(to);
}

export function assertDeviceLifecycleTransition(
  from: DeviceLifecycleState,
  to: DeviceLifecycleState,
): void {
  if (!canTransitionDeviceLifecycle(from, to)) {
    throw new Error(`Illegal virtual device lifecycle transition: "${from}" -> "${to}".`);
  }
}

export function isRuntimeActiveState(state: DeviceLifecycleState): boolean {
  return (
    state === 'starting' ||
    state === 'running' ||
    state === 'pausing' ||
    state === 'paused' ||
    state === 'restarting' ||
    state === 'recovering'
  );
}
