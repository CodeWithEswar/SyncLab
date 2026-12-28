import { useEffect, useMemo, useState } from 'react';
import {
  COMPARISON_MODE_SPECS,
  PN_COUNTER_V1,
  buildMerkleTree,
  classifyRecordStateKind,
  compareMerkleTrees,
  computeRecordFingerprint,
  type ComparisonMode,
  type MerkleComparisonResult,
  type MerkleTree,
} from '@synclab/algorithms';
import {
  ConsistencyEngine,
  buildReconciliationPlan,
  type ConsistencyMatrixResult,
  type ReplicaSnapshotInput,
  type VerificationResult,
} from '@synclab/core';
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

const LAB_WORKSPACE_ID = '00000000-0000-4000-8000-000000000001';
const LAB_PROJECT_ID = '00000000-0000-4000-8000-000000000002';
const COLLECTION_ID = 'inventory';

const INITIAL_VALUES: readonly number[] = [100, 200, 300, 400];

const MODE_OPTIONS: { value: ComparisonMode; label: string }[] = [
  { value: 'authoritative-replica-state', label: 'Authoritative replica state' },
  { value: 'local-working-state', label: 'Local working state' },
  { value: 'crdt-internal-state', label: 'CRDT internal state' },
  { value: 'projected-application-state', label: 'Projected application state (diagnostic)' },
];

interface LabSnapshotBundle {
  readonly serverTree: MerkleTree;
  readonly replicaBTree: MerkleTree;
  readonly replicaCTree: MerkleTree;
  readonly comparison: MerkleComparisonResult;
  readonly verification: VerificationResult;
  readonly matrix: ConsistencyMatrixResult;
}

const engine = new ConsistencyEngine();

function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'equivalent' || status === 'passed') return 'success';
  if (status === 'expected_lag' || status === 'pending_local_changes') return 'warning';
  if (status === 'divergent' || status === 'integrity_violation' || status === 'failed') {
    return 'danger';
  }
  if (status === 'incompatible') return 'info';
  return 'neutral';
}

function shortHash(hash: string): string {
  return hash.slice(0, 12);
}

