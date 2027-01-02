import {
  canonicalizeStateValue,
  createIsolatedRandomStream,
  DEFAULT_CRDT_BOUNDS,
  measureApplicationPayloadBytes,
} from '@synclab/algorithms';
import {
  CrdtTypeRegistry,
  verifySemilatticeProperties,
  NetworkFailureEngine,
  NETWORK_PRESETS_V1,
  ChaosExperimentRunner,
  type CrdtTypeId,
} from '@synclab/core';

export function algorithm(type: CrdtTypeId) {
  const crdt = new CrdtTypeRegistry().get(type, 1);
  if (!crdt) throw new Error('Unsupported CRDT version.');
  return crdt;
}

export type ReplicaStates = Readonly<Record<string, unknown>>;
export interface Packet {
  readonly id: string;
  readonly sourceId: string;
  readonly targetId: string;
  readonly payload: unknown;
}
export interface Transfer extends Packet {
  readonly sequence: number;
  readonly status: 'merged' | 'pending' | 'dropped';
  readonly before: unknown;
  readonly after: unknown;
  readonly attempts: number;
  readonly delay: number;
  readonly outcome: string;
}
export interface Entry {
  readonly sequence: number;
  readonly text: string;
  readonly states: ReplicaStates;
  readonly transfer?: Transfer;
}
export interface Lab {
  readonly type: CrdtTypeId;
  readonly states: ReplicaStates;
  readonly pending: readonly Packet[];
  readonly history: readonly Entry[];
  readonly merges: number;
  readonly operations: number;
  readonly stale?: unknown;
  readonly seq: number;
}

export function initialLab(type: CrdtTypeId): Lab {
  const crdt = algorithm(type);
  const actors = type.endsWith('counter') ? ['A', 'B', 'C'] : ['A', 'B'];
  const states = Object.fromEntries(actors.map((actor) => [actor, crdt.initial()]));
  return {
    type,
    states,
    pending: [],
    history: [{ sequence: 0, text: 'Initial states', states }],
    seq: 0,
    merges: 0,
    operations: 0,
  };
}

function record(lab: Lab, text: string, states: ReplicaStates, transfer?: Transfer): Lab {
  const seq = lab.seq + 1;
  const entry = { sequence: seq, text, states, ...(transfer ? { transfer } : {}) };
  return { ...lab, seq, states, history: [entry, ...lab.history.slice(0, 63)] };
}

export function addReplica(lab: Lab) {
  const id = String.fromCharCode(65 + Object.keys(lab.states).length);
  if (id > 'F') throw new Error('This lab supports up to six replicas.');
  return record(lab, `Added replica ${id}`, { ...lab.states, [id]: algorithm(lab.type).initial() });
}

export function joinStates(lab: Lab) {
  const crdt = algorithm(lab.type);
  const states = Object.values(lab.states);
  const joined = states.reduce((left, right) => crdt.merge(left, right), crdt.initial());
  if (measureApplicationPayloadBytes(joined) > DEFAULT_CRDT_BOUNDS.maxSerializedBytes)
    throw new Error('Combined state exceeds the size limit.');
  return {
    joined,
    equal: states.every((state) => crdt.equals(state, joined)),
    value: crdt.value(joined),
  };
}

export function local(lab: Lab, actor: string, cmd: unknown, description: string) {
  const crdt = algorithm(lab.type);
  const before = lab.states[actor];
  const after = crdt.validate(
    crdt.apply(before, cmd, { replicaId: actor, eventId: 'e' + (lab.seq + 1) }),
  );
  if (!crdt.lessThanOrEqual(before, after))
    throw new Error('The local operation would lose replica state.');
  const next = record({ ...lab, operations: lab.operations + 1 }, `${actor} · ${description}`, {
    ...lab.states,
    [actor]: after,
  });
  // Reject growth that would make future joins impossible in this session.
  joinStates(next);
  return next;
}

