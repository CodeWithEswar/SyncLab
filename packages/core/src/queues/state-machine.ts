import type { InboxStatus, OutboxStatus, QueueError } from './contracts.js';

/**
 * Explicit outbox lifecycle transition matrix (QUE-004, QUE-006).
 * Only transitions listed here are permitted; all others fail cleanly.
 */
export const OUTBOX_TRANSITIONS: Readonly<Record<OutboxStatus, readonly OutboxStatus[]>> = {
  pending: ['claimed', 'rejected', 'dead_letter'],
  claimed: ['in_flight', 'pending', 'rejected', 'dead_letter'],
  in_flight: [
    'acknowledged',
    'retry_waiting',
    'outcome_unknown',
    'conflict',
    'rejected',
    'dead_letter',
  ],
  acknowledged: [],
  retry_waiting: ['pending', 'claimed', 'dead_letter', 'rejected'],
  outcome_unknown: [
    'acknowledged',
    'pending',
    'retry_waiting',
    'conflict',
    'rejected',
    'dead_letter',
  ],
  conflict: ['pending', 'rejected', 'dead_letter'],
  rejected: ['pending', 'dead_letter'],
  dead_letter: ['pending'],
};

/**
 * Explicit inbox lifecycle transition matrix (QUE-020..QUE-022).
 */
export const INBOX_TRANSITIONS: Readonly<Record<InboxStatus, readonly InboxStatus[]>> = {
  received: ['validated', 'quarantined', 'blocked'],
  validated: ['ready', 'quarantined', 'blocked'],
  ready: ['applied', 'blocked', 'quarantined'],
  applied: [],
  blocked: ['ready', 'quarantined'],
  quarantined: ['validated'],
};

/**
 * States where a worker holds exclusive ownership and must present matching
 * `claimOwner` and `fencingToken` (QUE-010, QUE-011).
 */
export const OWNED_OUTBOX_STATUSES: ReadonlySet<OutboxStatus> = new Set(['claimed', 'in_flight']);

export const ACTIVE_CAPACITY_STATUSES: ReadonlySet<OutboxStatus> = new Set([
  'pending',
  'claimed',
  'in_flight',
  'retry_waiting',
  'outcome_unknown',
  'conflict',
]);

export function canTransitionOutbox(from: OutboxStatus, to: OutboxStatus): boolean {
  return OUTBOX_TRANSITIONS[from].includes(to);
}

export function assertOutboxTransition(from: OutboxStatus, to: OutboxStatus): QueueError | null {
  if (!canTransitionOutbox(from, to)) {
    return {
      code: 'INVALID_TRANSITION',
      message: `Outbox transition "${from}" -> "${to}" is not permitted.`,
    };
  }
  return null;
}

export function canTransitionInbox(from: InboxStatus, to: InboxStatus): boolean {
  return INBOX_TRANSITIONS[from].includes(to);
}

export function assertInboxTransition(from: InboxStatus, to: InboxStatus): QueueError | null {
  if (!canTransitionInbox(from, to)) {
    return {
      code: 'INVALID_TRANSITION',
      message: `Inbox transition "${from}" -> "${to}" is not permitted.`,
    };
  }
  return null;
}
