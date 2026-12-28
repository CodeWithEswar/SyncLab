export type InvariantStatus =
  'passed' | 'failed' | 'not_evaluated' | 'not_applicable' | 'inconclusive';

export type InvariantSeverity = 'critical' | 'high' | 'medium' | 'low';

export interface InvariantEvaluationResult {
  readonly invariantId: string;
  readonly description: string;
  readonly scope: 'record' | 'collection' | 'project' | 'replica';
  readonly status: InvariantStatus;
  readonly severity: InvariantSeverity;
  readonly evidence: string;
  readonly relatedRecordIds: readonly string[];
  readonly durationMs: number;
  readonly remediation: string;
}

export interface InvariantEvaluator<Context> {
  readonly invariantId: string;
  readonly description: string;
  readonly scope: 'record' | 'collection' | 'project' | 'replica';
  readonly severity: InvariantSeverity;
  readonly evaluate: (context: Context) => Omit<InvariantEvaluationResult, 'durationMs'>;
}

/**
 * Pure registry for trusted, compiled invariant evaluators.
 * Arbitrary user-supplied JavaScript is prohibited (`CONS-033`).
 */
export function runInvariantEvaluators<Context>(
  evaluators: readonly InvariantEvaluator<Context>[],
  context: Context,
  nowMs: () => number = () => Date.now(),
): readonly InvariantEvaluationResult[] {
  return evaluators.map((evaluator) => {
    const start = nowMs();
    const res = evaluator.evaluate(context);
    const durationMs = Math.max(0, nowMs() - start);
    return { ...res, durationMs };
  });
}
