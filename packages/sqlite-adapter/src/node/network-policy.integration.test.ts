import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { NETWORK_PRESETS_V1 } from '@synclab/core';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { NodeSqliteNetworkPolicyStore } from './node-network-policy-store.js';

const WS = '00000000-0000-4000-8000-000000000001';
const PROJ = '00000000-0000-4000-8000-000000000002';
const ACCT = '00000000-0000-4000-8000-000000000010';

describe('Phase 23: SQLite WAL network policy & decision persistence', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('persists validated policy configs & fault decision records across WAL reopen', () => {
    const dir = mkdtempSync(join(tmpdir(), 'synclab-net23-'));
    dirs.push(dir);
    const scope = {
      accountId: ACCT,
      workspaceId: WS,
      projectId: PROJ,
      deviceId: 'dev-b',
      isGuest: false,
    };
    const preset = NETWORK_PRESETS_V1[1];
    if (!preset) throw new Error('Expected preset');

    const a1 = new NodeSqliteAdapter({ mode: 'node-file', rootDir: dir, scope });
    a1.open();
    try {
      const store = new NodeSqliteNetworkPolicyStore(a1, () => a1.createMutationStore());
      store.savePolicy({
        policyId: 'pol-b',
        version: 1,
        revision: 1,
        deviceId: 'dev-b',
        name: preset.name,
        enabled: true,
        seed: 'repro-seed-1',
        outbound: preset.outbound,
        inbound: preset.inbound,
        blackout: false,
        timeoutMs: preset.timeoutMs,
        clockOffsetMs: 0,
      });
      store.appendDecision({
        decisionId: 'dec-1',
        executionId: 'exec-1',
        deviceId: 'dev-b',
        correlationId: 'op-1',
        policyVersion: 1,
        direction: 'inbound',
        outcome: 'response_suppressed',
        injectedDelayMs: 0,
        copyIndex: 0,
        seed: 'repro-seed-1',
        reason: 'Suppressed after commit.',
        observedAt: '2026-12-28T12:00:00Z',
      });
    } finally {
      a1.close();
    }

    const a2 = new NodeSqliteAdapter({ mode: 'node-file', rootDir: dir, scope });
    a2.open();
    try {
      const store = new NodeSqliteNetworkPolicyStore(a2, () => a2.createMutationStore());
      expect(store.loadPolicy('dev-b')?.seed).toBe('repro-seed-1');
      expect(store.listDecisions()[0]?.outcome).toBe('response_suppressed');
    } finally {
      a2.close();
    }
  });
});
