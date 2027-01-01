import { useCallback, useEffect, useMemo, useState } from 'react';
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
  Card,
  CodeBlock,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  CopyableValue,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Select,
  SystemStateIllustration,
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
  Tooltip,
  cn,
} from '@synclab/ui';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { DeviceArtwork } from '../devices/DeviceArtwork';
import { InventoryComparison } from '../devices/InventoryComparison';
import { useSimulationReplicas } from '../devices/SimulationReplicas';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { MerkleTreeInspector } from './MerkleTreeInspector';

const COLLECTION_ID = 'inventory';
const INITIAL_VALUES: readonly number[] = [100, 200, 300, 400];
const BASE_CHECKPOINT = '125';
const LAG_CHECKPOINT = '120';

const MODE_OPTIONS: { value: ComparisonMode; label: string }[] = [
  { value: 'authoritative-replica-state', label: 'Authoritative replica state' },
  { value: 'local-working-state', label: 'Local working state' },
  { value: 'crdt-internal-state', label: 'CRDT internal state' },
  { value: 'projected-application-state', label: 'Projected application state' },
];

interface LabSnapshotBundle {
  readonly serverTree: MerkleTree;
  readonly replicaBTree: MerkleTree;
  readonly replicaCTree: MerkleTree;
  readonly comparison: MerkleComparisonResult;
  readonly verification: VerificationResult;
  readonly matrix: ConsistencyMatrixResult;
  readonly verifiedAt: string;
}

const engine = new ConsistencyEngine();

function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'equivalent' || status === 'passed') return 'success';
  if (
    status === 'expected_lag' ||
    status === 'pending_local_changes' ||
    status === 'waiting_for_network' ||
    status === 'waiting_for_retry' ||
    status === 'actively_synchronizing'
  ) {
    return 'warning';
  }
  if (
    status === 'divergent' ||
    status === 'integrity_violation' ||
    status === 'failed' ||
    status === 'critical' ||
    status === 'high'
  ) {
    return 'danger';
  }
  if (status === 'incompatible' || status === 'info') return 'info';
  return 'neutral';
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}

function shortHash(hash: string): string {
  return hash.slice(0, 12);
}

function formatGuaranteeValue(val: boolean | 'unknown'): {
  label: string;
  tone: 'success' | 'danger' | 'neutral';
} {
  if (val === true) return { label: 'verified', tone: 'success' };
  if (val === false) return { label: 'not met', tone: 'danger' };
  return { label: 'unknown', tone: 'neutral' };
}

