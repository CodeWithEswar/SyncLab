import type { CrdtType } from './contracts.js';
import { G_COUNTER_V1, type GCounterIncrementCommand, type GCounterState } from './g-counter.js';
import { G_SET_V1, type GSetAddCommand, type GSetState } from './g-set.js';
import {
  LWW_REGISTER_V1,
  type LwwRegisterState,
  type LwwRegisterWriteCommand,
} from './lww-register.js';
import { OR_SET_V1, type ORSetCommand, type ORSetState } from './or-set.js';

/**
 * Fixed-schema composable CRDT Map (`crdt-map@1`):
 *   displayName: LWW-Register
 *   completedSessions: G-Counter
 *   achievements: G-Set
 *   tags: OR-Set
 * Never uses generic object spread for merge!
 */
export interface CrdtProfileMapState {
  readonly displayName: LwwRegisterState;
  readonly completedSessions: GCounterState;
  readonly achievements: GSetState;
  readonly tags: ORSetState;
}

export interface CrdtProfileMapValue {
  readonly displayName: string | null;
  readonly completedSessions: bigint;
  readonly achievements: readonly string[];
  readonly tags: readonly string[];
}

export type CrdtProfileMapCommand =
  | { readonly field: 'displayName'; readonly command: LwwRegisterWriteCommand }
  | { readonly field: 'completedSessions'; readonly command: GCounterIncrementCommand }
  | { readonly field: 'achievements'; readonly command: GSetAddCommand }
  | { readonly field: 'tags'; readonly command: ORSetCommand };

export const CRDT_MAP_V1: CrdtType<
  CrdtProfileMapState,
  CrdtProfileMapCommand,
  CrdtProfileMapValue
> = {
  typeId: 'crdt-map',
  version: 1,
  initial: () => ({
    displayName: LWW_REGISTER_V1.initial(),
    completedSessions: G_COUNTER_V1.initial(),
    achievements: G_SET_V1.initial(),
    tags: OR_SET_V1.initial(),
  }),
  apply(state, cmd, context) {
    switch (cmd.field) {
      case 'displayName':
        return {
          ...state,
          displayName: LWW_REGISTER_V1.apply(state.displayName, cmd.command, context),
        };
      case 'completedSessions':
        return {
          ...state,
          completedSessions: G_COUNTER_V1.apply(state.completedSessions, cmd.command, context),
        };
      case 'achievements':
        return {
          ...state,
          achievements: G_SET_V1.apply(state.achievements, cmd.command, context),
        };
      case 'tags':
        return {
          ...state,
          tags: OR_SET_V1.apply(state.tags, cmd.command, context),
        };
      default:
        throw new Error('Unsupported CRDT map field.');
    }
  },
  merge(left, right) {
    return {
      displayName: LWW_REGISTER_V1.merge(left.displayName, right.displayName),
      completedSessions: G_COUNTER_V1.merge(left.completedSessions, right.completedSessions),
      achievements: G_SET_V1.merge(left.achievements, right.achievements),
      tags: OR_SET_V1.merge(left.tags, right.tags),
    };
  },
  value(state) {
    return {
      displayName: LWW_REGISTER_V1.value(state.displayName),
      completedSessions: G_COUNTER_V1.value(state.completedSessions),
      achievements: G_SET_V1.value(state.achievements),
      tags: OR_SET_V1.value(state.tags),
    };
  },
  validate(input) {
    if (typeof input !== 'object' || input === null) {
      throw new Error('Invalid CRDT Map state.');
    }
    const r = input as Record<string, unknown>;
    const fields = ['displayName', 'completedSessions', 'achievements', 'tags'];
    if (Object.keys(r).length !== fields.length || !fields.every((k) => Object.hasOwn(r, k))) {
      throw new Error('Incompatible CRDT Map fields.');
    }
    return {
      displayName: LWW_REGISTER_V1.validate(r['displayName']),
      completedSessions: G_COUNTER_V1.validate(r['completedSessions']),
      achievements: G_SET_V1.validate(r['achievements']),
      tags: OR_SET_V1.validate(r['tags']),
    };
  },
  equals(left, right) {
    return (
      LWW_REGISTER_V1.equals(left.displayName, right.displayName) &&
      G_COUNTER_V1.equals(left.completedSessions, right.completedSessions) &&
      G_SET_V1.equals(left.achievements, right.achievements) &&
      OR_SET_V1.equals(left.tags, right.tags)
    );
  },
  lessThanOrEqual(left, right) {
    return (
      LWW_REGISTER_V1.lessThanOrEqual(left.displayName, right.displayName) &&
      G_COUNTER_V1.lessThanOrEqual(left.completedSessions, right.completedSessions) &&
      G_SET_V1.lessThanOrEqual(left.achievements, right.achievements) &&
      OR_SET_V1.lessThanOrEqual(left.tags, right.tags)
    );
  },
};
