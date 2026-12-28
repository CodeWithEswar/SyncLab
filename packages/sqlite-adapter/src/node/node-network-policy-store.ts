import type { DatabaseSync } from 'node:sqlite';
import {
  validateNetworkPolicy,
  type FaultDecisionRecord,
  type NetworkConditionPolicy,
} from '@synclab/core';
import type { NodeSqliteAdapter } from './node-sqlite-adapter.js';

/**
 * Durable SQLite store for versioned network fault policies and decision evidence (`NET-023`, `NET-030`).
 * Never persists timers, Promise handles, or credentials.
 */
export class NodeSqliteNetworkPolicyStore {
  constructor(
    private readonly adapter: NodeSqliteAdapter,
    private readonly getDb: () => DatabaseSync,
  ) {}

  public savePolicy(policy: NetworkConditionPolicy, updatedAt = new Date().toISOString()): void {
    const valid = validateNetworkPolicy(policy);
    this.adapter.transaction(() => {
      this.getDb()
        .prepare(
          `INSERT INTO local_network_policies (
             policy_id, device_id, version, revision, name, enabled, blackout, seed, policy_json, updated_at
           ) VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (device_id) DO UPDATE SET
             policy_id = excluded.policy_id,
             revision = excluded.revision,
             name = excluded.name,
             enabled = excluded.enabled,
             blackout = excluded.blackout,
             seed = excluded.seed,
             policy_json = excluded.policy_json,
             updated_at = excluded.updated_at`,
        )
        .run(
          valid.policyId,
          valid.deviceId,
          valid.revision,
          valid.name,
          valid.enabled ? 1 : 0,
          valid.blackout ? 1 : 0,
          valid.seed,
          JSON.stringify(valid),
          updatedAt,
        );
    });
  }

  public loadPolicy(deviceId: string): NetworkConditionPolicy | null {
    const row = this.getDb()
      .prepare('SELECT policy_json FROM local_network_policies WHERE device_id = ? LIMIT 1')
      .get(deviceId) as { policy_json: string } | undefined;
    if (!row) return null;
    return validateNetworkPolicy(JSON.parse(row.policy_json) as NetworkConditionPolicy);
  }

  public appendDecision(decision: FaultDecisionRecord): void {
    this.getDb()
      .prepare(
        `INSERT INTO local_fault_decisions (
           decision_id, execution_id, device_id, correlation_id, policy_version,
           direction, outcome, injected_delay_ms, copy_index, seed, reason, observed_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        decision.decisionId,
        decision.executionId,
        decision.deviceId,
        decision.correlationId,
        decision.policyVersion,
        decision.direction,
        decision.outcome,
        decision.injectedDelayMs,
        decision.copyIndex,
        decision.seed,
        decision.reason,
        decision.observedAt,
      );
  }

  public listDecisions(limit = 50): readonly FaultDecisionRecord[] {
    const rows = this.getDb()
      .prepare('SELECT * FROM local_fault_decisions ORDER BY observed_at DESC LIMIT ?')
      .all(limit) as Record<string, unknown>[];

    return rows.map((r) => ({
      decisionId: String(r['decision_id']),
      executionId: String(r['execution_id']),
      deviceId: String(r['device_id']),
      correlationId: String(r['correlation_id']),
      policyVersion: Number(r['policy_version']),
      direction: String(r['direction']) as FaultDecisionRecord['direction'],
      outcome: String(r['outcome']) as FaultDecisionRecord['outcome'],
      injectedDelayMs: Number(r['injected_delay_ms']),
      copyIndex: Number(r['copy_index']),
      seed: String(r['seed']),
      reason: String(r['reason']),
      observedAt: String(r['observed_at']),
    }));
  }
}
