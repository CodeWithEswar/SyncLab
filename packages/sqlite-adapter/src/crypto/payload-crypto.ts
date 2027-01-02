import { LocalStorageError } from '@synclab/storage-contracts';

export const ENCRYPTION_ALGORITHM = 'A256GCM' as const;
export const ENCRYPTION_KDF = 'PBKDF2-SHA256' as const;
export const ENCRYPTION_ENVELOPE_VERSION = 1 as const;
/** OWASP 2023+ recommended minimum iterations for PBKDF2-HMAC-SHA256. */
export const DEFAULT_PBKDF2_ITERATIONS = 600_000;
export const MIN_PBKDF2_ITERATIONS = 100_000;
export const ENCRYPTION_MIN_PASSPHRASE_LENGTH = 10;
export const ENCRYPTION_MAX_PASSPHRASE_LENGTH = 256;
export const ENCRYPTED_PLACEHOLDER = '[Encrypted payload — unlock to view]';

const SALT_BYTES = 16;
const IV_BYTES = 12;
const KEY_ID_BYTES = 8;
const CANARY_PLAINTEXT = 'synclab-dek-canary-v1';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export interface EncryptedPayloadEnvelope {
  readonly __synclab_enc: 1;
  readonly alg: 'A256GCM';
  readonly kid: string;
  readonly iv: string;
  readonly ct: string;
}

export interface LocalEncryptionConfigRow {
  readonly keyId: string;
  readonly algorithm: 'A256GCM';
  readonly kdf: 'PBKDF2-SHA256';
  readonly kdfIterations: number;
  readonly saltB64: string;
  readonly wrapIvB64: string;
  readonly wrappedKeyB64: string;
  readonly canaryIvB64: string;
  readonly canaryCtB64: string;
  readonly enabledAt: string;
  readonly rotatedAt: string | null;
}

export interface EncryptionSetupResult {
  readonly config: LocalEncryptionConfigRow;
  /** Non-extractable DEK held strictly in Worker/adapter memory. */
  readonly dek: CryptoKey;
}

export function isWebCryptoAvailable(): boolean {
  return Boolean(
    typeof globalThis !== 'undefined' &&
      globalThis.crypto &&
      typeof globalThis.crypto.subtle?.generateKey === 'function' &&
      typeof globalThis.crypto.subtle?.deriveKey === 'function' &&
      typeof globalThis.crypto.getRandomValues === 'function',
  );
}

function requireSubtle(): SubtleCrypto {
  if (!isWebCryptoAvailable()) {
    throw new LocalStorageError(
      'ENCRYPTION_UNAVAILABLE',
      'Web Crypto API (crypto.subtle) is unavailable in this origin. Use HTTPS or localhost.',
    );
  }
  return globalThis.crypto.subtle;
}

export function assertValidPassphrase(passphrase: string): void {
  if (typeof passphrase !== 'string' || passphrase.length < ENCRYPTION_MIN_PASSPHRASE_LENGTH) {
    throw new LocalStorageError(
      'ENCRYPTION_PASSPHRASE_WEAK',
      `Passphrase must be at least ${ENCRYPTION_MIN_PASSPHRASE_LENGTH} characters.`,
    );
  }
  if (passphrase.length > ENCRYPTION_MAX_PASSPHRASE_LENGTH) {
    throw new LocalStorageError(
      'ENCRYPTION_PASSPHRASE_WEAK',
      `Passphrase must not exceed ${ENCRYPTION_MAX_PASSPHRASE_LENGTH} characters.`,
    );
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(length);
  const bytes = new Uint8Array(buffer);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    out += (bytes[i] ?? 0).toString(16).padStart(2, '0');
  }
  return out;
}

function encodeAad(parts: readonly string[]): Uint8Array<ArrayBuffer> {
  const raw = textEncoder.encode(parts.join('|'));
  const buffer = new ArrayBuffer(raw.byteLength);
  const copy = new Uint8Array(buffer);
  copy.set(raw);
  return copy;
}

export function buildPayloadAad(
  databaseId: string,
  tableName: string,
  rowId: string,
  columnName: string,
): string {
  return `${databaseId}|${tableName}|${rowId}|${columnName}`;
}

function buildCanaryAad(databaseId: string, keyId: string): string {
  return `synclab-canary|${databaseId}|${keyId}`;
}

async function deriveKek(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usages: readonly ('wrapKey' | 'unwrapKey')[],
): Promise<CryptoKey> {
  const subtle = requireSubtle();
  const safeIterations = Math.max(MIN_PBKDF2_ITERATIONS, Math.trunc(iterations));
  const passBytes = encodeAad([passphrase]);
  const keyMaterial = await subtle.importKey('raw', passBytes, 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      salt,
      iterations: safeIterations,
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    [...usages],
  );
}

