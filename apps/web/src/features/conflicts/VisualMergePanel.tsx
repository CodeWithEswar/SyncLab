import { useMemo, useRef, useState } from 'react';
import { computeLineDiff } from '@synclab/algorithms';
import {
  CF_0082_DEMO,
  ResolutionDraftController,
  buildConflictComparison,
  classifyDependencyImpact,
  planBulkConflictResolution,
  validatePreviewPreconditions,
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
} from '@synclab/ui';
import { ContentPanel } from '../../layouts/page-layout/PageLayout';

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

  const lineDiff = useMemo(
    () =>
      computeLineDiff(
        'title: Prepare report\nstatus: Pending\npriority: Medium\nassignee: Arjun',
        'title: Prepare report\nstatus: In progress\npriority: High\nassignee: Arjun',
      ),
    [],
  );

  const depImpact = useMemo(
    () => classifyDependencyImpact(DEPENDENCY_SAMPLE, ['op_cf0082_local']),
    [],
  );

  const bulkPlan = useMemo(() => planBulkConflictResolution(BULK_SAMPLE), []);

  const chooseStatus = (source: 'local' | 'remote' | 'base', value: string) => {
    setDraft(controllerRef.current.selectField('status', source, value));
    setValidation(null);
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

  const handleUndo = () => {
    setDraft(controllerRef.current.undo());
    setValidation(null);
  };

  const handleRedo = () => {
    setDraft(controllerRef.current.redo());
    setValidation(null);
  };

  const handleReset = () => {
    setDraft(controllerRef.current.reset(INITIAL_DRAFT));
    setCurrentRevision(CF_0082_DEMO.authoritativeRevision);
    setValidation(null);
  };

  const resolvedStatus = draft.selections['status']?.value;

  return (
    <div className="space-y-4 pt-2">
      <Alert
        tone="warning"
        title="Four-way merge draft isolated (INS-011, INS-015)"
        description="Proposed merged values remain transient drafts until validated against the authoritative revision. Concurrent commits invalidate stale previews while preserving your draft."
      />

      <ContentPanel>
        <PanelHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-medium text-[var(--foreground)]">
                Conflict CF-0082 — Four-Way Visual Merge
              </h2>
              <p className="text-xs text-[var(--foreground-muted)]">
                Task collection · Expected {draft.expectedAuthoritativeRevision} · Current
                authoritative {currentRevision}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!controllerRef.current.canUndo()}
                onClick={handleUndo}
              >
                Undo
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={!controllerRef.current.canRedo()}
                onClick={handleRedo}
              >
                Redo
              </Button>
              <Button size="sm" variant="outline" onClick={() => setCurrentRevision('v13')}>
                Simulate concurrent v13
              </Button>
              <Button size="sm" onClick={handleValidate}>
                Validate resolution preview
              </Button>
              <Button size="sm" variant="outline" onClick={handleReset}>
                Reset draft
              </Button>
            </div>
          </div>
        </PanelHeader>
        <PanelBody className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Field</TableHead>
                <TableHead>Base</TableHead>
                <TableHead>Local</TableHead>
                <TableHead>Remote</TableHead>
                <TableHead>Classification</TableHead>
                <TableHead>Draft</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {comparison.fields.map((row) => (
                <TableRow key={row.path}>
                  <TableCell className="font-mono text-xs">{row.fieldName}</TableCell>
                  <TableCell className="text-xs">{String(row.baseValue ?? '—')}</TableCell>
                  <TableCell className="text-xs">{String(row.localValue ?? '—')}</TableCell>
                  <TableCell className="text-xs">{String(row.remoteValue ?? '—')}</TableCell>
                  <TableCell>
                    <Badge tone={fieldTone(row.classification)}>{row.classification}</Badge>
                  </TableCell>
                  <TableCell className="font-mono text-xs">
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

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[var(--foreground)]">
              Resolve overlapping status field:
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={() => chooseStatus('local', 'In progress')}
            >
              Accept local — In progress
            </Button>
            <Button size="sm" variant="outline" onClick={() => chooseStatus('remote', 'Completed')}>
              Accept remote — Completed
            </Button>
            <Button size="sm" variant="outline" onClick={() => chooseStatus('base', 'Pending')}>
              Restore base — Pending
            </Button>
          </div>

          {validation ? (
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
            />
          ) : null}
        </PanelBody>
      </ContentPanel>

      <div className="grid gap-4 lg:grid-cols-2">
        <ContentPanel>
          <PanelHeader>
            <div>
              <h2 className="text-sm font-medium text-[var(--foreground)]">
                Myers Line-Level Text Diff (Base → Local)
              </h2>
              <p className="text-xs text-[var(--foreground-muted)]">
                {`+${lineDiff.addedCount} / -${lineDiff.removedCount} · Truncated: ${String(lineDiff.truncated)} · Visual diff only (INS-009)`}
              </p>
            </div>
          </PanelHeader>
          <PanelBody>
            <pre className="overflow-x-auto rounded border border-[var(--border)] bg-[var(--canvas)] p-3 font-mono text-xs">
              {lineDiff.lines.map((l, idx) => {
                const prefix = l.kind === 'insert' ? '+ ' : l.kind === 'delete' ? '- ' : '  ';
                return (
                  <div
                    key={`${idx}-${l.text}`}
                    className={
                      l.kind === 'insert'
                        ? 'text-[var(--success)]'
                        : l.kind === 'delete'
                          ? 'text-[var(--danger)]'
                          : 'text-[var(--foreground-muted)]'
                    }
                  >
                    {prefix}
                    {l.text}
                  </div>
                );
              })}
            </pre>
          </PanelBody>
        </ContentPanel>

        <ContentPanel>
          <PanelHeader>
            <div>
              <h2 className="text-sm font-medium text-[var(--foreground)]">
                Dependency Impact (Accessible Table — INS-029)
              </h2>
              <p className="text-xs text-[var(--foreground-muted)]">
                Distinguishes observed direct edges from inferred transitive blocks.
              </p>
            </div>
          </PanelHeader>
          <PanelBody>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Operation</TableHead>
                  <TableHead>Impact</TableHead>
                  <TableHead>Relation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {depImpact.map((d) => (
                  <TableRow key={d.operationId}>
                    <TableCell className="font-mono text-xs">{d.operationId}</TableCell>
                    <TableCell>
                      <Badge
                        tone={
                          d.impact === 'blocked'
                            ? 'danger'
                            : d.impact === 'requires-manual-review'
                              ? 'warning'
                              : 'success'
                        }
                      >
                        {d.impact}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">{d.relation}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </PanelBody>
        </ContentPanel>
      </div>

      <ContentPanel>
        <PanelHeader>
          <div>
            <h2 className="text-sm font-medium text-[var(--foreground)]">
              Bulk Resolution Planner (per-conflict atomic)
            </h2>
            <p className="text-xs text-[var(--foreground-muted)]">
              {`Eligible: ${bulkPlan.eligibleCount} · Blocked: ${bulkPlan.blockedCount} · Manual review: ${bulkPlan.manualReviewCount}`}
            </p>
          </div>
        </PanelHeader>
        <PanelBody>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Conflict</TableHead>
                <TableHead>Record</TableHead>
                <TableHead>Plan</TableHead>
                <TableHead>Reason</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bulkPlan.items.map((item) => (
                <TableRow key={item.conflictId}>
                  <TableCell className="font-mono text-xs">{item.conflictId}</TableCell>
                  <TableCell className="font-mono text-xs">{item.recordId}</TableCell>
                  <TableCell>
                    <Badge
                      tone={
                        item.status === 'eligible'
                          ? 'success'
                          : item.status === 'blocked'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {item.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">{item.reason}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </PanelBody>
      </ContentPanel>
    </div>
  );
}
