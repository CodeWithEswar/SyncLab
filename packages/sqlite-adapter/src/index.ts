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
