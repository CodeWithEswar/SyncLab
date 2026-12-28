import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { canonicalizeJson, validateProtocolMessage } from './index.js';

describe('@synclab/protocol property-based tests (reproducible seeds)', () => {
  it('produces identical canonical JSON regardless of object key insertion order', () => {
    fc.assert(
      fc.property(
        fc.dictionary(
          fc
            .string({ minLength: 1, maxLength: 12 })
            .filter((k) => k !== '__proto__' && k !== 'constructor' && k !== 'prototype'),
          fc.oneof(
            fc.string({ maxLength: 32 }),
            fc.integer({ min: -1_000_000, max: 1_000_000 }),
            fc.boolean(),
            fc.constant(null),
          ),
          { maxKeys: 12 },
        ),
        (obj) => {
          const entries = Object.entries(obj);
          const reversed = Object.fromEntries([...entries].reverse());
          expect(canonicalizeJson(obj)).toBe(canonicalizeJson(reversed));
        },
      ),
      { seed: 20261228, numRuns: 100 },
    );
  });

  it('never crashes when validating arbitrary untrusted JSON values', () => {
    fc.assert(
      fc.property(fc.jsonValue({ maxDepth: 4 }), (value) => {
        const result = validateProtocolMessage(value);
        expect(typeof result.valid).toBe('boolean');
        expect(typeof result.encodedBytes).toBe('number');
      }),
      { seed: 20261228, numRuns: 150 },
    );
  });
});
