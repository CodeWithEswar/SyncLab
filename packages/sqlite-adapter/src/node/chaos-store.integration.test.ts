import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ChaosExperimentRunner,
  FLAGSHIP_PROJECT_ID,
  FLAGSHIP_SCENARIOS,
  FLAGSHIP_WORKSPACE_ID,
  compileChaosScenario,
} from '@synclab/core';
import { NodeSqliteAdapter } from './node-sqlite-adapter.js';
import { NodeSqliteChaosStore } from './node-chaos-store.js';

describe('Phase 24: SQLite WAL chaos scenario & report persistence', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  it('persists immutable scenario revisions and experiment reports across WAL reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'synclab-chaos24-'));
    dirs.push(dir);
    const scope = {
      accountId: '00000000-0000-4000-8000-000000000010',
      workspaceId: FLAGSHIP_WORKSPACE_ID,
      projectId: FLAGSHIP_PROJECT_ID,
      deviceId: 'chaos-lab',
      isGuest: false,
    };

    const scenario = FLAGSHIP_SCENARIOS[0];
    if (!scenario) throw new Error('Expected flagship scenario');
    const plan = await compileChaosScenario(scenario, {
      authorizedDeviceIds: new Set(scenario.targetDeviceIds),
      expectedWorkspaceId: FLAGSHIP_WORKSPACE_ID,
      expectedProjectId: FLAGSHIP_PROJECT_ID,
    });
    const runner = new ChaosExperimentRunner();
    const report = runner.finalizeReport({
      runId: 'run-wal-1',
      scenarioName: scenario.name,
      hypothesis: scenario.hypothesis,
      plan,
      executionGeneration: 1,
      executedActionIds: plan.orderedActions.map((a) => a.actionId),
      cancelledActionIds: [],
      evidence: {
        coveredOperationCount: 2,
        authoritativeEffectCount: 2,
        lostTransactionCount: 0,
        replicasConverged: true,
        finalInventoryValue: 70,
        remainingFaultOverlayCount: 0,
      },
      cancelled: false,
      startedAt: '2026-12-28T12:00:00Z',
      completedAt: '2026-12-28T12:01:00Z',
    });

    const a1 = new NodeSqliteAdapter({ mode: 'node-file', rootDir: dir, scope });
    a1.open();
    try {
      const store = new NodeSqliteChaosStore(a1, () => a1.createMutationStore());
      store.saveScenarioRevision(scenario);
      store.persistReport(report);
    } finally {
      a1.close();
    }

    const a2 = new NodeSqliteAdapter({ mode: 'node-file', rootDir: dir, scope });
    a2.open();
    try {
      const reports = new NodeSqliteChaosStore(a2, () => a2.createMutationStore()).listReports();
      expect(reports.length).toBe(1);
      expect(reports[0]?.verdict).toBe('passed');
      expect(reports[0]?.planFingerprint).toBe(plan.planFingerprint);
    } finally {
      a2.close();
    }
  });
});
