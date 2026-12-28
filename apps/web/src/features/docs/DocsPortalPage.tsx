import { useMemo, useState } from 'react';
import { observeLamport, tickLamport } from '@synclab/algorithms';
import { REACT_HOOK_REGISTRY, REACT_SDK_VERSION } from '@synclab/react';
import {
  SDK_ERROR_CODES,
  SDK_ERROR_METADATA,
  SDK_METHOD_REGISTRY,
  SDK_VERSION,
} from '@synclab/sdk';
import {
  Alert,
  Badge,
  Button,
  FieldLabel,
  FormField,
  Input,
  PanelBody,
  PanelHeader,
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

type ReplicaId = 'Device A' | 'Device B' | 'Device C';

interface LamportEventEntry {
  readonly id: number;
  readonly summary: string;
  readonly formula: string;
}

const GUARANTEES_TABLE = [
  {
    topic: 'Network delivery',
    guarantee: 'At-least-once delivery with durable outbox retries',
    limitation: 'Never claims exactly-once network delivery (DOC-011).',
  },
  {
    topic: 'Authoritative effects',
    guarantee: 'Idempotent by immutable operationId + SHA-256 fingerprint',
    limitation: 'Guaranteed within documented receipt retention window (DOC-012).',
  },
  {
    topic: 'Local commit vs cloud',
    guarantee: 'Atomic record + outbox commit in local SQLite transaction',
    limitation: 'Local success never implies authoritative server acknowledgement (DOC-009).',
  },
  {
    topic: 'CRDTs vs invariants',
    guarantee: 'G/PN-Counter & G/OR-Set satisfy commutativity, associativity, idempotency',
    limitation: 'Convergence does not enforce nonnegative stock or ledger balance (DOC-015).',
  },
  {
    topic: 'Notes editing',
    guarantee: 'Conservative field-level three-way conflict detection',
    limitation: 'Not a real-time character-level sequence CRDT (DOC-013).',
  },
  {
    topic: 'Mobile adapters',
    guarantee: 'Architecture blueprint documented for Credo & Focus',
    limitation: 'Expo / native Android SQLite adapters not yet implemented.',
  },
] as const;

const GLOSSARY_TERMS = [
  { term: 'Replica', def: 'Independent device installation owning local state, clock, and queue.' },
  { term: 'Outbox', def: 'Durable local queue storing pending outgoing mutations atomically.' },
  { term: 'Inbox', def: 'Staging store deduplicating incoming authoritative changes by sequence.' },
  { term: 'Checkpoint', def: 'Last durably applied authoritative change-log cursor.' },
  { term: 'Tombstone', def: 'Explicit deletion record preventing stale resurrection during sync.' },
  { term: 'Idempotency', def: 'Repeated delivery of the same operationId yields one effect.' },
  {
    term: 'Lamport Clock',
    def: 'Scalar logical clock consistent with causality; cannot detect concurrency alone.',
  },
  {
    term: 'Vector Clock',
    def: 'Per-replica counter map detecting happens-before vs concurrent events.',
  },
  { term: 'HLC', def: 'Hybrid Logical Clock blending physical time with logical tie-breakers.' },
  { term: 'CRDT', def: 'Conflict-free Replicated Data Type with semilattice merge convergence.' },
  {
    term: 'Merkle Tree',
    def: 'Domain-separated hash tree locating replica divergence efficiently.',
  },
  {
    term: 'Generation Fencing',
    def: 'Rejecting stale responses or abandoned worker leases after scope change.',
  },
] as const;

const REPLICAS: readonly ReplicaId[] = ['Device A', 'Device B', 'Device C'];

export default function DocsPortalPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [clocks, setClocks] = useState<Record<ReplicaId, bigint>>({
    'Device A': 0n,
    'Device B': 0n,
    'Device C': 0n,
  });
  const [sender, setSender] = useState<ReplicaId>('Device A');
  const [receiver, setReceiver] = useState<ReplicaId>('Device B');
  const [history, setHistory] = useState<readonly LamportEventEntry[]>([]);

  const handleLocalEvent = (device: ReplicaId) => {
    const res = tickLamport(clocks[device]);
    setClocks((prev) => ({ ...prev, [device]: res.next }));
    setHistory((prev) =>
      [
        { id: prev.length + 1, summary: `${device} local event`, formula: res.formula },
        ...prev,
      ].slice(0, 12),
    );
  };

  const handleSendMessage = () => {
    if (sender === receiver) return;
    const sendRes = tickLamport(clocks[sender]);
    const recvRes = observeLamport(clocks[receiver], sendRes.next);
    setClocks((prev) => ({ ...prev, [sender]: sendRes.next, [receiver]: recvRes.next }));
    setHistory((prev) =>
      [
        {
          id: prev.length + 1,
          summary: `${sender} (${sendRes.next.toString()}) -> ${receiver} (${recvRes.next.toString()})`,
          formula: recvRes.formula,
        },
        ...prev,
      ].slice(0, 12),
    );
  };

  const resetClocks = () => {
    setClocks({ 'Device A': 0n, 'Device B': 0n, 'Device C': 0n });
    setHistory([]);
  };

  const q = searchQuery.trim().toLowerCase();

  const filteredMethods = useMemo(
    () =>
      SDK_METHOD_REGISTRY.filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.signature.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q),
      ),
    [q],
  );

  const filteredHooks = useMemo(
    () =>
      REACT_HOOK_REGISTRY.filter(
        (h) =>
          !q ||
          h.name.toLowerCase().includes(q) ||
          h.signature.toLowerCase().includes(q) ||
          h.description.toLowerCase().includes(q),
      ),
    [q],
  );

  const filteredGlossary = useMemo(
    () =>
      GLOSSARY_TERMS.filter(
        (g) => !q || g.term.toLowerCase().includes(q) || g.def.toLowerCase().includes(q),
      ),
    [q],
  );

  const filteredErrors = useMemo(
    () =>
      SDK_ERROR_CODES.filter((code) => {
        if (!q) return true;
        return (
          code.toLowerCase().includes(q) ||
          SDK_ERROR_METADATA[code].recommendedAction.toLowerCase().includes(q)
        );
      }),
    [q],
  );

  return (
    <PageLayout>
      <PageHeader
        title="SyncLab Docs & Algorithm Academy"
        description="Understand the system. Build with confidence. Live source-derived API/hook/error references, real Lamport clock playground, guarantees, and glossary."
        status={
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">@synclab/sdk {SDK_VERSION}</Badge>
            <Badge tone="neutral">@synclab/react {REACT_SDK_VERSION}</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Source-derived documentation portal"
        description="All API methods, React hooks, error codes, and Lamport clock transitions below read directly from live workspace packages (@synclab/sdk, @synclab/react, @synclab/algorithms) to prevent documentation drift. Standalone Next.js/Fumadocs hosting is deferred pending online install & deployment approval."
      />

      <div className="max-w-md">
        <FormField>
          <FieldLabel htmlFor="docs-search">
            Search docs, APIs, hooks, errors &amp; glossary
          </FieldLabel>
          <Input
            id="docs-search"
            type="search"
            placeholder="e.g. createSyncClient, OUTCOME_UNKNOWN, Lamport…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </FormField>
      </div>

      <Tabs defaultValue="academy" className="space-y-4">
        <TabsList aria-label="Documentation Portal sections">
          <TabsTrigger value="academy">Algorithm Academy</TabsTrigger>
          <TabsTrigger value="api">SDK &amp; React Reference</TabsTrigger>
          <TabsTrigger value="guarantees">Guarantees &amp; Limits</TabsTrigger>
          <TabsTrigger value="glossary">Glossary</TabsTrigger>
        </TabsList>

        <TabsContent value="academy" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    Lamport Logical Clock Playground (Real @synclab/algorithms)
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Executes real tickLamport() and observeLamport() with BigInt counters. Remember:
                    L(A) &lt; L(B) does NOT prove A caused B.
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
                    className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--surface)] p-4"
                  >
                    <div className="text-xs font-medium text-[var(--foreground)]">{dev}</div>
                    <div className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                      {clocks[dev].toString()}
                    </div>
                    <Button
                      variant="secondary"
                      size="compact"
                      onClick={() => handleLocalEvent(dev)}
                    >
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
                    className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)]"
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
                    className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--foreground)]"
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
                <div className="text-xs font-medium text-[var(--foreground-muted)]">
                  Event history
                </div>
                {history.length === 0 ? (
                  <p className="text-xs text-[var(--foreground-subtle)]">No events recorded.</p>
                ) : (
                  <ul className="space-y-1 font-mono text-xs">
                    {history.map((e) => (
                      <li
                        key={e.id}
                        className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5"
                      >
                        <span className="text-[var(--foreground)]">{e.summary}</span>{' '}
                        <span className="text-[var(--foreground-muted)]">({e.formula})</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="api" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                SDK Methods ({filteredMethods.length})
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Method</TableHead>
                    <TableHead>Signature</TableHead>
                    <TableHead>Description</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredMethods.map((m) => (
                    <TableRow key={m.name}>
                      <TableCell className="font-mono text-xs">{m.name}</TableCell>
                      <TableCell className="font-mono text-xs">{m.signature}</TableCell>
                      <TableCell className="text-xs">{m.description}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                React Hooks ({filteredHooks.length})
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Hook</TableHead>
                    <TableHead>Signature</TableHead>
                    <TableHead>Description</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredHooks.map((h) => (
                    <TableRow key={h.name}>
                      <TableCell className="font-mono text-xs">{h.name}</TableCell>
                      <TableCell className="font-mono text-xs">{h.signature}</TableCell>
                      <TableCell className="text-xs">{h.description}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                SDK Error Codes ({filteredErrors.length})
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Recommended Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredErrors.map((code) => (
                    <TableRow key={code}>
                      <TableCell className="font-mono text-xs">{code}</TableCell>
                      <TableCell className="text-xs">
                        {SDK_ERROR_METADATA[code].recommendedAction}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="guarantees" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Synchronization Guarantees &amp; Explicit Limitations
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Topic</TableHead>
                    <TableHead>Guarantee</TableHead>
                    <TableHead>Limitation</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {GUARANTEES_TABLE.map((row) => (
                    <TableRow key={row.topic}>
                      <TableCell className="text-xs font-medium">{row.topic}</TableCell>
                      <TableCell className="text-xs">{row.guarantee}</TableCell>
                      <TableCell className="text-xs text-[var(--foreground-muted)]">
                        {row.limitation}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="glossary" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Distributed Systems Glossary ({filteredGlossary.length})
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Term</TableHead>
                    <TableHead>Definition</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredGlossary.map((g) => (
                    <TableRow key={g.term}>
                      <TableCell className="font-mono text-xs font-medium">{g.term}</TableCell>
                      <TableCell className="text-xs">{g.def}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
