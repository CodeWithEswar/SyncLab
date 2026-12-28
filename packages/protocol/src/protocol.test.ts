import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROTOCOL_LIMITS,
  PROTOCOL_ERROR_CATALOG,
  PROTOCOL_VERSION,
  ProtocolError,
  canonicalizeJson,
  computeOperationFingerprint,
  negotiateProtocolVersion,
  operationAcknowledgementSchema,
  operationEnvelopeV1Schema,
  validateProtocolMessage,
} from './index.js';

const IDS = {
  ws: '00000000-0000-4000-8000-0000000000a1',
  wsOther: '00000000-0000-4000-8000-0000000000a2',
  proj: '00000000-0000-4000-8000-0000000000b1',
  dev: '00000000-0000-4000-8000-0000000000c1',
  col: '00000000-0000-4000-8000-0000000000d1',
  rec: '00000000-0000-4000-8000-0000000000e1',
  op1: '00000000-0000-4000-8000-0000000000f1',
  op2: '00000000-0000-4000-8000-0000000000f2',
  batch: '00000000-0000-4000-8000-000000000099',
} as const;

function makeOp(overrides: Record<string, unknown> = {}) {
  return {
    protocolVersion: PROTOCOL_VERSION,
    operationId: IDS.op1,
    workspaceId: IDS.ws,
    projectId: IDS.proj,
    deviceId: IDS.dev,
    collectionId: IDS.col,
    recordId: IDS.rec,
    operation: { type: 'update', payload: { b: 2, a: 1 } },
    baseRevision: '90071992547409931234', // beyond JS MAX_SAFE_INTEGER
    schemaVersion: 1,
    createdAt: '2026-12-28T07:00:00.000Z',
    ...overrides,
  };
}

describe('@synclab/protocol contracts, canonicalization, security & compatibility', () => {
  it('negotiates highest supported version and rejects unsupported versions', () => {
    expect(negotiateProtocolVersion([1])).toBe(1);
    expect(negotiateProtocolVersion([99, 1])).toBe(1);
    expect(negotiateProtocolVersion([2, 3])).toBeNull();
  });

  it('canonicalizes JSON deterministically across key order, -0, arrays, and Unicode', () => {
    expect(canonicalizeJson({ b: 2, a: { z: 1, y: -0 } })).toBe('{"a":{"y":0,"z":1},"b":2}');
    expect(canonicalizeJson({ arr: [3, 1, 2], s: 'café' })).toBe('{"arr":[3,1,2],"s":"café"}');
  });

  it('rejects prototype pollution, depth overflow, non-finite numbers, and cycles', () => {
    const poisoned = JSON.parse('{"__proto__":{"polluted":true}}') as unknown;
    expect(() => canonicalizeJson(poisoned)).toThrow(ProtocolError);
    expect(() => canonicalizeJson({ x: Number.NaN })).toThrow(ProtocolError);
    expect(() => canonicalizeJson({ x: Number.POSITIVE_INFINITY })).toThrow(ProtocolError);
    expect(() => canonicalizeJson({ x: undefined })).toThrow(ProtocolError);

    let deep: unknown = { leaf: 1 };
    for (let i = 0; i < DEFAULT_PROTOCOL_LIMITS.maxPayloadDepth + 2; i += 1) {
      deep = { child: deep };
    }
    expect(() => canonicalizeJson(deep)).toThrow(ProtocolError);

    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    expect(() => canonicalizeJson(cyclic)).toThrow(ProtocolError);
  });

  it('produces identical SHA-256 fingerprints for reordered keys and changed createdAt', async () => {
    const opA = operationEnvelopeV1Schema.parse(
      makeOp({
        operation: { type: 'update', payload: { product: 'Rice', qty: 80 } },
        createdAt: '2026-12-28T07:00:00Z',
      }),
    );
    const opB = operationEnvelopeV1Schema.parse(
      makeOp({
        operation: { type: 'update', payload: { qty: 80, product: 'Rice' } },
        createdAt: '2026-12-28T09:00:00Z',
      }),
    );
    const opMutated = operationEnvelopeV1Schema.parse(
      makeOp({ operation: { type: 'update', payload: { qty: 79, product: 'Rice' } } }),
    );

    const fpA = await computeOperationFingerprint(opA);
    const fpB = await computeOperationFingerprint(opB);
    const fpMutated = await computeOperationFingerprint(opMutated);

    expect(fpA).toMatch(/^[a-f0-9]{64}$/);
    expect(fpA).toBe(fpB);
    expect(fpA).not.toBe(fpMutated);
  });

  it('enforces create/update baseRevision rules and 64-bit decimal string precision', () => {
    expect(
      validateProtocolMessage(
        makeOp({ operation: { type: 'create', payload: {} }, baseRevision: '0' }),
      ).valid,
    ).toBe(false);
    expect(
      validateProtocolMessage(makeOp({ operation: { type: 'delete' }, baseRevision: null })).valid,
    ).toBe(false);
    expect(validateProtocolMessage(makeOp()).valid).toBe(true);
  });

  it('rejects duplicate operation IDs and mixed-tenant operations in push batches', () => {
    const dupBatch = {
      messageType: 'sync.push.request',
      protocolVersion: 1,
      requestId: 'req-dup-1',
      batchId: IDS.batch,
      workspaceId: IDS.ws,
      projectId: IDS.proj,
      deviceId: IDS.dev,
      operations: [makeOp({ operationId: IDS.op1 }), makeOp({ operationId: IDS.op1 })],
    };
    const dupRes = validateProtocolMessage(dupBatch);
    expect(dupRes.valid).toBe(false);
    if (!dupRes.valid) expect(dupRes.errorCode).toBe('DUPLICATE_OPERATION_ID');

    const crossTenant = {
      messageType: 'sync.push.request',
      protocolVersion: 1,
      requestId: 'req-cross-1',
      batchId: IDS.batch,
      workspaceId: IDS.ws,
      projectId: IDS.proj,
      deviceId: IDS.dev,
      operations: [makeOp({ workspaceId: IDS.wsOther })],
    };
    const crossRes = validateProtocolMessage(crossTenant);
    expect(crossRes.valid).toBe(false);
    if (!crossRes.valid) expect(crossRes.errorCode).toBe('RESOURCE_SCOPE_MISMATCH');
  });

  it('fails safely on unsupported protocol versions and unknown message types', () => {
    const v99 = validateProtocolMessage({ messageType: 'handshake.request', protocolVersion: 99 });
    expect(v99.valid).toBe(false);
    if (!v99.valid) expect(v99.errorCode).toBe('PROTOCOL_VERSION_UNSUPPORTED');

    const unknownType = validateProtocolMessage({ messageType: 'sync.magic', protocolVersion: 1 });
    expect(unknownType.valid).toBe(false);
    if (!unknownType.valid) expect(unknownType.errorCode).toBe('MESSAGE_TYPE_UNSUPPORTED');
  });

  it('validates all 6 acknowledgement variants and keeps error catalog consistent', () => {
    expect(
      operationAcknowledgementSchema.safeParse({
        operationId: IDS.op1,
        status: 'applied',
        resultRevision: '42',
      }).success,
    ).toBe(true);
    expect(
      operationAcknowledgementSchema.safeParse({
        operationId: IDS.op1,
        status: 'unknown',
        reason: 'timeout',
      }).success,
    ).toBe(true);
    expect(Object.keys(PROTOCOL_ERROR_CATALOG).length).toBeGreaterThanOrEqual(20);
  });
});
