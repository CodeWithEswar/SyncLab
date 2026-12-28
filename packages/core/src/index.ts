export { LocalMutationEngine, type ExecuteMutationOptions } from './mutations/engine.js';
export { MutationEventBus, type MutationEventListener } from './mutations/events.js';
export { MemoryMutationStore } from './mutations/memory-store.js';
export { buildImmutableOperation, type BuiltOperation } from './mutations/operation-factory.js';
export { evaluateLocalMutationPolicy } from './mutations/policy.js';
export { validatePayloadAgainstSchema } from './mutations/schema-validator.js';
export type {
  AtomicMutationTx,
  CreateRecordCommand,
  DeleteRecordCommand,
  FaultInjectionPoint,
  LocalMutationStore,
  MutationCommand,
  MutationContext,
  MutationError,
  MutationErrorCode,
  MutationEvent,
  MutationPolicyContext,
  MutationResult,
  OfflineAuthorizationState,
  OutboxEntry,
  OutcomeVerification,
  RecordVersionEntry,
  UpdateRecordCommand,
} from './mutations/types.js';
export { buildDeterministicBatch } from './queues/batch-builder.js';
export { evaluateQueueCapacity, measureQueueCapacity } from './queues/capacity.js';
export { checkQueueConsistency } from './queues/consistency.js';
export {
  DEFAULT_QUEUE_CAPACITY_POLICY,
  INBOX_STATUSES,
  OUTBOX_STATUSES,
  type ClaimBatchRequest,
  type ClaimBatchResult,
  type InboxEntryRecord,
  type InboxIngestResult,
  type InboxStatus,
  type OutboxStatus,
  type PersistentQueueStore,
  type QueueBatch,
  type QueueBatchOptions,
  type QueueCapacityPolicy,
  type QueueCapacitySnapshot,
  type QueueConsistencyIssue,
  type QueueConsistencyReport,
  type QueueError,
  type QueueErrorCategory,
  type QueueErrorCode,
  type QueueEventNotification,
  type QueueEventRecord,
  type QueueLeaseRecord,
  type QueueOperationRecord,
  type QueueSnapshot,
  type QueueTransitionInput,
  type QueueTransitionResult,
  type QueueTx,
  type SkippedOperationInfo,
  type StaleClaimRecoveryResult,
} from './queues/contracts.js';
export { PersistentQueueEngine, type PersistentQueueEngineOptions } from './queues/engine.js';
export { QueueEventBus, type QueueEventListener } from './queues/events.js';
export {
  computeContiguousAppliedCursors,
  parseChangeSequence,
  validateAndFingerprintIncomingChange,
  type IncomingInboxItem,
} from './queues/inbox.js';
export { MemoryQueueStore } from './queues/memory-queue-store.js';
export {
  ACTIVE_CAPACITY_STATUSES,
  INBOX_TRANSITIONS,
  OUTBOX_TRANSITIONS,
  OWNED_OUTBOX_STATUSES,
  assertInboxTransition,
  assertOutboxTransition,
  canTransitionInbox,
  canTransitionOutbox,
} from './queues/state-machine.js';
export {
  validatePushResponseForBatch,
  type AckValidationResult,
} from './synchronization/ack-validator.js';
export {
  PushSyncEngine,
  type PushSyncEngineOptions,
  type PushSyncEventListener,
} from './synchronization/coordinator.js';
export {
  HttpSyncTransport,
  type HttpSyncTransportOptions,
} from './synchronization/http-transport.js';
export { MemoryReconciliationStore } from './synchronization/memory-reconciliation-store.js';
export type {
  LocalReceiptEvidence,
  PushExecutionOptions,
  PushExecutionSummary,
  PushMetricsSnapshot,
  PushReconciliationStore,
  PushRequestHistoryEntry,
  PushSyncEvent,
  PushTimelineEntry,
  PushTransportAdapter,
  PushTransportErrorKind,
  PushTransportResult,
  ReconcileOperationOutcomeInput,
  ReconcileOperationOutcomeResult,
  SyncErrorCategory,
  SyncLifecycleState,
} from './synchronization/types.js';
export { SnapshotBootstrapEngine } from './synchronization/pull/bootstrap-engine.js';
export {
  BidirectionalSyncCoordinator,
  type BidirectionalCoordinatorOptions,
} from './synchronization/pull/bidirectional-coordinator.js';
export { PullSyncEngine, type PullEngineOptions } from './synchronization/pull/pull-engine.js';
export { RealtimeWakeupCoalescer } from './synchronization/pull/realtime-coalescer.js';
export type {
  ApplyPullPageInput,
  ApplyPullPageResult,
  AuthoritativeShadowRecord,
  BidirectionalMode,
  BidirectionalSyncSummary,
  BootstrapExecutionSummary,
  ExtendedSyncLifecycle,
  LocalCheckpointRecord,
  LocalSyncConflictRecord,
  MutationOrigin,
  PullExecutionSummary,
  PullLocalStore,
  PullTransportAdapter,
  PullTransportResult,
  SnapshotTransportResult,
  SyncContext,
} from './synchronization/pull/types.js';
export {
  buildRetentionDryRunReport,
  classifyIdempotencyAttempt,
  computeVersionedOperationFingerprint,
  isSupportedFingerprintVersion,
  shouldPersistReceiptOutcome,
  verifyReceiptIntegrity,
} from './synchronization/idempotency/engine.js';
export {
  CURRENT_FINGERPRINT_VERSION,
  DEFAULT_RETENTION_POLICY,
  SUPPORTED_FINGERPRINT_VERSIONS,
  type DuplicateClassification,
  type FingerprintVersion,
  type IdempotencyDecision,
  type IdempotencyMetricsSnapshot,
  type ReceiptIntegrityFinding,
  type ReceiptIntegrityReport,
  type RetentionDryRunReport,
  type RetentionPolicy,
  type StoredReceiptSummary,
} from './synchronization/idempotency/types.js';
export {
  DEFAULT_CIRCUIT_POLICY,
  CircuitBreaker,
  type CircuitPolicy,
  type CircuitSnapshot,
  type CircuitState,
  type CircuitTransitionEvent,
} from './synchronization/retry/circuit-breaker.js';
export {
  SYSTEM_SCHEDULER_CLOCK,
  classifyStructuredErrorCode,
  getFailureClassification,
  type FailureClassification,
  type FailureClassificationCode,
  type SchedulerClock,
} from './synchronization/retry/classifier.js';
export {
  RetryDecisionEngine,
  computeFairPriority,
  type EvaluateRetryInput,
  type RetryDecision,
  type RetryDecisionEngineOptions,
} from './synchronization/retry/scheduler.js';
export {
  DEFAULT_JOURNAL_RETENTION_POLICY,
  JOURNAL_EVENT_DURABILITY,
  JOURNAL_METADATA_VERSION,
  isJournalEntryEligibleForPruning,
  redactSafeMetadata,
  type ExecutionJournalEntry,
  type ExecutionSessionRecord,
  type ExecutionShutdownState,
  type JournalDurabilityClass,
  type JournalEventType,
  type JournalRetentionPolicy,
  type RecoveryScope,
  type RecoverySessionRecord,
  type RecoverySessionStatus,
} from './synchronization/journal/types.js';
export {
  validateCheckpointForRecovery,
  type CheckpointEvidence,
  type CheckpointValidationExpectation,
  type CheckpointValidationResult,
} from './synchronization/recovery/checkpoint-validator.js';
export {
  CrashInjector,
  SimulatedCrashError,
  type CrashBoundaryPoint,
} from './synchronization/recovery/crash-injector.js';
export {
  classifyInterruptedOperation,
  type ClassifiedInterruptedOperation,
  type InterruptedOperationClassification,
  type OperationRecoveryEvidence,
} from './synchronization/recovery/interrupted-operation-reconciler.js';
export {
  CrashRecoveryEngine,
  type CrashRecoveryActions,
  type RecoveryStageSnapshot,
  type StartupRecoveryInput,
  type StartupRecoveryOutcome,
} from './synchronization/recovery/recovery-engine.js';
export {
  verifyRecoveryInvariants,
  type DiagnosticStatus,
  type InvariantCheckFinding,
  type RecoveryInvariantReport,
  type VerifyRecoveryInvariantsInput,
} from './synchronization/recovery/recovery-invariants.js';
export {
  buildRecoveryPlan,
  isRecoveryPlanCurrent,
  type BuildRecoveryPlanInput,
  type RecoveryBlocker,
  type RecoveryCapability,
  type RecoveryPlan,
  type RecoveryStep,
} from './synchronization/recovery/recovery-planner.js';
export {
  RECOVERY_LIFECYCLE_TRANSITIONS,
  RecoveryLifecycleMachine,
  evaluateDegradedModePolicy,
  type DegradedModePolicy,
  type DegradedModeReason,
  type RecoveryLifecycleState,
  type RecoveryReadiness,
  type RecoveryTransitionRecord,
} from './synchronization/recovery/recovery-state-machine.js';
