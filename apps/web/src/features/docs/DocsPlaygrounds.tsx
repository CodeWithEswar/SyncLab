import { useState } from 'react';
import {
  compareVectorClocksDetailed,
  createVectorClock,
  incrementVectorClock,
  observeLamport,
  observeVectorClock,
  PN_COUNTER_V1,
  tickLamport,
  type PNCounterState,
  type VectorClock,
} from '@synclab/algorithms';
import { Badge, Button, FieldLabel, FormField, Panel, PanelBody, PanelHeader } from '@synclab/ui';
import type { DocsInteractiveKind } from './docs-registry';

type ReplicaId = 'Device A' | 'Device B' | 'Device C';
const REPLICAS: readonly ReplicaId[] = ['Device A', 'Device B', 'Device C'];

interface EventEntry {
  readonly id: number;
  readonly summary: string;
  readonly formula: string;
}

export function LamportClockPlayground() {
  const [clocks, setClocks] = useState<Record<ReplicaId, bigint>>({
    'Device A': 0n,
    'Device B': 0n,
    'Device C': 0n,
  });
  const [sender, setSender] = useState<ReplicaId>('Device A');
  const [receiver, setReceiver] = useState<ReplicaId>('Device B');
  const [history, setHistory] = useState<readonly EventEntry[]>([]);

  const handleLocalEvent = (device: ReplicaId) => {
    const res = tickLamport(clocks[device]);
    setClocks((prev) => ({ ...prev, [device]: res.next }));
    setHistory((prev) =>
      [
        {
          id: Date.now() + prev.length,
          summary: `${device} local event`,
          formula: `L_next = ${res.previous} + 1 = ${res.next}`,
        },
        ...prev,
      ].slice(0, 10),
    );
  };

  const handleSendMessage = () => {
    if (sender === receiver) return;
    const sendTick = tickLamport(clocks[sender]);
    const recvObs = observeLamport(clocks[receiver], sendTick.next);
    setClocks((prev) => ({ ...prev, [sender]: sendTick.next, [receiver]: recvObs.next }));
    setHistory((prev) =>
      [
        {
          id: Date.now() + prev.length,
          summary: `${sender} -> ${receiver}`,
          formula: `max(${recvObs.previous}, ${sendTick.next}) + 1 = ${recvObs.next}`,
        },
        ...prev,
      ].slice(0, 10),
    );
  };

  const resetClocks = () => {
    setClocks({ 'Device A': 0n, 'Device B': 0n, 'Device C': 0n });
    setHistory([]);
  };

  return (
    <Panel>
      <PanelHeader>
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              Lamport Logical Clock Playground
            </h3>
            <p className="text-xs text-[var(--foreground-muted)]">
              Runs real tickLamport() and observeLamport() from @synclab/algorithms. Educational
              simulation only.
            </p>
          </div>
          <Button variant="ghost" size="compact" onClick={resetClocks}>
            Reset experiment
          </Button>
        </div>
      </PanelHeader>
      <PanelBody className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {REPLICAS.map((dev) => (
            <div
              key={dev}
              className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--background)] p-4"
            >
              <div className="text-xs font-medium text-[var(--foreground)]">{dev}</div>
              <div className="font-mono text-2xl font-semibold text-[var(--foreground)] tabular-nums">
                {clocks[dev].toString()}
              </div>
              <Button variant="secondary" size="compact" onClick={() => handleLocalEvent(dev)}>
                Local event ({dev})
              </Button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <FormField>
            <FieldLabel htmlFor="lamport-sender">Sender</FieldLabel>
            <select
              id="lamport-sender"
              className="h-9 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--background)] px-3.5 text-sm text-[var(--foreground)] transition-colors hover:border-[var(--text-mute)] focus-visible:border-[var(--interactive-outline)] focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
              value={sender}
              onChange={(e) => setSender(e.target.value as ReplicaId)}
            >
              {REPLICAS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </FormField>
          <FormField>
            <FieldLabel htmlFor="lamport-receiver">Receiver</FieldLabel>
            <select
              id="lamport-receiver"
              className="h-9 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--background)] px-3.5 text-sm text-[var(--foreground)] transition-colors hover:border-[var(--text-mute)] focus-visible:border-[var(--interactive-outline)] focus-visible:outline-2 focus-visible:outline-[var(--ring)]"
              value={receiver}
              onChange={(e) => setReceiver(e.target.value as ReplicaId)}
            >
              {REPLICAS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </FormField>
          <Button
            variant="primary"
            size="sm"
            disabled={sender === receiver}
            onClick={handleSendMessage}
          >
            Send message
          </Button>
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-medium text-[var(--foreground-muted)]">Event history</div>
          {history.length === 0 ? (
            <p className="text-xs text-[var(--foreground-subtle)]">No events recorded.</p>
          ) : (
            <ul className="space-y-1 font-mono text-xs">
              {history.map((e) => (
                <li
                  key={e.id}
                  className="rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--background)] px-3 py-1.5"
                >
                  <span className="text-[var(--foreground)]">{e.summary}</span>{' '}
                  <span className="text-[var(--foreground-muted)]">({e.formula})</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PanelBody>
    </Panel>
  );
}

function formatVector(vc: VectorClock): string {
  const a = vc.get('A') ?? 0n;
  const b = vc.get('B') ?? 0n;
  return `{ A: ${a.toString()}, B: ${b.toString()} }`;
}

export function VectorClockPlayground() {
  const [vcA, setVcA] = useState<VectorClock>(() => createVectorClock());
  const [vcB, setVcB] = useState<VectorClock>(() => createVectorClock());

  const comparison = compareVectorClocksDetailed(vcA, vcB);
  const badgeTone =
    comparison.relationship === 'concurrent'
      ? 'warning'
      : comparison.relationship === 'equal'
        ? 'neutral'
        : 'info';

  return (
    <Panel>
      <PanelHeader>
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              Vector Clock Causality Playground
            </h3>
            <p className="text-xs text-[var(--foreground-muted)]">
              Compares two sparse BigInt vectors via compareVectorClocksDetailed().
            </p>
          </div>
          <Button
            variant="ghost"
            size="compact"
            onClick={() => {
              setVcA(createVectorClock());
              setVcB(createVectorClock());
            }}
          >
            Reset
          </Button>
        </div>
      </PanelHeader>
      <PanelBody className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--background)] p-4">
            <div className="text-xs font-medium text-[var(--foreground)]">Replica A</div>
            <div className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
              {formatVector(vcA)}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="compact"
                onClick={() => setVcA((prev) => incrementVectorClock(prev, 'A'))}
              >
                Local tick A
              </Button>
              <Button
                variant="outline"
                size="compact"
                onClick={() => {
                  const sent = incrementVectorClock(vcA, 'A');
                  setVcA(sent);
                  setVcB((prev) => observeVectorClock(prev, sent, 'B'));
                }}
              >
                Send A → B
              </Button>
            </div>
          </div>

          <div className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--background)] p-4">
            <div className="text-xs font-medium text-[var(--foreground)]">Replica B</div>
            <div className="font-mono text-sm font-semibold text-[var(--foreground)] tabular-nums">
              {formatVector(vcB)}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                size="compact"
                onClick={() => setVcB((prev) => incrementVectorClock(prev, 'B'))}
              >
                Local tick B
              </Button>
              <Button
                variant="outline"
                size="compact"
                onClick={() => {
                  const sent = incrementVectorClock(vcB, 'B');
                  setVcB(sent);
                  setVcA((prev) => observeVectorClock(prev, sent, 'A'));
                }}
              >
                Send B → A
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--background)] px-3.5 py-2.5 text-xs">
          <span className="font-medium text-[var(--foreground-muted)]">Detected relationship:</span>
          <Badge tone={badgeTone} size="sm" className="font-mono">
            {comparison.relationship}
          </Badge>
          <span className="font-mono text-[var(--foreground-muted)]">
            merged = {formatVector(comparison.merged)}
          </span>
        </div>
      </PanelBody>
    </Panel>
  );
}

export function PnCounterPlayground() {
  const [seq, setSeq] = useState(1);
  const [stateA, setStateA] = useState<PNCounterState>(() => PN_COUNTER_V1.initial());
  const [stateB, setStateB] = useState<PNCounterState>(() => PN_COUNTER_V1.initial());

  const applyOp = (replica: 'A' | 'B', kind: 'increment' | 'decrement') => {
    const context = { replicaId: replica, eventId: `${replica}-${seq}` };
    setSeq((n) => n + 1);
    if (replica === 'A') {
      setStateA((prev) => PN_COUNTER_V1.apply(prev, { kind, amount: 1n }, context));
    } else {
      setStateB((prev) => PN_COUNTER_V1.apply(prev, { kind, amount: 1n }, context));
    }
  };

  const mergeReplicas = () => {
    const merged = PN_COUNTER_V1.merge(stateA, stateB);
    setStateA(merged);
    setStateB(merged);
  };

  const valA = PN_COUNTER_V1.value(stateA);
  const valB = PN_COUNTER_V1.value(stateB);
  const converged = PN_COUNTER_V1.equals(stateA, stateB);

  return (
    <Panel>
      <PanelHeader>
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-[var(--foreground)]">
              PN-Counter CRDT Playground
            </h3>
            <p className="text-xs text-[var(--foreground-muted)]">
              Uses real PN_COUNTER_V1 state-based merge. Note: values can go negative.
            </p>
          </div>
          <Button
            variant="ghost"
            size="compact"
            onClick={() => {
              setStateA(PN_COUNTER_V1.initial());
              setStateB(PN_COUNTER_V1.initial());
              setSeq(1);
            }}
          >
            Reset
          </Button>
        </div>
      </PanelHeader>
      <PanelBody className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--background)] p-4">
            <div className="text-xs font-medium text-[var(--foreground)]">Replica A</div>
            <div className="font-mono text-2xl font-semibold text-[var(--foreground)] tabular-nums">
              {valA.toString()}
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="compact" onClick={() => applyOp('A', 'increment')}>
                +1
              </Button>
              <Button variant="secondary" size="compact" onClick={() => applyOp('A', 'decrement')}>
                -1
              </Button>
            </div>
          </div>

          <div className="space-y-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--background)] p-4">
            <div className="text-xs font-medium text-[var(--foreground)]">Replica B</div>
            <div className="font-mono text-2xl font-semibold text-[var(--foreground)] tabular-nums">
              {valB.toString()}
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" size="compact" onClick={() => applyOp('B', 'increment')}>
                +1
              </Button>
              <Button variant="secondary" size="compact" onClick={() => applyOp('B', 'decrement')}>
                -1
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="primary" size="sm" onClick={mergeReplicas}>
            Merge replicas (A ⊔ B)
          </Button>
          <Badge tone={converged ? 'success' : 'warning'} size="sm">
            {converged ? 'Converged' : 'Diverged'}
          </Badge>
        </div>
      </PanelBody>
    </Panel>
  );
}

export function DocsInteractivePlayground({ kind }: { readonly kind: DocsInteractiveKind }) {
  if (kind === 'lamport') return <LamportClockPlayground />;
  if (kind === 'vector-clock') return <VectorClockPlayground />;
  return <PnCounterPlayground />;
}