export default function ConvergenceStudioPage() {
  const {
    picker,
    registry,
    a,
    b,
    workspaceId: LAB_WORKSPACE_ID,
    projectId: LAB_PROJECT_ID,
  } = useSimulationReplicas();
  const [mode, setMode] = useState<ComparisonMode>('authoritative-replica-state');
  const [replicaBValues, setReplicaBValues] = useState<readonly number[]>([...INITIAL_VALUES]);
  const [replicaCLag, setReplicaCLag] = useState(false);
  const [pendingLocal, setPendingLocal] = useState(false);
  const [bundle, setBundle] = useState<LabSnapshotBundle | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [runCounter, setRunCounter] = useState(1);
  const [computeError, setComputeError] = useState<string | null>(null);
  const [specOpen, setSpecOpen] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');

  const targetReplicaLabel = a?.config.displayName ?? 'Replica B';
  const targetReplicaId = a?.identity.replicaId ?? 'replica-b';
  const lagReplicaId = b?.identity.replicaId ?? 'replica-c';

  const runVerification = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setVerifying(true);
        setComputeError(null);
        const nowIso = new Date().toISOString();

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
              capturedGeneration:
                [a, b].find((d) => d?.identity.replicaId === replicaId)?.executionGeneration ?? 1,
              recordCount: tree.manifest.recordCount,
              tombstoneCount: tree.manifest.tombstoneCount,
              rootFingerprint: tree.manifest.rootDigest,
              capturedAt: nowIso,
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

        const server = await buildForReplica('authoritative', INITIAL_VALUES, BASE_CHECKPOINT, 0);
        const replicaB = await buildForReplica(
          targetReplicaId,
          replicaBValues,
          BASE_CHECKPOINT,
          pendingLocal ? 1 : 0,
        );
        const replicaCValues: (number | null)[] = replicaCLag
          ? [100, 200, 300, null]
          : [...INITIAL_VALUES];
        const replicaC = await buildForReplica(
          lagReplicaId,
          replicaCValues,
          replicaCLag ? LAG_CHECKPOINT : BASE_CHECKPOINT,
          0,
        );

        const comparison = compareMerkleTrees(replicaB.tree, server.tree);
        const verification = engine.verifyPair({
          verificationId: `lab-run-${String(runCounter).padStart(3, '0')}`,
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
            checkpointSequence: BigInt(BASE_CHECKPOINT),
            durableAppliedSequence: BigInt(BASE_CHECKPOINT),
            collectionDomainHints: { [COLLECTION_ID]: 'inventory' },
          },
          startedAt: nowIso,
          completedAt: nowIso,
        });

        const matrix = engine.buildMatrix(LAB_WORKSPACE_ID, LAB_PROJECT_ID, mode, [
          server,
          replicaB,
          replicaC,
        ]);

        if (!signal?.aborted) {
          setBundle({
            serverTree: server.tree,
            replicaBTree: replicaB.tree,
            replicaCTree: replicaC.tree,
            comparison,
            verification,
            matrix,
            verifiedAt: nowIso,
          });
        }
      } catch (err) {
        if (!signal?.aborted) {
          setComputeError(err instanceof Error ? err.message : 'Failed to compute Merkle state.');
        }
      } finally {
        if (!signal?.aborted) {
          setVerifying(false);
        }
      }
    },
    [
      a,
      b,
      LAB_WORKSPACE_ID,
      LAB_PROJECT_ID,
      mode,
      replicaBValues,
      replicaCLag,
      pendingLocal,
      targetReplicaId,
      lagReplicaId,
      runCounter,
    ],
  );

  // Build real SHA-256 fingerprints + Merkle trees whenever laboratory inputs change.
  useEffect(() => {
    const controller = new AbortController();
    void runVerification(controller.signal);
    return () => {
      controller.abort();
    };
  }, [runVerification]);

  const reconciliationPlan = useMemo(() => {
    if (!bundle) return null;
    return buildReconciliationPlan({
      planId: `lab-plan-${String(runCounter).padStart(3, '0')}`,
      workspaceId: LAB_WORKSPACE_ID,
      projectId: LAB_PROJECT_ID,
      verificationId: bundle.verification.verificationId,
      findings: bundle.verification.findings,
    });
  }, [bundle, LAB_WORKSPACE_ID, LAB_PROJECT_ID, runCounter]);

  // Real CRDT internal state vs projected value demo (CONS-004)
  const crdtDemo = useMemo(() => {
    const stateA = PN_COUNTER_V1.apply(
      PN_COUNTER_V1.initial(),
      { kind: 'increment', amount: 10n },
      { replicaId: 'A', eventId: 'ev-1' },
    );
    const stateB1 = PN_COUNTER_V1.apply(
      PN_COUNTER_V1.initial(),
      { kind: 'increment', amount: 25n },
      { replicaId: 'B', eventId: 'ev-2' },
    );
    const stateB = PN_COUNTER_V1.apply(
      stateB1,
      { kind: 'decrement', amount: 15n },
      { replicaId: 'B', eventId: 'ev-3' },
    );
    return {
      valA: PN_COUNTER_V1.value(stateA).toString(),
      valB: PN_COUNTER_V1.value(stateB).toString(),
      internalEqual: PN_COUNTER_V1.equals(stateA, stateB),
      stateAJson: JSON.stringify(
        {
          positive: stateA.positive.counts,
          negative: stateA.negative.counts,
        },
        null,
        2,
      ),
      stateBJson: JSON.stringify(
        {
          positive: stateB.positive.counts,
          negative: stateB.negative.counts,
        },
        null,
        2,
      ),
    };
  }, []);

  const handleOpenEdit = (idx: number) => {
    setEditingIndex(idx);
    setEditDraft(String(replicaBValues[idx] ?? 0));
  };

  const handleSaveEdit = () => {
    if (editingIndex === null) return;
    const parsed = Number.parseInt(editDraft, 10);
    if (!Number.isFinite(parsed)) return;
    setReplicaBValues((prev) => prev.map((v, i) => (i === editingIndex ? parsed : v)));
    setEditingIndex(null);
  };

  const handleRestoreEquivalent = () => {
    setReplicaBValues([...INITIAL_VALUES]);
    setReplicaCLag(false);
    setPendingLocal(false);
    setRunCounter((prev) => prev + 1);
  };

  const handleExportReport = () => {
    if (!bundle) return;
    const payload = JSON.stringify(
      {
        mode,
        verifiedAt: bundle.verifiedAt,
        verificationId: bundle.verification.verificationId,
        status: bundle.verification.status,
        quiescence: bundle.verification.quiescence,
        guarantees: bundle.verification.guarantees,
        authoritativeRoot: bundle.serverTree.manifest.rootDigest,
        targetRoot: bundle.replicaBTree.manifest.rootDigest,
        visitedNodes: bundle.comparison.visitedNodes,
        excludedBranches: bundle.comparison.excludedBranches,
        differences: bundle.comparison.differences,
        findings: bundle.verification.findings,
        invariants: bundle.verification.invariantResults,
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `synclab-convergence-${bundle.verification.verificationId}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const modeSpec = COMPARISON_MODE_SPECS[mode];
  const rootsMatch =
    bundle !== null &&
    bundle.serverTree.manifest.rootDigest === bundle.replicaBTree.manifest.rootDigest;
  const divergentCount = bundle?.comparison.differences.length ?? 0;

  return (
    <PageLayout variant="wide">
      {picker}
      {a && b ? <InventoryComparison registry={registry} a={a} b={b} /> : null}

      <PageHeader
        title="Convergence Studio"
        description="Verify replica equivalence with canonical SHA-256 hashing, deterministic Merkle radix trees, quiescence checks, and domain invariants."
        status={
          <Badge tone="neutral" size="compact" dot>
            Laboratory mode
          </Badge>
        }
      />

      {/* Unified verification toolbar */}
      <Card className="flex w-full min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3.5 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2.5">
          <div className="min-w-0 flex-1 sm:max-w-xs">
            <Select
              aria-label="Comparison mode"
              value={mode}
              onValueChange={(v) => setMode(v as ComparisonMode)}
              options={MODE_OPTIONS}
            />
          </div>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="compact"
                aria-label="Convergence guarantee boundaries"
                className="size-9 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="info" size={15} />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 space-y-2.5 p-3.5 text-xs sm:w-96">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-[var(--foreground)]">
                  Guarantee Boundaries &amp; Storage Scope
                </p>
                <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
                  CONS-001/035
                </Badge>
              </div>
              <p className="leading-relaxed text-[var(--foreground-muted)]">
                Runs real{' '}
                <code className="font-mono text-[var(--foreground)]">@synclab/algorithms</code>{' '}
                SHA-256 hashing and Merkle radix trees on isolated laboratory state. Matching roots
                confirm equivalent canonical input at the captured boundary only — they do not prove
                strong consistency or domain correctness.
              </p>
              <div className="space-y-1 border-t border-[var(--border)] pt-2">
                <p className="font-medium text-[var(--foreground)]">Active mode</p>
                <p className="text-[var(--foreground-muted)]">{modeSpec.description}</p>
              </div>
              <div className="space-y-1 border-t border-[var(--border)] pt-2">
                <p className="font-medium text-[var(--foreground)]">Backend persistence status</p>
                <p className="text-[var(--foreground-muted)]">
                  Phase 20 Fastify routes are registered, but PostgreSQL consistency storage is not
                  enabled live (<code className="font-mono">storageStatus: not_enabled_live</code>
                  ). Verification runs remain isolated in this browser session.
                </p>
              </div>
            </PopoverContent>
          </Popover>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="primary"
            disabled={verifying}
            onClick={() => setRunCounter((prev) => prev + 1)}
            className="h-9 flex-1 gap-1.5 sm:flex-none"
          >
            <Icon
              name={verifying ? 'loading' : 'convergence'}
              size={14}
              className={verifying ? 'animate-spin' : ''}
            />
            {verifying ? 'Verifying…' : 'Verify replicas'}
          </Button>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-9 shrink-0 gap-1.5"
                aria-label="Convergence actions"
              >
                <span>Actions</span>
                <Icon name="chevronDown" size={14} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuLabel>Simulation scenarios</DropdownMenuLabel>
              <DropdownMenuItem
                onSelect={() => {
                  setReplicaBValues([100, 200, 350, 400]);
                  setPendingLocal(false);
                }}
              >
                <Icon name="warning" size={14} className="mr-2" />
                Simulate divergent records
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setReplicaCLag((prev) => !prev)}>
                <Icon name="clock" size={14} className="mr-2" />
                {replicaCLag ? 'Catch up Replica C' : 'Simulate Replica C lag'}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setPendingLocal((prev) => !prev)}>
                <Icon name="queue" size={14} className="mr-2" />
                {pendingLocal ? 'Clear pending local op' : 'Simulate pending local op'}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={handleRestoreEquivalent}>
                <Icon name="recovery" size={14} className="mr-2" />
                Restore equivalent state
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Verification utilities</DropdownMenuLabel>
              <DropdownMenuItem disabled={!bundle} onSelect={handleExportReport}>
                <Icon name="download" size={14} className="mr-2" />
                Export report (JSON)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </Card>

      {/* Actionable alerts only */}
      {computeError ? (
        <Alert tone="danger" title="Computation error" description={computeError} />
      ) : null}

      {bundle && bundle.verification.status === 'integrity_violation' ? (
        <Alert
          tone="danger"
          title="Domain invariant violation detected"
          description={bundle.verification.summary}
        />
      ) : bundle && bundle.verification.status === 'divergent' ? (
        <Alert
          tone="danger"
          title="Replica divergence detected"
          description={bundle.verification.summary}
        />
      ) : bundle && bundle.verification.status === 'pending_local_changes' ? (
        <Alert
          tone="warning"
          title="Pending local changes"
          description={bundle.verification.summary}
        />
      ) : null}

      {/* 4 Operational KPI Cards */}
      {bundle ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Card className="flex min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
            <span className="text-xs text-[var(--foreground-muted)]">Verification</span>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={statusTone(bundle.verification.status)}
                className="shrink-0 whitespace-nowrap"
              >
                {bundle.verification.status}
              </Badge>
            </div>
            <span className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
              Boundary cp {bundle.verification.comparisonBoundary ?? BASE_CHECKPOINT}
            </span>
          </Card>

          <Card className="flex min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
            <span className="text-xs text-[var(--foreground-muted)]">Divergent records</span>
            <p className="text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
              {divergentCount}
            </p>
            <span className="truncate text-[11px] text-[var(--foreground-muted)]">
              {divergentCount === 0
                ? 'No differences detected'
                : `${bundle.comparison.mismatchedBranches.length} mismatched branch(es)`}
            </span>
          </Card>

          <Card className="flex min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
            <span className="text-xs text-[var(--foreground-muted)]">Matching branches</span>
            <p className="text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
              {bundle.comparison.excludedBranches}
            </p>
            <span className="truncate text-[11px] text-[var(--foreground-muted)] tabular-nums">
              {bundle.comparison.visitedNodes} node
              {bundle.comparison.visitedNodes === 1 ? '' : 's'} visited
            </span>
          </Card>

          <Card className="flex min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
            <span className="text-xs text-[var(--foreground-muted)]">Quiescence</span>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                tone={statusTone(bundle.verification.quiescence.status)}
                className="shrink-0 whitespace-nowrap"
              >
                {formatStatusLabel(bundle.verification.quiescence.status)}
              </Badge>
            </div>
            <span className="truncate text-[11px] text-[var(--foreground-muted)]">
              {bundle.verification.quiescence.safeForConvergenceClaim
                ? 'Safe for convergence claim'
                : 'Not yet quiescent'}
            </span>
          </Card>
        </div>
      ) : null}

      <Tabs defaultValue="merkle" className="min-w-0 space-y-4">
        <div className="scrollbar-none -mx-1 overflow-x-auto px-1">
          <TabsList className="w-max min-w-full justify-start sm:w-auto sm:min-w-0">
            <TabsTrigger value="merkle">Merkle Lab</TabsTrigger>
            <TabsTrigger value="matrix">Replica Matrix</TabsTrigger>
            <TabsTrigger value="divergence">
              Divergence &amp; Reconciliation
              {bundle && bundle.verification.findings.length > 0 ? (
                <Badge
                  tone="danger"
                  size="sm"
                  className="ml-1.5 shrink-0 whitespace-nowrap tabular-nums"
                >
                  {bundle.verification.findings.length}
                </Badge>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="invariants">Invariants &amp; CRDT</TabsTrigger>
          </TabsList>
        </div>

        {/* Tab 1: Merkle Lab */}
        <TabsContent value="merkle" className="space-y-4">
          {bundle ? (
            <>
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    Root comparison
                  </h2>
                  <Badge
                    tone={rootsMatch ? 'success' : 'danger'}
                    size="compact"
                    className="shrink-0 whitespace-nowrap"
                  >
                    {rootsMatch ? 'Roots match' : 'Roots diverge'}
                  </Badge>
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <Card className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/50 text-[var(--foreground-muted)]">
                          <Icon name="database" size={16} />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                            Authoritative
                          </p>
                          <p className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                            cp {BASE_CHECKPOINT} · {bundle.serverTree.manifest.recordCount} records
                          </p>
                        </div>
                      </div>
                      <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
                        source
                      </Badge>
                    </div>
                    <CopyableValue
                      value={bundle.serverTree.manifest.rootDigest}
                      displayValue={shortHash(bundle.serverTree.manifest.rootDigest)}
                      label="Copy authoritative SHA-256 root"
                      className="rounded-full px-2.5 py-1 text-xs"
                    />
                  </Card>

                  <Card
                    className={cn(
                      'flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border bg-[var(--card)] p-4',
                      rootsMatch ? 'border-[var(--border)]' : 'border-[var(--danger)]/45',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/50 text-[var(--foreground-muted)]">
                          {a ? (
                            <DeviceArtwork profile={a.config.profile} className="h-7 w-8" />
                          ) : (
                            <Icon name="device" size={16} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                            {targetReplicaLabel}
                          </p>
                          <p className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                            cp {BASE_CHECKPOINT} · {bundle.replicaBTree.manifest.recordCount}{' '}
                            records
                          </p>
                        </div>
                      </div>
                      <Badge
                        tone={rootsMatch ? 'success' : 'danger'}
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {rootsMatch ? 'match' : 'divergent'}
                      </Badge>
                    </div>
                    <CopyableValue
                      value={bundle.replicaBTree.manifest.rootDigest}
                      displayValue={shortHash(bundle.replicaBTree.manifest.rootDigest)}
                      label={`Copy ${targetReplicaLabel} SHA-256 root`}
                      className="rounded-full px-2.5 py-1 text-xs"
                    />
                  </Card>
                </div>
              </section>

              <section className="space-y-2.5">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Record comparison
                </h2>
                <Card className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                  <ExpandableTable
                    title="Replicated inventory records"
                    description="Compare Authoritative values against the local target replica and edit any value in the isolated lab."
                  >
                    <div className="scrollbar-premium overflow-x-auto">
                      <Table className="min-w-[540px]">
                        <TableHeader>
                          <TableRow>
                            <TableHead>Record</TableHead>
                            <TableHead className="text-right">Source</TableHead>
                            <TableHead className="text-right">Target</TableHead>
                            <TableHead className="text-right">Delta</TableHead>
                            <TableHead>Status</TableHead>
                            <TableHead className="w-16 text-right">Edit</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {replicaBValues.map((targetVal, idx) => {
                            const sourceVal = INITIAL_VALUES[idx] ?? 0;
                            const delta = targetVal - sourceVal;
                            const isInvalid = targetVal < 0;
                            const matches = delta === 0 && !isInvalid;
                            return (
                              <TableRow key={`rec-${idx + 1}`}>
                                <TableCell className="font-mono text-xs font-medium text-[var(--foreground)]">
                                  rec-{idx + 1}
                                </TableCell>
                                <TableCell className="text-right font-mono text-xs tabular-nums">
                                  {sourceVal}
                                </TableCell>
                                <TableCell className="text-right font-mono text-xs tabular-nums">
                                  {targetVal}
                                </TableCell>
                                <TableCell
                                  className={cn(
                                    'text-right font-mono text-xs tabular-nums',
                                    delta === 0
                                      ? 'text-[var(--foreground-muted)]'
                                      : 'text-[var(--danger)]',
                                  )}
                                >
                                  {delta === 0 ? '0' : delta > 0 ? `+${delta}` : String(delta)}
                                </TableCell>
                                <TableCell>
                                  <Badge
                                    tone={isInvalid ? 'danger' : matches ? 'success' : 'danger'}
                                    size="sm"
                                    className="shrink-0 whitespace-nowrap"
                                  >
                                    {isInvalid
                                      ? 'invalid qty'
                                      : matches
                                        ? 'equivalent'
                                        : 'divergent'}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-right">
                                  <Tooltip content={`Edit rec-${idx + 1}`}>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="compact"
                                      aria-label={`Edit Record ${idx + 1}`}
                                      onClick={() => handleOpenEdit(idx)}
                                      className="size-8 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                                    >
                                      <Icon name="edit" size={14} />
                                    </Button>
                                  </Tooltip>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </ExpandableTable>
                </Card>
              </section>

              <section className="space-y-2.5">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Merkle radix tree
                </h2>
                <Card className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                  <MerkleTreeInspector
                    sourceTree={bundle.serverTree}
                    targetTree={bundle.replicaBTree}
                    comparison={bundle.comparison}
                    sourceLabel="Authoritative"
                    targetLabel={targetReplicaLabel}
                  />
                </Card>
              </section>

              <section className="space-y-2.5">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Guarantee breakdown
                </h2>
                <Card className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
                  <div className="grid grid-cols-2 gap-2.5 p-3.5 sm:gap-3 sm:p-4 lg:grid-cols-4">
                    {(
                      [
                        [
                          'Replicated state',
                          bundle.verification.guarantees.replicatedStateEquivalent,
                        ],
                        [
                          'User-visible state',
                          bundle.verification.guarantees.userVisibleStateEquivalent,
                        ],
                        [
                          'Sync complete at boundary',
                          bundle.verification.guarantees.syncCompleteAtBoundary,
                        ],
                        [
                          'Domain invariants',
                          bundle.verification.guarantees.domainInvariantsSatisfied,
                        ],
                      ] as const
                    ).map(([label, val]) => {
                      const info = formatGuaranteeValue(val);
                      return (
                        <div
                          key={label}
                          className="flex h-full min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3"
                        >
                          <span className="text-xs leading-snug text-[var(--foreground-muted)]">
                            {label}
                          </span>
                          <Badge
                            tone={info.tone}
                            size="sm"
                            className="w-fit shrink-0 whitespace-nowrap"
                          >
                            {info.label}
                          </Badge>
                        </div>
                      );
                    })}
                  </div>

                  <Collapsible open={specOpen} onOpenChange={setSpecOpen}>
                    <CollapsibleTrigger asChild>
                      <button
                        type="button"
                        className="flex w-full min-w-0 items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-elevated)]/15 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] sm:px-4"
                      >
                        <span className="flex min-w-0 items-center gap-2 font-medium text-[var(--foreground)]">
                          <Icon
                            name={specOpen ? 'chevronDown' : 'arrowRight'}
                            size={14}
                            className="shrink-0 text-[var(--foreground-muted)]"
                          />
                          <span className="truncate">Comparison mode specification</span>
                        </span>
                        <span className="hidden shrink-0 font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums sm:inline">
                          {modeSpec.includedFields.length} included ·{' '}
                          {modeSpec.excludedFields.length} excluded
                        </span>
                      </button>
                    </CollapsibleTrigger>
                    <CollapsibleContent>
                      <div className="grid grid-cols-1 gap-4 border-t border-[var(--border)]/70 bg-[var(--surface-elevated)]/20 p-3.5 text-xs sm:p-4 md:grid-cols-2 md:gap-0 md:divide-x md:divide-[var(--border)]">
                        <div className="min-w-0 space-y-2 md:pr-4">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-[var(--foreground)]">
                              Included fields
                            </p>
                            <span className="font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
                              {modeSpec.includedFields.length}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {modeSpec.includedFields.map((f) => (
                              <code
                                key={f}
                                className="max-w-full rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)] [overflow-wrap:anywhere]"
                              >
                                {f}
                              </code>
                            ))}
                          </div>
                        </div>
                        <div className="min-w-0 space-y-2 border-t border-[var(--border)]/70 pt-3 md:border-t-0 md:pl-4 md:pt-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-semibold text-[var(--foreground)]">
                              Excluded fields
                            </p>
                            <span className="font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
                              {modeSpec.excludedFields.length}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {modeSpec.excludedFields.map((f) => (
                              <code
                                key={f}
                                className="max-w-full rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground-muted)] [overflow-wrap:anywhere]"
                              >
                                {f}
                              </code>
                            ))}
                          </div>
                        </div>
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                </Card>
              </section>
            </>
          ) : null}
        </TabsContent>

        {/* Tab 2: Replica Matrix */}
        <TabsContent value="matrix" className="space-y-4">
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Pairwise replica matrix
              </h2>
              {bundle ? (
                <div className="flex items-center gap-2 text-xs text-[var(--foreground-muted)]">
                  <span>
                    {bundle.matrix.replicaIds.length} replicas ·{' '}
                    {bundle.matrix.equivalenceGroupCount} equivalence group
                    {bundle.matrix.equivalenceGroupCount === 1 ? '' : 's'}
                  </span>
                </div>
              ) : null}
            </div>

            <Card className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
              {bundle ? (
                <ExpandableTable
                  title="Pairwise consistency checks (CONS-003, CONS-008)"
                  description="All ordered replica comparisons evaluated at the active comparison mode."
                >
                  <div className="scrollbar-premium overflow-x-auto">
                    <Table className="min-w-[680px]">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Left Replica</TableHead>
                          <TableHead>Right Replica</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead>Root Match</TableHead>
                          <TableHead className="text-right">Divergent</TableHead>
                          <TableHead>Explanation</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {bundle.matrix.cells.map((cell) => (
                          <TableRow key={`${cell.leftReplicaId}-${cell.rightReplicaId}`}>
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {cell.leftReplicaId}
                            </TableCell>
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {cell.rightReplicaId}
                            </TableCell>
                            <TableCell>
                              <Badge
                                tone={statusTone(cell.status)}
                                size="sm"
                                className="shrink-0 whitespace-nowrap"
                              >
                                {cell.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-mono text-xs">
                              {cell.rootMatch ? 'yes' : 'no'}
                            </TableCell>
                            <TableCell className="text-right font-mono text-xs tabular-nums">
                              {cell.divergentRecordCount}
                            </TableCell>
                            <TableCell className="text-xs text-[var(--foreground-muted)]">
                              {cell.reason}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </ExpandableTable>
              ) : null}
            </Card>
          </section>
        </TabsContent>

        {/* Tab 3: Divergence & Reconciliation */}
        <TabsContent value="divergence" className="space-y-4">
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">
              Findings &amp; reconciliation plan
            </h2>
            <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
              {bundle && bundle.verification.findings.length === 0 ? (
                <div className="flex flex-col items-center gap-3 py-8 text-center">
                  <SystemStateIllustration kind="empty-operations" size="sm" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[var(--foreground)]">
                      No divergence findings
                    </p>
                    <p className="max-w-md text-xs text-[var(--foreground-muted)]">
                      All compared records match at boundary cp {BASE_CHECKPOINT}. Use{' '}
                      <span className="font-medium text-[var(--foreground)]">Actions</span> to
                      simulate divergent records or pending local edits.
                    </p>
                  </div>
                </div>
              ) : bundle ? (
                <ExpandableTable
                  title="Divergence findings (CONS-018, CONS-019)"
                  description="Classified discrepancies and conservative remediation recommendations."
                >
                  <div className="scrollbar-premium overflow-x-auto">
                    <Table className="min-w-[640px]">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="whitespace-nowrap">Record</TableHead>
                          <TableHead className="whitespace-nowrap">Classification</TableHead>
                          <TableHead className="whitespace-nowrap">Severity</TableHead>
                          <TableHead className="whitespace-nowrap">Recommended Action</TableHead>
                          <TableHead className="text-right whitespace-nowrap">Auto-Safe</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {bundle.verification.findings.map((f) => (
                          <TableRow key={f.findingId}>
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {f.recordId ?? '—'}
                            </TableCell>
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {f.classification}
                            </TableCell>
                            <TableCell>
                              <Badge
                                tone={f.severity === 'info' ? 'info' : 'danger'}
                                size="sm"
                                className="shrink-0 whitespace-nowrap"
                              >
                                {f.severity}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {f.recommendedAction}
                            </TableCell>
                            <TableCell className="text-right text-xs whitespace-nowrap">
                              <Badge
                                tone={f.safeToAutoReconcile ? 'success' : 'warning'}
                                size="sm"
                                className="shrink-0 whitespace-nowrap"
                              >
                                {f.safeToAutoReconcile ? 'safe auto' : 'review required'}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </ExpandableTable>
              ) : null}

              {reconciliationPlan && reconciliationPlan.actions.length > 0 ? (
                <div className="space-y-3 border-t border-[var(--border)] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[var(--foreground)]">
                      Proposed reconciliation plan ({reconciliationPlan.actions.length})
                    </h3>
                    {reconciliationPlan.actions.length > 1 ? (
                      <Badge
                        tone={reconciliationPlan.requiresManualReview ? 'warning' : 'success'}
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {reconciliationPlan.requiresManualReview
                          ? 'manual review required'
                          : 'safe to auto-reconcile'}
                      </Badge>
                    ) : null}
                  </div>
                  <div
                    className={cn(
                      'grid gap-3',
                      reconciliationPlan.actions.length > 1 ? 'md:grid-cols-2' : 'grid-cols-1',
                    )}
                  >
                    {reconciliationPlan.actions.map((act) => (
                      <div
                        key={act.actionId}
                        className={cn(
                          'flex min-w-0 flex-col gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3.5 text-xs',
                          reconciliationPlan.actions.length === 1
                            ? 'sm:flex-row sm:items-center sm:justify-between'
                            : 'justify-between',
                        )}
                      >
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-[var(--foreground)] [overflow-wrap:anywhere]">
                              {act.kind}
                            </span>
                            <Badge
                              tone={act.safeAutoExecutable ? 'success' : 'warning'}
                              size="sm"
                              className="shrink-0 whitespace-nowrap"
                            >
                              {act.safeAutoExecutable ? 'safe auto' : 'manual review'}
                            </Badge>
                          </div>
                          <p className="leading-relaxed text-[var(--foreground-muted)]">
                            {act.expectedOutcome}
                          </p>
                        </div>

                        <div
                          className={cn(
                            'flex shrink-0 flex-wrap items-center gap-2 font-mono text-[11px] text-[var(--foreground-muted)]',
                            reconciliationPlan.actions.length === 1
                              ? 'border-t border-[var(--border)]/70 pt-2.5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-4'
                              : 'border-t border-[var(--border)]/70 pt-2.5',
                          )}
                        >
                          <code className="max-w-full rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[var(--foreground)] [overflow-wrap:anywhere]">
                            {act.targetService}
                          </code>
                          <code className="max-w-full rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[var(--foreground-muted)] [overflow-wrap:anywhere]">
                            {act.requiredPermission}
                          </code>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </Card>
          </section>
        </TabsContent>

        {/* Tab 4: Invariants & CRDT */}
        <TabsContent value="invariants" className="space-y-4">
          <section className="space-y-2.5">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Built-in invariants</h2>
            <Card className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
              {bundle ? (
                <ExpandableTable
                  title="Invariant evaluation results (CONS-033)"
                  description="Evaluated independently of Merkle root equality so equivalent corrupt state is still caught."
                >
                  <div className="scrollbar-premium overflow-x-auto">
                    <Table className="min-w-[680px]">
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
                            <TableCell className="font-mono text-xs whitespace-nowrap">
                              {inv.invariantId}
                            </TableCell>
                            <TableCell>
                              <Badge
                                tone={statusTone(inv.status)}
                                size="sm"
                                className="shrink-0 whitespace-nowrap"
                              >
                                {inv.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs whitespace-nowrap">
                              {inv.severity}
                            </TableCell>
                            <TableCell className="text-xs text-[var(--foreground-muted)]">
                              {inv.evidence}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </ExpandableTable>
              ) : null}
            </Card>
          </section>

          <section className="space-y-3">
            <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  PN-Counter internal vs projected state (CONS-004)
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Identical projected totals can hide distinct per-replica internal metadata.
                </p>
              </div>
              <Badge
                tone={crdtDemo.internalEqual ? 'success' : 'warning'}
                size="compact"
                className="shrink-0 whitespace-nowrap"
              >
                {crdtDemo.internalEqual
                  ? 'Internal metadata matches'
                  : 'no (distinct internal metadata)'}
              </Badge>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <CodeBlock
                title="Replica A"
                code={crdtDemo.stateAJson}
                language="json"
                allowCopy
                showLineNumbers={false}
                className="h-full"
                headerExtra={
                  <Badge
                    tone="neutral"
                    size="sm"
                    className="shrink-0 font-mono whitespace-nowrap tabular-nums"
                  >
                    projected: {crdtDemo.valA}
                  </Badge>
                }
              />

              <CodeBlock
                title="Replica B"
                code={crdtDemo.stateBJson}
                language="json"
                allowCopy
                showLineNumbers={false}
                className="h-full"
                headerExtra={
                  <Badge
                    tone="neutral"
                    size="sm"
                    className="shrink-0 font-mono whitespace-nowrap tabular-nums"
                  >
                    projected: {crdtDemo.valB}
                  </Badge>
                }
              />
            </div>
          </section>
        </TabsContent>
      </Tabs>

      {/* Contextual lab record editor dialog */}
      <Dialog
        open={editingIndex !== null}
        onOpenChange={(open) => {
          if (!open) setEditingIndex(null);
        }}
      >
        <DialogContent
          title={editingIndex !== null ? `Edit rec-${editingIndex + 1}` : 'Edit record'}
          description="Updates the isolated laboratory replica and recomputes real SHA-256 leaf and Merkle digests."
        >
          <div className="space-y-4">
            <FormField>
              <FieldLabel htmlFor="edit-lab-quantity">
                Quantity (Authoritative: {editingIndex !== null ? INITIAL_VALUES[editingIndex] : 0})
              </FieldLabel>
              <Input
                id="edit-lab-quantity"
                type="number"
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveEdit();
                }}
              />
            </FormField>
            <p className="text-xs text-[var(--foreground-muted)]">
              Tip: enter a negative value to verify that{' '}
              <code className="font-mono text-[var(--foreground)]">inv.non-negative-inventory</code>{' '}
              flags domain violations independently of hash comparison.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditingIndex(null)}>
                Cancel
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={handleSaveEdit}>
                Apply &amp; rehash
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
