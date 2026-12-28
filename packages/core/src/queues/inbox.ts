import {
  changeEnvelopeV1Schema,
  canonicalizeJson,
  computeJsonSha256,
  type ChangeEnvelopeV1,
} from '@synclab/protocol';
import type { InboxEntryRecord, QueueError } from './contracts.js';

/**
 * Parses a decimal string change sequence strictly with `BigInt` (QUE-020).
 * Never uses IEEE-754 numbers or lexicographical string ordering.
 */
export function parseChangeSequence(raw: string): bigint | null {
  if (!/^\d+$/.test(raw)) return null;
  try {
    return BigInt(raw);
  } catch {
    return null;
  }
}

export interface IncomingInboxItem {
  readonly workspaceId: string;
  readonly projectId: string;
  readonly streamId: string;
  readonly change: unknown;
}

export async function validateAndFingerprintIncomingChange(item: IncomingInboxItem): Promise<
  | {
      readonly ok: true;
      readonly workspaceId: string;
      readonly projectId: string;
      readonly streamId: string;
      readonly envelope: ChangeEnvelopeV1;
      readonly canonicalEnvelope: string;
      readonly fingerprint: string;
    }
  | { readonly ok: false; readonly error: QueueError }
> {
  if (item.streamId.trim().length === 0 || item.streamId.length > 128) {
    return {
      ok: false,
      error: {
        code: 'INBOX_VALIDATION_FAILED',
        message: 'Incoming streamId must be a non-empty string up to 128 characters.',
      },
    };
  }

  const parsed = changeEnvelopeV1Schema.safeParse(item.change);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: 'INBOX_VALIDATION_FAILED',
        message: parsed.error.issues[0]?.message ?? 'Invalid incoming change envelope.',
      },
    };
  }

  const envelope = parsed.data;
  const seq = parseChangeSequence(envelope.sequence);
  if (seq === null || seq < 1n) {
    return {
      ok: false,
      error: {
        code: 'INBOX_VALIDATION_FAILED',
        message: 'Incoming sequence must be a positive decimal integer string.',
      },
    };
  }

  const canonicalEnvelope = canonicalizeJson(envelope);
  const { sha256: fingerprint } = await computeJsonSha256({
    workspaceId: item.workspaceId,
    projectId: item.projectId,
    streamId: item.streamId,
    sequence: envelope.sequence,
    collectionId: envelope.collectionId,
    recordId: envelope.recordId,
    operationId: envelope.operationId,
    changeType: envelope.changeType,
    recordRevision: envelope.recordRevision,
    schemaVersion: envelope.schemaVersion,
    payload: envelope.payload,
    committedAt: envelope.committedAt,
  });

  return {
    ok: true,
    workspaceId: item.workspaceId,
    projectId: item.projectId,
    streamId: item.streamId,
    envelope,
    canonicalEnvelope,
    fingerprint,
  };
}

/**
 * Computes the highest contiguous `applied` sequence per `streamId` (QUE-022).
 * Never advances past an unapplied gap or quarantined entry.
 */
export function computeContiguousAppliedCursors(
  entries: readonly InboxEntryRecord[],
): Record<string, string> {
  const byStream = new Map<string, InboxEntryRecord[]>();
  for (const entry of entries) {
    const list = byStream.get(entry.streamId) ?? [];
    list.push(entry);
    byStream.set(entry.streamId, list);
  }

  const cursors: Record<string, string> = {};
  for (const [streamId, list] of byStream.entries()) {
    const sorted = [...list].sort((a, b) => {
      const sa = parseChangeSequence(a.changeSequence) ?? 0n;
      const sb = parseChangeSequence(b.changeSequence) ?? 0n;
      return sa < sb ? -1 : sa > sb ? 1 : 0;
    });

    let highestContiguous: bigint | null = null;
    for (const item of sorted) {
      const seq = parseChangeSequence(item.changeSequence);
      if (seq === null) break;
      if (item.status !== 'applied') break;
      if (highestContiguous !== null && seq > highestContiguous + 1n) break;
      highestContiguous = seq;
    }

    if (highestContiguous !== null) {
      cursors[streamId] = highestContiguous.toString(10);
    }
  }

  return cursors;
}
