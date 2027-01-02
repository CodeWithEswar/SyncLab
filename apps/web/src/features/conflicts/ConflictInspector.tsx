import { useEffect, useMemo, useState } from 'react';
import {
  Accordion,
  Alert,
  Badge,
  Button,
  CodeBlock,
  FieldLabel,
  FormField,
  Select,
  Tabs,
  TabsContent,
  TabsTrigger,
  Timestamp,
  cn,
} from '@synclab/ui';
import {
  InspectorContent,
  InspectorFooter,
  InspectorHeader,
  InspectorIdRow,
  InspectorMetadata,
  InspectorMetadataRow,
  InspectorNavigation,
  InspectorSection,
  ResponsiveInspector,
} from '../../components/inspection';
import {
  computeConflictFieldDiffs,
  conflictStatusTone,
  formatConflictStatusLabel,
  formatConflictTypeLabel,
  formatFieldValue,
  truncateConflictId,
  type ProjectConflictDto,
  type ProjectResolutionStrategy,
} from './conflicts-api';

type FieldChoice = 'base' | 'local' | 'remote';

export interface ConflictInspectorProps {
  readonly conflict: ProjectConflictDto | null;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly resolving: boolean;
  readonly resolveError: string | null;
  readonly onResolve: (input: {
    readonly conflict: ProjectConflictDto;
    readonly status: 'resolved' | 'dismissed';
    readonly strategy: ProjectResolutionStrategy;
    readonly resolvedPayload?: Record<string, unknown>;
  }) => Promise<void>;
}

const STRATEGY_OPTIONS: readonly { value: ProjectResolutionStrategy; label: string }[] = [
  { value: 'manual', label: 'Manual field merge' },
  { value: 'server_wins', label: 'Keep remote (server wins)' },
  { value: 'last_write_wins', label: 'Last write wins' },
  { value: 'reject', label: 'Reject / dismiss change' },
];

/**
 * Adaptive three-way conflict inspection & resolution sheet.
 * - Mobile (`<640px`): full-screen overlay with stacked field comparison cards.
 * - Tablet/Desktop: right-side Sheet with 3-column comparison grid and expand toggle.
 * - Previewing choices never mutates authoritative records until explicitly applied.
 */
