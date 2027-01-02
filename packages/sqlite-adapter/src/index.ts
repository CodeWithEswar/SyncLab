export {
  LOCAL_MIGRATIONS,
  LOCAL_SCHEMA_VERSION,
  type LocalMigration,
} from './migrations/registry.js';
export { DatabaseLifecycleMachine } from './connection/lifecycle.js';
export { detectBrowserStorageCapabilities, queryStorageQuota } from './browser/capabilities.js';
export { acquireDatabaseExclusiveLock } from './coordination/web-locks.js';
export { BoundedWorkerScheduler, type WorkerPortLike } from './worker/scheduler.js';
export {
  DEFAULT_WORKER_SUPERVISOR_POLICY,
  WorkerSupervisor,
  type WorkerFactory,
  type WorkerSupervisorPolicy,
  type WorkerSupervisorSnapshot,
  type WorkerSupervisorState,
} from './worker/supervisor.js';
export {
  DEFAULT_PBKDF2_ITERATIONS,
  ENCRYPTED_PLACEHOLDER,
  ENCRYPTION_ALGORITHM,
  ENCRYPTION_ENVELOPE_VERSION,
  ENCRYPTION_KDF,
  ENCRYPTION_MAX_PASSPHRASE_LENGTH,
  ENCRYPTION_MIN_PASSPHRASE_LENGTH,
  MIN_PBKDF2_ITERATIONS,
  assertValidPassphrase,
  buildPayloadAad,
  decryptPayloadString,
  encryptPayloadString,
  isEncryptedEnvelopeString,
  isWebCryptoAvailable,
  redactEncryptedEnvelope,
  rewrapEncryptionKey,
  setupEncryptionKeyBundle,
  unwrapEncryptionKey,
  type EncryptedPayloadEnvelope,
  type EncryptionSetupResult,
  type LocalEncryptionConfigRow,
} from './crypto/payload-crypto.js';
export { openReplicaStores, type ReplicaStores } from './replica.js';
