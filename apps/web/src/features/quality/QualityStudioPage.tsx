import { useMemo, useState } from 'react';
import {
  COMPATIBILITY_MATRIX,
  PHASE_TRACEABILITY_SUMMARY,
  QUALITY_RELEASE_GATES,
  evaluateQualityReadiness,
  simulateDuplicateDeliveryInventory,
  type QualityGateStatus,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Input,
  PanelBody,
  PanelHeader,
  Switch,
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

const STATUS_CYCLE: readonly QualityGateStatus[] = [
  'unknown',
  'pass',
  'blocked',
  'fail',
  'not_applicable',
];

function gateTone(status: QualityGateStatus): 'success' | 'danger' | 'warning' | 'neutral' {
  if (status === 'pass') return 'success';
  if (status === 'fail') return 'danger';
  if (status === 'blocked') return 'warning';
  return 'neutral';
}

export default function QualityStudioPage() {
  const [statuses, setStatuses] = useState<Record<string, QualityGateStatus>>({});
  const [idempotencyOn, setIdempotencyOn] = useState(true);
  const [duplicatesOfA, setDuplicatesOfA] = useState(3);

  const summary = useMemo(() => evaluateQualityReadiness(statuses), [statuses]);

  const sim = useMemo(
    () =>
      simulateDuplicateDeliveryInventory({
        initialInventory: 100,
        deviceASale: 10,
        deviceBSale: 20,
        duplicateDeliveriesOfA: duplicatesOfA,
        idempotencyEnabled: idempotencyOn,
      }),
    [duplicatesOfA, idempotencyOn],
  );

  const cycleGate = (id: string) => {
    setStatuses((prev) => {
      const current = prev[id] ?? 'unknown';
      const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(current) + 1) % STATUS_CYCLE.length];
      return { ...prev, [id]: next ?? 'unknown' };
    });
  };

  return (
    <PageLayout>
      <PageHeader
        title="Quality Engineering Studio"
        description="Evidence-based release readiness gates, Phase 01–38 requirements traceability, runtime compatibility matrix, and duplicate-delivery correctness lab. No fabricated quality scores."
        status={
          <Badge
            tone={
              summary.verdict === 'release_ready_for_review'
                ? 'success'
                : summary.verdict === 'failed'
                  ? 'danger'
                  : 'warning'
            }
          >
            {summary.verdict.replace(/_/g, ' ')}
          </Badge>
        }
      />

      <Alert
        tone="warning"
        title="Honest release gating"
        description="Unknown, skipped, and blocked checks never count as passing. Passing local checks does not substitute for live PostgreSQL RLS push, Playwright browser E2E, or remote CI verification."
      />

      <Tabs defaultValue="readiness" className="space-y-4">
        <TabsList aria-label="Quality Engineering Studio sections">
          <TabsTrigger value="readiness">Release Readiness</TabsTrigger>
          <TabsTrigger value="traceability">Traceability</TabsTrigger>
          <TabsTrigger value="lab">Duplicate Delivery Lab</TabsTrigger>
          <TabsTrigger value="compatibility">Compatibility</TabsTrigger>
        </TabsList>

        <TabsContent value="readiness" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Phase 38 Release Readiness Gates
                </h2>
                <Button variant="ghost" size="compact" onClick={() => setStatuses({})}>
                  Reset gates
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Passed</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">{summary.passed}</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Failed</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">{summary.failed}</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Blocked</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">{summary.blocked}</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Unknown</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">{summary.unknown}</div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Quality Gate</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {QUALITY_RELEASE_GATES.map((gate) => {
                      const status = statuses[gate.id] ?? 'unknown';
                      return (
                        <TableRow key={gate.id}>
                          <TableCell className="text-xs font-medium">{gate.label}</TableCell>
                          <TableCell>
                            <Badge tone={gateTone(status)}>{status}</Badge>
                          </TableCell>
                          <TableCell>
                            <Button
                              variant="secondary"
                              size="compact"
                              aria-label={`Cycle ${gate.label}`}
                              onClick={() => cycleGate(gate.id)}
                            >
                              Toggle status
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="traceability" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Phase 01–38 Requirements Traceability Summary
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Phases</TableHead>
                    <TableHead>Domain</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Evidence</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {PHASE_TRACEABILITY_SUMMARY.map((row) => (
                    <TableRow key={row.phases}>
                      <TableCell className="font-mono text-xs">{row.phases}</TableCell>
                      <TableCell className="text-xs font-medium">{row.domain}</TableCell>
                      <TableCell>
                        <Badge
                          tone={
                            row.status === 'VERIFIED'
                              ? 'success'
                              : row.status === 'PARTIAL'
                                ? 'warning'
                                : 'danger'
                          }
                        >
                          {row.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-[var(--foreground-secondary)]">
                        {row.evidence}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="lab" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Duplicate Delivery Correctness Simulator (Educational)
              </h2>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <p className="text-xs text-[var(--foreground-secondary)]">
                Simplified educational model: initial stock 100, Device A offline sale 10, Device B
                offline sale 20. Does not execute SQLite, Fastify, or PostgreSQL and omits
                stock-floor checks to illustrate duplicate effects.
              </p>
              <div className="flex flex-wrap items-center gap-6">
                <label className="flex items-center gap-2 text-xs">
                  <Switch
                    checked={idempotencyOn}
                    onCheckedChange={setIdempotencyOn}
                    aria-label="Enable idempotency protection"
                  />
                  <span>Idempotency protection {idempotencyOn ? 'enabled' : 'disabled'}</span>
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <span className="text-[var(--foreground-muted)]">Duplicate deliveries of A</span>
                  <Input
                    type="number"
                    min={0}
                    max={20}
                    className="w-20"
                    value={duplicatesOfA}
                    onChange={(e) => setDuplicatesOfA(Math.max(0, Number(e.target.value) || 0))}
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Expected stock</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">{sim.expectedStock}</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Actual stock</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">{sim.actualStock}</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Duplicate effects</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">
                    {sim.duplicateEffects}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Invariant</div>
                  <div className="mt-1">
                    <Badge tone={sim.invariantViolated ? 'danger' : 'success'}>
                      {sim.invariantViolated ? 'violated' : 'preserved'}
                    </Badge>
                  </div>
                </div>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="compatibility" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Runtime &amp; Storage Compatibility Matrix
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Target</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Evidence</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {COMPATIBILITY_MATRIX.map((row) => (
                    <TableRow key={row.target}>
                      <TableCell className="text-xs font-medium">{row.target}</TableCell>
                      <TableCell className="font-mono text-xs">{row.category}</TableCell>
                      <TableCell>
                        <Badge
                          tone={
                            row.status === 'supported'
                              ? 'success'
                              : row.status === 'blocked'
                                ? 'warning'
                                : 'neutral'
                          }
                        >
                          {row.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-[var(--foreground-secondary)]">
                        {row.evidence}
                      </TableCell>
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
