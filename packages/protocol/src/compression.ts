import { z } from 'zod';
import { ProtocolError } from './errors.js';
import { DEFAULT_PROTOCOL_LIMITS } from './limits.js';

export const COMPRESSION_ENCODING_GZIP = 'gzip' as const;
export const DEFAULT_COMPRESSION_THRESHOLD_BYTES = 1024;

export const compressedPayloadSchema = z
  .object({
    encoding: z.enum(['gzip', 'identity']),
    dataBase64: z.string().min(1),
    originalBytes: z.number().int().min(0),
    compressedBytes: z.number().int().min(0),
  })
  .strict();

export type CompressedPayloadEnvelope = z.infer<typeof compressedPayloadSchema>;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

export function isCompressionSupported(): boolean {
  return (
    typeof globalThis !== 'undefined' &&
    typeof globalThis.CompressionStream === 'function' &&
    typeof globalThis.DecompressionStream === 'function'
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  let binary: string;
  try {
    binary = atob(b64);
  } catch {
    throw new ProtocolError('INVALID_PAYLOAD', 'Compressed payload is not valid base64.');
  }
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function concatBytes(chunks: readonly Uint8Array[], totalBytes: number): Uint8Array {
  const out = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

async function readStreamBounded(
  stream: ReadableStream<Uint8Array>,
  maxBytes: number,
  overflowMessage: string,
): Promise<{ readonly bytes: Uint8Array; readonly totalBytes: number }> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel('decompression_limit_exceeded');
        throw new ProtocolError('PAYLOAD_LIMIT_EXCEEDED', overflowMessage);
      }
      chunks.push(value);
    }
    return { bytes: concatBytes(chunks, totalBytes), totalBytes };
  } finally {
    reader.releaseLock();
  }
}

/**
 * Compresses a JSON-serializable protocol value using standard Web `CompressionStream('gzip')`.
 * Falls back to `'identity'` when below `thresholdBytes` or when gzip does not reduce size.
 * Works identically in browsers and Node.js 22+/24 without extra dependencies.
 */
export async function compressPayloadJson(
  value: unknown,
  options?: {
    readonly thresholdBytes?: number;
    readonly maxInputBytes?: number;
    readonly force?: boolean;
  },
): Promise<CompressedPayloadEnvelope> {
  const thresholdBytes = options?.thresholdBytes ?? DEFAULT_COMPRESSION_THRESHOLD_BYTES;
  const maxInputBytes = options?.maxInputBytes ?? DEFAULT_PROTOCOL_LIMITS.maxRequestBytes;

  let json: string;
  try {
    json = JSON.stringify(value);
  } catch {
    throw new ProtocolError('INVALID_PAYLOAD', 'Payload could not be serialized as JSON.');
  }

  const rawBytes = textEncoder.encode(json);
  if (rawBytes.byteLength > maxInputBytes) {
    throw new ProtocolError(
      'PAYLOAD_LIMIT_EXCEEDED',
      `Payload exceeds maximum size (${maxInputBytes} bytes).`,
    );
  }

  if ((!options?.force && rawBytes.byteLength < thresholdBytes) || !isCompressionSupported()) {
    return {
      encoding: 'identity',
      dataBase64: bytesToBase64(rawBytes),
      originalBytes: rawBytes.byteLength,
      compressedBytes: rawBytes.byteLength,
    };
  }

  const copyBuffer = new ArrayBuffer(rawBytes.byteLength);
  const copyView = new Uint8Array(copyBuffer);
  copyView.set(rawBytes);

  const cs = new CompressionStream(COMPRESSION_ENCODING_GZIP);
  const writer = cs.writable.getWriter();
  const writePromise = writer.write(copyView).then(() => writer.close());
  const readPromise = readStreamBounded(
    cs.readable as ReadableStream<Uint8Array>,
    maxInputBytes,
    `Compressed payload exceeded ${maxInputBytes} bytes.`,
  );
  const [, compressed] = await Promise.all([writePromise, readPromise]);

  if (!options?.force && compressed.totalBytes >= rawBytes.byteLength) {
    return {
      encoding: 'identity',
      dataBase64: bytesToBase64(rawBytes),
      originalBytes: rawBytes.byteLength,
      compressedBytes: rawBytes.byteLength,
    };
  }

  return {
    encoding: COMPRESSION_ENCODING_GZIP,
    dataBase64: bytesToBase64(compressed.bytes),
    originalBytes: rawBytes.byteLength,
    compressedBytes: compressed.totalBytes,
  };
}

/**
 * Decompresses a `CompressedPayloadEnvelope` with hard streaming byte bounds to
 * prevent decompression-bomb (zip-bomb) memory exhaustion.
 */
export async function decompressPayloadJson(
  envelope: unknown,
  options?: { readonly maxDecompressedBytes?: number },
): Promise<{ readonly value: unknown; readonly decompressedBytes: number }> {
  const maxDecompressedBytes =
    options?.maxDecompressedBytes ?? DEFAULT_PROTOCOL_LIMITS.maxRequestBytes;

  const parsed = compressedPayloadSchema.safeParse(envelope);
  if (!parsed.success) {
    throw new ProtocolError('INVALID_PAYLOAD', 'Invalid compressed payload envelope.');
  }

  const inputBytes = base64ToBytes(parsed.data.dataBase64);
  if (inputBytes.byteLength > maxDecompressedBytes) {
    throw new ProtocolError(
      'PAYLOAD_LIMIT_EXCEEDED',
      `Encoded input exceeds maximum size (${maxDecompressedBytes} bytes).`,
    );
  }

  let outputBytes: Uint8Array;
  if (parsed.data.encoding === 'identity') {
    outputBytes = inputBytes;
  } else {
    if (!isCompressionSupported()) {
      throw new ProtocolError(
        'CAPABILITY_UNSUPPORTED',
        'CompressionStream/DecompressionStream is unavailable in this runtime.',
      );
    }
    const ds = new DecompressionStream(COMPRESSION_ENCODING_GZIP);
    const writer = ds.writable.getWriter();
    const readPromise = readStreamBounded(
      ds.readable as ReadableStream<Uint8Array>,
      maxDecompressedBytes,
      `Decompressed payload exceeds safety limit (${maxDecompressedBytes} bytes).`,
    );
    const writePromise = writer
      .write(inputBytes)
      .then(() => writer.close())
      .catch(() => {
        // Decompression stream errors are surfaced cleanly by readPromise below.
      });

    let result: { readonly bytes: Uint8Array; readonly totalBytes: number };
    try {
      const [read] = await Promise.all([readPromise, writePromise]);
      result = read;
    } catch (err) {
      if (err instanceof ProtocolError) throw err;
      throw new ProtocolError('INVALID_PAYLOAD', 'Corrupted or invalid gzip payload.');
    }
    outputBytes = result.bytes;
  }

  let text: string;
  try {
    text = textDecoder.decode(outputBytes);
  } catch {
    throw new ProtocolError('INVALID_PAYLOAD', 'Decompressed payload is not valid UTF-8.');
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new ProtocolError('INVALID_PAYLOAD', 'Decompressed payload is not valid JSON.');
  }

  return { value, decompressedBytes: outputBytes.byteLength };
}
