import { DEVICE_COLORS } from '../causality/device-colors';
import { useEffect, useRef, useState } from 'react';
import {
  canonicalizeStateValue,
  G_COUNTER_V1,
  PN_COUNTER_V1,
  CRDT_MAP_V1,
  OR_SET_V1,
  LWW_REGISTER_V1,
} from '@synclab/algorithms';
import { CRDT_TYPE_CATALOG, NETWORK_PRESETS_V1 } from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  Input,
  SegmentedControl,
  Select,
} from '@synclab/ui';
import { IsometricDeviceSvg } from '../causality/IsometricDeviceSvg';
import { CrdtReplicaCanvas, type CrdtCanvasReplicaItem } from './CrdtReplicaCanvas';
import {
  addReplica,
  deliverStale,
  algorithm,
  initialLab,
  joinStates,
  local,
  packet,
  scenario,
  simulate,
  synchronize,
  transfer,
  type Lab,
  type Transfer,
} from './replica-lab';

const accents = ['blue', 'emerald', 'amber', 'rose', 'neutral', 'blue'] as const;
const devices = ['tablet', 'desktop', 'mobile', 'server', 'virtual', 'desktop'] as const;

function describe(lab: Lab, state: unknown) {
  const value = algorithm(lab.type).value(state);
  switch (lab.type) {
    case 'g-counter': {
      const counts = G_COUNTER_V1.validate(state).counts;
      return Object.keys(lab.states)
        .map((id) => id + ' ' + (counts[id] ?? '0'))
        .join(' · ');
    }
    case 'pn-counter': {
      const { positive, negative } = PN_COUNTER_V1.validate(state);
      return `+ ${G_COUNTER_V1.value(positive)}  /  − ${G_COUNTER_V1.value(negative)}`;
    }
    case 'or-set': {
      const data = OR_SET_V1.validate(state);
      const dots = Object.values(data.adds).flat().length;
      return `${dots - data.removedDots.length} active tags · ${data.removedDots.length} removed`;
    }
    case 'g-set':
      return 'Add-only union';
    case 'lww-register': {
      const r = LWW_REGISTER_V1.validate(state);
      return `HLC ${r.physicalMs} + ${r.logical} · ${r.replicaId || 'unset'}`;
    }
    case 'crdt-map':
      return CRDT_MAP_V1.value(CRDT_MAP_V1.validate(state)).completedSessions + ' sessions';
    default:
      return String(value);
  }
}
function projected(lab: Lab, state: unknown) {
  const value = algorithm(lab.type).value(state);
  if (lab.type === 'crdt-map')
    return CRDT_MAP_V1.value(CRDT_MAP_V1.validate(state)).displayName ?? 'Unnamed';
  return Array.isArray(value) ? value.join(', ') || '(empty)' : String(value ?? 'Unset');
}

