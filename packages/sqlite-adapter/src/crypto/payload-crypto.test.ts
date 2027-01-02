import { describe, expect, it } from 'vitest';
import { LocalStorageError } from '@synclab/storage-contracts';
import {
  ENCRYPTED_PLACEHOLDER,
  MIN_PBKDF2_ITERATIONS,
  buildPayloadAad,
  decryptPayloadString,
  encryptPayloadString,
  isEncryptedEnvelopeString,
  isWebCryptoAvailable,
  redactEncryptedEnvelope,
  rewrapEncryptionKey,
  setupEncryptionKeyBundle,
  unwrapEncryptionKey,
} from './payload-crypto.js';

const TEST_DB_ID = 'synclab-acct-0123456789abcdef';

describe('payload-crypto (WebCrypto AES-256-GCM envelope encryption)', () => {
  it('supports setup, unlock, encrypt/decrypt round-trip, and redaction', async () => {
    expect(isWebCryptoAvailable()).toBe(true);

    const { config, dek } = await setupEncryptionKeyBundle(TEST_DB_ID, 'correct-horse-battery', {
      iterations: MIN_PBKDF2_ITERATIONS,
    });
    expect(config.algorithm).toBe('A256GCM');
    expect(config.kdf).toBe('PBKDF2-SHA256');
    expect(dek.extractable).toBe(false);

    const unlocked = await unwrapEncryptionKey(TEST_DB_ID, config, 'correct-horse-battery');
    expect(unlocked.extractable).toBe(false);

    const aad = buildPayloadAad(TEST_DB_ID, 'local_records', 'rec_1', 'payload');
    const plaintext = JSON.stringify({ title: 'Offline invoice', total: 4200 });
    const ciphertext = await encryptPayloadString(dek, config.keyId, plaintext, aad);

    expect(ciphertext).not.toContain('Offline invoice');
    expect(isEncryptedEnvelopeString(ciphertext)).toBe(true);
    expect(redactEncryptedEnvelope(ciphertext)).toBe(ENCRYPTED_PLACEHOLDER);

    const decrypted = await decryptPayloadString(unlocked, ciphertext, aad);
    expect(decrypted).toBe(plaintext);
  });

  it('rejects wrong passphrases, weak passphrases, tampered ciphertext, and swapped AAD', async () => {
    await expect(
      setupEncryptionKeyBundle(TEST_DB_ID, 'short', { iterations: MIN_PBKDF2_ITERATIONS }),
    ).rejects.toMatchObject({ code: 'ENCRYPTION_PASSPHRASE_WEAK' });

    const { config, dek } = await setupEncryptionKeyBundle(TEST_DB_ID, 'strong-test-passphrase', {
      iterations: MIN_PBKDF2_ITERATIONS,
    });

    await expect(unwrapEncryptionKey(TEST_DB_ID, config, 'wrong-passphrase')).rejects.toThrowError(
      LocalStorageError,
    );
    await expect(
      unwrapEncryptionKey(TEST_DB_ID, config, 'wrong-passphrase'),
    ).rejects.toMatchObject({ code: 'ENCRYPTION_WRONG_PASSPHRASE' });

    // Wrong databaseId AAD fails unwrap
    await expect(
      unwrapEncryptionKey('synclab-acct-fedcba9876543210', config, 'strong-test-passphrase'),
    ).rejects.toMatchObject({ code: 'ENCRYPTION_WRONG_PASSPHRASE' });

    const aad = buildPayloadAad(TEST_DB_ID, 'local_records', 'rec_1', 'payload');
    const ciphertext = await encryptPayloadString(dek, config.keyId, '{"secret":true}', aad);

    // Swapped record ID fails authenticated decryption
    const wrongAad = buildPayloadAad(TEST_DB_ID, 'local_records', 'rec_2', 'payload');
    await expect(decryptPayloadString(dek, ciphertext, wrongAad)).rejects.toMatchObject({
      code: 'ENCRYPTION_INVALID_ENVELOPE',
    });

    // Tampered ciphertext fails authenticated decryption
    const parsed = JSON.parse(ciphertext) as { ct: string; iv: string; kid: string };
    const tamperedBytes = Buffer.from(parsed.ct, 'base64');
    tamperedBytes[0] = (tamperedBytes[0] ?? 0) ^ 0xff;
    const tampered = JSON.stringify({ ...parsed, ct: tamperedBytes.toString('base64') });
    await expect(decryptPayloadString(dek, tampered, aad)).rejects.toMatchObject({
      code: 'ENCRYPTION_INVALID_ENVELOPE',
    });
  });

  it('rotates passphrase without losing access to existing encrypted payloads', async () => {
    const { config, dek } = await setupEncryptionKeyBundle(TEST_DB_ID, 'old-passphrase-123', {
      iterations: MIN_PBKDF2_ITERATIONS,
    });
    const aad = buildPayloadAad(TEST_DB_ID, 'local_outbox', 'op_1', 'canonical_envelope');
    const ciphertext = await encryptPayloadString(dek, config.keyId, '{"op":"create"}', aad);

    const rotated = await rewrapEncryptionKey(
      TEST_DB_ID,
      config,
      'old-passphrase-123',
      'new-passphrase-456',
      { iterations: MIN_PBKDF2_ITERATIONS },
    );
    expect(rotated.config.rotatedAt).not.toBeNull();
    expect(rotated.config.saltB64).not.toBe(config.saltB64);

    // Old passphrase fails after rotation
    await expect(
      unwrapEncryptionKey(TEST_DB_ID, rotated.config, 'old-passphrase-123'),
    ).rejects.toMatchObject({ code: 'ENCRYPTION_WRONG_PASSPHRASE' });

    // New passphrase decrypts previously encrypted payload
    const unlocked = await unwrapEncryptionKey(TEST_DB_ID, rotated.config, 'new-passphrase-456');
    expect(await decryptPayloadString(unlocked, ciphertext, aad)).toBe('{"op":"create"}');
  });
});
