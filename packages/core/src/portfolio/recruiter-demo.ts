/**
 * Deterministic 7-step educational state sequence backing `/recruiter`.
 * Clearly labeled as a local educational state model — does NOT execute live cloud infra (PRODUCT-004).
 */

export interface RecruiterDemoStep {
  readonly stepNumber: number;
  readonly title: string;
  readonly summary: string;
  readonly deviceAStatus: 'online' | 'offline';
  readonly deviceAStock: number;
  readonly deviceBStock: number;
  readonly authoritativeStock: number;
  readonly pendingOperations: number;
  readonly deliveryAttempts: number;
  readonly uniqueAuthoritativeEffects: number;
  readonly outcomeNote: string;
}

export const RECRUITER_DEMO_STEPS: readonly RecruiterDemoStep[] = [
  {
    stepNumber: 1,
    title: 'Initial state',
    summary: 'Device A, Device B, and the authoritative server all start with 100 units.',
    deviceAStatus: 'online',
    deviceAStock: 100,
    deviceBStock: 100,
    authoritativeStock: 100,
    pendingOperations: 0,
    deliveryAttempts: 0,
    uniqueAuthoritativeEffects: 0,
    outcomeNote: 'No pending operations or unacknowledged writes.',
  },
  {
    stepNumber: 2,
    title: 'Device A goes offline & sells 10',
    summary:
      'Device A commits the local sale atomically alongside an immutable outbox operation (op_a).',
    deviceAStatus: 'offline',
    deviceAStock: 90,
    deviceBStock: 100,
    authoritativeStock: 100,
    pendingOperations: 1,
    deliveryAttempts: 0,
    uniqueAuthoritativeEffects: 0,
    outcomeNote: 'Provisional local state = 90; durable outbox holds 1 pending operation.',
  },
  {
    stepNumber: 3,
    title: 'Device B sells 20 online',
    summary:
      'While Device A stays offline, Device B posts op_b directly and the server commits stock = 80.',
    deviceAStatus: 'offline',
    deviceAStock: 90,
    deviceBStock: 80,
    authoritativeStock: 80,
    pendingOperations: 1,
    deliveryAttempts: 1,
    uniqueAuthoritativeEffects: 1,
    outcomeNote: 'Authoritative receipt rcpt_b persisted for op_b.',
  },
  {
    stepNumber: 4,
    title: 'Device A reconnects — response lost',
    summary:
      'Device A pushes op_a; server commits (80 -> 70), but the HTTP response drops before reaching A.',
    deviceAStatus: 'online',
    deviceAStock: 90,
    deviceBStock: 80,
    authoritativeStock: 70,
    pendingOperations: 1,
    deliveryAttempts: 2,
    uniqueAuthoritativeEffects: 2,
    outcomeNote: 'op_a enters outcome_unknown locally — client will NOT mint a new operation ID.',
  },
  {
    stepNumber: 5,
    title: 'Duplicate delivery retried (3x op_a)',
    summary:
      'Client retries the exact same immutable op_a twice more; server returns cached duplicate receipts.',
    deviceAStatus: 'online',
    deviceAStock: 90,
    deviceBStock: 80,
    authoritativeStock: 70,
    pendingOperations: 1,
    deliveryAttempts: 4,
    uniqueAuthoritativeEffects: 2,
    outcomeNote: 'Idempotency prevents double deduction — authoritative stock stays 70.',
  },
  {
    stepNumber: 6,
    title: 'Receipt recovery & acknowledgement',
    summary:
      'Device A reconciles the authoritative receipt for op_a and clears its outbox entry safely.',
    deviceAStatus: 'online',
    deviceAStock: 70,
    deviceBStock: 80,
    authoritativeStock: 70,
    pendingOperations: 0,
    deliveryAttempts: 4,
    uniqueAuthoritativeEffects: 2,
    outcomeNote: 'Outbox drained cleanly; 0 duplicate authoritative effects.',
  },
  {
    stepNumber: 7,
    title: 'Incremental pull & verified convergence',
    summary:
      'Both devices pull missed changes past their checkpoints and settle identically at 70 units.',
    deviceAStatus: 'online',
    deviceAStock: 70,
    deviceBStock: 70,
    authoritativeStock: 70,
    pendingOperations: 0,
    deliveryAttempts: 4,
    uniqueAuthoritativeEffects: 2,
    outcomeNote: 'All replicas converged at 70 (100 - 10 - 20). Inventory invariant preserved.',
  },
] as const;

export function getRecruiterDemoStep(index: number): RecruiterDemoStep {
  const clamped = Math.max(0, Math.min(RECRUITER_DEMO_STEPS.length - 1, Math.trunc(index)));
  const step = RECRUITER_DEMO_STEPS[clamped];
  if (step) return step;
  const fallback = RECRUITER_DEMO_STEPS[0];
  if (!fallback) throw new Error('RECRUITER_DEMO_STEPS cannot be empty.');
  return fallback;
}