export function ConflictInspector({
  conflict,
  open,
  onOpenChange,
  resolving,
  resolveError,
  onResolve,
}: ConflictInspectorProps) {
  const [expanded, setExpanded] = useState(false);
  const [tab, setTab] = useState('compare');
  const [strategy, setStrategy] = useState<ProjectResolutionStrategy>('manual');
  const [choices, setChoices] = useState<Record<string, FieldChoice>>({});
  const [lastConflict, setLastConflict] = useState<ProjectConflictDto | null>(conflict);

  if (conflict && conflict !== lastConflict) {
    setLastConflict(conflict);
  }
  const active = conflict ?? lastConflict;

  const diffs = useMemo(() => (active ? computeConflictFieldDiffs(active) : []), [active]);
  const changedFields = useMemo(() => diffs.filter((d) => d.changed), [diffs]);
  const unchangedFields = useMemo(() => diffs.filter((d) => !d.changed), [diffs]);

  useEffect(() => {
    if (!conflict) return;
    setTab('compare');
    setStrategy('manual');
    const defaults: Record<string, FieldChoice> = {};
    for (const row of computeConflictFieldDiffs(conflict)) {
      defaults[row.field] = row.overlapping ? 'local' : row.remoteValue !== undefined ? 'remote' : 'local';
    }
    setChoices(defaults);
  }, [conflict]);

  const proposedPayload = useMemo(() => {
    if (!active) return {};
    if (strategy === 'server_wins') {
      return { ...(active.remotePayload ?? {}) };
    }
    const out: Record<string, unknown> = {};
    for (const row of diffs) {
      const pick = choices[row.field] ?? 'remote';
      const val =
        pick === 'base'
          ? row.baseValue
          : pick === 'local'
            ? row.localValue
            : row.remoteValue;
      if (val !== undefined) out[row.field] = val;
    }
    return out;
  }, [active, choices, diffs, strategy]);

  const isOpenConflict = active?.status === 'open';

  return (
    <ResponsiveInspector open={open} onOpenChange={onOpenChange} expanded={expanded}>
      {active ? (
        <Tabs
          value={tab}
          onValueChange={setTab}
          className="flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden"
        >
          <InspectorHeader
            title={formatConflictTypeLabel(active.conflictType)}
            badge={
              <Badge tone={conflictStatusTone(active.status)} size="compact">
                {formatConflictStatusLabel(active.status)}
              </Badge>
            }
            expanded={expanded}
            onToggleExpand={() => setExpanded((prev) => !prev)}
            closeLabel="Close conflict inspector"
          />

          <InspectorIdRow
            label="Conflict ID"
            value={active.id}
            displayValue={truncateConflictId(active.id)}
            copyLabel="Copy conflict ID"
            trailing={
              <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
                Rev {active.serverRevision}
              </span>
            }
          />

          <InspectorNavigation aria-label="Conflict inspector sections">
            <TabsTrigger value="compare">Compare</TabsTrigger>
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="technical">Technical</TabsTrigger>
          </InspectorNavigation>

          <InspectorContent className="space-y-5">
            {resolveError ? (
              <Alert tone="danger" title="Unable to apply resolution" description={resolveError} />
            ) : null}

            <TabsContent value="compare" className="mt-0 space-y-4">
              {!active.basePayload ? (
                <Alert
                  tone="info"
                  title="Common base snapshot unavailable"
                  description="Showing local vs remote versions directly. Base revision is never fabricated."
                />
              ) : null}

              {isOpenConflict ? (
                <FormField>
                  <FieldLabel htmlFor="conflict-strategy">Resolution policy</FieldLabel>
                  <Select
                    id="conflict-strategy"
                    aria-label="Resolution policy"
                    value={strategy}
                    onValueChange={(v) => setStrategy(v as ProjectResolutionStrategy)}
                    options={STRATEGY_OPTIONS}
                  />
                </FormField>
              ) : null}

              {changedFields.length === 0 ? (
                <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                  Local and remote payloads match identically. This conflict was raised by a stale
                  base revision or duplicate create on the same record ID.
                </p>
              ) : (
                <div className="space-y-3">
                  {changedFields.map((row) => {
                    const currentChoice = choices[row.field] ?? 'remote';
                    return (
                      <div
                        key={row.field}
                        className={cn(
                          'rounded-[var(--radius-panel)] border p-3 text-xs',
                          row.overlapping
                            ? 'border-[var(--danger-border)] bg-[var(--danger-bg)]/20'
                            : 'border-[var(--border)] bg-[var(--surface)]',
                        )}
                      >
                        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-semibold text-[var(--foreground)]">
                            {row.field}
                          </span>
                          <Badge
                            tone={row.overlapping ? 'danger' : 'info'}
                            size="compact"
                          >
                            {row.overlapping ? 'Overlapping change' : 'Single-side change'}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <button
                            type="button"
                            disabled={!isOpenConflict || strategy !== 'manual' || !row.hasBase}
                            onClick={() =>
                              setChoices((prev) => ({ ...prev, [row.field]: 'base' }))
                            }
                            className={cn(
                              'rounded-[var(--radius-navigation)] border p-2 text-left transition-colors disabled:cursor-default disabled:opacity-75',
                              currentChoice === 'base' && strategy === 'manual' && isOpenConflict
                                ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)]/35'
                                : 'border-[var(--border)] bg-[var(--background)]/40',
                            )}
                          >
                            <span className="block text-[0.6875rem] text-[var(--foreground-muted)]">
                              Base{active.baseRevision !== null ? ` (v${active.baseRevision})` : ''}
                            </span>
                            <span className="mt-0.5 block break-words font-mono text-[var(--foreground)]">
                              {row.hasBase ? formatFieldValue(row.baseValue) : 'Unavailable'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={!isOpenConflict || strategy !== 'manual'}
                            onClick={() =>
                              setChoices((prev) => ({ ...prev, [row.field]: 'local' }))
                            }
                            className={cn(
                              'rounded-[var(--radius-navigation)] border p-2 text-left transition-colors disabled:cursor-default disabled:opacity-75',
                              currentChoice === 'local' && strategy === 'manual' && isOpenConflict
                                ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)]/35'
                                : 'border-[var(--border)] bg-[var(--background)]/40',
                            )}
                          >
                            <span className="block text-[0.6875rem] text-[var(--foreground-muted)]">
                              Local{active.deviceName ? ` · ${active.deviceName}` : ''}
                            </span>
                            <span className="mt-0.5 block break-words font-mono text-[var(--foreground)]">
                              {formatFieldValue(row.localValue)}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={!isOpenConflict || strategy !== 'manual'}
                            onClick={() =>
                              setChoices((prev) => ({ ...prev, [row.field]: 'remote' }))
                            }
                            className={cn(
                              'rounded-[var(--radius-navigation)] border p-2 text-left transition-colors disabled:cursor-default disabled:opacity-75',
                              (currentChoice === 'remote' && strategy === 'manual' && isOpenConflict) ||
                                (strategy === 'server_wins' && isOpenConflict)
                                ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)]/35'
                                : 'border-[var(--border)] bg-[var(--background)]/40',
                            )}
                          >
                            <span className="block text-[0.6875rem] text-[var(--foreground-muted)]">
                              Remote (v{active.serverRevision})
                            </span>
                            <span className="mt-0.5 block break-words font-mono text-[var(--foreground)]">
                              {formatFieldValue(row.remoteValue)}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {unchangedFields.length > 0 ? (
                <Accordion
                  key={`${active.id}-${changedFields.length === 0 ? 'open' : 'closed'}`}
                  title={`Unchanged fields (${unchangedFields.length})`}
                  defaultOpen={changedFields.length === 0}
                >
                  <InspectorMetadata>
                    {unchangedFields.map((row) => (
                      <InspectorMetadataRow
                        key={row.field}
                        label={row.field}
                        value={formatFieldValue(row.remoteValue ?? row.baseValue)}
                        mono
                      />
                    ))}
                  </InspectorMetadata>
                </Accordion>
              ) : null}

              {isOpenConflict && strategy !== 'reject' ? (
                <InspectorSection
                  title="Proposed merged preview"
                  description="Preview is non-mutating until you click Apply resolution."
                >
                  <CodeBlock language="json" code={JSON.stringify(proposedPayload, null, 2)} />
                </InspectorSection>
              ) : null}
            </TabsContent>

            <TabsContent value="overview" className="mt-0 space-y-4">
              <InspectorSection title="Conflict details">
                <InspectorMetadata>
                  <InspectorMetadataRow
                    label="Collection"
                    value={active.collectionName ?? active.collectionSlug ?? active.collectionId}
                  />
                  <InspectorMetadataRow
                    label="Classification"
                    value={formatConflictTypeLabel(active.conflictType)}
                  />
                  <InspectorMetadataRow
                    label="Device"
                    value={active.deviceName ?? (active.deviceId ? truncateConflictId(active.deviceId) : 'Unknown')}
                  />
                  <InspectorMetadataRow
                    label="Detected"
                    value={<Timestamp value={active.createdAt} mode="local" />}
                  />
                  {active.resolvedAt ? (
                    <InspectorMetadataRow
                      label="Resolved"
                      value={<Timestamp value={active.resolvedAt} mode="local" />}
                    />
                  ) : null}
                  {active.resolutionStrategy ? (
                    <InspectorMetadataRow
                      label="Strategy used"
                      value={active.resolutionStrategy}
                      mono
                    />
                  ) : null}
                </InspectorMetadata>
              </InspectorSection>
            </TabsContent>

            <TabsContent value="technical" className="mt-0 space-y-4">
              <InspectorMetadata>
                <InspectorMetadataRow label="Conflict ID" value={active.id} mono />
                <InspectorMetadataRow label="Record ID" value={active.recordId} mono />
                <InspectorMetadataRow label="Collection ID" value={active.collectionId} mono />
                <InspectorMetadataRow
                  label="Operation ID"
                  value={active.operationId ?? '—'}
                  mono
                />
                <InspectorMetadataRow
                  label="Raw type"
                  value={active.conflictType}
                  mono
                />
                <InspectorMetadataRow
                  label="Base / Server rev"
                  value={`${active.baseRevision ?? '—'} / ${active.serverRevision}`}
                  mono
                />
              </InspectorMetadata>

              <InspectorSection title="Snapshots (read-only)">
                <CodeBlock
                  language="json"
                  code={JSON.stringify(
                    {
                      base: active.basePayload,
                      local: active.localPayload,
                      remote: active.remotePayload,
                    },
                    null,
                    2,
                  )}
                />
              </InspectorSection>
            </TabsContent>
          </InspectorContent>

          <InspectorFooter className="justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={resolving}
              onClick={() => onOpenChange(false)}
            >
              Close
            </Button>
            {isOpenConflict ? (
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={resolving}
                loadingText="Applying…"
                onClick={() =>
                  void onResolve({
                    conflict: active,
                    status: strategy === 'reject' ? 'dismissed' : 'resolved',
                    strategy,
                    ...(strategy !== 'reject' ? { resolvedPayload: proposedPayload } : {}),
                  })
                }
              >
                {strategy === 'reject' ? 'Dismiss conflict' : 'Apply resolution'}
              </Button>
            ) : null}
          </InspectorFooter>
        </Tabs>
      ) : null}
    </ResponsiveInspector>
  );
}
