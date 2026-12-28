import { useMemo, useState } from 'react';
import {
  OP_8F21_INITIAL_STATE,
  advanceOp8f21Demo,
  planDeadLetterRecovery,
  projectOperationTrace,
  redactDiagnosticHeaders,
  redactDiagnosticPayload,
  type OperationTraceEvent,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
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

const SAMPLE_TRACE_EVENTS: readonly OperationTraceEvent[] = [
  {
    eventId: 'ev-01',
    operationId: 'op_8f21',
    attemptId: null,
    batchId: null,
    correlationId: 'cor_8f21',
    category: 'outbox',
    source: 'device',
    message: 'SQLite transaction committed op_8f21 + outbox row',
    durability: 'durable',
    observedAt: '2026-12-28T12:00:00.000Z',
    durationMs: 4,
  },
  {
    eventId: 'ev-02',
    operationId: 'op_8f21',
    attemptId: 'att-01',
    batchId: 'batch-14',
    correlationId: 'cor_8f21',
    category: 'transport',
    source: 'transport',
    message: 'POST /v1/sync/push dispatched (response suppressed)',
    durability: 'transient_observation',
    observedAt: '2026-12-28T12:00:01.000Z',
    durationMs: 85,
  },
  {
    eventId: 'ev-03',
    operationId: 'op_8f21',
    attemptId: 'att-02',
    batchId: null,
    correlationId: 'cor_8f21',
    category: 'receipt',
    source: 'server',
    message: 'Receipt lookup returned duplicate (1 server effect)',
    durability: 'durable',
    observedAt: '2026-12-28T12:00:03.000Z',
    durationMs: 14,
  },
];

const SANITIZED_HEADERS = redactDiagnosticHeaders({
  Authorization: 'Bearer demo-token-never-shown',
  Cookie: 'session=never-shown',
  'Content-Type': 'application/json',
  'X-Request-Id': 'req-op-8f21',
  'X-Correlation-Id': 'cor_8f21',
  'X-Sync-Protocol': 'sync/v1',
});

const SANITIZED_PAYLOAD = redactDiagnosticPayload({
  operationId: 'op_8f21',
  mutationType: 'inventory.sell',
  quantity: 10,
  api_key: 'never-shown',
  password: 'never-shown',
});

export default function OperationStudioPage() {
  const [demo, setDemo] = useState(OP_8F21_INITIAL_STATE);

  const trace = useMemo(() => projectOperationTrace('op_8f21', SAMPLE_TRACE_EVENTS), []);
  const dlqUnknown = useMemo(
    () =>
      planDeadLetterRecovery({
        operationId: 'op_8f21',
        failureKind: 'unknown_outcome',
        authorized: true,
        hasReceiptLookup: true,
      }),
    [],
  );
  const dlqInvalid = useMemo(
    () =>
      planDeadLetterRecovery({
        operationId: 'op_bad_09',
        failureKind: 'invalid_payload',
        authorized: true,
        hasReceiptLookup: false,
      }),
    [],
  );

  return (
    <PageLayout>
      <PageHeader
        title="Operation & Queue Inspector"
        description="Inspect persistent outbox/inbox state dimensions, sanitized requests, idempotency receipts, dead-letter recovery plans, and correlated traces."
      />

      <Alert
        tone="info"
        title="Read-only inspection boundary (OPS-001, OPS-013, OPS-019)"
        description="Inspection never mutates immutable operation envelopes, leases, or checkpoints. Unrestricted HTTP request replay is prohibited. The op_8f21 lifecycle panel below is an educational state model."
      />

      <Tabs defaultValue="lifecycle">
        <TabsList aria-label="Operation Studio sections">
          <TabsTrigger value="lifecycle">op_8f21 Lifecycle</TabsTrigger>
          <TabsTrigger value="requests">Request &amp; Redaction</TabsTrigger>
          <TabsTrigger value="dlq">Dead Letter Recovery</TabsTrigger>
          <TabsTrigger value="traces">Trace Explorer</TabsTrigger>
        </TabsList>

        <TabsContent value="lifecycle" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-medium text-[var(--foreground)]">
                    Operation op_8f21 — Device Alpha · Sell 10 units
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Demonstrates lost-acknowledgement recovery with exactly ONE authoritative server
                    effect.
                  </p>
                </div>
                <Badge
                  tone={
                    demo.step === 'receipt_applied'
                      ? 'success'
                      : demo.step === 'dispatched_lost_ack'
                        ? 'warning'
                        : 'info'
                  }
                >
                  {demo.step}
                </Badge>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                  <span className="text-xs text-[var(--foreground-muted)]">Server inventory</span>
                  <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {demo.serverInventory}
                  </p>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                  <span className="text-xs text-[var(--foreground-muted)]">Push attempts</span>
                  <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {demo.pushAttempts}
                  </p>
                </div>
                <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                  <span className="text-xs text-[var(--foreground-muted)]">Server effects</span>
                  <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {demo.serverEffects}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={demo.step !== 'not_created'}
                  onClick={() => setDemo((s) => advanceOp8f21Demo(s, 'persist'))}
                >
                  Persist local operation
                </Button>
                <Button
                  size="sm"
                  disabled={demo.step !== 'local_persisted'}
                  onClick={() => setDemo((s) => advanceOp8f21Demo(s, 'dispatch'))}
                >
                  Dispatch operation
                </Button>
                <Button
                  size="sm"
                  disabled={demo.step !== 'dispatched_lost_ack'}
                  onClick={() => setDemo((s) => advanceOp8f21Demo(s, 'reconcile'))}
                >
                  Reconcile lost acknowledgement
                </Button>
                <Button
                  size="sm"
                  disabled={demo.step !== 'reconciled'}
                  onClick={() => setDemo((s) => advanceOp8f21Demo(s, 'apply_receipt'))}
                >
                  Apply receipt locally
                </Button>
                <Button size="sm" variant="outline" onClick={() => setDemo(OP_8F21_INITIAL_STATE)}>
                  Reset experiment
                </Button>
              </div>

              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>State Dimension</TableHead>
                    <TableHead>Observed Value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="text-xs">Local mutation</TableCell>
                    <TableCell className="font-mono text-xs">
                      {demo.dimensions.localMutation}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-xs">Delivery state</TableCell>
                    <TableCell className="font-mono text-xs">{demo.dimensions.delivery}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-xs">Authoritative outcome</TableCell>
                    <TableCell className="font-mono text-xs">
                      {demo.dimensions.authoritativeOutcome}
                    </TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="text-xs">Receipt state</TableCell>
                    <TableCell className="font-mono text-xs">{demo.dimensions.receipt}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>

              <div className="rounded border border-[var(--border)] bg-[var(--canvas)] p-3 font-mono text-xs text-[var(--foreground-muted)]">
                {demo.eventLog.map((entry) => (
                  <div key={entry}>{entry}</div>
                ))}
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="requests" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-medium text-[var(--foreground)]">
                  Allowlist-Sanitized Request Headers &amp; Payload
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Authorization, cookies, tokens, and secret keys are always scrubbed before display
                  (OPS-017, OPS-018).
                </p>
              </div>
            </PanelHeader>
            <PanelBody className="grid gap-4 md:grid-cols-2">
              <pre className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--canvas)] p-3 font-mono text-xs">
                {JSON.stringify(SANITIZED_HEADERS, null, 2)}
              </pre>
              <pre className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--canvas)] p-3 font-mono text-xs">
                {JSON.stringify(SANITIZED_PAYLOAD, null, 2)}
              </pre>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="dlq" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-medium text-[var(--foreground)]">
                  Dead Letter Recovery Planner
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Original envelopes remain immutable; invalid payloads require new linked
                  operations (OPS-010–OPS-012).
                </p>
              </div>
            </PanelHeader>
            <PanelBody>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Operation</TableHead>
                    <TableHead>New Op ID?</TableHead>
                    <TableHead>Eligible Actions</TableHead>
                    <TableHead>Notice</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[dlqUnknown, dlqInvalid].map((plan) => (
                    <TableRow key={plan.operationId}>
                      <TableCell className="font-mono text-xs">{plan.operationId}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {plan.generatesNewOperationId ? 'yes (linked)' : 'no (same opId)'}
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {plan.eligibleActions.join(', ')}
                      </TableCell>
                      <TableCell className="text-xs">{plan.notice}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="traces" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-medium text-[var(--foreground)]">
                  Synchronization Trace Projection
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  {`Completeness: ${trace.completeness} · Observed duration: ${trace.totalObservedDurationMs} ms · ${trace.eventCount} events`}
                </p>
              </div>
            </PanelHeader>
            <PanelBody>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Event</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Duration</TableHead>
                    <TableHead>Message</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {trace.events.map((ev) => (
                    <TableRow key={ev.eventId}>
                      <TableCell className="font-mono text-xs">{ev.eventId}</TableCell>
                      <TableCell className="text-xs">{ev.source}</TableCell>
                      <TableCell>
                        <Badge tone="neutral">{ev.category}</Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {ev.durationMs !== null ? `${ev.durationMs} ms` : 'unavailable'}
                      </TableCell>
                      <TableCell className="text-xs">{ev.message}</TableCell>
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
