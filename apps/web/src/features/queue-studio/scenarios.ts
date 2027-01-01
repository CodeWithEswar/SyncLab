import {
  LocalMutationEngine,
  MemoryMutationStore,
  MemoryQueueStore,
  PersistentQueueEngine,
  type MutationContext,
  type OutboxStatus,
  type QueueCapacityPolicy,
  type QueueOperationRecord,
} from '@synclab/core';
import { generateOperationId } from '@synclab/protocol';

export const SANDBOX_CONTEXT: MutationContext = {
  accountId: '00000000-0000-4000-8000-0000000000a0',
  workspaceId: '00000000-0000-4000-8000-0000000000a1',
  projectId: '00000000-0000-4000-8000-0000000000b1',
  deviceId: '00000000-0000-4000-8000-0000000000c1',
  isGuest: true,
};

export const SANDBOX_COLLECTION_ID = '00000000-0000-4000-8000-0000000000d1';
export const SANDBOX_INITIAL_TIME = '2026-12-28T12:00:00.000Z';
export const SANDBOX_CAPACITY_POLICY: QueueCapacityPolicy = {
  maxPendingOperations: 20,
  maxPendingBytes: 64 * 1024,
  warnRatio: 0.75,
};

export const DEFAULT_LEASE_TTL_MS = 10_000;
export const CLOCK_STEP_MS = 15_000;

export interface SandboxRuntime {
  readonly clockRef: { now: Date };
  readonly mutStore: MemoryMutationStore;
  readonly mutEngine: LocalMutationEngine;
  readonly qStore: MemoryQueueStore;
  readonly qEngine: PersistentQueueEngine;
}

export function createSandboxRuntime(): SandboxRuntime {
  const clockRef = { now: new Date(SANDBOX_INITIAL_TIME) };
  const mutStore = new MemoryMutationStore(SANDBOX_CONTEXT, [
    {
      id: SANDBOX_COLLECTION_ID,
      name: 'Inventory',
      slug: 'inventory',
      schemaDefinition: {
        required: ['item', 'qty'],
        properties: {
          item: { type: 'string', minLength: 1, maxLength: 60 },
          qty: { type: 'integer', minimum: 0 },
        },
      },
      schemaVersion: 1,
      conflictStrategy: 'manual',
      createdAt: SANDBOX_INITIAL_TIME,
      updatedAt: SANDBOX_INITIAL_TIME,
      archivedAt: null,
    },
  ]);
  const qStore = new MemoryQueueStore(SANDBOX_CONTEXT);
  const qEngine = new PersistentQueueEngine(qStore, {
    clock: () => clockRef.now,
    capacityPolicy: SANDBOX_CAPACITY_POLICY,
  });
  return {
    clockRef,
    mutStore,
    mutEngine: new LocalMutationEngine(mutStore),
    qStore,
    qEngine,
  };
}

export interface OutboxStateMeta {
  readonly label: string;
  readonly description: string;
  readonly tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'outline';
  readonly group: 'primary' | 'branch';
}

export const OUTBOX_STATE_META: Readonly<Record<OutboxStatus, OutboxStateMeta>> = {
  pending: {
    label: 'Pending',
    description: 'Queued and eligible once dependencies and backoff clear.',
    tone: 'outline',
    group: 'primary',
  },
  claimed: {
    label: 'Claimed',
    description: 'Reserved under an active lease and monotonic fencing token.',
    tone: 'info',
    group: 'primary',
  },
  in_flight: {
    label: 'In flight',
    description: 'Dispatched for processing; outcome is not yet confirmed.',
    tone: 'info',
    group: 'primary',
  },
  acknowledged: {
    label: 'Acknowledged',
    description: 'Confirmed with authoritative receipt evidence.',
    tone: 'success',
    group: 'primary',
  },
  retry_waiting: {
    label: 'Retry waiting',
    description: 'Paused after transient failure until next eligible time.',
    tone: 'warning',
    group: 'branch',
  },
  outcome_unknown: {
    label: 'Outcome unknown',
    description: 'Lease expired mid-flight; reconcile receipt before retrying.',
    tone: 'warning',
    group: 'branch',
  },
  conflict: {
    label: 'Conflict',
    description: 'Server revision diverged; requires resolution policy.',
    tone: 'warning',
    group: 'branch',
  },
  rejected: {
    label: 'Rejected',
    description: 'Declined permanently by validation or authorization.',
    tone: 'danger',
    group: 'branch',
  },
  dead_letter: {
    label: 'Dead letter',
    description: 'Halted after exhausting retries; preserved for inspection.',
    tone: 'danger',
    group: 'branch',
  },
};

