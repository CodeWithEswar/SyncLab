import { describe, expect, it } from 'vitest';
import {
  TOPOLOGY_OPERATIONS,
  getOperationsForTarget,
  parseTopologyCommand,
} from '../features/playground/topology-console';

describe('Topology execution console registry', () => {
  it('accepts allowlisted SyncLab commands for matching target kinds', () => {
    const inspect = parseTopologyCommand('device inspect', 'device');
    expect(inspect.ok).toBe(true);
    if (inspect.ok) expect(inspect.spec.id).toBe('device.inspect');

    const health = parseTopologyCommand('health check', 'service');
    expect(health.ok).toBe(true);
    if (health.ok) expect(health.spec.id).toBe('health.check');
  });

  it('rejects arbitrary shell, SQL, and invalid target combinations', () => {
    expect(parseTopologyCommand('rm -rf /', 'device').ok).toBe(false);
    expect(parseTopologyCommand('SELECT * FROM users', 'service').ok).toBe(false);
    expect(parseTopologyCommand('eval(1+1)', 'device').ok).toBe(false);
    expect(parseTopologyCommand('device disconnect', 'service').ok).toBe(false);
    expect(parseTopologyCommand('', 'device').ok).toBe(false);
  });

  it('filters operations cleanly by target type', () => {
    const deviceOps = getOperationsForTarget('device');
    const serviceOps = getOperationsForTarget('service');
    expect(deviceOps.length).toBe(TOPOLOGY_OPERATIONS.length);
    expect(serviceOps.every((op) => op.targetKinds.includes('service'))).toBe(true);
    expect(serviceOps.some((op) => op.id === 'health.check')).toBe(true);
    expect(serviceOps.some((op) => op.id === 'device.disconnect')).toBe(false);
  });
});
