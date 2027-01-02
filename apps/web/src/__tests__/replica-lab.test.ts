import { describe, it, expect } from 'vitest';
import { CRDT_TYPE_CATALOG } from '@synclab/core';
import {
  addReplica,
  algorithm,
  initialLab,
  joinStates,
  local,
  packet,
  scenario,
  simulate,
  synchronize,
  transfer,
  verifyGenerated,
} from '../features/crdt/replica-lab';

describe('State-based replica lab', () => {
  for (const { typeId: type } of CRDT_TYPE_CATALOG) {
    it(
      type + ' converges under reordering, duplicates, recovery and repeated synchronization',
      () => {
        expect(verifyGenerated(type, 'deterministic').failures).toEqual([]);
        for (const name of ['reorder', 'duplicate', 'partition', 'join']) {
          const lab = scenario(type, name);
          const final = synchronize(addReplica(lab));
          expect(joinStates(final).equal).toBe(true);
          expect(joinStates(final).joined).toEqual(joinStates(lab).joined);
          expect(synchronize(final).states).toEqual(final.states);
          expect(final.pending).toHaveLength(0);
        }
      },
    );
  }
  it('distinguishes identical totals, holds immutable snapshots and preserves both delivery records', () => {
    let lab = initialLab('g-counter');
    for (const actor of ['A', 'B', 'C']) lab = local(lab, actor, { amount: 3n }, 'increment');
    expect(joinStates(lab)).toMatchObject({ equal: false, value: 9n });
    const p = packet(lab, 'A', 'B');
    lab = transfer(lab, p, 'pending');
    lab = local(lab, 'A', { amount: 2n }, 'increment');
    lab = transfer(lab, packet(lab, 'A', 'B'));
    const delivered = transfer(lab, p);
    expect(delivered.states).toEqual(lab.states);
    expect(delivered.pending).toEqual([]);
    expect(
      delivered.history.filter((e) => e.transfer?.id === p.id).map((e) => e.transfer?.sequence),
    ).toEqual([7, 4]);
    expect(algorithm(lab.type).value(p.payload)).toBe(3n);
  });
  it.each([
    ['blackout', 0],
    ['drop', 0],
    ['lost', 1],
    ['duplicate', 2],
  ] as const)('tracks actual applications under %s', async (profile, n) => {
    const lab = local(initialLab('g-counter'), 'A', { amount: 5n }, 'increment');
    const next = await simulate(lab, packet(lab, 'A', 'B'), profile, new AbortController().signal);
    expect(next.merges).toBe(n);
    expect(algorithm(lab.type).value(next.states['B'])).toBe(n ? 5n : 0n);
  });
});
