import { useMemo, useRef, useState } from 'react';
import {
  CF_0082_DEMO,
  CausalityEngine,
  ConflictResolutionEngine,
  DEFAULT_CONSERVATIVE_POLICY,
  ResolutionDraftController,
  buildConflictComparison,
  classifyDependencyImpact,
  planBulkConflictResolution,
  validatePreviewPreconditions,
  type ResolutionPreviewOutput,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  DiffBlock,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from '@synclab/ui';
import { ExpandableTable } from '../local-storage/ExpandableTable';

const INITIAL_DRAFT = {
  conflictId: CF_0082_DEMO.conflictId,
  expectedAuthoritativeRevision: CF_0082_DEMO.authoritativeRevision,
  selections: {
    title: { source: 'base' as const, value: 'Prepare report' },
    priority: { source: 'local' as const, value: 'High' },
    assignee: { source: 'base' as const, value: 'Arjun' },
  },
  generation: 0,
};

const DEPENDENCY_SAMPLE = [
  { operationId: 'op_cf0082_local', predecessorOperationId: null },
  { operationId: 'op_notify_assignee', predecessorOperationId: 'op_cf0082_local' },
  { operationId: 'op_sprint_rollup', predecessorOperationId: 'op_notify_assignee' },
  { operationId: 'op_unrelated_task', predecessorOperationId: null },
];

const BULK_SAMPLE = [
  {
    conflictId: 'CF-0080',
    recordId: 'task-10',
    domainType: 'tasks' as const,
    expectedRevision: 'v4',
    currentRevision: 'v4',
    completeness: 'complete' as const,
    authorized: true,
    requiresManualDecision: false,
  },
  {
    conflictId: 'CF-0081',
    recordId: 'jtx-99',
    domainType: 'financial-ledger' as const,
    expectedRevision: 'v1',
    currentRevision: 'v1',
    completeness: 'complete' as const,
    authorized: true,
    requiresManualDecision: false,
  },
  {
    conflictId: 'CF-0082',
    recordId: 'task-42',
    domainType: 'tasks' as const,
    expectedRevision: 'v12',
    currentRevision: 'v12',
    completeness: 'complete' as const,
    authorized: true,
    requiresManualDecision: true,
  },
];

function fieldTone(cls: string): 'success' | 'danger' | 'warning' | 'info' | 'neutral' {
  if (cls === 'local-only-change' || cls === 'remote-only-change') return 'info';
  if (cls === 'overlapping-change' || cls === 'structural-conflict') return 'danger';
  if (cls === 'insufficient-evidence') return 'warning';
  return 'neutral';
}

export function VisualMergePanel() {
  const controllerRef = useRef(new ResolutionDraftController(INITIAL_DRAFT));
  const [draft, setDraft] = useState(() => controllerRef.current.getState());
  const [currentRevision, setCurrentRevision] = useState<string>(
    CF_0082_DEMO.authoritativeRevision,
  );
  const [validation, setValidation] = useState<ReturnType<
    typeof validatePreviewPreconditions
  > | null>(null);
  const [phase18Preview, setPhase18Preview] = useState<ResolutionPreviewOutput | null>(null);

  const comparison = useMemo(
    () =>
      buildConflictComparison({
        conflictId: CF_0082_DEMO.conflictId,
        evidenceVersion: 'ev-1',
        base: CF_0082_DEMO.base,
        local: CF_0082_DEMO.local,
        remote: CF_0082_DEMO.remote,
        currentAuthoritativeRevision: currentRevision,
        causalRelationship: 'concurrent',
      }),
    [currentRevision],
  );

  const baseDiffText = 'title: Prepare report\nstatus: Pending\npriority: Medium\nassignee: Arjun';
  const localDiffText =
    'title: Prepare report\nstatus: In progress\npriority: High\nassignee: Arjun';

  const depImpact = useMemo(
    () => classifyDependencyImpact(DEPENDENCY_SAMPLE, ['op_cf0082_local']),
    [],
  );

  const bulkPlan = useMemo(() => planBulkConflictResolution(BULK_SAMPLE), []);

  const chooseStatus = (source: 'local' | 'remote' | 'base', value: string) => {
    setDraft(controllerRef.current.selectField('status', source, value));
    setValidation(null);
    setPhase18Preview(null);
  };

  const handleSubmitPhase18 = () => {
    const causality = new CausalityEngine();
    const resolver = new ConflictResolutionEngine();
    const now = '2026-12-28T12:00:00.000Z';
    const t0 = BigInt(Date.parse(now));
    const clkA = causality.advanceLocalMutation(
      causality.createInitialClockState('rep-a', 'lab:tasks', now),
      t0,
      now,
    ).serializedEventClock;
    const clkB = causality.advanceLocalMutation(
      causality.createInitialClockState('rep-b', 'lab:tasks', now),
      t0 + 5_000n,
      now,
    ).serializedEventClock;
    const mergedPayload: Record<string, unknown> = { ...CF_0082_DEMO.base.payload };
    for (const [k, sel] of Object.entries(draft.selections)) {
      if (sel) mergedPayload[k] = sel.value;
    }
    const preview = resolver.previewResolution(
      {
        conflictId: CF_0082_DEMO.conflictId,
        evidenceVersion: 1,
        workspaceId: '00000000-0000-4000-8000-000000000001',
        projectId: '00000000-0000-4000-8000-000000000002',
        collectionId: CF_0082_DEMO.collection,
        recordId: 'task-42',
        recordIncarnation: 'inc-cf0082',
        domainKind: 'generic',
        classification: 'overlapping_field_changes',
        authoritativeRevision: currentRevision,
        schemaVersion: 1,
        policy: {
          ...DEFAULT_CONSERVATIVE_POLICY,
          allowedStrategies: ['manual-resolution'],
        },
        basePayload: CF_0082_DEMO.base.payload,
        local: {
          replicaId: 'rep-a',
          operationId: 'op_cf0082_local',
          fingerprint: 'a'.repeat(64),
          revision: CF_0082_DEMO.local.revision,
          deletedAt: null,
          payload: CF_0082_DEMO.local.payload,
          clock: clkA,
        },
        remote: {
          replicaId: 'rep-b',
          operationId: 'op_cf0082_remote',
          fingerprint: 'b'.repeat(64),
          revision: CF_0082_DEMO.remote.revision,
          deletedAt: null,
          payload: CF_0082_DEMO.remote.payload,
          clock: clkB,
        },
        manualPayload: mergedPayload,
        manualReason: 'Visual Merge Studio manual status selection',
      },
      'manual-resolution',
    );
    setPhase18Preview(preview);
  };

  const handleValidate = () => {
    const unresolved = draft.selections['status'] ? 0 : 1;
    setValidation(
      validatePreviewPreconditions({
        expectedRevision: draft.expectedAuthoritativeRevision,
        currentRevision,
        completeness: comparison.completeness,
        domainType: 'tasks',
        unresolvedFieldCount: unresolved,
      }),
    );
  };

  const resolvedStatus = draft.selections['status']?.value;

  return (
    <div className="space-y-4">
      <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
              <h2 className="min-w-0 text-sm font-semibold text-[var(--foreground)]">
                Conflict CF-0082 — Four-Way Visual Merge
              </h2>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="icon"
                    size="compact"
                    aria-label="Merge draft isolation details"
                    className="size-6 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)]"
                  >
                    <Icon name="info" size={13} />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-72 space-y-1.5 p-3 text-xs">
                  <p className="font-semibold text-[var(--foreground)]">Four-way merge draft</p>
                  <p className="leading-relaxed text-[var(--foreground-muted)]">
                    Proposed merged values remain transient drafts until validated against the
                    authoritative revision. Concurrent commits invalidate stale previews while
                    preserving your draft.
                  </p>
                </PopoverContent>
              </Popover>
            </div>
            <Badge
              tone={currentRevision === draft.expectedAuthoritativeRevision ? 'neutral' : 'warning'}
              size="compact"
              className="w-fit shrink-0 font-mono whitespace-nowrap"
            >
              {draft.expectedAuthoritativeRevision} → {currentRevision}
            </Badge>
          </div>

          <div className="flex w-full flex-col gap-2 lg:w-auto lg:flex-row lg:flex-nowrap lg:items-center">
            <Button
              size="sm"
              className="w-full justify-center rounded-full whitespace-nowrap lg:order-4 lg:w-auto"
              onClick={handleValidate}
            >
              Validate resolution preview
            </Button>
            <div className="grid w-full grid-cols-2 gap-2 lg:order-1 lg:flex lg:w-auto lg:items-center">
              <Button
                size="sm"
                variant="outline"
                className="w-full justify-center rounded-full lg:w-auto"
                disabled={!controllerRef.current.canUndo()}
                onClick={() => {
                  setDraft(controllerRef.current.undo());
                  setValidation(null);
                  setPhase18Preview(null);
                }}
              >
                Undo
              </Button>
              <Button
                size="sm"
                variant="outline"
                className="w-full justify-center rounded-full lg:w-auto"
                disabled={!controllerRef.current.canRedo()}
                onClick={() => {
                  setDraft(controllerRef.current.redo());
                  setValidation(null);
                  setPhase18Preview(null);
                }}
              >
                Redo
              </Button>
            </div>
            <div className="grid w-full grid-cols-[minmax(0,1fr)_auto] gap-2 lg:order-3 lg:flex lg:w-auto lg:items-center">
              <Button
                size="sm"
                variant="outline"
                className="w-full min-w-0 justify-center rounded-full px-3 text-xs whitespace-nowrap lg:w-auto"
                onClick={() => {
                  setCurrentRevision('v13');
                  setPhase18Preview(null);
                }}
              >
                <span className="truncate">Simulate concurrent v13</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="rounded-full px-3 text-xs whitespace-nowrap"
                onClick={() => {
                  setDraft(controllerRef.current.reset(INITIAL_DRAFT));
                  setCurrentRevision(CF_0082_DEMO.authoritativeRevision);
                  setValidation(null);
                  setPhase18Preview(null);
                }}
              >
                Reset draft
              </Button>
            </div>
          </div>
        </div>

        <ExpandableTable title="Four-way field matrix">
          <Table className="min-w-[44rem]">
            <TableHeader>
              <TableRow>
                <TableHead className="whitespace-nowrap">Field</TableHead>
                <TableHead className="whitespace-nowrap">Base</TableHead>
                <TableHead className="whitespace-nowrap">Local</TableHead>
                <TableHead className="whitespace-nowrap">Remote</TableHead>
                <TableHead className="whitespace-nowrap">Classification</TableHead>
                <TableHead className="whitespace-nowrap">Draft</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {comparison.fields.map((row) => (
                <TableRow
                  key={row.path}
                  className={cn(
                    row.classification === 'overlapping-change' && 'bg-[var(--danger-subtle)]/30',
                  )}
                >
                  <TableCell className="font-mono text-xs whitespace-nowrap">
                    {row.fieldName}
                  </TableCell>
                  <TableCell className="text-xs whitespace-nowrap">
                    {String(row.baseValue ?? '—')}
                  </TableCell>
                  <TableCell className="text-xs whitespace-nowrap">
                    {String(row.localValue ?? '—')}
                  </TableCell>
                  <TableCell className="text-xs whitespace-nowrap">
                    {String(row.remoteValue ?? '—')}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge
                      tone={fieldTone(row.classification)}
                      size="compact"
                      className="shrink-0 whitespace-nowrap"
                    >
                      {row.classification}
                    </Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">
                    {row.fieldName === 'status'
                      ? resolvedStatus
                        ? String(resolvedStatus)
                        : 'Unresolved'
                      : String(draft.selections[row.fieldName]?.value ?? row.safeCandidateValue)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ExpandableTable>

        <div className="flex flex-col gap-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3 sm:flex-row sm:flex-wrap sm:items-center">
          <span className="text-xs font-medium text-[var(--foreground)]">
            Resolve overlapping status:
          </span>
          <div className="grid w-full grid-cols-1 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
            <Button
              size="sm"
              variant="outline"
              className="w-full justify-center rounded-full whitespace-nowrap sm:w-auto"
              onClick={() => chooseStatus('local', 'In progress')}
            >
              Accept local — In progress
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="w-full justify-center rounded-full whitespace-nowrap sm:w-auto"
              onClick={() => chooseStatus('remote', 'Completed')}
            >
              Accept remote — Completed
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="w-full justify-center rounded-full whitespace-nowrap sm:w-auto"
              onClick={() => chooseStatus('base', 'Pending')}
            >
              Restore base — Pending
            </Button>
          </div>
        </div>

        {validation ? (
          <div className="space-y-2.5">
            <Alert
              tone={
                validation.status === 'ready'
                  ? 'success'
                  : validation.status === 'stale'
                    ? 'warning'
                    : 'danger'
              }
              title={`Preview status: ${validation.status}`}
              description={validation.reason}
              action={
                validation.status === 'ready' ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="whitespace-nowrap"
                    onClick={handleSubmitPhase18}
                  >
                    Run Phase 18 preview
                  </Button>
                ) : undefined
              }
            />
            {phase18Preview ? (
              <Alert
                tone={
                  phase18Preview.decision.kind === 'proposed' ||
                  phase18Preview.decision.kind === 'no-change'
                    ? 'info'
                    : 'danger'
                }
                title={`Phase 18 engine decision: ${phase18Preview.decision.kind}`}
                description={`${phase18Preview.validationFindings.filter((f) => f.status === 'passed').length}/${phase18Preview.validationFindings.length} validation checks passed locally. Live PostgreSQL commit to public.conflict_resolutions requires wiring POST /v1/projects/:projectId/conflicts/:conflictId/resolve.`}
              />
            ) : null}
          </div>
        ) : null}
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">
            Line-level diff (Base → Local)
          </h2>
          <DiffBlock
            filename="CF-0082 (Base → Local)"
            original={baseDiffText}
            modified={localDiffText}
          />
        </Card>

        <Card className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">Dependency impact</h2>
          <ExpandableTable title="Operation impact">
            <Table className="min-w-[32rem]">
              <TableHeader>
                <TableRow>
                  <TableHead className="whitespace-nowrap">Operation</TableHead>
                  <TableHead className="whitespace-nowrap">Impact</TableHead>
                  <TableHead className="whitespace-nowrap">Relation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {depImpact.map((d) => (
                  <TableRow key={d.operationId}>
                    <TableCell className="font-mono text-xs whitespace-nowrap">
                      {d.operationId}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Badge
                        tone={
                          d.impact === 'blocked'
                            ? 'danger'
                            : d.impact === 'requires-manual-review'
                              ? 'warning'
                              : 'success'
                        }
                        size="compact"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {d.impact}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs whitespace-nowrap">{d.relation}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ExpandableTable>
        </Card>
      </div>

      <Card className="min-w-0 space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">
            Bulk resolution planner
          </h2>
          <span className="font-mono text-xs text-[var(--foreground-muted)]">
            Eligible {bulkPlan.eligibleCount} · Blocked {bulkPlan.blockedCount} · Manual{' '}
            {bulkPlan.manualReviewCount}
          </span>
        </div>
        <ExpandableTable title="Bulk candidates">
          <Table className="min-w-[44rem]">
            <TableHeader>
              <TableRow>
                <TableHead className="whitespace-nowrap">Conflict</TableHead>
                <TableHead className="whitespace-nowrap">Record</TableHead>
                <TableHead className="whitespace-nowrap">Plan</TableHead>
                <TableHead>Reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bulkPlan.items.map((item) => (
                <TableRow key={item.conflictId}>
                  <TableCell className="font-mono text-xs whitespace-nowrap">
                    {item.conflictId}
                  </TableCell>
                  <TableCell className="font-mono text-xs whitespace-nowrap">
                    {item.recordId}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge
                      tone={
                        item.status === 'eligible'
                          ? 'success'
                          : item.status === 'blocked'
                            ? 'danger'
                            : 'warning'
                      }
                      size="compact"
                      className="shrink-0 whitespace-nowrap"
                    >
                      {item.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="min-w-[16rem] text-xs">{item.reason}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ExpandableTable>
      </Card>
    </div>
  );
}
