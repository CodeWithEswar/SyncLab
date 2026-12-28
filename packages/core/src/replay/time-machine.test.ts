import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  SIM_0028_EVENTS,
  SIM_0028_MANIFEST,
  createReplaySnapshot,
  evaluateDeclarativeBreakpoint,
  findFirstDivergence,
  findNearestSnapshotIndex,
  forkExperiment,
  formatVirtualTime,
  reconstructStateAtSequence,
  validateReplayCompatibility,
  verifySnapshotIntegrity,
} from './time-machine.js';

describe('Phase 28 — Deterministic Time Machine & Replay Engine', () => {
  it('reconstructs SIM-0028 forward & backward via snapshots with verified SHA-256 checksums', async () => {
    expect(formatVirtualTime(0)).toBe('00:00.000');
    expect(formatVirtualTime(1650)).toBe('00:01.650');

    const s1 = await createReplaySnapshot({
      snapshotId: 'snap-1',
      experimentId: 'SIM-0028',
      sequence: 1,
      virtualTimeMs: 0,
      state: SIM_0028_EVENTS[0]?.stateAfter ?? {
        alpha: 0,
        beta: 0,
        server: 0,
        pendingOps: 0,
        lostAckPending: false,
        note: '',
      },
    });
    const s5 = await createReplaySnapshot({
      snapshotId: 'snap-5',
      experimentId: 'SIM-0028',
      sequence: 5,
      virtualTimeMs: 1650,
      state: SIM_0028_EVENTS[4]?.stateAfter ?? {
        alpha: 0,
        beta: 0,
        server: 0,
        pendingOps: 0,
        lostAckPending: false,
        note: '',
      },
    });
    expect(await verifySnapshotIntegrity(s5)).toBe('verified');

    // Scenario I: Snapshot tampering detected
    const tampered = { ...s5, state: { ...s5.state, server: 999 } };
    expect(await verifySnapshotIntegrity(tampered)).toBe('diverged');

    // Seek forward to 10, then backward to 5 (Scenario K)
    const at10 = reconstructStateAtSequence(SIM_0028_EVENTS, [s1, s5], 10);
    expect(at10.state).toMatchObject({ alpha: 70, beta: 70, server: 70 });
    expect(at10.snapshotUsed?.snapshotId).toBe('snap-5');

    const backAt5 = reconstructStateAtSequence(SIM_0028_EVENTS, [s1, s5], 5);
    expect(backAt5.state).toMatchObject({ alpha: 90, beta: 80, server: 90, lostAckPending: true });
    expect(backAt5.appliedEventCount).toBe(0); // restored directly from snap-5!
  });

  it('rejects incompatible versions (Scenario J), finds non-monotonic divergence (Scenario L), evaluates breakpoints & forks immutably (Scenario M)', () => {
    expect(
      validateReplayCompatibility({ formatVersion: 99, engineVersion: 'time-machine-v1' })
        .compatible,
    ).toBe(false);
    expect(
      validateReplayCompatibility({ formatVersion: 1, engineVersion: 'other-engine' }).compatible,
    ).toBe(false);

    const div = findFirstDivergence([
      { sequence: 1, expectedChecksum: 'aaa', actualChecksum: 'aaa' },
      { sequence: 2, expectedChecksum: 'bbb', actualChecksum: 'xxx' },
      { sequence: 3, expectedChecksum: 'ccc', actualChecksum: 'ccc' }, // healed later — linear scan still catches seq 2!
    ]);
    expect(div?.sequence).toBe(2);

    const ev5 = SIM_0028_EVENTS[4];
    expect(
      ev5
        ? evaluateDeclarativeBreakpoint(
            { breakpointId: 'bp1', field: 'lostAckPending', op: 'eq', value: true },
            ev5,
          )
        : false,
    ).toBe(true);

    const forked = forkExperiment({
      parent: SIM_0028_MANIFEST,
      forkExperimentId: 'SIM-0028-FORK-1',
      forkName: 'Alt recovery',
      forkBoundarySequence: 5,
      events: SIM_0028_EVENTS,
      createdAt: '2026-12-28T13:00:00.000Z',
    });
    expect(forked.manifest.parentExperimentId).toBe('SIM-0028');
    expect(forked.sharedEvents).toHaveLength(5);
    expect(SIM_0028_EVENTS).toHaveLength(10); // parent strictly immutable!
  });

  it('property-based: binary-search snapshot lookup always matches linear scan', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 100 }), { minLength: 0, maxLength: 20 }),
        fc.integer({ min: 0, max: 110 }),
        (rawSeqs, target) => {
          const sorted = [...new Set(rawSeqs)].sort((a, b) => a - b);
          const snaps = sorted.map((seq, i) => ({
            snapshotId: `s_${i}`,
            experimentId: 'e',
            sequence: seq,
            virtualTimeMs: seq * 10,
            formatVersion: 1 as const,
            state: { alpha: 0, beta: 0, server: 0, pendingOps: 0, lostAckPending: false, note: '' },
            checksumSha256: '0'.repeat(64),
          }));
          let expected = -1;
          for (let i = 0; i < snaps.length; i += 1) {
            if ((snaps[i]?.sequence ?? Infinity) <= target) expected = i;
          }
          expect(findNearestSnapshotIndex(snaps, target)).toBe(expected);
        },
      ),
      { numRuns: 60 },
    );
  });
});
