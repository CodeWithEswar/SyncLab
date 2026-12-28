import { useMemo, useRef, useState } from 'react';
import { G_COUNTER_V1, OR_SET_V1, type GCounterState, type ORSetState } from '@synclab/algorithms';
import { CRDT_TYPE_CATALOG, verifySemilatticeProperties } from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  FieldLabel,
  FormField,
  Input,
  KeyValueList,
  PanelBody,
  PanelHeader,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@synclab/ui';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

const REPLICAS = ['A', 'B', 'C'] as const;
type LabReplica = (typeof REPLICAS)[number];
const REPLICA_OPTS = REPLICAS.map((r) => ({ value: r, label: `Replica ${r}` }));

export default function CrdtStudioPage() {
  const eventSeqRef = useRef(0);
  const nextEventId = () => {
    eventSeqRef.current += 1;
    return `lab-ev-${eventSeqRef.current}`;
  };

  // G-Counter Laboratory
  const [amount, setAmount] = useState<bigint>(5n);
  const [counters, setCounters] = useState<Readonly<Record<LabReplica, GCounterState>>>(() => ({
    A: G_COUNTER_V1.initial(),
    B: G_COUNTER_V1.initial(),
    C: G_COUNTER_V1.initial(),
  }));
  const [source, setSource] = useState<LabReplica>('A');
  const [dest, setDest] = useState<LabReplica>('B');
  const [log, setLog] = useState<readonly string[]>([]);

  // OR-Set Laboratory
  const [orElement, setOrElement] = useState('urgent');
  const [orA, setOrA] = useState<ORSetState>(() => OR_SET_V1.initial());
  const [orB, setOrB] = useState<ORSetState>(() => OR_SET_V1.initial());
  const [staleSnapshot, setStaleSnapshot] = useState<ORSetState | null>(null);

  const combinedCounter = useMemo(
    () => G_COUNTER_V1.merge(G_COUNTER_V1.merge(counters.A, counters.B), counters.C),
    [counters],
  );
  const incorrectSum =
    G_COUNTER_V1.value(counters.A) +
    G_COUNTER_V1.value(counters.B) +
    G_COUNTER_V1.value(counters.C);

  const laws = useMemo(
    () => verifySemilatticeProperties(G_COUNTER_V1, counters.A, counters.B, counters.C),
    [counters],
  );

  const addLog = (msg: string) => setLog((prev) => [msg, ...prev.slice(0, 19)]);

  const handleIncrement = (r: LabReplica) => {
    setCounters((prev) => ({
      ...prev,
      [r]: G_COUNTER_V1.apply(prev[r], { amount }, { replicaId: r, eventId: nextEventId() }),
    }));
    addLog(`Replica ${r}: increment +${amount.toString()}`);
  };

  const handleMergeSelected = () => {
    if (source === dest) return;
    setCounters((prev) => ({
      ...prev,
      [dest]: G_COUNTER_V1.merge(prev[dest], prev[source]),
    }));
    addLog(`Merged state ${source} -> ${dest} (componentwise max)`);
  };

  const handleMergeAll = () => {
    const merged = G_COUNTER_V1.merge(G_COUNTER_V1.merge(counters.A, counters.B), counters.C);
    setCounters({ A: merged, B: merged, C: merged });
    addLog(`Merged all replicas -> value ${G_COUNTER_V1.value(merged).toString()}`);
  };

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="CRDT Studio"
        description="Experiment with state-based G-Counter, PN-Counter, G-Set, OR-Set, LWW-Register, and composable CRDT Map powered by @synclab/algorithms."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Isolated CRDT laboratory</Badge>
            <Badge tone="info">6 registered types (v1)</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Domain safety & finite-check disclaimer (CRDT-032, CRDT-034, CRDT-036)"
        description="Laboratory states are isolated from production records. Passing finite property checks is not a formal mathematical proof, and generic PN-Counters must not replace transactional financial ledgers or non-negative inventory constraints."
      />

      <Tabs defaultValue="counters">
        <TabsList>
          <TabsTrigger value="counters">Counter Lab</TabsTrigger>
          <TabsTrigger value="sets">OR-Set Lab</TabsTrigger>
          <TabsTrigger value="verify">Semilattice Checks</TabsTrigger>
          <TabsTrigger value="library">Algorithm Library</TabsTrigger>
        </TabsList>

        <TabsContent value="counters" className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-[var(--foreground-muted)]">Increment amount:</span>
            {[1n, 5n, 10n].map((amt) => (
              <Button
                key={amt.toString()}
                size="sm"
                variant={amount === amt ? 'primary' : 'outline'}
                onClick={() => setAmount(amt)}
              >
                +{amt.toString()}
              </Button>
            ))}
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {REPLICAS.map((r) => (
              <ContentPanel key={r}>
                <PanelHeader>
                  <span className="text-xs font-medium text-[var(--foreground)]">Replica {r}</span>
                </PanelHeader>
                <PanelBody className="space-y-3">
                  <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {G_COUNTER_V1.value(counters[r]).toString()}
                  </p>
                  <div className="flex gap-3 font-mono text-xs text-[var(--foreground-muted)]">
                    {REPLICAS.map((k) => (
                      <span key={k}>
                        {k}:{counters[r].counts[k] ?? '0'}
                      </span>
                    ))}
                  </div>
                  <Button size="sm" onClick={() => handleIncrement(r)}>
                    Increment {r} (+{amount.toString()})
                  </Button>
                </PanelBody>
              </ContentPanel>
            ))}
          </div>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                State transfer &amp; duplicate merge check
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <FormField>
                  <FieldLabel htmlFor="crdt-src">Source</FieldLabel>
                  <Select
                    id="crdt-src"
                    value={source}
                    onValueChange={(v) => setSource(v as LabReplica)}
                    options={REPLICA_OPTS}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="crdt-dst">Destination</FieldLabel>
                  <Select
                    id="crdt-dst"
                    value={dest}
                    onValueChange={(v) => setDest(v as LabReplica)}
                    options={REPLICA_OPTS}
                  />
                </FormField>
                <Button size="sm" onClick={handleMergeSelected} disabled={source === dest}>
                  Merge selected
                </Button>
                <Button size="sm" variant="outline" onClick={handleMergeAll}>
                  Merge all replicas
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setCounters({
                      A: G_COUNTER_V1.initial(),
                      B: G_COUNTER_V1.initial(),
                      C: G_COUNTER_V1.initial(),
                    });
                    setLog([]);
                  }}
                >
                  Reset
                </Button>
              </div>
              <KeyValueList
                items={[
                  {
                    label: 'Combined CRDT value',
                    value: G_COUNTER_V1.value(combinedCounter).toString(),
                    mono: true,
                  },
                  {
                    label: 'Incorrect sum of replica totals',
                    value: incorrectSum.toString(),
                    mono: true,
                  },
                ]}
              />
              {log.length > 0 ? (
                <ul className="space-y-1 font-mono text-xs text-[var(--foreground-muted)]">
                  {log.map((entry, idx) => (
                    <li key={`${idx}-${entry}`}>{entry}</li>
                  ))}
                </ul>
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="sets" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Dot-tagged OR-Set (add-wins concurrent semantics, CRDT-019–020)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <FormField>
                <FieldLabel htmlFor="or-el">Tag element</FieldLabel>
                <Input
                  id="or-el"
                  value={orElement}
                  onChange={(e) => setOrElement(e.target.value)}
                />
              </FormField>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    const next = OR_SET_V1.apply(
                      orA,
                      { kind: 'add', element: orElement },
                      { replicaId: 'A', eventId: nextEventId() },
                    );
                    setStaleSnapshot(next);
                    setOrA(next);
                  }}
                >
                  Replica A: add
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setOrA((prev) =>
                      OR_SET_V1.apply(
                        prev,
                        { kind: 'remove', element: orElement },
                        { replicaId: 'A', eventId: nextEventId() },
                      ),
                    )
                  }
                >
                  Replica A: remove observed
                </Button>
                <Button
                  size="sm"
                  onClick={() =>
                    setOrB((prev) =>
                      OR_SET_V1.apply(
                        prev,
                        { kind: 'add', element: orElement },
                        { replicaId: 'B', eventId: nextEventId() },
                      ),
                    )
                  }
                >
                  Replica B: concurrent add
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const merged = OR_SET_V1.merge(orA, orB);
                    setOrA(merged);
                    setOrB(merged);
                  }}
                >
                  Merge A &amp; B
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!staleSnapshot}
                  onClick={() => {
                    if (staleSnapshot) setOrA((prev) => OR_SET_V1.merge(prev, staleSnapshot));
                  }}
                >
                  Deliver stale A state
                </Button>
              </div>
              <KeyValueList
                items={[
                  {
                    label: 'Replica A active',
                    value: OR_SET_V1.value(orA).join(', ') || '(empty)',
                    mono: true,
                  },
                  {
                    label: 'Replica B active',
                    value: OR_SET_V1.value(orB).join(', ') || '(empty)',
                    mono: true,
                  },
                  { label: 'A removed dots', value: String(orA.removedDots.length), mono: true },
                ]}
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="verify">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Property</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Observed Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {laws.map((ch) => (
                <TableRow key={ch.property}>
                  <TableCell className="font-mono text-xs">{ch.property}</TableCell>
                  <TableCell>
                    <Badge tone={ch.passed ? 'success' : 'danger'}>
                      {ch.passed ? 'passed' : 'failed'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">{ch.detail}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="library">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Safe Use Cases</TableHead>
                <TableHead>Limitations</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {CRDT_TYPE_CATALOG.map((item) => (
                <TableRow key={item.typeId}>
                  <TableCell className="font-mono text-xs">
                    {item.typeId}@{item.version}
                  </TableCell>
                  <TableCell className="text-xs">{item.safeUseCases}</TableCell>
                  <TableCell className="text-xs">{item.limitation}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
