import {
  PROTOCOL_VERSION,
  pushResponseV1Schema,
  type OperationAcknowledgement,
  type PushRequestV1,
  type PushResponseV1,
} from '@synclab/protocol';

export type AckValidationResult =
  | {
      readonly valid: true;
      readonly response: PushResponseV1;
      readonly byOperationId: ReadonlyMap<string, OperationAcknowledgement>;
      readonly missingOperationIds: readonly string[];
    }
  | {
      readonly valid: false;
      readonly reason: string;
    };

/**
 * Validates server acknowledgements strictly before touching durable local queue state
 * (`PUSH-012`–`PUSH-014`). Rejects unexpected operation IDs, duplicates, wrong batchId,
 * or unsupported protocol versions.
 */
export function validatePushResponseForBatch(
  request: PushRequestV1,
  rawResponse: unknown,
  expectedFingerprints: ReadonlyMap<string, string>,
): AckValidationResult {
  const parsed = pushResponseV1Schema.safeParse(rawResponse);
  if (!parsed.success) {
    return {
      valid: false,
      reason: parsed.error.issues[0]?.message ?? 'Push response failed protocol schema validation.',
    };
  }

  const response = parsed.data;
  if (response.protocolVersion !== PROTOCOL_VERSION) {
    return {
      valid: false,
      reason: `Unsupported response protocol version: ${response.protocolVersion}.`,
    };
  }
  if (response.batchId !== request.batchId) {
    return {
      valid: false,
      reason: `Response batchId (${response.batchId}) does not match request batchId (${request.batchId}).`,
    };
  }
  if (response.requestId !== request.requestId) {
    return {
      valid: false,
      reason: `Response requestId (${response.requestId}) does not match request requestId (${request.requestId}).`,
    };
  }

  const requestedIds = new Set(request.operations.map((o) => o.operationId));
  const byOperationId = new Map<string, OperationAcknowledgement>();

  for (const ack of response.results) {
    if (!requestedIds.has(ack.operationId)) {
      return {
        valid: false,
        reason: `Response contained unexpected operationId "${ack.operationId}".`,
      };
    }
    if (byOperationId.has(ack.operationId)) {
      return {
        valid: false,
        reason: `Response contained duplicate acknowledgement for "${ack.operationId}".`,
      };
    }
    if ('fingerprint' in ack && ack.fingerprint) {
      const expected = expectedFingerprints.get(ack.operationId);
      if (expected && ack.fingerprint !== expected) {
        return {
          valid: false,
          reason: `Response fingerprint mismatch for operation "${ack.operationId}".`,
        };
      }
    }
    byOperationId.set(ack.operationId, ack);
  }

  const missingOperationIds = request.operations
    .map((o) => o.operationId)
    .filter((id) => !byOperationId.has(id));

  return {
    valid: true,
    response,
    byOperationId,
    missingOperationIds,
  };
}
