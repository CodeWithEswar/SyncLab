import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BoundedDiagnosticRingBuffer,
  OP_8F21_INITIAL_STATE,
  advanceOp8f21Demo,
  deriveOperationStatus,
  evaluateOperationRecoveryEligibility,
  formatOperationDimensionLabel,
  formatRecoveryActionLabel,
  formatTraceCompletenessLabel,
  planDeadLetterRecovery,
  projectOperationTrace,
  redactDiagnosticHeaders,
  redactDiagnosticPayload,
  validateOperationStateInvariants,
} from './inspector.js';

describe('Phase 27 — Operation Inspector, Redaction, Traces & Dead-Letter Planner', () => {
  it('enforces allowlist header redaction and deep payload secret scrubbing (OPS-017, OPS-018)', () => {
    const headers = redactDiagnosticHeaders({
      Authorization: 'Bearer super-secret-jwt',
      Cookie: 'session=abc',
      'X-Request-Id': 'req-123',
      'Content-Type': 'application/json',
      'X-Api-Key': 'key-xyz',
    });
    expect(headers['authorization']).toBe('[REDACTED]');
    expect(headers['cookie']).toBe('[REDACTED]');
    expect(headers['x-api-key']).toBe('[REDACTED]');
    expect(headers['x-request-id']).toBe('req-123');
    expect(headers['content-type']).toBe('application/json');

    const payload = redactDiagnosticPayload({
      sku: 'SKU-1',
      nested: { password: 'pw', service_role: 'secret', email: 'a@b.test', safe: 42 },
    }) as { sku: string; nested: Record<string, unknown> };
    expect(payload.sku).toBe('SKU-1');
    expect(payload.nested['password']).toBe('[REDACTED]');
    expect(payload.nested['service_role']).toBe('[REDACTED]');
    expect(payload.nested['email']).toBe('[REDACTED]');
    expect(payload.nested['safe']).toBe(42);
  });

  it('deduplicates repeated trace observations and reports honest completeness (OPS-021, OPS-022)', () => {
    const events = [
      {
        eventId: 'ev-2',
        operationId: 'op_1',
        attemptId: 'att-1',
        batchId: 'b-1',
        correlationId: 'cor-1',
        category: 'receipt' as const,
        source: 'server' as const,
        message: 'Receipt stored',
        durability: 'durable' as const,
        observedAt: '2026-12-28T10:00:02.000Z',
        durationMs: 12,
      },
      {
        eventId: 'ev-1',
        operationId: 'op_1',
        attemptId: null,
        batchId: null,
        correlationId: 'cor-1',
        category: 'outbox' as const,
        source: 'device' as const,
        message: 'Enqueued',
        durability: 'durable' as const,
        observedAt: '2026-12-28T10:00:00.000Z',
        durationMs: 3,
      },
      {
        eventId: 'ev-1',
        operationId: 'op_1',
        attemptId: null,
        batchId: null,
        correlationId: 'cor-1',
        category: 'outbox' as const,
        source: 'device' as const,
        message: 'Duplicate observation',
        durability: 'durable' as const,
        observedAt: '2026-12-28T10:00:00.000Z',
        durationMs: 3,
      },
    ];
    const proj = projectOperationTrace('op_1', events);
    expect(proj.completeness).toBe('complete-for-recorded-boundary');
    expect(proj.eventCount).toBe(2);
    expect(proj.totalObservedDurationMs).toBe(15);

    const firstEvent = events[0];
    const partial = projectOperationTrace('op_1', firstEvent ? [firstEvent] : []);
    expect(partial.completeness).toBe('partial');

    expect(projectOperationTrace('op_1', events, { redacted: true }).completeness).toBe('redacted');

    // Equal timestamps must order deterministically by lifecycle stage (transport -> receipt -> reconciliation).
    const sameTime = '2027-01-01T16:02:59.000Z';
    const ordered = projectOperationTrace('op_same', [
      {
        eventId: 'db-receipt-1',
        operationId: 'op_same',
        attemptId: null,
        batchId: null,
        correlationId: null,
        category: 'receipt',
        source: 'database',
        message: 'Receipt saved',
        durability: 'durable',
        observedAt: sameTime,
        durationMs: null,
      },
      {
        eventId: 'srv-proc-1',
        operationId: 'op_same',
        attemptId: null,
        batchId: null,
        correlationId: null,
        category: 'reconciliation',
        source: 'server',
        message: 'Finalized',
        durability: 'durable',
        observedAt: sameTime,
        durationMs: null,
      },
      {
        eventId: 'srv-recv-1',
        operationId: 'op_same',
        attemptId: null,
        batchId: null,
        correlationId: null,
        category: 'transport',
        source: 'server',
        message: 'Received',
        durability: 'durable',
        observedAt: sameTime,
        durationMs: null,
      },
    ]);
    expect(ordered.events.map((e) => e.category)).toEqual([
      'transport',
      'receipt',
      'reconciliation',
    ]);
  });

  it('plans dead-letter recovery preserving immutable envelopes & executes op_8f21 lost-ack lifecycle', () => {
    const invalid = planDeadLetterRecovery({
      operationId: 'op_bad',
      failureKind: 'invalid_payload',
      authorized: true,
      hasReceiptLookup: false,
    });
    expect(invalid.preservesOriginalEnvelope).toBe(true);
    expect(invalid.generatesNewOperationId).toBe(true);
    expect(invalid.eligibleActions).toContain('create_linked_correction');

    const unknown = planDeadLetterRecovery({
      operationId: 'op_unk',
      failureKind: 'unknown_outcome',
      authorized: true,
      hasReceiptLookup: true,
    });
    expect(unknown.generatesNewOperationId).toBe(false);
    expect(unknown.eligibleActions).toContain('reconcile_receipt');

    // Scenario C: op_8f21 lost acknowledgement -> exactly 1 server effect, 90 server inventory
    let st = OP_8F21_INITIAL_STATE;
    expect(st.dimensions.localMutation).toBe('not_created');
    expect(st.dimensions.delivery).toBe('not_queued');
    expect(validateOperationStateInvariants(st.dimensions)).toEqual([]);
    expect(deriveOperationStatus(st.dimensions)).toBe('not_created');

    // Contradictory state combinations must be caught explicitly.
    expect(
      validateOperationStateInvariants({
        localMutation: 'not_created',
        delivery: 'queued',
        authoritativeOutcome: 'not_yet_verified',
        dependency: 'clear',
        receipt: 'none',
        conflictId: null,
      }).length,
    ).toBeGreaterThan(0);

    st = advanceOp8f21Demo(st, 'persist');
    expect(deriveOperationStatus(st.dimensions)).toBe('queued');
    st = advanceOp8f21Demo(st, 'dispatch');
    expect(st.dimensions.delivery).toBe('outcome_unknown');
    expect(deriveOperationStatus(st.dimensions)).toBe('awaiting_ack');
    expect(st.serverEffects).toBe(1);
    st = advanceOp8f21Demo(st, 'reconcile');
    expect(deriveOperationStatus(st.dimensions)).toBe('recovery_required');
    st = advanceOp8f21Demo(st, 'apply_receipt');
    expect(st.serverInventory).toBe(90);
    expect(st.serverEffects).toBe(1);
    expect(st.pushAttempts).toBe(2);
    expect(st.dimensions.delivery).toBe('acknowledged');
    expect(deriveOperationStatus(st.dimensions)).toBe('acknowledged');
    expect(validateOperationStateInvariants(st.dimensions)).toEqual([]);
  });

  it('evaluates centralized recovery eligibility accurately across all lifecycle states', () => {
    // Fully acknowledged operation MUST return no recovery actions.
    const ack = evaluateOperationRecoveryEligibility({
      operationId: 'op_ack',
      dimensions: {
        localMutation: 'committed',
        delivery: 'acknowledged',
        authoritativeOutcome: 'accepted',
        dependency: 'clear',
        receipt: 'available',
        conflictId: null,
      },
      authorized: true,
      hasReceiptLookup: true,
    });
    expect(ack.state).toBe('not_required');
    expect(ack.label).toBe('No recovery required');
    expect(ack.eligibilityLabel).toBe('Not required');
    expect(ack.eligibleActions).toEqual([]);
    expect(ack.generatesNewOperationId).toBe(false);

    // Normal queued delivery is NOT a failure.
    const queued = evaluateOperationRecoveryEligibility({
      operationId: 'op_q',
      dimensions: {
        localMutation: 'committed',
        delivery: 'queued',
        authoritativeOutcome: 'not_yet_verified',
        dependency: 'clear',
        receipt: 'none',
        conflictId: null,
      },
      authorized: true,
      hasReceiptLookup: false,
    });
    expect(queued.state).toBe('pending_delivery');
    expect(queued.eligibleActions).toEqual([]);

    // Conflicted operation derives as conflicted (not dead_letter) and routes to Conflict Studio.
    const conflictDims = {
      localMutation: 'committed' as const,
      delivery: 'dead_letter' as const,
      authoritativeOutcome: 'conflicted' as const,
      dependency: 'blocked' as const,
      receipt: 'available' as const,
      conflictId: 'cf-1',
    };
    expect(deriveOperationStatus(conflictDims)).toBe('conflicted');
    const conflict = evaluateOperationRecoveryEligibility({
      operationId: 'op_cf',
      dimensions: conflictDims,
      authorized: true,
      hasReceiptLookup: true,
    });
    expect(conflict.state).toBe('conflict_resolution');
    expect(conflict.eligibleActions).toContain('resolve_conflict');

    // Lost acknowledgement / unknown outcome requires reconciliation without duplicate IDs.
    const unknown = evaluateOperationRecoveryEligibility({
      operationId: 'op_unk',
      dimensions: {
        localMutation: 'committed',
        delivery: 'outcome_unknown',
        authoritativeOutcome: 'not_yet_verified',
        dependency: 'blocked',
        receipt: 'available',
        conflictId: null,
      },
      authorized: true,
      hasReceiptLookup: true,
    });
    expect(unknown.state).toBe('reconciliation_required');
    expect(unknown.label).toBe('Receipt ready to apply');
    expect(unknown.eligibleActions).toContain('reconcile_receipt');
    expect(unknown.generatesNewOperationId).toBe(false);

    // Retryable failure respects lease ownership and retry policy.
    const retryBlocked = evaluateOperationRecoveryEligibility({
      operationId: 'op_r1',
      dimensions: {
        localMutation: 'committed',
        delivery: 'waiting_retry',
        authoritativeOutcome: 'not_yet_verified',
        dependency: 'clear',
        receipt: 'none',
        conflictId: null,
      },
      authorized: true,
      hasReceiptLookup: false,
      leaseOwnedByAnother: true,
    });
    expect(retryBlocked.state).toBe('retry_eligible');
    expect(retryBlocked.eligibleActions).toEqual([]);

    // Permanently rejected operation requires a new linked correction.
    const rejected = evaluateOperationRecoveryEligibility({
      operationId: 'op_rej',
      dimensions: {
        localMutation: 'committed',
        delivery: 'dead_letter',
        authoritativeOutcome: 'rejected',
        dependency: 'blocked',
        receipt: 'available',
        conflictId: null,
      },
      authorized: true,
      hasReceiptLookup: true,
      errorCode: 'RECORD_NOT_FOUND',
    });
    expect(rejected.state).toBe('correction_required');
    expect(rejected.generatesNewOperationId).toBe(true);
    expect(rejected.eligibleActions).toContain('create_linked_correction');

    // Unauthorized caller never sees executable actions.
    const unauth = evaluateOperationRecoveryEligibility({
      operationId: 'op_dlq',
      dimensions: {
        localMutation: 'committed',
        delivery: 'dead_letter',
        authoritativeOutcome: 'not_yet_verified',
        dependency: 'blocked',
        receipt: 'none',
        conflictId: null,
      },
      authorized: false,
      hasReceiptLookup: true,
    });
    expect(unauth.state).toBe('dead_letter');
    expect(unauth.eligibleActions).toEqual([]);

    // Unavailable storage blocks assumptions.
    const unavailable = evaluateOperationRecoveryEligibility({
      operationId: 'op_off',
      dimensions: {
        localMutation: 'committed',
        delivery: 'queued',
        authoritativeOutcome: 'not_yet_verified',
        dependency: 'clear',
        receipt: 'none',
        conflictId: null,
      },
      authorized: true,
      hasReceiptLookup: false,
      storageAvailable: false,
    });
    expect(unavailable.state).toBe('unavailable');
    expect(unavailable.eligibleActions).toEqual([]);

    // Human-readable formatters never expose raw snake_case.
    expect(formatRecoveryActionLabel('resume_same_operation')).toBe('Resume operation');
    expect(formatRecoveryActionLabel('reconcile_receipt')).toBe('Reconcile receipt');
    expect(formatOperationDimensionLabel('not_created')).toBe('Not created');
    expect(formatOperationDimensionLabel('dead_letter')).toBe('Dead letter');
    expect(formatTraceCompletenessLabel('complete-for-recorded-boundary')).toBe(
      'Complete (recorded boundary)',
    );
  });

  it('property-based: bounded diagnostic ring buffer never exceeds capacity', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 50 }),
        fc.array(fc.integer(), { minLength: 0, maxLength: 120 }),
        (cap, vals) => {
          const buf = new BoundedDiagnosticRingBuffer<number>(cap);
          for (const v of vals) buf.push(v);
          expect(buf.snapshot().length).toBeLessThanOrEqual(cap);
          expect(buf.snapshot().length + buf.getDroppedCount()).toBe(vals.length);
        },
      ),
      { numRuns: 40 },
    );
  });
});
