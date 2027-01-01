import { describe, expect, it } from 'vitest';
import {
  BUILTIN_DEVICE_TEMPLATES,
  BoundedTrafficEventBuffer,
  PresentationUndoStack,
  VirtualDeviceRuntimeManager,
  projectTopologyGraph,
  validateTopologyLayoutImport,
} from '../index.js';

const WS = '00000000-0000-4000-8000-000000000001';
const PROJ = '00000000-0000-4000-8000-000000000002';

describe('Phase 22: topology projection, bounded traffic buffer, validation & undo stack', () => {
  it('projects registered devices + real infrastructure with stable IDs and no dangling edges', () => {
    const mgr = new VirtualDeviceRuntimeManager({ workspaceId: WS, projectId: PROJ });
    const tpl = BUILTIN_DEVICE_TEMPLATES[0];
    if (!tpl) throw new Error('Expected template');
    const devices = mgr.provisionFromTemplate(tpl, 3);

    const proj = projectTopologyGraph({
      workspaceId: WS,
      projectId: PROJ,
      devices,
      apiReachable: true,
      realtimeEnabled: true,
    });

    // 3 devices + Transport Gate + Fastify API + PG + Realtime = 7 nodes
    expect(proj.nodes.length).toBe(7);
    expect(proj.nodes.find((n) => n.kind === 'authoritative-database')?.status).toBe('unknown');
    const device = devices[0];
    if (!device) throw new Error('Missing device');
    mgr.isolateTransport(device.identity.deviceId);
    const isolated = projectTopologyGraph({
      workspaceId: WS,
      projectId: PROJ,
      devices: mgr.listDevices(),
      databaseReady: false,
    });
    expect(isolated.nodes.find((n) => n.kind === 'authoritative-database')?.status).toBe(
      'unavailable',
    );
    expect(
      isolated.edges.find((e) => e.sourceNodeId === 'virtual-device:' + device.identity.deviceId)
        ?.state,
    ).toBe('isolated');
    expect(
      isolated.nodes.find((n) => n.resourceId === device.identity.deviceId)?.metadata['replicaId'],
    ).toBe(device.identity.replicaId);
    expect(
      projectTopologyGraph({ workspaceId: WS, projectId: 'other', devices }).nodes.some(
        (n) => n.kind === 'virtual-device',
      ),
    ).toBe(false);
    const nodeIds = new Set(proj.nodes.map((n) => n.id));
    for (const e of proj.edges) {
      expect(nodeIds.has(e.sourceNodeId)).toBe(true);
      expect(nodeIds.has(e.targetNodeId)).toBe(true);
    }

    // No unsupported peer-to-peer edges between devices (TOP-028)
    expect(
      proj.edges.some(
        (e) =>
          e.sourceNodeId.startsWith('virtual-device:') &&
          e.targetNodeId.startsWith('virtual-device:'),
      ),
    ).toBe(false);
  });

  it('enforces bounded traffic buffer with deduplication and pause without dropping domain state', () => {
    const buf = new BoundedTrafficEventBuffer(3);
    const mk = (id: string) => ({
      eventId: id,
      correlationId: `c-${id}`,
      workspaceId: WS,
      projectId: PROJ,
      deviceId: 'dev-1',
      executionGeneration: 1,
      direction: 'outbound' as const,
      operation: 'push' as const,
      stage: 'dispatched',
      outcome: 'ok' as const,
      summary: id,
      observedAt: '2026-12-28T00:00:00Z',
    });

    expect(buf.push(mk('1'))).toBe(true);
    expect(buf.push(mk('1'))).toBe(false); // duplicate suppressed
    buf.push(mk('2'));
    buf.push(mk('3'));
    buf.push(mk('4'));
    expect(buf.list().length).toBe(3);
    expect(buf.getDroppedCount()).toBe(1);

    buf.pause();
    expect(buf.push(mk('5'))).toBe(false);
    expect(buf.getDroppedCount()).toBe(2);
    buf.resume();
    expect(buf.push(mk('5'))).toBe(true);
  });

  it('validates layout imports strictly and supports bounded presentation undo/redo', () => {
    expect(() =>
      validateTopologyLayoutImport(
        JSON.stringify({
          formatVersion: 1,
          workspaceId: '00000000-0000-4000-8000-000000000099',
          projectId: PROJ,
          nodes: [],
        }),
        { workspaceId: WS, projectId: PROJ },
      ),
    ).toThrow(/Cross-tenant/);

    expect(() =>
      validateTopologyLayoutImport(
        JSON.stringify({
          formatVersion: 1,
          workspaceId: WS,
          projectId: PROJ,
          nodes: [{ nodeId: 'a', position: { x: null, y: 0 }, pinned: true, hidden: false }],
        }),
        { workspaceId: WS, projectId: PROJ },
      ),
    ).toThrow(/Invalid coordinates/);

    const valid = validateTopologyLayoutImport(
      JSON.stringify({
        formatVersion: 1,
        workspaceId: WS,
        projectId: PROJ,
        name: 'Saved View',
        layoutMode: 'manual',
        nodes: [
          { nodeId: 'virtual-device:1', position: { x: 100, y: 200 }, pinned: true, hidden: false },
        ],
      }),
      { workspaceId: WS, projectId: PROJ },
    );
    expect(valid.nodes.length).toBe(1);

    const stack = new PresentationUndoStack<string>(2);
    stack.record('s0');
    stack.record('s1');
    expect(stack.undo('s2')).toBe('s1');
    expect(stack.redo('s1')).toBe('s2');
  });
});
