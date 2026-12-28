import {
  type InvariantEvaluator,
  type InvariantEvaluationResult,
  runInvariantEvaluators,
} from '@synclab/algorithms';

export interface ConsistencyInvariantRecord {
  readonly recordId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly collectionId: string;
  readonly revision: bigint;
  readonly deletedAt: string | null;
  readonly payload: unknown;
}

export interface ConsistencyInvariantContext {
  readonly expectedWorkspaceId: string;
  readonly expectedProjectId: string;
  readonly knownCollectionIds: ReadonlySet<string>;
  readonly records: readonly ConsistencyInvariantRecord[];
  readonly checkpointSequence: bigint | null;
  readonly durableAppliedSequence: bigint | null;
  readonly collectionDomainHints?: Readonly<Record<string, 'inventory' | 'ledger' | 'generic'>>;
}

/**
 * Trusted built-in invariant evaluators (`CONS-033`).
 * Zero dynamic user JavaScript execution.
 */
export const BUILTIN_CONSISTENCY_INVARIANTS: readonly InvariantEvaluator<ConsistencyInvariantContext>[] =
  [
    {
      invariantId: 'inv.unique-record-identity',
      description: 'Every record ID within a collection must be unique.',
      scope: 'collection',
      severity: 'critical',
      evaluate(ctx) {
        const seen = new Set<string>();
        const dups: string[] = [];
        for (const r of ctx.records) {
          const key = `${r.collectionId}:${r.recordId}`;
          if (seen.has(key)) dups.push(r.recordId);
          seen.add(key);
        }
        return {
          invariantId: 'inv.unique-record-identity',
          description: 'Every record ID within a collection must be unique.',
          scope: 'collection',
          severity: 'critical',
          status: dups.length === 0 ? 'passed' : 'failed',
          evidence:
            dups.length === 0
              ? `Verified ${ctx.records.length} record(s) with unique identities.`
              : `Duplicate record ID(s): ${dups.slice(0, 10).join(', ')}.`,
          relatedRecordIds: dups.slice(0, 20),
          remediation: 'Investigate duplicate record persistence and run integrity diagnostics.',
        };
      },
    },
    {
      invariantId: 'inv.tenant-ownership',
      description: 'All records must belong to the authorized workspace and project scope.',
      scope: 'project',
      severity: 'critical',
      evaluate(ctx) {
        const bad = ctx.records
          .filter(
            (r) =>
              r.workspaceId !== ctx.expectedWorkspaceId || r.projectId !== ctx.expectedProjectId,
          )
          .map((r) => r.recordId);
        return {
          invariantId: 'inv.tenant-ownership',
          description: 'All records must belong to the authorized workspace and project scope.',
          scope: 'project',
          severity: 'critical',
          status: bad.length === 0 ? 'passed' : 'failed',
          evidence:
            bad.length === 0
              ? 'All captured records match expected tenant scope.'
              : `${bad.length} record(s) violate tenant scope boundaries.`,
          relatedRecordIds: bad.slice(0, 20),
          remediation: 'Block access immediately and audit tenant isolation policies.',
        };
      },
    },
    {
      invariantId: 'inv.valid-collection-reference',
      description: 'Every record must reference a registered collection.',
      scope: 'project',
      severity: 'high',
      evaluate(ctx) {
        const bad = ctx.records
          .filter((r) => !ctx.knownCollectionIds.has(r.collectionId))
          .map((r) => r.recordId);
        return {
          invariantId: 'inv.valid-collection-reference',
          description: 'Every record must reference a registered collection.',
          scope: 'project',
          severity: 'high',
          status: bad.length === 0 ? 'passed' : 'failed',
          evidence:
            bad.length === 0
              ? 'All records reference known collections.'
              : `${bad.length} orphaned record(s) reference missing collections.`,
          relatedRecordIds: bad.slice(0, 20),
          remediation: 'Re-run snapshot bootstrap or inspect local schema integrity.',
        };
      },
    },
    {
      invariantId: 'inv.checkpoint-not-ahead-of-durable',
      description: 'Local durable checkpoint must not exceed durably applied change sequence.',
      scope: 'replica',
      severity: 'critical',
      evaluate(ctx) {
        if (ctx.checkpointSequence === null || ctx.durableAppliedSequence === null) {
          return {
            invariantId: 'inv.checkpoint-not-ahead-of-durable',
            description:
              'Local durable checkpoint must not exceed durably applied change sequence.',
            scope: 'replica',
            severity: 'critical',
            status: 'not_evaluated',
            evidence: 'Checkpoint or durable sequence evidence not supplied.',
            relatedRecordIds: [],
            remediation: 'Capture checkpoint and inbox sequence evidence together.',
          };
        }
        const ok = ctx.checkpointSequence <= ctx.durableAppliedSequence;
        return {
          invariantId: 'inv.checkpoint-not-ahead-of-durable',
          description: 'Local durable checkpoint must not exceed durably applied change sequence.',
          scope: 'replica',
          severity: 'critical',
          status: ok ? 'passed' : 'failed',
          evidence: ok
            ? `Checkpoint ${ctx.checkpointSequence.toString()} <= durable ${ctx.durableAppliedSequence.toString()}.`
            : `Checkpoint ${ctx.checkpointSequence.toString()} is ahead of durable applied sequence ${ctx.durableAppliedSequence.toString()}!`,
          relatedRecordIds: [],
          remediation: 'Route repair through Phase 15 crash recovery / full resync workflow.',
        };
      },
    },
    {
      invariantId: 'inv.non-negative-inventory',
      description:
        'Inventory records must maintain non-negative numeric quantities (domain correctness independent of replica equivalence).',
      scope: 'record',
      severity: 'high',
      evaluate(ctx) {
        const hints = ctx.collectionDomainHints ?? {};
        const inventoryRecords = ctx.records.filter(
          (r) => r.deletedAt === null && hints[r.collectionId] === 'inventory',
        );
        if (inventoryRecords.length === 0) {
          return {
            invariantId: 'inv.non-negative-inventory',
            description:
              'Inventory records must maintain non-negative numeric quantities (domain correctness independent of replica equivalence).',
            scope: 'record',
            severity: 'high',
            status: 'not_applicable',
            evidence: 'No active inventory-domain records in this verification scope.',
            relatedRecordIds: [],
            remediation: 'No action required.',
          };
        }
        const bad: string[] = [];
        for (const r of inventoryRecords) {
          if (typeof r.payload === 'object' && r.payload !== null) {
            const qty = (r.payload as Record<string, unknown>)['quantity'];
            if (typeof qty === 'number' && (!Number.isFinite(qty) || qty < 0)) {
              bad.push(r.recordId);
            }
          }
        }
        return {
          invariantId: 'inv.non-negative-inventory',
          description:
            'Inventory records must maintain non-negative numeric quantities (domain correctness independent of replica equivalence).',
          scope: 'record',
          severity: 'high',
          status: bad.length === 0 ? 'passed' : 'failed',
          evidence:
            bad.length === 0
              ? `All ${inventoryRecords.length} inventory record(s) have valid non-negative quantities.`
              : `${bad.length} inventory record(s) hold negative or non-finite quantities even if replicas match!`,
          relatedRecordIds: bad.slice(0, 20),
          remediation: 'Open Conflict & Resolution Studio to apply domain-validated correction.',
        };
      },
    },
  ];

export function evaluateBuiltinInvariants(
  context: ConsistencyInvariantContext,
): readonly InvariantEvaluationResult[] {
  return runInvariantEvaluators(BUILTIN_CONSISTENCY_INVARIANTS, context);
}