export interface ScenarioStepContext {
  readonly runtime: SandboxRuntime;
  readonly state: {
    lastRecordId: string | null;
    lastRecordRev: number;
    lastOperationId: string | null;
    lastClaimedOpId: string | null;
    lastClaimedOwner: string | null;
    lastFencingToken: number;
    seqCounter: number;
  };
  readonly enqueueOperation: (input: {
    readonly type: 'create' | 'update' | 'delete';
    readonly item: string;
    readonly qty: number;
    readonly chainOnLast: boolean;
    readonly priority?: number;
  }) => Promise<{ ok: boolean; recordId?: string; localRevision?: number; message: string }>;
  readonly setTab?: (tab: string) => void;
}

export interface ScenarioStep {
  readonly title: string;
  readonly detail: string;
  readonly run: (ctx: ScenarioStepContext) => Promise<string>;
}

export interface SimulationScenario {
  readonly id: string;
  readonly label: string;
  readonly category: 'Fundamentals' | 'Network and delivery' | 'Recovery' | 'Capacity';
  readonly summary: string;
  readonly targetTab?: string;
  readonly steps: readonly ScenarioStep[];
}

export const SIMULATION_SCENARIOS: readonly SimulationScenario[] = [
  {
    id: 'basic-lifecycle',
    label: 'Basic operation lifecycle',
    category: 'Fundamentals',
    summary: 'Follow a create operation from pending through lease claim to simulated receipt.',
    targetTab: 'overview',
    steps: [
      {
        title: 'Add create operation',
        detail: 'Writes a validated mutation atomically to the sandbox outbox.',
        run: async (ctx) => {
          const res = await ctx.enqueueOperation({
            type: 'create',
            item: 'Thermal sensor',
            qty: 12,
            chainOnLast: false,
            priority: 10,
          });
          return res.message;
        },
      },
      {
        title: 'Process next batch',
        detail: 'Claims eligible operations under an exclusive lease and fencing token.',
        run: async (ctx) => {
          const claim = ctx.runtime.qEngine.claimNextBatch({
            ownerId: 'sim-worker-1',
            ttlMs: DEFAULT_LEASE_TTL_MS,
            maxOperations: 5,
          });
          if (claim.status !== 'claimed' || !claim.operations[0]) {
            return 'No eligible operations to claim.';
          }
          ctx.state.lastClaimedOpId = claim.operations[0].operationId;
          ctx.state.lastClaimedOwner = claim.lease.ownerId;
          ctx.state.lastFencingToken = claim.lease.fencingToken;
          return `Claimed ${claim.operations.length} op(s) with fencing token #${claim.lease.fencingToken}.`;
        },
      },
      {
        title: 'Dispatch in flight',
        detail: 'Transitions claimed operation to in_flight while holding lease ownership.',
        run: async (ctx) => {
          if (!ctx.state.lastClaimedOpId || !ctx.state.lastClaimedOwner) {
            return 'No claimed operation found.';
          }
          ctx.runtime.qEngine.transitionOperation({
            operationId: ctx.state.lastClaimedOpId,
            toStatus: 'in_flight',
            actor: ctx.state.lastClaimedOwner,
            leaseOwnerId: ctx.state.lastClaimedOwner,
            fencingToken: ctx.state.lastFencingToken,
            reason: 'Simulated push dispatch started',
          });
          return 'Operation moved to in_flight.';
        },
      },
      {
        title: 'Confirm receipt',
        detail: 'Records simulated receipt evidence and moves operation to acknowledged.',
        run: async (ctx) => {
          if (!ctx.state.lastClaimedOpId || !ctx.state.lastClaimedOwner) {
            return 'No in-flight operation found.';
          }
          const receiptId = `rcpt_${generateOperationId().slice(0, 8)}`;
          ctx.runtime.qEngine.transitionOperation({
            operationId: ctx.state.lastClaimedOpId,
            toStatus: 'acknowledged',
            actor: 'sim-server',
            leaseOwnerId: ctx.state.lastClaimedOwner,
            fencingToken: ctx.state.lastFencingToken,
            authoritativeEvidence: { receiptId, serverSequence: '101' },
            reason: `Simulated receipt ${receiptId} (seq 101)`,
          });
          return `Acknowledged with simulated receipt ${receiptId}.`;
        },
      },
    ],
  },
  {
    id: 'chained-operations',
    label: 'Chained operations & blocking',
    category: 'Fundamentals',
    summary: 'See how predecessor dependencies prevent dependent updates from running early.',
    targetTab: 'dependencies',
    steps: [
      {
        title: 'Add root create',
        detail: 'Creates the parent record operation with no predecessor.',
        run: async (ctx) => {
          const res = await ctx.enqueueOperation({
            type: 'create',
            item: 'Battery pack',
            qty: 5,
            chainOnLast: false,
            priority: 10,
          });
          return res.message;
        },
      },
      {
        title: 'Add dependent update',
        detail: 'Chains an update requiring the root create to be acknowledged first.',
        run: async (ctx) => {
          const res = await ctx.enqueueOperation({
            type: 'update',
            item: 'Battery pack',
            qty: 8,
            chainOnLast: true,
            priority: 5,
          });
          return res.message;
        },
      },
      {
        title: 'Claim eligible root only',
        detail: 'Scheduler skips the dependent update even though it has higher priority.',
        run: async (ctx) => {
          const claim = ctx.runtime.qEngine.claimNextBatch({
            ownerId: 'sim-worker-1',
            ttlMs: DEFAULT_LEASE_TTL_MS,
            maxOperations: 1,
          });
          if (claim.status !== 'claimed' || !claim.operations[0]) {
            return 'No eligible root operations.';
          }
          ctx.state.lastClaimedOpId = claim.operations[0].operationId;
          ctx.state.lastClaimedOwner = claim.lease.ownerId;
          ctx.state.lastFencingToken = claim.lease.fencingToken;
          return `Claimed ${claim.operations.length} op(s); skipped ${claim.skipped.length} dependent op(s) (${claim.skipped[0]?.reason ?? 'none'}).`;
        },
      },
      {
        title: 'Acknowledge root & unlock dependent',
        detail: 'Completing the predecessor makes the chained update eligible.',
        run: async (ctx) => {
          if (!ctx.state.lastClaimedOpId || !ctx.state.lastClaimedOwner) {
            return 'No root operation claimed.';
          }
          ctx.runtime.qEngine.transitionOperation({
            operationId: ctx.state.lastClaimedOpId,
            toStatus: 'in_flight',
            actor: ctx.state.lastClaimedOwner,
            leaseOwnerId: ctx.state.lastClaimedOwner,
            fencingToken: ctx.state.lastFencingToken,
          });
          ctx.runtime.qEngine.transitionOperation({
            operationId: ctx.state.lastClaimedOpId,
            toStatus: 'acknowledged',
            actor: 'sim-server',
            leaseOwnerId: ctx.state.lastClaimedOwner,
            fencingToken: ctx.state.lastFencingToken,
            authoritativeEvidence: {
              receiptId: `rcpt_${generateOperationId().slice(0, 8)}`,
              serverSequence: '102',
            },
          });
          const next = ctx.runtime.qEngine.previewNextBatch({ maxOperations: 5 });
          return `Root acknowledged. ${next.operations.length} dependent op(s) now eligible.`;
        },
      },
    ],
  },
  {
    id: 'temporary-failure',
    label: 'Retry & backoff',
    category: 'Recovery',
    summary: 'Simulate a transient network error, backoff delay, and subsequent retry.',
    targetTab: 'outbox',
    steps: [
      {
        title: 'Queue & dispatch operation',
        detail: 'Creates, claims, and moves an operation into in_flight.',
        run: async (ctx) => {
          await ctx.enqueueOperation({
            type: 'create',
            item: 'Relay module',
            qty: 3,
            chainOnLast: false,
          });
          const claim = ctx.runtime.qEngine.claimNextBatch({
            ownerId: 'sim-worker-1',
            ttlMs: DEFAULT_LEASE_TTL_MS,
            maxOperations: 5,
          });
          if (claim.status !== 'claimed' || !claim.operations[0]) return 'Claim failed.';
          const op = claim.operations[0];
          ctx.state.lastClaimedOpId = op.operationId;
          ctx.state.lastClaimedOwner = claim.lease.ownerId;
          ctx.state.lastFencingToken = claim.lease.fencingToken;
          ctx.runtime.qEngine.transitionOperation({
            operationId: op.operationId,
            toStatus: 'in_flight',
            actor: claim.lease.ownerId,
            leaseOwnerId: claim.lease.ownerId,
            fencingToken: claim.lease.fencingToken,
          });
          return 'Operation dispatched (in_flight).';
        },
      },
      {
        title: 'Simulate transient failure',
        detail: 'Moves operation to retry_waiting with a 15s backoff window.',
        run: async (ctx) => {
          if (!ctx.state.lastClaimedOpId || !ctx.state.lastClaimedOwner) return 'Missing op.';
          const nextEligibleAt = new Date(
            ctx.runtime.clockRef.now.getTime() + CLOCK_STEP_MS,
          ).toISOString();
          ctx.runtime.qEngine.transitionOperation({
            operationId: ctx.state.lastClaimedOpId,
            toStatus: 'retry_waiting',
            actor: 'sim-transport',
            leaseOwnerId: ctx.state.lastClaimedOwner,
            fencingToken: ctx.state.lastFencingToken,
            nextEligibleAt,
            errorCode: 'SIMULATED_NETWORK_TIMEOUT',
            errorCategory: 'transport',
            reason: 'Transient 503 — scheduled retry after 15s backoff',
          });
          return 'Scheduled in retry_waiting (+15s simulated backoff).';
        },
      },
      {
        title: 'Advance simulation clock & verify eligibility',
        detail: 'Fast-forwards virtual clock past nextEligibleAt without waiting in real time.',
        run: async (ctx) => {
          ctx.runtime.clockRef.now = new Date(ctx.runtime.clockRef.now.getTime() + CLOCK_STEP_MS);
          const next = ctx.runtime.qEngine.previewNextBatch({ maxOperations: 5 });
          return `Clock advanced +15s. ${next.operations.length} op(s) eligible for retry.`;
        },
      },
    ],
  },
  {
    id: 'lost-response',
    label: 'Lost server response',
    category: 'Network and delivery',
    summary: 'Observe why expired in-flight operations move to outcome_unknown before retry.',
    targetTab: 'leases',
    steps: [
      {
        title: 'Dispatch operation',
        detail: 'Claims and moves an operation into in_flight.',
        run: async (ctx) => {
          await ctx.enqueueOperation({
            type: 'create',
            item: 'Flow valve',
            qty: 4,
            chainOnLast: false,
          });
          const claim = ctx.runtime.qEngine.claimNextBatch({
            ownerId: 'sim-worker-1',
            ttlMs: DEFAULT_LEASE_TTL_MS,
            maxOperations: 5,
          });
          if (claim.status !== 'claimed' || !claim.operations[0]) return 'Claim failed.';
          const op = claim.operations[0];
          ctx.state.lastClaimedOpId = op.operationId;
          ctx.state.lastClaimedOwner = claim.lease.ownerId;
          ctx.state.lastFencingToken = claim.lease.fencingToken;
          ctx.runtime.qEngine.transitionOperation({
            operationId: op.operationId,
            toStatus: 'in_flight',
            actor: claim.lease.ownerId,
            leaseOwnerId: claim.lease.ownerId,
            fencingToken: claim.lease.fencingToken,
          });
          return 'Dispatched in_flight; awaiting server response.';
        },
      },
      {
        title: 'Expire lease & recover',
        detail: 'Simulates a dropped response; recovery flags outcome_unknown safely.',
        run: async (ctx) => {
          ctx.runtime.clockRef.now = new Date(ctx.runtime.clockRef.now.getTime() + CLOCK_STEP_MS);
          const rec = ctx.runtime.qEngine.recoverStaleClaims();
          return `Expired ${rec.expiredLeaseIds.length} lease(s): ${rec.markedOutcomeUnknown.length} marked outcome_unknown.`;
        },
      },
      {
        title: 'Reconcile via receipt',
        detail: 'Preserves operationId and resolves outcome_unknown once receipt is verified.',
        run: async (ctx) => {
          if (!ctx.state.lastClaimedOpId) return 'Missing op.';
          const receiptId = `rcpt_${generateOperationId().slice(0, 8)}`;
          ctx.runtime.qEngine.transitionOperation({
            operationId: ctx.state.lastClaimedOpId,
            toStatus: 'acknowledged',
            actor: 'receipt-reconciler',
            authoritativeEvidence: { receiptId, serverSequence: '105' },
            reason: 'Receipt confirmed server already applied operationId',
          });
          return `Reconciled outcome_unknown → acknowledged (${receiptId}).`;
        },
      },
    ],
  },
  {
    id: 'duplicate-delivery',
    label: 'Duplicate delivery & quarantine',
    category: 'Network and delivery',
    summary: 'Verify exact duplicate deduplication and conflicting payload quarantine in inbox.',
    targetTab: 'inbox',
    steps: [
      {
        title: 'Receive stream seq #1',
        detail: 'Stages a valid incoming change in the isolated inbox.',
        run: async (ctx) => {
          const res = await ctx.runtime.qEngine.ingestInboxChange({
            workspaceId: SANDBOX_CONTEXT.workspaceId,
            projectId: SANDBOX_CONTEXT.projectId,
            streamId: 'main',
            change: {
              sequence: '1',
              collectionId: SANDBOX_COLLECTION_ID,
              recordId: '00000000-0000-4000-8000-000000000f01',
              operationId: '00000000-0000-4000-8000-000000000f02',
              changeType: 'create',
              recordRevision: '1',
              schemaVersion: 1,
              payload: { item: 'Demo item', qty: 10 },
              committedAt: SANDBOX_INITIAL_TIME,
            },
          });
          return `Inbox seq #1: ${res.status}.`;
        },
      },
      {
        title: 'Deliver identical duplicate',
        detail: 'Same SHA-256 fingerprint is safely deduplicated without double-apply.',
        run: async (ctx) => {
          const res = await ctx.runtime.qEngine.ingestInboxChange({
            workspaceId: SANDBOX_CONTEXT.workspaceId,
            projectId: SANDBOX_CONTEXT.projectId,
            streamId: 'main',
            change: {
              sequence: '1',
              collectionId: SANDBOX_COLLECTION_ID,
              recordId: '00000000-0000-4000-8000-000000000f01',
              operationId: '00000000-0000-4000-8000-000000000f02',
              changeType: 'create',
              recordRevision: '1',
              schemaVersion: 1,
              payload: { item: 'Demo item', qty: 10 },
              committedAt: SANDBOX_INITIAL_TIME,
            },
          });
          return `Duplicate seq #1: ${res.status}.`;
        },
      },
      {
        title: 'Deliver conflicting duplicate',
        detail: 'Mismatched payload for same sequence triggers quarantine.',
        run: async (ctx) => {
          const res = await ctx.runtime.qEngine.ingestInboxChange({
            workspaceId: SANDBOX_CONTEXT.workspaceId,
            projectId: SANDBOX_CONTEXT.projectId,
            streamId: 'main',
            change: {
              sequence: '1',
              collectionId: SANDBOX_COLLECTION_ID,
              recordId: '00000000-0000-4000-8000-000000000f01',
              operationId: '00000000-0000-4000-8000-000000000f02',
              changeType: 'create',
              recordRevision: '1',
              schemaVersion: 1,
              payload: { item: 'Demo item', qty: 999 },
              committedAt: SANDBOX_INITIAL_TIME,
            },
          });
          return res.status === 'quarantined'
            ? `Conflicting seq #1 quarantined (${res.error.code}).`
            : `Inbox result: ${res.status}.`;
        },
      },
    ],
  },
  {
    id: 'lease-expiration',
    label: 'Lease expiration recovery',
    category: 'Recovery',
    summary: 'See how abandoned pre-dispatch claims return safely to pending.',
    targetTab: 'leases',
    steps: [
      {
        title: 'Add & claim operation',
        detail: 'Reserves a pending operation with a 10s lease TTL.',
        run: async (ctx) => {
          await ctx.enqueueOperation({
            type: 'create',
            item: 'Beacon node',
            qty: 2,
            chainOnLast: false,
          });
          const claim = ctx.runtime.qEngine.claimNextBatch({
            ownerId: 'stalled-worker',
            ttlMs: DEFAULT_LEASE_TTL_MS,
            maxOperations: 5,
          });
          return claim.status === 'claimed'
            ? `Lease #${claim.lease.fencingToken} acquired (expires in 10s).`
            : 'Nothing to claim.';
        },
      },
      {
        title: 'Advance clock +15s & recover',
        detail: 'Expired pre-dispatch claim returns directly to pending.',
        run: async (ctx) => {
          ctx.runtime.clockRef.now = new Date(ctx.runtime.clockRef.now.getTime() + CLOCK_STEP_MS);
          const rec = ctx.runtime.qEngine.recoverStaleClaims();
          return `Recovered ${rec.recoveredToPending.length} claimed op(s) back to pending.`;
        },
      },
    ],
  },
  {
    id: 'capacity-exhaustion',
    label: 'Capacity & backpressure',
    category: 'Capacity',
    summary: 'Fill the 20-operation sandbox queue to observe safe backpressure rejection.',
    targetTab: 'overview',
    steps: [
      {
        title: 'Fill queue to capacity limit',
        detail: 'Enqueues operations until the 20-op sandbox cap rejects new writes.',
        run: async (ctx) => {
          let accepted = 0;
          let rejected = 0;
          for (let i = 0; i < 22; i += 1) {
            const res = await ctx.enqueueOperation({
              type: 'create',
              item: `Batch item #${i + 1}`,
              qty: i + 1,
              chainOnLast: false,
            });
            if (res.ok) accepted += 1;
            else rejected += 1;
          }
          return `Accepted ${accepted} op(s); backpressure rejected ${rejected} while preserving all existing ops.`;
        },
      },
    ],
  },
  {
    id: 'dead-letter-recovery',
    label: 'Dead-letter recovery',
    category: 'Recovery',
    summary: 'Move a failing op to dead_letter and reprocess it preserving its operationId.',
    targetTab: 'dead-letters',
    steps: [
      {
        title: 'Queue & move to dead letter',
        detail: 'Simulates an exhausted operation quarantined for operator review.',
        run: async (ctx) => {
          await ctx.enqueueOperation({
            type: 'create',
            item: 'Pressure gauge',
            qty: 1,
            chainOnLast: false,
          });
          const ops = ctx.runtime.qStore.listOperations();
          const last = ops[ops.length - 1];
          if (!last) return 'No operation queued.';
          ctx.state.lastOperationId = last.operationId;
          ctx.runtime.qEngine.transitionOperation({
            operationId: last.operationId,
            toStatus: 'dead_letter',
            actor: 'retry-exhaustion',
            errorCode: 'RETRY_BUDGET_EXHAUSTED',
            errorCategory: 'transport',
            reason: 'Simulated permanent failure after retry exhaustion',
          });
          return `Moved ${last.operationId.slice(0, 8)} to dead_letter.`;
        },
      },
      {
        title: 'Reprocess preserving identity',
        detail: 'Returns dead-letter operation to pending with identical operationId & SHA-256.',
        run: async (ctx) => {
          if (!ctx.state.lastOperationId) return 'No dead-letter op found.';
          ctx.runtime.qEngine.reprocessDeadLetter(ctx.state.lastOperationId, 'sim-operator');
          return `Reprocessed ${ctx.state.lastOperationId.slice(0, 8)} back to pending.`;
        },
      },
    ],
  },
];

export function explainDependency(
  op: QueueOperationRecord,
  byId: ReadonlyMap<string, QueueOperationRecord>,
): { readonly label: string; readonly blocked: boolean } {
  if (!op.predecessorOperationId) {
    return { label: 'Root operation — no predecessor required.', blocked: false };
  }
  const pred = byId.get(op.predecessorOperationId);
  if (!pred) {
    return { label: 'Predecessor missing from queue store.', blocked: true };
  }
  if (pred.status === 'acknowledged') {
    return {
      label: `Predecessor ${pred.operationId.slice(0, 8)} acknowledged — ready.`,
      blocked: false,
    };
  }
  return {
    label: `Waiting for preceding ${pred.operationType} (${pred.operationId.slice(0, 8)}) — currently ${pred.status}.`,
    blocked: true,
  };
}