/**
 * Generates a fresh random 256-bit AES-GCM DEK, wraps it with a PBKDF2-derived
 * KEK, produces a bound verification canary, and re-imports the DEK as non-extractable
 * so the raw key never remains extractable in Worker memory.
 */
export async function setupEncryptionKeyBundle(
  databaseId: string,
  passphrase: string,
  options?: { readonly iterations?: number },
): Promise<EncryptionSetupResult> {
  const subtle = requireSubtle();
  assertValidPassphrase(passphrase);

  const iterations = Math.max(
    MIN_PBKDF2_ITERATIONS,
    Math.trunc(options?.iterations ?? DEFAULT_PBKDF2_ITERATIONS),
  );
  const keyId = `k_${bytesToHex(randomBytes(KEY_ID_BYTES))}`;
  const salt = randomBytes(SALT_BYTES);
  const wrapIv = randomBytes(IV_BYTES);
  const canaryIv = randomBytes(IV_BYTES);

  // Extractable solely during initial wrap; immediately re-imported as non-extractable.
  const extractableDek = await subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ]);
  const kek = await deriveKek(passphrase, salt, iterations, ['wrapKey', 'unwrapKey']);
  const wrappedBuf = await subtle.wrapKey('raw', extractableDek, kek, {
    name: 'AES-GCM',
    iv: wrapIv,
    additionalData: encodeAad([databaseId, keyId]),
  });

  const canaryBuf = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: canaryIv,
      additionalData: encodeAad([buildCanaryAad(databaseId, keyId)]),
    },
    extractableDek,
    encodeAad([CANARY_PLAINTEXT]),
  );

  // Return strictly non-extractable runtime handle.
  const dek = await subtle.unwrapKey(
    'raw',
    wrappedBuf,
    kek,
    {
      name: 'AES-GCM',
      iv: wrapIv,
      additionalData: encodeAad([databaseId, keyId]),
    },
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );

  return {
    config: {
      keyId,
      algorithm: ENCRYPTION_ALGORITHM,
      kdf: ENCRYPTION_KDF,
      kdfIterations: iterations,
      saltB64: bytesToBase64(salt),
      wrapIvB64: bytesToBase64(wrapIv),
      wrappedKeyB64: bytesToBase64(new Uint8Array(wrappedBuf)),
      canaryIvB64: bytesToBase64(canaryIv),
      canaryCtB64: bytesToBase64(new Uint8Array(canaryBuf)),
      enabledAt: new Date().toISOString(),
      rotatedAt: null,
    },
    dek,
  };
}

/**
 * Unwraps the persisted DEK using the user-supplied passphrase and verifies the
 * bound canary before returning a non-extractable `CryptoKey`.
 */
export async function unwrapEncryptionKey(
  databaseId: string,
  config: LocalEncryptionConfigRow,
  passphrase: string,
): Promise<CryptoKey> {
  const subtle = requireSubtle();
  if (typeof passphrase !== 'string' || passphrase.length === 0) {
    throw new LocalStorageError('ENCRYPTION_WRONG_PASSPHRASE', 'Passphrase is required to unlock.');
  }

  const salt = base64ToBytes(config.saltB64);
  const wrapIv = base64ToBytes(config.wrapIvB64);
  const wrappedKey = base64ToBytes(config.wrappedKeyB64);
  const canaryIv = base64ToBytes(config.canaryIvB64);
  const canaryCt = base64ToBytes(config.canaryCtB64);

  const kek = await deriveKek(passphrase, salt, config.kdfIterations, ['unwrapKey']);
  let dek: CryptoKey;
  try {
    dek = await subtle.unwrapKey(
      'raw',
      wrappedKey,
      kek,
      {
        name: 'AES-GCM',
        iv: wrapIv,
        additionalData: encodeAad([databaseId, config.keyId]),
      },
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  } catch {
    throw new LocalStorageError(
      'ENCRYPTION_WRONG_PASSPHRASE',
      'Incorrect passphrase for this local database.',
    );
  }

  try {
    const plainBuf = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: canaryIv,
        additionalData: encodeAad([buildCanaryAad(databaseId, config.keyId)]),
      },
      dek,
      canaryCt,
    );
    if (textDecoder.decode(plainBuf) !== CANARY_PLAINTEXT) {
      throw new Error('Canary mismatch');
    }
  } catch {
    throw new LocalStorageError(
      'ENCRYPTION_WRONG_PASSPHRASE',
      'Unable to verify database encryption key canary.',
    );
  }

  return dek;
}

/**
 * Re-wraps the existing DEK under a new passphrase, fresh salt, and fresh wrap IV
 * without needing to re-encrypt every payload row.
 */
