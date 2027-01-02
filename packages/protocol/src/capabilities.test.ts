import { describe, expect, it } from 'vitest';
import {
  CAPABILITY_REGISTRY,
  IMPLEMENTED_SERVER_CAPABILITIES,
  PLANNED_SERVER_CAPABILITIES,
  PROTOCOL_VERSION,
  compressPayloadJson,
  decompressPayloadJson,
  isCompressionSupported,
  validateProtocolMessage,
} from './index.js';

const IDS = {
  ws: '00000000-0000-4000-8000-0000000000a1',
  proj: '00000000-0000-4000-8000-0000000000b1',
  dev: '00000000-0000-4000-8000-0000000000c1',
  rec: '00000000-0000-4000-8000-0000000000e1',
} as const;

describe('protocol compression codec & CRDT wire contract', () => {
  it('advertises all 10 verified capabilities as implemented', () => {
    expect(IMPLEMENTED_SERVER_CAPABILITIES).toHaveLength(10);
    expect(PLANNED_SERVER_CAPABILITIES).toHaveLength(0);
    expect(CAPABILITY_REGISTRY.every((c) => c.availability === 'available')).toBe(true);
  });

  it('compresses large repetitive payloads with gzip, preserves small payloads as identity, and enforces decompression limits', async () => {
    expect(isCompressionSupported()).toBe(true);

    const small = { msg: 'ok' };
    const smallEnv = await compressPayloadJson(small);
    expect(smallEnv.encoding).toBe('identity');
    const smallDecoded = await decompressPayloadJson(smallEnv);
    expect(smallDecoded.value).toEqual(small);

    const large = {
      rows: Array.from({ length: 80 }, (_, i) => ({
        id: `row_${i}`,
        payload: 'synclab-deterministic-replication-payload',
      })),
    };
    const compressed = await compressPayloadJson(large);
    expect(compressed.encoding).toBe('gzip');
    expect(compressed.compressedBytes).toBeLessThan(compressed.originalBytes);

    const roundTrip = await decompressPayloadJson(compressed);
    expect(roundTrip.value).toEqual(large);

    // Hard streaming decompression-bomb cap
    await expect(
      decompressPayloadJson(compressed, { maxDecompressedBytes: compressed.compressedBytes + 10 }),
    ).rejects.toMatchObject({ code: 'PAYLOAD_LIMIT_EXCEEDED' });

    // Corrupt gzip rejected cleanly
    await expect(
      decompressPayloadJson({
        encoding: 'gzip',
        dataBase64: 'bm90LWd6aXAtZGF0YQ==',
        originalBytes: 10,
        compressedBytes: 12,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_PAYLOAD' });
  });

  it('validates sync.crdt.merge envelopes and rejects unknown CRDT types', () => {
    const valid = validateProtocolMessage({
      messageType: 'sync.crdt.merge',
      protocolVersion: PROTOCOL_VERSION,
      requestId: 'req-crdt-1',
      workspaceId: IDS.ws,
      projectId: IDS.proj,
      deviceId: IDS.dev,
      recordId: IDS.rec,
      crdtType: 'g-counter',
      crdtVersion: 1,
      localState: { counts: { a: '2' } },
      remoteState: { counts: { b: '3' } },
      createdAt: '2026-12-28T07:00:00.000Z',
    });
    expect(valid.valid).toBe(true);
    expect(valid.messageType).toBe('sync.crdt.merge');

    const invalid = validateProtocolMessage({
      messageType: 'sync.crdt.merge',
      protocolVersion: PROTOCOL_VERSION,
      requestId: 'req-crdt-bad',
      workspaceId: IDS.ws,
      projectId: IDS.proj,
      deviceId: IDS.dev,
      recordId: IDS.rec,
      crdtType: 'unknown-crdt',
      crdtVersion: 1,
      localState: {},
      remoteState: {},
      createdAt: '2026-12-28T07:00:00.000Z',
    });
    expect(invalid.valid).toBe(false);
  });
});