export function packet(lab: Lab, sourceId: string, targetId: string): Packet {
  if (
    sourceId === targetId ||
    !Object.hasOwn(lab.states, sourceId) ||
    !Object.hasOwn(lab.states, targetId)
  )
    throw new Error('Select two different replicas.');
  return { id: 't' + (lab.seq + 1), sourceId, targetId, payload: lab.states[sourceId] };
}
export function transfer(
  lab: Lab,
  p: Packet,
  status: Transfer['status'] = 'merged',
  attempts = status === 'merged' ? 1 : 0,
  delay = 0,
  reason = '',
): Lab {
  const crdt = algorithm(lab.type);
  const before = lab.states[p.targetId];
  let after = before;
  if (status === 'merged') {
    for (let i = 0; i < attempts; i++) after = crdt.merge(after, p.payload);
  }
  const changed = !crdt.equals(before, after);
  const outcome = [
    status === 'merged' ? (changed ? 'Applied' : 'Already included') : status,
    reason,
  ]
    .filter(Boolean)
    .join(' · ');
  const pending = lab.pending.filter((item) => item.id !== p.id);
  if (status === 'pending') {
    if (pending.length >= 12) throw new Error('Deliver a queued transfer before adding more.');
    pending.push(p);
  }
  return record(
    { ...lab, pending, merges: lab.merges + (status === 'merged' ? attempts : 0) },
    `${p.sourceId} → ${p.targetId} · ${outcome}`,
    { ...lab.states, [p.targetId]: after },
    { ...p, sequence: lab.seq + 1, before, after, status, attempts, delay, outcome },
  );
}

export function deliverStale(lab: Lab) {
  if (lab.type !== 'or-set' || !lab.stale) throw new Error('No saved A snapshot.');
  return transfer(
    lab,
    { id: 't' + (lab.seq + 1), payload: lab.stale, sourceId: 'A', targetId: 'A' },
    'merged',
    1,
    0,
    'Stale snapshot',
  );
}

export function synchronize(lab: Lab) {
  // Each hop carries the complete prefix. The return pass distributes the full join.
  const actors = Object.keys(lab.states);
  let next = lab;
  for (const order of [actors, [...actors].reverse()]) {
    for (const [index, target] of order.entries()) {
      const source = order[index - 1];
      if (source) next = transfer(next, packet(next, source, target));
    }
  }
  return next;
}

export async function simulate(lab: Lab, p: Packet, profile: string, signal: AbortSignal) {
  const engine = new NetworkFailureEngine();
  const preset =
    NETWORK_PRESETS_V1.find((v) => v.presetId === profile) ??
    (['drop', 'lost', 'duplicate', 'bandwidth'].includes(profile)
      ? NETWORK_PRESETS_V1.find((v) => v.presetId === 'ideal')
      : undefined);
  if (!preset) throw new Error('Network preset unavailable.');
  const runner = new ChaosExperimentRunner();
  runner.reserveDevices(p.id, [p.sourceId, p.targetId]);
  try {
    engine.setPolicy({
      ...preset,
      deviceId: p.sourceId,
      policyId: p.id,
      revision: 1,
      seed: 'crdt-' + p.id,
      enabled: true,
      outbound: {
        ...preset.outbound,
        ...(profile === 'duplicate' ? { duplicateProbability: 1, maxAdditionalCopies: 1 } : {}),
        ...(profile === 'drop' ? { lossProbability: 1 } : {}),
        ...(profile === 'bandwidth' ? { bandwidthKbps: 16 } : {}),
      },
      inbound: { ...preset.inbound, ...(profile === 'lost' ? { lossProbability: 1 } : {}) },
    });
    let applied = 0;
    let resultState = lab.states[p.targetId];
    const crdt = algorithm(lab.type);
    const result = await engine.execute(
      { deviceId: p.sourceId, correlationId: p.id, payload: p.payload, signal },
      async () => {
        resultState = crdt.merge(resultState, p.payload);
        applied++;
        return { applied };
      },
    );
    if (signal.aborted) throw new Error('Transfer cancelled.');
    if (!result.ok && result.reason === 'transport_error') throw new Error(result.message);
    const delay = result.ok
      ? result.injectedDelayMs
      : result.decisions.reduce(
          (sum, d) => sum + (d.outcome.endsWith('_delayed') ? d.injectedDelayMs : 0),
          0,
        );
    const next = transfer(
      lab,
      p,
      applied ? 'merged' : 'dropped',
      applied,
      delay,
      result.ok
        ? preset.presetId === profile
          ? preset.name
          : profile
        : result.reason.replaceAll('_', ' '),
    );
    if (!crdt.equals(next.states[p.targetId], resultState))
      throw new Error('Delivery verification failed.');
    return next;
  } finally {
    runner.releaseRun(p.id);
  }
}

