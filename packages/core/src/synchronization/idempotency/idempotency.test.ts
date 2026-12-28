import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { operationEnvelopeV1Schema } from '@synclab/protocol';
import {
  CURRENT_FINGERPRINT_VERSION,
  DEFAULT_RETENTION_POLICY,
  buildRetentionDryRunReport,
  classifyIdempotencyAttempt,
  computeVersionedOperationFingerprint,
  shouldPersistReceiptOutcome,
  verifyReceiptIntegrity,
  type StoredReceiptSummary,
} from '../../index.js';

const WS = '00000000-0000-4000-8000-0000000000a1';
const PROJ = '00000000-0000-4000-8000-0000000000b1';
const DEV = '00000000-0000-4000-8000-0000000000c1';
const COL = '00000000-0000-4000-8000-0000000000d1';
const REC = '00000000-0000-4000-8000-0000000000e1';
const OP_1 = '00000000-0000-4000-8000-0000000000f1';

describe('Advanced Idempotency Engine (Phase 13)', () => {
  it('produces versioned deterministic SHA-256 fingerprints independent of volatile metadata', async () => {
    const a = operationEnvelopeV1Schema.parse({
      protocolVersion: 1,
      operationId: OP_1,
      workspaceId: WS,
      projectId: PROJ,
      deviceId: DEV,
      collectionId: COL,
      recordId: REC,
      operation: { type: 'create', payload: { b: 2, a: '₹1,000' } },
      baseRevision: null,
      schemaVersion: 1,
      createdAt: '2026-12-28T00:00:00.000Z',
    });
    const b = operationEnvelopeV1Schema.parse({
      protocolVersion: 1,
      operationId: OP_1,
      workspaceId: WS,
      projectId: PROJ,
      deviceId: DEV,
      collectionId: COL,
      recordId: REC,
      operation: { type: 'create', payload: { a: '₹1,000', b: 2 } },
      baseRevision: null,
      schemaVersion: 1,
      createdAt: '2026-12-28T05:00:00.000Z',
    });

    const fpA = await computeVersionedOperationFingerprint(a);
    const fpB = await computeVersionedOperationFingerprint(b);
    expect(fpA.fingerprintVersion).toBe(CURRENT_FINGERPRINT_VERSION);
    expect(fpA.fingerprint).toBe(fpB.fingerprint);
  });

  it('classifies new, replay, mismatch, and archived tombstone boundaries accurately', () => {
    const receipt: StoredReceiptSummary = {
      receiptId: '00000000-0000-4000-8000-000000000901',
      workspaceId: WS,
      projectId: PROJ,
      operationId: OP_1,
      operationFingerprint: 'a'.repeat(64),
      fingerprintVersion: CURRENT_FINGERPRINT_VERSION,
      outcome: 'applied',
      resultingRevision: '1',
      changeLogSequence: '1',
      committedAt: '2026-12-28T00:00:00.000Z',
      expiresAt: '2027-03-28T00:00:00.000Z',
      replayCount: 0,
      archivedAsTombstone: false,
    };

    expect(
      classifyIdempotencyAttempt({
        computedFingerprint: 'a'.repeat(64),
        fingerprintVersion: CURRENT_FINGERPRINT_VERSION,
        existingReceipt: null,
        hasArchivedTombstone: false,
        tombstoneFingerprint: null,
      }).type,
    ).toBe('execute');

    expect(
      classifyIdempotencyAttempt({
        computedFingerprint: 'a'.repeat(64),
        fingerprintVersion: CURRENT_FINGERPRINT_VERSION,
        existingReceipt: receipt,
        hasArchivedTombstone: false,
        tombstoneFingerprint: null,
      }).type,
    ).toBe('replay');

    expect(
      classifyIdempotencyAttempt({
        computedFingerprint: 'b'.repeat(64),
        fingerprintVersion: CURRENT_FINGERPRINT_VERSION,
        existingReceipt: receipt,
        hasArchivedTombstone: false,
        tombstoneFingerprint: null,
      }).type,
    ).toBe('identity_mismatch');

    // Archived identity tombstone blocks silent re-execution after receipt expiry (IDEM-021)
    expect(
      classifyIdempotencyAttempt({
        computedFingerprint: 'a'.repeat(64),
        fingerprintVersion: CURRENT_FINGERPRINT_VERSION,
        existingReceipt: null,
        hasArchivedTombstone: true,
        tombstoneFingerprint: 'a'.repeat(64),
      }).type,
    ).toBe('recovery_required');

    // Transient outcomes are never frozen as permanent receipts (IDEM-017)
    expect(shouldPersistReceiptOutcome('applied')).toBe(true);
    expect(shouldPersistReceiptOutcome('conflict')).toBe(true);
    expect(shouldPersistReceiptOutcome('rejected')).toBe(true);
    expect(shouldPersistReceiptOutcome('retryable')).toBe(false);
    expect(shouldPersistReceiptOutcome('dependency_blocked')).toBe(false);
    expect(shouldPersistReceiptOutcome('unknown')).toBe(false);
  });

  it('verifies retention dry-run protection and receipt/change-log integrity findings', () => {
    const expired: StoredReceiptSummary = {
      receiptId: '00000000-0000-4000-8000-000000000902',
      workspaceId: WS,
      projectId: PROJ,
      operationId: OP_1,
      operationFingerprint: 'a'.repeat(64),
      fingerprintVersion: CURRENT_FINGERPRINT_VERSION,
      outcome: 'applied',
      resultingRevision: '1',
      changeLogSequence: '1',
      committedAt: '2026-01-01T00:00:00.000Z',
      expiresAt: '2026-04-01T00:00:00.000Z',
      replayCount: 2,
      archivedAsTombstone: false,
    };

    const report = buildRetentionDryRunReport(
      [expired],
      new Set([OP_1]),
      '2026-12-28T00:00:00.000Z',
      DEFAULT_RETENTION_POLICY,
    );
    expect(report.dryRunOnly).toBe(true);
    expect(report.eligibleForArchival).toBe(0);
    expect(report.blockedByPendingOrUnknown).toBe(1);

    const integrity = verifyReceiptIntegrity({
      workspaceId: WS,
      projectId: PROJ,
      receipts: [expired],
      changeLogEntries: [
        {
          workspaceId: WS,
          projectId: PROJ,
          sequence: '1',
          operationId: OP_1,
          operationFingerprint: 'a'.repeat(64),
        },
        {
          workspaceId: WS,
          projectId: PROJ,
          sequence: '2',
          operationId: OP_1,
          operationFingerprint: 'a'.repeat(64),
        },
      ],
      nowIso: '2026-12-28T00:00:00.000Z',
    });
    expect(integrity.ok).toBe(false);
    expect(integrity.findings.some((f) => f.code === 'DUPLICATE_CHANGE_LOG_ENTRY')).toBe(true);
    expect(integrity.findings.some((f) => f.code === 'EXPIRED_WITHOUT_TOMBSTONE')).toBe(true);
  });

  it('satisfies property invariant: one operationId never yields execute twice once recorded', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            opId: fc.constantFrom('op-a', 'op-b', 'op-c'),
            fp: fc.constantFrom('1'.repeat(64), '2'.repeat(64)),
          }),
          { minLength: 1, maxLength: 40 },
        ),
        (attempts) => {
          const receipts = new Map<string, StoredReceiptSummary>();
          const effectCounts = new Map<string, number>();

          for (const a of attempts) {
            const decision = classifyIdempotencyAttempt({
              computedFingerprint: a.fp,
              fingerprintVersion: CURRENT_FINGERPRINT_VERSION,
              existingReceipt: receipts.get(a.opId) ?? null,
              hasArchivedTombstone: false,
              tombstoneFingerprint: null,
            });
            if (decision.type === 'execute') {
              effectCounts.set(a.opId, (effectCounts.get(a.opId) ?? 0) + 1);
              receipts.set(a.opId, {
                receiptId: `rcp-${a.opId}`,
                workspaceId: WS,
                projectId: PROJ,
                operationId: a.opId,
                operationFingerprint: a.fp,
                fingerprintVersion: CURRENT_FINGERPRINT_VERSION,
                outcome: 'applied',
                resultingRevision: '1',
                changeLogSequence: '1',
                committedAt: '2026-12-28T00:00:00.000Z',
                expiresAt: '2027-03-28T00:00:00.000Z',
                replayCount: 0,
                archivedAsTombstone: false,
              });
            }
          }

          for (const count of effectCounts.values()) {
            expect(count).toBe(1);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