export function ReplicaLab({
  lab,
  update,
  overview = false,
}: {
  lab: Lab;
  update: (lab: Lab) => void;
  overview?: boolean;
}) {
  const { type, states, pending, history } = lab;
  const meta = CRDT_TYPE_CATALOG.find((item) => item.typeId === type);
  const counter = type.endsWith('counter');
  const set = type.endsWith('set');
  const isMap = type === 'crdt-map';
  const [step, setStep] = useState('5');
  const [input, setInput] = useState(set ? 'urgent' : 'Offline');
  const [writes, setWrites] = useState<Record<string, string>>({});
  const [field, setField] = useState('displayName');
  const [source, setSource] = useState('A');
  const [dest, setDest] = useState('B');
  const [profile, setProfile] = useState('direct');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const actors = Object.keys(states);
  const options = actors.map((id) => ({ value: id, label: 'Replica ' + id }));
  const summary = joinStates(lab);
  const label = `${meta?.label} v${meta?.version}`;
  const transfers = history.flatMap((entry) => (entry.transfer ? [entry.transfer] : []));
  const last = transfers.find((t) => t.status === 'merged');
  const items: CrdtCanvasReplicaItem[] = actors.map((id, index) => {
    const valueText = projected(lab, states[id]);
    const pn = type === 'pn-counter' ? PN_COUNTER_V1.validate(states[id]) : null;
    const components = pn
      ? [pn.positive, pn.negative]
      : type === 'g-counter'
        ? [G_COUNTER_V1.validate(states[id])]
        : [];
    const bands = components.map(({ counts }, i) => ({
      label: i ? 'Decrements' : 'Increments',
      parts: actors.map((actor, j) => ({
        actor,
        amount: counts[actor] ?? '0',
        color: DEVICE_COLORS[accents[j] ?? 'neutral'],
      })),
    }));
    return {
      id,
      bands,
      label: 'Replica ' + id,
      subtitle: label,
      deviceKind: devices[index] ?? 'virtual',
      accent: accents[index] ?? 'neutral',
      valueText: set ? `{ ${valueText} }` : valueText,
      internalSummary: describe(lab, states[id]),
      internalJson: canonicalizeStateValue(states[id]),
      status: summary.equal ? 'converged' : 'divergent',
      lastOperation: history.find((e) => e.text.startsWith(id + ' ·'))?.text ?? 'None in history',
      lastMerge:
        history.find((e) => e.transfer?.targetId === id && e.transfer.status === 'merged')?.text ??
        'None in history',
      pending: pending.filter((p) => p.sourceId === id || p.targetId === id).length,
    };
  });
  function change(action: () => Lab) {
    if (request.current) return;
    try {
      update(action());
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    }
  }
  async function send() {
    if (request.current || source === dest) return;
    if (profile === 'direct' || profile === 'hold') {
      change(() =>
        transfer(lab, packet(lab, source, dest), profile === 'hold' ? 'pending' : 'merged'),
      );
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError('');
    try {
      const next = await simulate(lab, packet(lab, source, dest), profile, controller.signal);
      if (!controller.signal.aborted) update(next);
    } catch (err) {
      if (!controller.signal.aborted)
        setError(err instanceof Error ? err.message : 'Transfer failed.');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function operate(id: string, negative = false) {
    change(() => {
      const amount = BigInt(step);
      const element = input.trim();
      const write = {
        kind: 'write',
        value: isMap ? element : (writes[id] ?? 'Draft ' + id),
        physicalMs: 1730000000000n,
        logical: 0n,
      };
      const add = { kind: negative ? 'remove' : 'add', element };
      switch (type) {
        case 'g-counter':
          return local(lab, id, { amount }, '+' + step);
        case 'pn-counter':
          return local(
            lab,
            id,
            { kind: negative ? 'decrement' : 'increment', amount },
            (negative ? '−' : '+') + step,
          );
        case 'or-set':
        case 'g-set': {
          const next = local(lab, id, add, add.kind + ' ' + element);
          return type === 'or-set' && id === 'A' && !negative
            ? { ...next, stale: next.states[id] }
            : next;
        }
        case 'lww-register':
          return local(lab, id, write, 'Write ' + write.value);
        case 'crdt-map':
          return local(
            lab,
            id,
            {
              field,
              command:
                field === 'displayName' ? write : field === 'completedSessions' ? { amount } : add,
            },
            'Update ' + field,
          );
      }
    });
  }
  const useStep = counter || (isMap && field === 'completedSessions');
  const same = source === dest;
  const joined = summary.joined;
  const countSum = counter
    ? actors.reduce((sum, id) => sum + BigInt(projected(lab, states[id])), 0n)
    : null;
  const mergedText = counter
    ? 'Merge all replicas'
    : actors.length > 2
      ? 'Merge all replicas'
      : set
        ? 'Merge A & B'
        : isMap
          ? 'Merge Map A & B'
          : 'Merge registers (A & B)';
  function repeat(t: Transfer) {
    change(() => transfer(lab, { ...t, id: 't' + (lab.seq + 1) }));
  }
  return (
    <div className="space-y-3">
      {type === 'pn-counter' && (
        <Alert
          tone="warning"
          title="Unrestricted counter"
          description="Totals can be negative. Use transactions for inventory and financial ledgers."
        />
      )}
      {type === 'lww-register' && (
        <Alert
          tone="warning"
          title="LWW discard warning"
          description="The highest hybrid timestamp wins. Ties use the actor and event IDs. Competing writes may be lost."
        />
      )}
      {error && <Alert tone="warning" title="Operation rejected" description={error} />}
      {!overview && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {isMap && (
              <Select
                aria-label="Map field"
                value={field}
                onValueChange={setField}
                options={['displayName', 'completedSessions', 'achievements', 'tags'].map(
                  (key) => ({ value: key, label: key }),
                )}
              />
            )}
            {useStep ? (
              <>
                <span className="text-xs text-[var(--foreground-muted)]">Step</span>
                <SegmentedControl
                  aria-label="Step"
                  value={step}
                  onValueChange={setStep}
                  options={['1', '5', '10'].map((value) => ({ value, label: '+' + value }))}
                />
              </>
            ) : set || isMap ? (
              <Input
                aria-label={set ? 'Set element' : 'Field value'}
                className="max-w-60"
                value={input}
                maxLength={128}
                onChange={(e) => setInput(e.target.value)}
              />
            ) : (
              <span className="text-xs">Shared physical time · per-replica logical ticks</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || actors.length >= 6}
              onClick={() => change(() => addReplica(lab))}
            >
              <Icon name="add" size={14} />
              Add replica
            </Button>
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="secondary" disabled={busy}>
                  <Icon name="play" size={14} />
                  Scenarios
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <p className="px-3 py-2 text-xs text-[var(--foreground-muted)]">
                  Start a fresh {meta?.label} lab
                </p>
                {[
                  'Independent updates',
                  'Duplicate delivery',
                  'Out-of-order delivery',
                  'Update and converge',
                  'Partition and recovery',
                ].map((name, i) => (
                  <DropdownMenuItem
                    key={name}
                    onSelect={() => {
                      setSource('A');
                      setDest('B');
                      change(() =>
                        scenario(
                          type,
                          ['independent', 'duplicate', 'reorder', 'join', 'partition'][i] ?? 'join',
                        ),
                      );
                    }}
                  >
                    {name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setSource('A');
                setDest('B');
                change(() => initialLab(type));
              }}
            >
              <Icon name="refresh" size={14} />
              Reset
            </Button>
          </div>
        </div>
      )}
      {!overview && (
        <div className="crdt-actors">
          {items.map((item) => {
            const id = item.id;
            const plus = counter
              ? `Increment ${id} (+${step})`
              : set
                ? `Replica ${id}: ${type === 'or-set' && id === 'B' ? 'concurrent ' : ''}add`
                : isMap
                  ? 'Update ' + id
                  : 'Write ' + id;
            return (
              <Card key={id} className="crdt-actor">
                <IsometricDeviceSvg
                  kind={item.deviceKind}
                  accent={item.accent ?? 'neutral'}
                  size={60}
                />
                <div className="min-w-0 text-xs">
                  <strong style={{ color: DEVICE_COLORS[item.accent ?? 'neutral'] }}>
                    {item.label}
                  </strong>
                  <div title={item.valueText} className="truncate font-mono text-xl font-bold">
                    {projected(lab, states[id])}
                  </div>
                  <div
                    className="truncate font-mono text-[var(--foreground-muted)]"
                    title={item.internalSummary}
                  >
                    {item.internalSummary}
                  </div>
                </div>
                {type === 'lww-register' && (
                  <Input
                    className="col-span-full"
                    aria-label={'Value for ' + id}
                    maxLength={128}
                    value={writes[id] ?? 'Draft ' + id}
                    onChange={(e) => setWrites({ ...writes, [id]: e.target.value })}
                  />
                )}
                <div className="crdt-actor-buttons">
                  <Button size="sm" disabled={busy} aria-label={plus} onClick={() => operate(id)}>
                    {counter ? 'Increment' : set ? 'Add' : isMap ? 'Update' : 'Write'}
                  </Button>
                  {(type === 'pn-counter' || type === 'or-set' || (isMap && field === 'tags')) && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      aria-label={
                        counter ? `Decrement ${id} (-${step})` : `Replica ${id}: remove observed`
                      }
                      onClick={() => operate(id, true)}
                    >
                      {counter ? 'Decrement' : 'Remove'}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
      <CrdtReplicaCanvas
        crdtLabel={label}
        replicas={items}
        transfers={transfers}
        converged={summary.equal}
        pending={pending.length}
        type={type}
      />
      {!overview && (
        <div className="crdt-send flex flex-wrap items-center gap-2">
          <Select aria-label="Source" value={source} onValueChange={setSource} options={options} />
          <Icon name="arrowRight" />
          <Select aria-label="Destination" value={dest} onValueChange={setDest} options={options} />
          <Select
            aria-label="Transfer conditions"
            value={profile}
            onValueChange={setProfile}
            options={[
              { value: 'direct', label: 'Direct join' },
              { value: 'hold', label: 'Hold in transit' },
              ...NETWORK_PRESETS_V1.map((p) => ({ value: p.presetId, label: p.name })),
              { value: 'drop', label: 'Drop request' },
              { value: 'lost', label: 'Lose response' },
              { value: 'duplicate', label: 'Duplicate' },
              { value: 'bandwidth', label: '16 kbps' },
            ]}
          />
          <Button
            size="sm"
            disabled={same}
            loading={busy}
            loadingText="Transferring…"
            onClick={() => void send()}
          >
            {profile === 'direct'
              ? 'Merge selected'
              : profile === 'hold'
                ? 'Queue transfer'
                : 'Simulate transfer'}
          </Button>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => change(() => synchronize(lab))}
          >
            <Icon name="syncArrows" size={14} />
            {mergedText}
          </Button>
          {same && <span className="text-xs">Choose different replicas.</span>}
          {last && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => repeat(last)}>
              Repeat last merge
            </Button>
          )}
          {type === 'or-set' && (
            <Button
              size="sm"
              variant="ghost"
              disabled={!lab.stale || busy}
              onClick={() => change(() => deliverStale(lab))}
            >
              Deliver stale A state
            </Button>
          )}
        </div>
      )}
      {!overview && profile !== 'direct' && (
        <p className="text-xs text-[var(--foreground-muted)]">
          Conditions affect the selected transfer only. Merging all replicas and delivering held
          snapshots use direct joins.
        </p>
      )}
      {pending.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center gap-3 text-xs">
          <Badge tone="warning">Pending</Badge>
          {p.id} · {p.sourceId} → {p.targetId}
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => change(() => transfer(lab, p))}
          >
            Deliver {p.id}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => change(() => transfer(lab, p, 'dropped'))}
          >
            Drop
          </Button>
        </div>
      ))}
      <dl className="grid grid-cols-2 gap-4 rounded-[var(--radius-panel)] border border-[var(--border)] p-4 text-xs sm:grid-cols-4">
        {[
          [
            counter ? 'Global joined value' : 'Joined projection',
            counter ? String(summary.value) : canonicalizeStateValue(summary.value),
          ],
          ['Local operations', String(lab.operations)],
          ['State merges', String(lab.merges)],
          [
            counter ? 'Naive sum (double counts shared state)' : 'Replicas',
            String(countSum ?? actors.length),
          ],
        ].map(([name, value]) => (
          <div key={name}>
            <dt className="text-[var(--foreground-muted)]">{name}</dt>
            <dd className="mt-1 break-all font-mono text-sm font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      {set && (
        <p className="text-xs text-[var(--foreground-muted)]">
          Shared by all replicas · {commonElements(lab, joined)}
        </p>
      )}
      {isMap && (
        <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {Object.entries(CRDT_MAP_V1.value(CRDT_MAP_V1.validate(joined))).map(([key, value]) => (
            <div key={key} className="border-l-2 border-[var(--border)] px-3 text-xs">
              <dt>{key}</dt>
              <dd className="break-all font-mono">
                {Array.isArray(value) ? value.join(', ') || 'Empty' : String(value ?? 'Unset')}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <details className="rounded-[var(--radius-panel)] border border-[var(--border)] p-4 text-xs">
        <summary className="cursor-pointer font-bold">
          Operation history · {history.length} recent snapshots
        </summary>
        {history.map((entry) => (
          <details key={entry.sequence} className="mt-3 border-t border-[var(--border)] pt-3">
            <summary className="cursor-pointer break-words">
              #{entry.sequence} · {entry.text}
            </summary>
            <CodeBlock language="json" code={JSON.stringify(entry.states, null, 2)} />
            {entry.transfer?.status === 'merged' && (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  if (entry.transfer) repeat(entry.transfer);
                }}
              >
                Redeliver snapshot
              </Button>
            )}
          </details>
        ))}
      </details>
    </div>
  );
}
function commonElements(lab: Lab, joined: unknown) {
  const crdt = algorithm(lab.type);
  const values = Object.values(lab.states).map(
    (state) => new Set(crdt.value(state) as readonly string[]),
  );
  const elements = crdt.value(joined) as readonly string[];
  return elements.filter((el) => values.every((s) => s.has(el))).join(', ') || 'None';
}
