import { describe, expect, it } from 'vitest';
import { CausalityEngine } from '../index.js';

const DOMAIN = 'ws-1:prj-1';
const NOW = '2026-12-28T12:00:00.000Z';
const NOW_MS = BigInt(Date.parse(NOW));

describe('CausalityEngine (Phase 16)', () => {
  it('detects concurrent edits, causal succession, unknown legacy metadata & incompatible domains', () => {
    const engine = new CausalityEngine();
    const sA0 = engine.createInitialClockState('rep-a', DOMAIN, NOW);
    const sB0 = engine.createInitialClockState('rep-b', DOMAIN, NOW);

    const a1 = engine.advanceLocalMutation(sA0, NOW_MS, NOW);
    const b1 = engine.advanceLocalMutation(sB0, NOW_MS, NOW);

    const concurrent = engine.compareEvents(
      {
        eventId: 'e-a1',
        causalDomainId: DOMAIN,
        replicaId: 'rep-a',
        operationId: 'op-a1',
        recordId: 'rec-1',
        clock: a1.serializedEventClock,
        metadataComplete: true,
      },
      {
        eventId: 'e-b1',
        causalDomainId: DOMAIN,
        replicaId: 'rep-b',
        operationId: 'op-b1',
        recordId: 'rec-1',
        clock: b1.serializedEventClock,
        metadataComplete: true,
      },
    );
    expect(concurrent.relationship).toBe('concurrent');
    expect(concurrent.compatible).toBe(true);
    expect(concurrent.merged?.vector).toEqual({ 'rep-a': '1', 'rep-b': '1' });

    // B observes A1, then writes B2 -> A1 causally precedes B2
    const bObs = engine.observeRemoteEvent(b1.nextState, a1.serializedEventClock, NOW_MS, NOW);
    const b2 = engine.advanceLocalMutation(bObs.nextState, NOW_MS, NOW);
    const ordered = engine.compareEvents(
      {
        eventId: 'e-a1',
        causalDomainId: DOMAIN,
        replicaId: 'rep-a',
        operationId: 'op-a1',
        recordId: 'rec-1',
        clock: a1.serializedEventClock,
        metadataComplete: true,
      },
      {
        eventId: 'e-b2',
        causalDomainId: DOMAIN,
        replicaId: 'rep-b',
        operationId: 'op-b2',
        recordId: 'rec-1',
        clock: b2.serializedEventClock,
        metadataComplete: true,
      },
    );
    expect(ordered.relationship).toBe('before');

    // Cross-domain comparison rejected as incompatible (CLK-006)
    const cross = engine.compareEvents(
      {
        eventId: 'e-1',
        causalDomainId: 'domain-1',
        replicaId: 'rep-a',
        operationId: null,
        recordId: null,
        clock: a1.serializedEventClock,
        metadataComplete: true,
      },
      {
        eventId: 'e-2',
        causalDomainId: 'domain-2',
        replicaId: 'rep-b',
        operationId: null,
        recordId: null,
        clock: b1.serializedEventClock,
        metadataComplete: true,
      },
    );
    expect(cross.relationship).toBe('incompatible');
    expect(cross.compatible).toBe(false);

    // Legacy missing causal metadata returns unknown (never fabricated zero vector)
    const legacy = engine.compareRecordVersions(
      {
        recordId: 'rec-1',
        causalDomainId: DOMAIN,
        localRevision: 1,
        serverRevision: '1',
        schemaVersion: 1,
        protocolVersion: 1,
        clockVersion: null,
        causalContext: null,
        lastOperationId: null,
        deletedAt: null,
      },
      {
        recordId: 'rec-1',
        causalDomainId: DOMAIN,
        localRevision: 2,
        serverRevision: '2',
        schemaVersion: 1,
        protocolVersion: 1,
        clockVersion: 1,
        causalContext: b2.serializedEventClock,
        lastOperationId: 'op-b2',
        deletedAt: null,
      },
    );
    expect(legacy.relationship).toBe('unknown');
    expect(legacy.metadataComplete).toBe(false);
  });

  it('rejects unsupported clock schema versions safely (CLK-017)', () => {
    const engine = new CausalityEngine();
    expect(engine.validateCausalContext({ clockVersion: 99, lamport: '1' }).valid).toBe(false);
  });
});
