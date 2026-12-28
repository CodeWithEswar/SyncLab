export { PriorityQueue, type Comparator } from './queues/priority-queue.js';
export { DependencyGraph, type DependencyCycleResult } from './graphs/dependency-graph.js';
export { topologicalSort, type TopologicalSortResult } from './graphs/topological-sort.js';
export {
  DEFAULT_RETRY_POLICY,
  calculateExponentialBackoff,
  computeJitteredDelay,
  createSeededRng,
  parseRetryAfterHeader,
  previewBackoffSeries,
  validateRetryPolicy,
  type JitterStrategy,
  type JitteredDelayResult,
  type RetryPolicyConfig,
  type ValidatedRetryConfigResult,
} from './scheduling/backoff.js';
export { TokenBucketBudget } from './scheduling/retry-budget.js';
export {
  DEFAULT_CLOCK_BOUNDS,
  FORBIDDEN_REPLICA_KEYS,
  SAFE_REPLICA_ID_PATTERN,
  assertValidCounter,
  assertValidReplicaId,
  type CausalRelationship,
  type ClockBoundsPolicy,
  type DomainCausalRelationship,
  type HybridTimestamp,
  type ReplicaId,
  type SerializedCausalClockV1,
  type SerializedHybridTimestamp,
  type VectorClock,
} from './clocks/contracts.js';
export {
  compareLamportDisplayOrder,
  createLamportClock,
  observeLamport,
  tickLamport,
  type LamportClock,
  type LamportTransitionResult,
} from './clocks/lamport-clock.js';
export {
  compareVectorClocks,
  compareVectorClocksDetailed,
  createVectorClock,
  getVectorComponent,
  incrementVectorClock,
  mergeVectorClocks,
  observeVectorClock,
  type DetailedVectorComparison,
  type VectorComponentComparison,
} from './clocks/vector-clock.js';
export {
  HlcClockAnomalyError,
  compareHlcTimestamps,
  observeHlc,
  tickHlc,
  type HlcRuleApplied,
  type HlcTransitionResult,
} from './clocks/hybrid-logical-clock.js';
export {
  deserializeCausalClockV1,
  deserializeVectorClock,
  serializeCausalClockV1,
  serializeVectorClock,
} from './clocks/clock-serialization.js';
export {
  CausalGraph,
  type CausalEdgeKind,
  type CausalGraphEdge,
  type CausalGraphNode,
} from './graphs/causal-graph.js';
export {
  bfsReachableNodes,
  buildUndirectedAdjacencyList,
  computeDeterministicLayout,
  computeGraphBoundingBox,
  findConnectedComponents,
  type GraphBoundingBox,
  type GraphPoint,
  type LayoutEdgeInput,
  type LayoutNodeInput,
  type TopologyLayoutMode,
} from './graphs/topology-layout.js';
export {
  FORBIDDEN_DIFF_KEYS,
  escapeJsonPointerToken,
  joinJsonPointer,
  parseJsonPointer,
  pathsOverlap,
  unescapeJsonPointerToken,
} from './diff/field-path.js';
export {
  DEFAULT_DIFF_OPTIONS,
  classifyJsonValue,
  computeStructuralDiff,
  deepStructuralEqual,
  isPlainObject,
  type FieldChangeKind,
  type FieldDifference,
  type JsonValueKind,
  type StructuralDiffOptions,
} from './diff/structural-diff.js';
export {
  computeThreeWayDiff,
  type PathOverlapDetail,
  type ThreeWayDiffResult,
} from './diff/three-way-diff.js';
export {
  DEFAULT_TEXT_DIFF_LIMITS,
  computeLineDiff,
  reconstructTargetText,
  type TextDiffLine,
  type TextDiffOptions,
  type TextDiffResult,
} from './diff/text-diff.js';
export { mergeThreeWay, type ThreeWayMergeResult } from './merging/three-way-merge.js';
export {
  mergeQuantityAdjustments,
  type OperationMergeResult,
  type QuantityAdjustmentOperation,
} from './merging/operation-merge.js';
export {
  DECIMAL_NONNEG_PATTERN,
  DEFAULT_CRDT_BOUNDS,
  assertSafeCrdtKey,
  assertSafeScalarElement,
  sortUtf16,
  type CrdtBoundsPolicy,
  type CrdtReplicaContext,
  type CrdtType,
} from './crdt/contracts.js';
export {
  G_COUNTER_V1,
  createGCounterType,
  type GCounterIncrementCommand,
  type GCounterState,
} from './crdt/g-counter.js';
export {
  PN_COUNTER_V1,
  createPNCounterType,
  type PNCounterCommand,
  type PNCounterState,
} from './crdt/pn-counter.js';
export { G_SET_V1, createGSetType, type GSetAddCommand, type GSetState } from './crdt/g-set.js';
export { OR_SET_V1, createORSetType, type ORSetCommand, type ORSetState } from './crdt/or-set.js';
export {
  LWW_REGISTER_V1,
  type LwwRegisterState,
  type LwwRegisterWriteCommand,
} from './crdt/lww-register.js';
export {
  CRDT_MAP_V1,
  type CrdtProfileMapCommand,
  type CrdtProfileMapState,
  type CrdtProfileMapValue,
} from './crdt/crdt-map.js';
export {
  DEFAULT_HASHING_BOUNDS,
  HASH_DOMAINS,
  HASH_FORMAT_VERSION,
  STATE_FORMAT_VERSION,
  canonicalizeStateValue,
  hashDomainSeparated,
  sha256HexUtf8,
  type CanonicalHashingBounds,
} from './hashing/domain-separation.js';
export {
  COMPARISON_MODE_SPECS,
  buildCanonicalRecordEnvelope,
  classifyRecordStateKind,
  type CanonicalRecordInput,
  type CanonicalRecordKind,
  type ComparisonMode,
  type ComparisonModeSpec,
} from './hashing/canonical-state.js';
export { computeRecordFingerprint, type RecordFingerprint } from './hashing/record-fingerprint.js';
export {
  computeCollectionFingerprint,
  computeProjectFingerprint,
  type CollectionFingerprint,
  type ProjectFingerprint,
} from './hashing/collection-fingerprint.js';
export {
  DEFAULT_MERKLE_BOUNDS,
  MERKLE_TREE_FORMAT_VERSION,
  type MerkleBoundsConfig,
  type MerkleComparisonOptions,
  type MerkleComparisonResult,
  type MerkleDifferenceKind,
  type MerkleLeafEntry,
  type MerkleManifest,
  type MerkleNode,
  type MerkleRecordDifference,
  type MerkleTree,
} from './merkle/contracts.js';
export {
  buildMerkleCompositeKey,
  computePartitionPath,
  formatRangeLabel,
} from './merkle/range-partition.js';
export { buildMerkleTree } from './merkle/tree-builder.js';
export { areMerkleManifestsCompatible, compareMerkleTrees } from './merkle/tree-comparison.js';
export {
  reconcileRecordSets,
  type SetReconciliationEntry,
  type SetReconciliationStatus,
  type SetReconciliationSummary,
} from './consistency/set-reconciliation.js';
export {
  checkManifestCompatibility,
  groupEquivalentManifests,
  type ComparableManifestHeader,
  type EquivalenceGroup,
} from './consistency/state-comparison.js';
export {
  compareCausalContexts,
  type ConsistencyCausalRelation,
} from './consistency/causal-comparison.js';
export {
  runInvariantEvaluators,
  type InvariantEvaluationResult,
  type InvariantEvaluator,
  type InvariantSeverity,
  type InvariantStatus,
} from './consistency/invariant-evaluation.js';
export {
  BandwidthThrottleBucket,
  BoundedReorderBuffer,
  VirtualClockScheduler,
  createIsolatedRandomStream,
  deriveStreamSeed,
  measureApplicationPayloadBytes,
  sampleBernoulli,
  sampleUniformJitteredDelayMs,
  type ScheduledVirtualEvent,
  type VirtualClockSchedulerOptions,
} from './networking/index.js';
export {
  DEFAULT_LATENCY_BUCKETS_MS,
  FixedHistogram,
  WelfordAccumulator,
  estimateHistogramPercentile,
  mergeHistograms,
  parseW3CTraceParent,
  type FixedHistogramSnapshot,
  type ParsedTraceParent,
} from './statistics/metrics.js';
