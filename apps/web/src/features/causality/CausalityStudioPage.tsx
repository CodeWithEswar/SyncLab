import { useMemo, useState } from 'react';
import {
  DEFAULT_CLOCK_BOUNDS,
  HlcClockAnomalyError,
  compareVectorClocksDetailed,
  createVectorClock,
  incrementVectorClock,
  observeHlc,
  observeLamport,
  observeVectorClock,
  tickHlc,
  tickLamport,
  type CausalRelationship,
  type HybridTimestamp,
  type VectorClock,
} from '@synclab/algorithms';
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

const REPLICA_OPTIONS = REPLICAS.map((r) => ({ value: r, label: `Device ${r}` }));

interface LabEventLog {
  readonly id: string;
  readonly text: string;
  readonly vectorText: string;
}

function formatVec(vc: VectorClock): string {
  return `[${vc.get('A') ?? 0n}, ${vc.get('B') ?? 0n}, ${vc.get('C') ?? 0n}]`;
}

function toneForRel(rel: CausalRelationship) {
  if (rel === 'concurrent') return 'warning' as const;
  if (rel === 'before' || rel === 'after') return 'success' as const;
  return 'neutral' as const;
}

export default function CausalityStudioPage() {
  // 1. Vector Clock Laboratory (real @synclab/algorithms)
  const [vecClocks, setVecClocks] = useState<Readonly<Record<LabReplica, VectorClock>>>(() => ({
    A: createVectorClock(),
    B: createVectorClock(),
    C: createVectorClock(),
  }));
  const [vecSender, setVecSender] = useState<LabReplica>('A');
  const [vecReceiver, setVecReceiver] = useState<LabReplica>('B');
  const [vecHistory, setVecHistory] = useState<readonly LabEventLog[]>([]);

  // 2. Interactive Causal Relationship Comparator
  const [cmpA, setCmpA] = useState<[string, string, string]>(['2', '0', '1']);
  const [cmpB, setCmpB] = useState<[string, string, string]>(['0', '3', '1']);

  // 3. Lamport Clock Laboratory
  const [lamport, setLamport] = useState<Readonly<Record<LabReplica, bigint>>>({
    A: 0n,
    B: 0n,
    C: 0n,
  });
  const [lamportLog, setLamportLog] = useState<readonly string[]>([]);

  // 4. Hybrid Logical Clock Laboratory (deterministic injected physical clock)
  const [hlcState, setHlcState] = useState<HybridTimestamp>({
    physical: 1_730_000_000_000n,
    logical: 0n,
  });
  const [synthPhysical, setSynthPhysical] = useState('1730000000000');
  const [remotePhysical, setRemotePhysical] = useState('1730000000500');
  const [remoteLogical, setRemoteLogical] = useState('2');
  const [hlcFormula, setHlcFormula] = useState<string>('Ready — adjust synthetic physical time.');
  const [hlcError, setHlcError] = useState<string | null>(null);

  const handleVecLocalEvent = (r: LabReplica) => {
    setVecClocks((prev) => {
      const nextVec = incrementVectorClock(prev[r], r);
      setVecHistory((h) => [
        {
          id: `v-${h.length + 1}`,
          text: `Device ${r}: local event`,
          vectorText: formatVec(nextVec),
        },
        ...h.slice(0, 29),
      ]);
      return { ...prev, [r]: nextVec };
    });
  };

  const handleVecSendMessage = () => {
    if (vecSender === vecReceiver) return;
    setVecClocks((prev) => {
      const sent = prev[vecSender];
      const nextRec = observeVectorClock(prev[vecReceiver], sent, vecReceiver);
      setVecHistory((h) => [
        {
          id: `v-${h.length + 1}`,
          text: `Message Device ${vecSender} → Device ${vecReceiver}`,
          vectorText: formatVec(nextRec),
        },
        ...h.slice(0, 29),
      ]);
      return { ...prev, [vecReceiver]: nextRec };
    });
  };

  const handleResetVec = () => {
    setVecClocks({
      A: createVectorClock(),
      B: createVectorClock(),
      C: createVectorClock(),
    });
    setVecHistory([]);
  };

  const pairwise = useMemo(
    () => [
      {
        label: 'Device A vs Device B',
        left: formatVec(vecClocks.A),
        right: formatVec(vecClocks.B),
        rel: compareVectorClocksDetailed(vecClocks.A, vecClocks.B).relationship,
      },
      {
        label: 'Device A vs Device C',
        left: formatVec(vecClocks.A),
        right: formatVec(vecClocks.C),
        rel: compareVectorClocksDetailed(vecClocks.A, vecClocks.C).relationship,
      },
      {
        label: 'Device B vs Device C',
        left: formatVec(vecClocks.B),
        right: formatVec(vecClocks.C),
        rel: compareVectorClocksDetailed(vecClocks.B, vecClocks.C).relationship,
      },
    ],
    [vecClocks],
  );

  const comparison = useMemo(() => {
    const parse = (s: string) => {
      if (!/^\d+$/.test(s.trim())) return 0n;
      return BigInt(s.trim());
    };
    const va = createVectorClock({ A: parse(cmpA[0]), B: parse(cmpA[1]), C: parse(cmpA[2]) });
    const vb = createVectorClock({ A: parse(cmpB[0]), B: parse(cmpB[1]), C: parse(cmpB[2]) });
    return compareVectorClocksDetailed(va, vb);
  }, [cmpA, cmpB]);

  const handleLamportTick = (r: LabReplica) => {
    const res = tickLamport(lamport[r]);
    setLamport((prev) => ({ ...prev, [r]: res.next }));
    setLamportLog((prev) => [`Device ${r} local: ${res.formula}`, ...prev.slice(0, 19)]);
  };

  const handleLamportSend = (from: LabReplica, to: LabReplica) => {
    const sendRes = tickLamport(lamport[from]);
    const recvRes = observeLamport(lamport[to], sendRes.next);
    setLamport((prev) => ({ ...prev, [from]: sendRes.next, [to]: recvRes.next }));
    setLamportLog((prev) => [`${from} → ${to}: ${recvRes.formula}`, ...prev.slice(0, 19)]);
  };

  const handleHlcTick = () => {
    setHlcError(null);
    try {
      const nowMs = BigInt(synthPhysical.trim() || '0');
      const res = tickHlc(hlcState, nowMs);
      setHlcState(res.next);
      setHlcFormula(
        `Local (${res.rule}${res.physicalClockRegressed ? ', physical clock regressed' : ''}): (${res.next.physical}, ${res.next.logical})`,
      );
    } catch (err) {
      setHlcError(err instanceof Error ? err.message : 'Invalid HLC input.');
    }
  };

  const handleHlcObserve = () => {
    setHlcError(null);
    try {
      const nowMs = BigInt(synthPhysical.trim() || '0');
      const rem: HybridTimestamp = {
        physical: BigInt(remotePhysical.trim() || '0'),
        logical: BigInt(remoteLogical.trim() || '0'),
      };
      const res = observeHlc(hlcState, rem, nowMs);
      setHlcState(res.next);
      setHlcFormula(`Receive (${res.rule}): (${res.next.physical}, ${res.next.logical})`);
    } catch (err) {
      setHlcError(
        err instanceof HlcClockAnomalyError
          ? `${err.code}: ${err.message}`
          : err instanceof Error
            ? err.message
            : 'Invalid remote HLC.',
      );
    }
  };

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Causality Studio"
        description="Explore Lamport clocks, sparse Vector Clocks, Hybrid Logical Clocks, and causal ordering semantics powered directly by @synclab/algorithms."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Isolated algorithm laboratory</Badge>
            <Badge tone="info">clockVersion: 1</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Separation from production state (CLK-028, CLK-030)"
        description="These laboratories use isolated in-memory replicas and never mutate production clock state or auto-resolve business conflicts. Logical clocks detect ordering and concurrency; conflict classification and resolution run in the Conflicts studio."
      />

      <Tabs defaultValue="vector">
        <TabsList>
          <TabsTrigger value="vector">Vector Clock Lab</TabsTrigger>
          <TabsTrigger value="compare">Causal Comparator</TabsTrigger>
          <TabsTrigger value="lamport">Lamport Lab</TabsTrigger>
          <TabsTrigger value="hlc">Hybrid Logical Clock</TabsTrigger>
          <TabsTrigger value="diagnostics">Time Model &amp; Bounds</TabsTrigger>
        </TabsList>

        <TabsContent value="vector" className="space-y-4">
          <div className="grid gap-3 md:grid-cols-3">
            {REPLICAS.map((r) => (
              <ContentPanel key={r}>
                <PanelHeader>
                  <span className="text-xs font-medium text-[var(--foreground)]">Device {r}</span>
                </PanelHeader>
                <PanelBody className="space-y-3">
                  <p className="font-mono text-xl font-semibold text-[var(--foreground)]">
                    {formatVec(vecClocks[r])}
                  </p>
                  <Button size="sm" onClick={() => handleVecLocalEvent(r)}>
                    Local event ({r})
                  </Button>
                </PanelBody>
              </ContentPanel>
            ))}
          </div>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Exchange causal context
              </span>
            </PanelHeader>
            <PanelBody className="flex flex-wrap items-end gap-3">
              <FormField>
                <FieldLabel htmlFor="vec-sender">Sender</FieldLabel>
                <Select
                  id="vec-sender"
                  value={vecSender}
                  onValueChange={(v) => setVecSender(v as LabReplica)}
                  options={REPLICA_OPTIONS}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="vec-receiver">Receiver</FieldLabel>
                <Select
                  id="vec-receiver"
                  value={vecReceiver}
                  onValueChange={(v) => setVecReceiver(v as LabReplica)}
                  options={REPLICA_OPTIONS}
                />
              </FormField>
              <Button size="sm" onClick={handleVecSendMessage} disabled={vecSender === vecReceiver}>
                Send message
              </Button>
              <Button size="sm" variant="ghost" onClick={handleResetVec}>
                Reset lab
              </Button>
            </PanelBody>
          </ContentPanel>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Pair</TableHead>
                <TableHead>Left Vector</TableHead>
                <TableHead>Right Vector</TableHead>
                <TableHead>Relationship</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pairwise.map((row) => (
                <TableRow key={row.label}>
                  <TableCell className="text-xs font-medium">{row.label}</TableCell>
                  <TableCell className="font-mono text-xs">{row.left}</TableCell>
                  <TableCell className="font-mono text-xs">{row.right}</TableCell>
                  <TableCell>
                    <Badge tone={toneForRel(row.rel)}>{row.rel}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {vecHistory.length > 0 ? (
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Observed event history ({vecHistory.length})
                </span>
              </PanelHeader>
              <PanelBody>
                <ul className="space-y-1 font-mono text-xs text-[var(--foreground-muted)]">
                  {vecHistory.map((item) => (
                    <li key={item.id}>
                      {item.text} → {item.vectorText}
                    </li>
                  ))}
                </ul>
              </PanelBody>
            </ContentPanel>
          ) : null}
        </TabsContent>

        <TabsContent value="compare" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Interactive Vector Comparison (compatible causal domain)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCmpA(['2', '0', '0']);
                    setCmpB(['3', '1', '0']);
                  }}
                >
                  Before example
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCmpA(['2', '0', '1']);
                    setCmpB(['0', '3', '1']);
                  }}
                >
                  Concurrent example
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setCmpA(['2', '3', '1']);
                    setCmpB(['2', '3', '1']);
                  }}
                >
                  Equal example
                </Button>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="grid grid-cols-3 gap-2">
                  {REPLICAS.map((r, i) => (
                    <FormField key={`a-${r}`}>
                      <FieldLabel htmlFor={`cmp-a-${r}`}>A[{r}]</FieldLabel>
                      <Input
                        id={`cmp-a-${r}`}
                        type="number"
                        min="0"
                        value={cmpA[i]}
                        onChange={(e) => {
                          const next: [string, string, string] = [...cmpA];
                          next[i] = e.target.value;
                          setCmpA(next);
                        }}
                      />
                    </FormField>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {REPLICAS.map((r, i) => (
                    <FormField key={`b-${r}`}>
                      <FieldLabel htmlFor={`cmp-b-${r}`}>B[{r}]</FieldLabel>
                      <Input
                        id={`cmp-b-${r}`}
                        type="number"
                        min="0"
                        value={cmpB[i]}
                        onChange={(e) => {
                          const next: [string, string, string] = [...cmpB];
                          next[i] = e.target.value;
                          setCmpB(next);
                        }}
                      />
                    </FormField>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs text-[var(--foreground-muted)]">Relationship:</span>
                <Badge tone={toneForRel(comparison.relationship)}>{comparison.relationship}</Badge>
                <span className="font-mono text-xs text-[var(--foreground-muted)]">
                  Merged: {formatVec(comparison.merged)}
                </span>
              </div>
            </PanelBody>
          </ContentPanel>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Replica</TableHead>
                <TableHead>Event A</TableHead>
                <TableHead>Relation</TableHead>
                <TableHead>Event B</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {comparison.components.map((c) => (
                <TableRow key={c.replicaId}>
                  <TableCell className="text-xs font-medium">Replica {c.replicaId}</TableCell>
                  <TableCell className="font-mono text-xs">{c.a.toString()}</TableCell>
                  <TableCell className="font-mono text-xs">{c.relation}</TableCell>
                  <TableCell className="font-mono text-xs">{c.b.toString()}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="lamport" className="space-y-4">
          <Alert
            tone="warning"
            title="Lamport limitation (CLK-003)"
            description="If A causally precedes B then L(A) < L(B), but L(A) < L(B) does NOT prove A caused B. Use Vector Clocks to detect concurrency."
          />
          <div className="grid gap-3 md:grid-cols-3">
            {REPLICAS.map((r) => (
              <ContentPanel key={`l-${r}`}>
                <PanelHeader>
                  <span className="text-xs font-medium text-[var(--foreground)]">Device {r}</span>
                </PanelHeader>
                <PanelBody className="space-y-2">
                  <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                    L = {lamport[r].toString()}
                  </p>
                  <Button size="sm" onClick={() => handleLamportTick(r)}>
                    Tick {r}
                  </Button>
                </PanelBody>
              </ContentPanel>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => handleLamportSend('A', 'B')}>
              Send A → B
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleLamportSend('B', 'A')}>
              Send B → A
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setLamport({ A: 0n, B: 0n, C: 0n });
                setLamportLog([]);
              }}
            >
              Reset Lamport
            </Button>
          </div>
          {lamportLog.length > 0 ? (
            <ContentPanel>
              <PanelBody>
                <ul className="space-y-1 font-mono text-xs text-[var(--foreground-muted)]">
                  {lamportLog.map((line, i) => (
                    <li key={`${i}-${line}`}>{line}</li>
                  ))}
                </ul>
              </PanelBody>
            </ContentPanel>
          ) : null}
        </TabsContent>

        <TabsContent value="hlc" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Hybrid Logical Clock Laboratory (injected deterministic physical time)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <FormField>
                  <FieldLabel htmlFor="hlc-phys">Synthetic physical now (ms)</FieldLabel>
                  <Input
                    id="hlc-phys"
                    value={synthPhysical}
                    onChange={(e) => setSynthPhysical(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="hlc-rem-phys">Remote physical (ms)</FieldLabel>
                  <Input
                    id="hlc-rem-phys"
                    value={remotePhysical}
                    onChange={(e) => setRemotePhysical(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="hlc-rem-log">Remote logical</FieldLabel>
                  <Input
                    id="hlc-rem-log"
                    value={remoteLogical}
                    onChange={(e) => setRemoteLogical(e.target.value)}
                  />
                </FormField>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={handleHlcTick}>
                  Local HLC event
                </Button>
                <Button size="sm" variant="outline" onClick={handleHlcObserve}>
                  Observe remote HLC
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setSynthPhysical((p) => String((BigInt(p || '0') - 60_000n).toString()))
                  }
                >
                  Simulate -60s regression
                </Button>
              </div>
              <KeyValueList
                items={[
                  { label: 'Current physical', value: hlcState.physical.toString(), mono: true },
                  { label: 'Current logical', value: hlcState.logical.toString(), mono: true },
                  { label: 'Last transition', value: hlcFormula, mono: true },
                ]}
              />
              {hlcError ? (
                <Alert tone="danger" title="HLC anomaly rejected" description={hlcError} />
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="diagnostics">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Distinct time dimensions &amp; security bounds (CLK-018, CLK-021)
              </span>
            </PanelHeader>
            <PanelBody>
              <KeyValueList
                items={[
                  {
                    label: 'Max replicas per vector',
                    value: String(DEFAULT_CLOCK_BOUNDS.maxReplicas),
                    mono: true,
                  },
                  {
                    label: 'Max serialized bytes',
                    value: String(DEFAULT_CLOCK_BOUNDS.maxSerializedBytes),
                    mono: true,
                  },
                  {
                    label: 'Max future HLC skew',
                    value: `${DEFAULT_CLOCK_BOUNDS.maxFutureSkewMs.toString()} ms`,
                    mono: true,
                  },
                  {
                    label: 'Max HLC logical counter',
                    value: DEFAULT_CLOCK_BOUNDS.maxHlcLogical.toString(),
                    mono: true,
                  },
                  {
                    label: 'Authoritative server revision',
                    value: 'Independent of logical clocks (DB sequence)',
                  },
                  {
                    label: 'Sync pull checkpoint',
                    value: 'Independent commit-safe change_log cursor',
                  },
                  {
                    label: 'Legacy records',
                    value: 'Represented explicitly as unknown (never fabricated zero)',
                  },
                ]}
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
