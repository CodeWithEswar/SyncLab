import type { HybridTimestamp, VectorClock } from '../clocks/contracts.js';
import { compareHlcTimestamps } from '../clocks/hybrid-logical-clock.js';
import { compareVectorClocks } from '../clocks/vector-clock.js';

export type ConsistencyCausalRelation =
  'happened_before' | 'happened_after' | 'concurrent' | 'equivalent' | 'incompatible' | 'unknown';

/**
 * Compares causal contexts using vector clocks (and HLC as secondary metadata).
 * Never uses Lamport timestamps alone to infer causality or concurrency (`CONS-011`).
 */
export function compareCausalContexts(input: {
  readonly leftDomainId: string | null;
  readonly rightDomainId: string | null;
  readonly leftVector: VectorClock | null;
  readonly rightVector: VectorClock | null;
  readonly leftHlc?: HybridTimestamp | null;
  readonly rightHlc?: HybridTimestamp | null;
}): {
  readonly relation: ConsistencyCausalRelation;
  readonly hlcOrder: -1 | 0 | 1 | null;
  readonly explanation: string;
} {
  if (input.leftDomainId && input.rightDomainId && input.leftDomainId !== input.rightDomainId) {
    return {
      relation: 'incompatible',
      hlcOrder: null,
      explanation: 'Causal contexts belong to different domains.',
    };
  }

  const hlcOrder =
    input.leftHlc && input.rightHlc ? compareHlcTimestamps(input.leftHlc, input.rightHlc) : null;

  if (!input.leftVector || !input.rightVector) {
    return {
      relation: 'unknown',
      hlcOrder,
      explanation:
        'Vector clock metadata is absent; Lamport timestamps alone cannot establish causality (CONS-011).',
    };
  }

  const rel = compareVectorClocks(input.leftVector, input.rightVector);
  if (rel === 'equal') {
    return {
      relation: 'equivalent',
      hlcOrder,
      explanation: 'Vector clocks describe the exact same causal history.',
    };
  }
  if (rel === 'before') {
    return {
      relation: 'happened_before',
      hlcOrder,
      explanation: 'Left causal context is strictly contained in right.',
    };
  }
  if (rel === 'after') {
    return {
      relation: 'happened_after',
      hlcOrder,
      explanation: 'Right causal context is strictly contained in left.',
    };
  }
  return {
    relation: 'concurrent',
    hlcOrder,
    explanation: 'Neither vector clock contains the other; histories diverged concurrently.',
  };
}
