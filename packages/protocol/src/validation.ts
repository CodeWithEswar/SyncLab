import type { z } from 'zod';
import type { ProtocolErrorCode, ProtocolValidationIssue } from './errors.js';
import { DEFAULT_PROTOCOL_LIMITS, measureEncodedBytes, type ProtocolLimits } from './limits.js';
import { crdtMergeRequestV1Schema } from './crdt.js';
import {
  checkpointAckV1Schema,
  createPushRequestV1Schema,
  handshakeRequestSchema,
  operationEnvelopeV1Schema,
  pullRequestV1Schema,
} from './schemas.js';
import { isSupportedProtocolVersion } from './versions.js';

export type ProtocolValidationResult =
  | {
      readonly valid: true;
      readonly messageType: string;
      readonly protocolVersion: number;
      readonly encodedBytes: number;
      readonly durationMs: number;
      readonly data: unknown;
    }
  | {
      readonly valid: false;
      readonly messageType: string | null;
      readonly protocolVersion: number | null;
      readonly encodedBytes: number;
      readonly durationMs: number;
      readonly errorCode: ProtocolErrorCode;
      readonly issues: readonly ProtocolValidationIssue[];
    };

function mapZodIssues(
  error: z.ZodError,
  fallbackCode: ProtocolErrorCode,
): readonly ProtocolValidationIssue[] {
  return error.issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : '$';
    let code: ProtocolErrorCode = fallbackCode;
    if (issue.message.includes('Duplicate operationId')) code = 'DUPLICATE_OPERATION_ID';
    else if (issue.message.includes('scope does not match')) code = 'RESOURCE_SCOPE_MISMATCH';
    else if (issue.message.includes('exceeds maximum encoded size'))
      code = 'PAYLOAD_LIMIT_EXCEEDED';
    else if (issue.message.includes('baseRevision')) code = 'INVALID_OPERATION';
    else if (issue.message.includes('Forbidden property key')) code = 'INVALID_PAYLOAD';
    return { path, code, message: issue.message };
  });
}

/**
 * Unified runtime validator for untrusted SyncLab protocol messages (PRO-004, PRO-024).
 * Schema validity MUST NOT be confused with authorization or execution success.
 * Never throws on arbitrary malformed input.
 */
export function validateProtocolMessage(
  raw: unknown,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): ProtocolValidationResult {
  const started = performance.now();
  let encodedBytes = 0;
  try {
    encodedBytes = measureEncodedBytes(raw);
  } catch {
    return {
      valid: false,
      messageType: null,
      protocolVersion: null,
      encodedBytes: 0,
      durationMs: Math.round((performance.now() - started) * 100) / 100,
      errorCode: 'INVALID_PAYLOAD',
      issues: [
        { path: '$', code: 'INVALID_PAYLOAD', message: 'Input could not be serialized as JSON.' },
      ],
    };
  }

  if (encodedBytes > limits.maxRequestBytes) {
    return {
      valid: false,
      messageType: null,
      protocolVersion: null,
      encodedBytes,
      durationMs: Math.round((performance.now() - started) * 100) / 100,
      errorCode: 'PAYLOAD_LIMIT_EXCEEDED',
      issues: [
        {
          path: '$',
          code: 'PAYLOAD_LIMIT_EXCEEDED',
          message: `Message exceeds maximum encoded request size (${limits.maxRequestBytes} bytes).`,
        },
      ],
    };
  }

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return {
      valid: false,
      messageType: null,
      protocolVersion: null,
      encodedBytes,
      durationMs: Math.round((performance.now() - started) * 100) / 100,
      errorCode: 'INVALID_MESSAGE',
      issues: [{ path: '$', code: 'INVALID_MESSAGE', message: 'Expected a JSON object.' }],
    };
  }

  const obj = raw as Record<string, unknown>;
  const rawVersion = obj['protocolVersion'];
  const rawType = obj['messageType'];
  const messageType = typeof rawType === 'string' ? rawType : null;
  const protocolVersion = typeof rawVersion === 'number' ? rawVersion : null;

  if (protocolVersion === null || !isSupportedProtocolVersion(protocolVersion)) {
    return {
      valid: false,
      messageType,
      protocolVersion,
      encodedBytes,
      durationMs: Math.round((performance.now() - started) * 100) / 100,
      errorCode: 'PROTOCOL_VERSION_UNSUPPORTED',
      issues: [
        {
          path: 'protocolVersion',
          code: 'PROTOCOL_VERSION_UNSUPPORTED',
          message: `Unsupported protocol version: ${String(rawVersion)}.`,
        },
      ],
    };
  }

  // Stand-alone OperationEnvelope (no `messageType` property).
  if (messageType === null && 'operation' in obj) {
    const parsed = operationEnvelopeV1Schema.safeParse(raw);
    const durationMs = Math.round((performance.now() - started) * 100) / 100;
    if (parsed.success) {
      return {
        valid: true,
        messageType: 'operation.envelope',
        protocolVersion,
        encodedBytes,
        durationMs,
        data: parsed.data,
      };
    }
    const issues = mapZodIssues(parsed.error, 'INVALID_OPERATION');
    return {
      valid: false,
      messageType: 'operation.envelope',
      protocolVersion,
      encodedBytes,
      durationMs,
      errorCode: issues[0]?.code ?? 'INVALID_OPERATION',
      issues,
    };
  }

  const validatorMap: Readonly<Record<string, z.ZodType>> = {
    'handshake.request': handshakeRequestSchema,
    'sync.push.request': createPushRequestV1Schema(limits),
    'sync.pull.request': pullRequestV1Schema,
    'sync.checkpoint.ack': checkpointAckV1Schema,
    'sync.crdt.merge': crdtMergeRequestV1Schema,
  };

  const schema = messageType ? validatorMap[messageType] : undefined;
  if (!schema) {
    return {
      valid: false,
      messageType,
      protocolVersion,
      encodedBytes,
      durationMs: Math.round((performance.now() - started) * 100) / 100,
      errorCode: 'MESSAGE_TYPE_UNSUPPORTED',
      issues: [
        {
          path: 'messageType',
          code: 'MESSAGE_TYPE_UNSUPPORTED',
          message: `Unsupported message type: ${String(rawType)}.`,
        },
      ],
    };
  }

  const parsed = schema.safeParse(raw);
  const durationMs = Math.round((performance.now() - started) * 100) / 100;
  if (parsed.success) {
    return {
      valid: true,
      messageType: messageType ?? 'unknown',
      protocolVersion,
      encodedBytes,
      durationMs,
      data: parsed.data,
    };
  }

  const issues = mapZodIssues(parsed.error, 'INVALID_MESSAGE');
  return {
    valid: false,
    messageType,
    protocolVersion,
    encodedBytes,
    durationMs,
    errorCode: issues[0]?.code ?? 'INVALID_MESSAGE',
    issues,
  };
}
