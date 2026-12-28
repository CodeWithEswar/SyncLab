import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  BoundedDiagnosticRingBuffer,
  OP_8F21_INITIAL_STATE,
  advanceOp8f21Demo,
  planDeadLetterRecovery,
  projectOperationTrace,
  redactDiagnosticHeaders,
  redactDiagnosticPayload,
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
    st = advanceOp8f21Demo(st, 'persist');
    st = advanceOp8f21Demo(st, 'dispatch');
    expect(st.dimensions.delivery).toBe('outcome_unknown');
    expect(st.serverEffects).toBe(1);
    st = advanceOp8f21Demo(st, 'reconcile');
    st = advanceOp8f21Demo(st, 'apply_receipt');
    expect(st.serverInventory).toBe(90);
    expect(st.serverEffects).toBe(1);
    expect(st.pushAttempts).toBe(2);
    expect(st.dimensions.delivery).toBe('acknowledged');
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