export default function ConvergenceStudioPage() {
  const [mode, setMode] = useState<ComparisonMode>('authoritative-replica-state');
  const [replicaBValues, setReplicaBValues] = useState<readonly number[]>([...INITIAL_VALUES]);
  const [replicaCLag, setReplicaCLag] = useState(false);
  const [pendingLocal, setPendingLocal] = useState(false);
  const [bundle, setBundle] = useState<LabSnapshotBundle | null>(null);
  const [computeError, setComputeError] = useState<string | null>(null);

  // Build real SHA-256 fingerprints + Merkle trees whenever laboratory inputs change.
  useEffect(() => {
    let cancelled = false;

    async function compute() {
      try {
        setComputeError(null);
        const buildForReplica = async (
          replicaId: string,
          values: readonly (number | null)[],
          checkpoint: string,
          pendingCount: number,
        ): Promise<ReplicaSnapshotInput> => {
          const fps = [];
          for (let i = 0; i < values.length; i++) {
            const val = values[i];
            if (val === null || val === undefined) continue;
            const payload = { quantity: val };
            const stateKind = classifyRecordStateKind({
              exists: true,
              deletedAt: null,
              payload,
            });
            fps.push(
              await computeRecordFingerprint(mode, {
                workspaceId: LAB_WORKSPACE_ID,
                projectId: LAB_PROJECT_ID,
                collectionId: COLLECTION_ID,
                recordId: `rec-${i + 1}`,
                recordIncarnation: 'inc-1',
                schemaVersion: 1,
                stateKind,
                revision: '1',
                deletedAt: null,
                payload,
              }),
            );
          }

          const tree = await buildMerkleTree({
            workspaceId: LAB_WORKSPACE_ID,
            projectId: LAB_PROJECT_ID,
            comparisonMode: mode,
            comparisonBoundary: checkpoint,
            records: fps,
            bounds: { branchingFactor: 4, maxDepth: 2 },
          });

          return {
            manifest: {
              manifestId: `lab-manifest-${replicaId}`,
              workspaceId: LAB_WORKSPACE_ID,
              projectId: LAB_PROJECT_ID,
              replicaId,
              comparisonMode: mode,
              schemaVersion: 1,
              stateFormatVersion: 1,
              hashFormatVersion: 1,
              treeFormatVersion: 1,
              capturedCheckpoint: checkpoint,
              capturedGeneration: 1,
              recordCount: tree.manifest.recordCount,
              tombstoneCount: tree.manifest.tombstoneCount,
              rootFingerprint: tree.manifest.rootDigest,
              capturedAt: '2026-12-28T00:00:00.000Z',
              merkleManifest: tree.manifest,
            },
            tree,
            checkpointSequenceNumeric: BigInt(checkpoint),
            quiescenceEvidence: {
              pendingOutgoingCount: pendingCount,
              inFlightCount: 0,
              outcomeUnknownCount: 0,
              retryWaitingCount: 0,
              dependencyBlockedCount: 0,
              unresolvedConflictCount: 0,
              stagedInboxCount: 0,
              activeLocalMutation: false,
              networkAvailable: !replicaCLag,
              authenticated: true,
            },
          };
        };

        const server = await buildForReplica('authoritative', INITIAL_VALUES, '125', 0);
        const replicaB = await buildForReplica(
          'replica-b',
          replicaBValues,
          '125',
          pendingLocal ? 1 : 0,
        );
        const replicaCValues: (number | null)[] = replicaCLag
          ? [100, 200, 300, null]
          : [...INITIAL_VALUES];
        const replicaC = await buildForReplica(
          'replica-c',
          replicaCValues,
          replicaCLag ? '120' : '125',
          0,
        );

        const comparison = compareMerkleTrees(replicaB.tree, server.tree);
        const verification = engine.verifyPair({
          verificationId: 'lab-run-001',
          local: replicaB,
          authoritative: server,
          invariantContext: {
            expectedWorkspaceId: LAB_WORKSPACE_ID,
            expectedProjectId: LAB_PROJECT_ID,
            knownCollectionIds: new Set([COLLECTION_ID]),
            records: replicaBValues.map((qty, idx) => ({
              recordId: `rec-${idx + 1}`,
              workspaceId: LAB_WORKSPACE_ID,
              projectId: LAB_PROJECT_ID,
              collectionId: COLLECTION_ID,
              revision: 1n,
              deletedAt: null,
              payload: { quantity: qty },
            })),
            checkpointSequence: 125n,
            durableAppliedSequence: 125n,
            collectionDomainHints: { [COLLECTION_ID]: 'inventory' },
          },
          startedAt: '2026-12-28T00:00:00.000Z',
          completedAt: '2026-12-28T00:00:00.001Z',
        });

        const matrix = engine.buildMatrix(LAB_WORKSPACE_ID, LAB_PROJECT_ID, mode, [
          server,
          replicaB,
          replicaC,
        ]);

        if (!cancelled) {
          setBundle({
            serverTree: server.tree,
            replicaBTree: replicaB.tree,
            replicaCTree: replicaC.tree,
            comparison,
            verification,
            matrix,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setComputeError(err instanceof Error ? err.message : 'Failed to compute Merkle state.');
        }
      }
    }

    void compute();
    return () => {
      cancelled = true;
    };
  }, [mode, replicaBValues, replicaCLag, pendingLocal]);

  const reconciliationPlan = useMemo(() => {
    if (!bundle) return null;
    return buildReconciliationPlan({
      planId: 'lab-plan-001',
      workspaceId: LAB_WORKSPACE_ID,
      projectId: LAB_PROJECT_ID,
      verificationId: bundle.verification.verificationId,
      findings: bundle.verification.findings,
    });
  }, [bundle]);

  // Real CRDT internal state vs projected value demo (CONS-004)
  const crdtDemo = useMemo(() => {
    const a = PN_COUNTER_V1.apply(
      PN_COUNTER_V1.initial(),
      { kind: 'increment', amount: 10n },
      { replicaId: 'A', eventId: 'ev-1' },
    );
    const b1 = PN_COUNTER_V1.apply(
      PN_COUNTER_V1.initial(),
      { kind: 'increment', amount: 25n },
      { replicaId: 'B', eventId: 'ev-2' },
    );
    const b = PN_COUNTER_V1.apply(
      b1,
      { kind: 'decrement', amount: 15n },
      { replicaId: 'B', eventId: 'ev-3' },
    );
    return {
      valA: PN_COUNTER_V1.value(a).toString(),
      valB: PN_COUNTER_V1.value(b).toString(),
      internalEqual: PN_COUNTER_V1.equals(a, b),
      aPos: a.positive.counts['A'] ?? '0',
      bPos: b.positive.counts['B'] ?? '0',
      bNeg: b.negative.counts['B'] ?? '0',
    };
  }, []);

  const handleUpdateRecord = (idx: number, raw: string) => {
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return;
    setReplicaBValues((prev) => prev.map((v, i) => (i === idx ? parsed : v)));
  };

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Convergence Studio"
        description="Verify distributed consistency with canonical SHA-256 hashing, deterministic Merkle trees, quiescence checks, divergence classification, and separate domain invariants."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Isolated consistency laboratory</Badge>
            <Badge tone="info">SHA-256 Web Crypto + Merkle v1</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Honest guarantee boundaries (CONS-001, CONS-002, CONS-032, CONS-035)"
        description="This interactive studio runs real @synclab/algorithms SHA-256 hashing and Merkle radix trees on isolated laboratory state. Matching hashes confirm equivalent canonical input at the captured boundary only; they do not imply strong consistency or prove domain invariants hold."
      />

      {computeError ? (
        <Alert tone="danger" title="Computation error" description={computeError} />
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-72">
          <FormField>
            <FieldLabel htmlFor="comparison-mode">Comparison mode</FieldLabel>
            <Select
              id="comparison-mode"
              value={mode}
              onValueChange={(v) => setMode(v as ComparisonMode)}
              options={MODE_OPTIONS}
            />
          </FormField>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setReplicaBValues([100, 200, 350, 400]);
              setPendingLocal(false);
            }}
          >
            Simulate divergent records
          </Button>
          <Button size="sm" variant="outline" onClick={() => setReplicaCLag((prev) => !prev)}>
            {replicaCLag ? 'Catch up Replica C' : 'Simulate Replica C lag'}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setReplicaBValues([...INITIAL_VALUES]);
              setReplicaCLag(false);
              setPendingLocal(false);
            }}
          >
            Restore equivalent state
          </Button>
        </div>
      </div>

      {bundle ? (
        <div className="grid gap-3 md:grid-cols-4">
          <ContentPanel>
            <PanelBody className="space-y-1">
              <span className="text-xs text-[var(--foreground-muted)]">Verification status</span>
              <div>
                <Badge tone={statusTone(bundle.verification.status)}>
                  {bundle.verification.status}
                </Badge>
              </div>
            </PanelBody>
          </ContentPanel>
          <ContentPanel>
            <PanelBody className="space-y-1">
              <span className="text-xs text-[var(--foreground-muted)]">Authoritative root</span>
              <p className="font-mono text-sm font-semibold text-[var(--foreground)]">
                {shortHash(bundle.serverTree.manifest.rootDigest)}
              </p>
            </PanelBody>
          </ContentPanel>
          <ContentPanel>
            <PanelBody className="space-y-1">
              <span className="text-xs text-[var(--foreground-muted)]">Replica B root</span>
              <p className="font-mono text-sm font-semibold text-[var(--foreground)]">
                {shortHash(bundle.replicaBTree.manifest.rootDigest)}
              </p>
            </PanelBody>
          </ContentPanel>
          <ContentPanel>
            <PanelBody className="space-y-1">
              <span className="text-xs text-[var(--foreground-muted)]">
                Visited / excluded branches
              </span>
              <p className="font-mono text-sm font-semibold text-[var(--foreground)]">
                {bundle.comparison.visitedNodes} / {bundle.comparison.excludedBranches}
              </p>
            </PanelBody>
          </ContentPanel>
        </div>
      ) : null}

      <Tabs defaultValue="merkle">
        <TabsList>
          <TabsTrigger value="merkle">Merkle Lab</TabsTrigger>
          <TabsTrigger value="matrix">Replica Matrix</TabsTrigger>
          <TabsTrigger value="divergence">Divergence &amp; Reconciliation</TabsTrigger>
          <TabsTrigger value="invariants">Invariants &amp; CRDT</TabsTrigger>
        </TabsList>

        <TabsContent value="merkle" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Modify Replica B local records (real SHA-256 leaf &amp; radix tree recomputation)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid gap-3 md:grid-cols-4">
                {replicaBValues.map((val, idx) => (
                  <div key={`rec-${idx + 1}`} className="space-y-1">
                    <label
                      htmlFor={`lab-rec-${idx + 1}`}
                      className="text-xs font-medium text-[var(--foreground-muted)]"
                    >
                      Record {idx + 1} (Server: {INITIAL_VALUES[idx]})
                    </label>
                    <Input
                      id={`lab-rec-${idx + 1}`}
                      type="number"
                      value={String(val)}
                      onChange={(e) => handleUpdateRecord(idx, e.target.value)}
                    />
                  </div>
                ))}
              </div>
              <p className="text-xs text-[var(--foreground-muted)]">
                Active mode:{' '}
                <span className="font-mono text-[var(--foreground)]">
                  {COMPARISON_MODE_SPECS[mode].description}
                </span>
              </p>
              {bundle ? (
                <KeyValueList
                  items={[
                    {
                      label: 'Matching branches excluded',
                      value: String(bundle.comparison.excludedBranches),
                      mono: true,
                    },
                    {
                      label: 'Mismatched branches visited',
                      value: String(bundle.comparison.mismatchedBranches.length),
                      mono: true,
                    },
                    {
                      label: 'Divergent records found',
                      value: String(bundle.comparison.differences.length),
                      mono: true,
                    },
                    {
                      label: 'Quiescence status',
                      value: bundle.verification.quiescence.status,
                      mono: true,
                    },
                  ]}
                />
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="matrix" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Pairwise Replica Consistency Matrix (CONS-003, CONS-008)
              </span>
            </PanelHeader>
            <PanelBody>
              {bundle ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Left Replica</TableHead>
                      <TableHead>Right Replica</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Root Match</TableHead>
                      <TableHead>Divergent</TableHead>
                      <TableHead>Explanation</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bundle.matrix.cells.map((cell) => (
                      <TableRow key={`${cell.leftReplicaId}-${cell.rightReplicaId}`}>
                        <TableCell className="font-mono text-xs">{cell.leftReplicaId}</TableCell>
                        <TableCell className="font-mono text-xs">{cell.rightReplicaId}</TableCell>
                        <TableCell>
                          <Badge tone={statusTone(cell.status)}>{cell.status}</Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {cell.rootMatch ? 'yes' : 'no'}
                        </TableCell>
                        <TableCell className="font-mono text-xs">
                          {cell.divergentRecordCount}
                        </TableCell>
                        <TableCell className="text-xs text-[var(--foreground-muted)]">
                          {cell.reason}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="divergence" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Findings &amp; Conservative Reconciliation Plan (CONS-018, CONS-019)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              {bundle && bundle.verification.findings.length === 0 ? (
                <p className="text-sm text-[var(--foreground-muted)]">
                  No divergence findings at the captured synchronization boundary.
                </p>
              ) : bundle ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Record</TableHead>
                      <TableHead>Classification</TableHead>
                      <TableHead>Severity</TableHead>
                      <TableHead>Recommended Action</TableHead>
                      <TableHead>Auto-Safe</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bundle.verification.findings.map((f) => (
                      <TableRow key={f.findingId}>
                        <TableCell className="font-mono text-xs">{f.recordId ?? '—'}</TableCell>
                        <TableCell className="font-mono text-xs">{f.classification}</TableCell>
                        <TableCell>
                          <Badge tone={f.severity === 'info' ? 'info' : 'danger'}>
                            {f.severity}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs">{f.recommendedAction}</TableCell>
                        <TableCell className="text-xs">
                          {f.safeToAutoReconcile ? 'yes' : 'review required'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}

              {reconciliationPlan && reconciliationPlan.actions.length > 0 ? (
                <div className="space-y-2 border-t border-[var(--border)] pt-3">
                  <p className="text-xs font-medium text-[var(--foreground)]">
                    Proposed reconciliation actions ({reconciliationPlan.actions.length})
                  </p>
                  {reconciliationPlan.actions.map((a) => (
                    <div
                      key={a.actionId}
                      className="rounded border border-[var(--border)] p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-medium text-[var(--foreground)]">
                          {a.kind}
                        </span>
                        <Badge tone={a.safeAutoExecutable ? 'success' : 'warning'}>
                          {a.safeAutoExecutable ? 'safe auto' : 'manual review'}
                        </Badge>
                        <span className="font-mono text-[var(--foreground-muted)]">
                          {a.targetService}
                        </span>
                      </div>
                      <p className="mt-1 text-[var(--foreground-muted)]">{a.expectedOutcome}</p>
                    </div>
                  ))}
                </div>
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="invariants" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Built-In Invariant Checks (CONS-033)
              </span>
            </PanelHeader>
            <PanelBody>
              {bundle ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Invariant</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Severity</TableHead>
                      <TableHead>Evidence</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {bundle.verification.invariantResults.map((inv) => (
                      <TableRow key={inv.invariantId}>
                        <TableCell className="font-mono text-xs">{inv.invariantId}</TableCell>
                        <TableCell>
                          <Badge tone={statusTone(inv.status)}>{inv.status}</Badge>
                        </TableCell>
                        <TableCell className="text-xs">{inv.severity}</TableCell>
                        <TableCell className="text-xs text-[var(--foreground-muted)]">
                          {inv.evidence}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : null}
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                PN-Counter: Equal Projected Value vs Different Internal State (CONS-004)
              </span>
            </PanelHeader>
            <PanelBody>
              <KeyValueList
                items={[
                  { label: 'Replica A projected value', value: crdtDemo.valA, mono: true },
                  { label: 'Replica B projected value', value: crdtDemo.valB, mono: true },
                  {
                    label: 'Replica A internal (pos / neg)',
                    value: `A:+${crdtDemo.aPos} / -0`,
                    mono: true,
                  },
                  {
                    label: 'Replica B internal (pos / neg)',
                    value: `B:+${crdtDemo.bPos} / -${crdtDemo.bNeg}`,
                    mono: true,
                  },
                  {
                    label: 'Internal CRDT state equal?',
                    value: crdtDemo.internalEqual ? 'yes' : 'no (distinct internal metadata)',
                    mono: true,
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