export async function rewrapEncryptionKey(
  databaseId: string,
  config: LocalEncryptionConfigRow,
  currentPassphrase: string,
  newPassphrase: string,
  options?: { readonly iterations?: number },
): Promise<EncryptionSetupResult> {
  const subtle = requireSubtle();
  assertValidPassphrase(newPassphrase);

  const oldSalt = base64ToBytes(config.saltB64);
  const oldWrapIv = base64ToBytes(config.wrapIvB64);
  const wrappedKey = base64ToBytes(config.wrappedKeyB64);
  const oldKek = await deriveKek(currentPassphrase, oldSalt, config.kdfIterations, ['unwrapKey']);

  let extractableDek: CryptoKey;
  try {
    extractableDek = await subtle.unwrapKey(
      'raw',
      wrappedKey,
      oldKek,
      {
        name: 'AES-GCM',
        iv: oldWrapIv,
        additionalData: encodeAad([databaseId, config.keyId]),
      },
      { name: 'AES-GCM', length: 256 },
      true,
      ['encrypt', 'decrypt'],
    );
  } catch {
    throw new LocalStorageError(
      'ENCRYPTION_WRONG_PASSPHRASE',
      'Current passphrase is incorrect.',
    );
  }

  const newIterations = Math.max(
    MIN_PBKDF2_ITERATIONS,
    Math.trunc(options?.iterations ?? config.kdfIterations),
  );
  const newSalt = randomBytes(SALT_BYTES);
  const newWrapIv = randomBytes(IV_BYTES);
  const newKek = await deriveKek(newPassphrase, newSalt, newIterations, ['wrapKey', 'unwrapKey']);
  const newWrappedBuf = await subtle.wrapKey('raw', extractableDek, newKek, {
    name: 'AES-GCM',
    iv: newWrapIv,
    additionalData: encodeAad([databaseId, config.keyId]),
  });

  const nonExtractableDek = await subtle.unwrapKey(
    'raw',
    newWrappedBuf,
    newKek,
    {
      name: 'AES-GCM',
      iv: newWrapIv,
      additionalData: encodeAad([databaseId, config.keyId]),
    },
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );

  return {
    config: {
      ...config,
      kdfIterations: newIterations,
      saltB64: bytesToBase64(newSalt),
      wrapIvB64: bytesToBase64(newWrapIv),
      wrappedKeyB64: bytesToBase64(new Uint8Array(newWrappedBuf)),
      rotatedAt: new Date().toISOString(),
    },
    dek: nonExtractableDek,
  };
}

export function isEncryptedEnvelopeString(value: string): boolean {
  if (!value.startsWith('{') || !value.includes('"__synclab_enc"')) return false;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    return (
      parsed['__synclab_enc'] === ENCRYPTION_ENVELOPE_VERSION &&
      parsed['alg'] === ENCRYPTION_ALGORITHM &&
      typeof parsed['kid'] === 'string' &&
      typeof parsed['iv'] === 'string' &&
      typeof parsed['ct'] === 'string'
    );
  } catch {
    return false;
  }
}

export async function encryptPayloadString(
  dek: CryptoKey,
  keyId: string,
  plaintext: string,
  aad: string,
): Promise<string> {
  const subtle = requireSubtle();
  const iv = randomBytes(IV_BYTES);
  const ptBytes = encodeAad([plaintext]);
  const ctBuf = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: encodeAad([aad]),
    },
    dek,
    ptBytes,
  );
  const envelope: EncryptedPayloadEnvelope = {
    __synclab_enc: ENCRYPTION_ENVELOPE_VERSION,
    alg: ENCRYPTION_ALGORITHM,
    kid: keyId,
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(ctBuf)),
  };
  return JSON.stringify(envelope);
}

export async function decryptPayloadString(
  dek: CryptoKey,
  envelopeJson: string,
  aad: string,
): Promise<string> {
  const subtle = requireSubtle();
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(envelopeJson) as Record<string, unknown>;
  } catch {
    throw new LocalStorageError(
      'ENCRYPTION_INVALID_ENVELOPE',
      'Encrypted payload envelope is malformed JSON.',
    );
  }

  if (
    parsed['__synclab_enc'] !== ENCRYPTION_ENVELOPE_VERSION ||
    parsed['alg'] !== ENCRYPTION_ALGORITHM ||
    typeof parsed['iv'] !== 'string' ||
    typeof parsed['ct'] !== 'string'
  ) {
    throw new LocalStorageError(
      'ENCRYPTION_INVALID_ENVELOPE',
      'Unsupported or invalid encrypted payload envelope.',
    );
  }

  const iv = base64ToBytes(parsed['iv']);
  const ct = base64ToBytes(parsed['ct']);
  try {
    const plainBuf = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: encodeAad([aad]),
      },
      dek,
      ct,
    );
    return textDecoder.decode(plainBuf);
  } catch {
    throw new LocalStorageError(
      'ENCRYPTION_INVALID_ENVELOPE',
      'Failed to authenticate or decrypt payload envelope (wrong key or tampered data).',
    );
  }
}

export function redactEncryptedEnvelope(value: string): string {
  return isEncryptedEnvelopeString(value) ? ENCRYPTED_PLACEHOLDER : value;
}
