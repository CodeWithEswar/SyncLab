import type { DatabaseSync } from 'node:sqlite';
import type { ChaosScenarioV1, ExperimentReport } from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

/**
 * Durable SQLite store for immutable scenario revisions and experiment reports (`CHAOS-005`, `CHAOS-025`).
 */
export class NodeSqliteChaosStore {
  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  public saveScenarioRevision(
    scenario: ChaosScenarioV1,
    updatedAt = new Date().toISOString(),
  ): void {
    if (
      scenario.workspaceId !== this.adapter.scope.workspaceId ||
      scenario.projectId !== this.adapter.scope.projectId
    ) {
      throw new Error('Cross-tenant scenario save prohibited (CHAOS-033).');
    }
    this.adapter.transaction(() => {
      this.getDb()
        .prepare(
          `INSERT INTO local_chaos_scenarios (
             scenario_id, revision, workspace_id, project_id, name, lifecycle, scenario_json, updated_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (scenario_id, revision) DO NOTHING`,
        )
        .run(
          scenario.scenarioId,
          scenario.revision,
          scenario.workspaceId,
          scenario.projectId,
          scenario.name,
          scenario.lifecycle,
          JSON.stringify(scenario),
          updatedAt,
        );
    });
  }

  public persistReport(report: ExperimentReport): void {
    this.adapter.transaction(() => {
      this.getDb()
        .prepare(
          `INSERT INTO local_experiment_reports (
             run_id, scenario_id, scenario_revision, workspace_id, project_id,
             plan_fingerprint, execution_mode, lifecycle, verdict, report_json, completed_at
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          report.runId,
          report.scenarioId,
          report.scenarioRevision,
          this.adapter.scope.workspaceId,
          this.adapter.scope.projectId,
          report.planFingerprint,
          report.executionMode,
          report.lifecycle,
          report.verdict,
          JSON.stringify(report),
          report.completedAt,
        );
    });
  }

  public listReports(limit = 30): readonly ExperimentReport[] {
    const rows = this.getDb()
      .prepare(
        'SELECT report_json FROM local_experiment_reports ORDER BY completed_at DESC LIMIT ?',
      )
      .all(limit) as { report_json: string }[];
    return rows.map((r) => JSON.parse(r.report_json) as ExperimentReport);
  }
}