export function exampleCommand(type: CrdtTypeId, actor: string, n: number) {
  const amount = BigInt(n + 1);
  const add = { kind: 'add', element: 'tag-' + n };
  const write = { kind: 'write', physicalMs: 1000n, logical: 0n, value: actor + '-' + n };
  switch (type) {
    case 'g-counter':
      return { amount };
    case 'pn-counter':
      return { kind: actor === 'B' ? 'decrement' : 'increment', amount };
    case 'g-set':
    case 'or-set':
      return add;
    case 'lww-register':
      return write;
    case 'crdt-map':
      return actor === 'A'
        ? { field: 'displayName', command: write }
        : actor === 'B'
          ? { field: 'tags', command: add }
          : { field: 'completedSessions', command: { amount } };
  }
}
export function scenario(type: CrdtTypeId, name: string) {
  let lab = initialLab(type);
  lab = local(lab, 'A', exampleCommand(type, 'A', 1), 'Independent update');
  if (type === 'or-set')
    lab = local(lab, 'A', { kind: 'remove', element: 'tag-1' }, 'Remove observed tag');
  const original = packet(lab, 'A', 'B');
  if (name === 'partition') lab = transfer(lab, original, 'dropped', 0, 0, 'Disconnected');
  if (name === 'reorder') lab = transfer(lab, original, 'pending');
  lab = local(lab, 'B', exampleCommand(type, 'B', type === 'or-set' ? 1 : 3), 'Independent update');
  if (name === 'duplicate') {
    lab = transfer(lab, original);
    return transfer(lab, original);
  }
  if (name === 'reorder') {
    lab = local(lab, 'A', exampleCommand(type, 'A', 4), 'Newer update');
    lab = transfer(lab, packet(lab, 'A', 'B'));
    return transfer(lab, original);
  }
  return name === 'join' || name === 'partition' ? synchronize(lab) : lab;
}

export function verifyGenerated(type: CrdtTypeId, seed: string) {
  const start = performance.now();
  const rng = createIsolatedRandomStream(seed, type, 'outbound', 'verification');
  const crdt = algorithm(type);
  const failures: string[] = [];
  const count = 64;
  for (let i = 0; i < count; i++) {
    const inputs = ['A', 'B', 'C'].map((actor) => ({ actor, n: Math.floor(rng() * 100) }));
    try {
      const states = inputs.map(({ actor, n }) => {
        const state = crdt.apply(crdt.initial(), exampleCommand(type, actor, n), {
          replicaId: actor,
          eventId: 'case-' + i,
        });
        const roundTrip = crdt.validate(JSON.parse(canonicalizeStateValue(state)));
        if (!crdt.equals(state, roundTrip) || !crdt.lessThanOrEqual(crdt.initial(), state))
          throw new Error('Round trip or inflation failed.');
        return state;
      });
      for (const law of verifySemilatticeProperties(crdt, states[0], states[1], states[2]))
        if (!law.passed) throw new Error(law.property);
    } catch (error) {
      failures.push(
        `Case ${i + 1} · ${JSON.stringify(inputs)} · ${error instanceof Error ? error.message : 'Verification failed'}`,
      );
    }
  }
  return { type, seed, count, failures, ms: performance.now() - start };
}
