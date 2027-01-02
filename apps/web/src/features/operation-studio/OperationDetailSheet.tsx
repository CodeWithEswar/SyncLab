import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  evaluateOperationRecoveryEligibility,
  formatOperationDimensionLabel,
  formatRecoveryActionLabel,
  projectOperationTrace,
  redactDiagnosticHeaders,
  redactDiagnosticPayload,
} from '@synclab/core';
import {
  Accordion,
  Badge,
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  CopyableValue,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  JsonViewer,
  Tabs,
  TabsContent,
  TabsTrigger,
  Timestamp,
  Tooltip,
  cn,
  safeJsonStringify,
  useCopyToClipboard,
  useToast,
  type SemanticTone,
  type SyncLabIconName,
} from '@synclab/ui';
import {
  InspectorContent,
  InspectorEmptyState,
  InspectorErrorState,
  InspectorFooter,
  InspectorHeader,
  InspectorIdRow,
  InspectorLoading,
  InspectorMetadata,
  InspectorMetadataRow,
  InspectorNavigation,
  InspectorSection,
  ResponsiveInspector,
} from '../../components/inspection';
import {
  buildDimensionsFromServerOp,
  deriveServerOpStatus,
  formatOperationStatusLabel,
  formatOperationTypeLabel,
  formatRelativeTime,
  formatShortId,
  normalizeOperationTab,
  operationStatusTone,
  type OperationInspectorTab,
  type ProjectOperationDetailResponse,
  type ProjectOperationSummary,
} from './operations-api';

export interface OperationDetailSheetProps {
  readonly operation: ProjectOperationSummary | null;
  readonly detail: ProjectOperationDetailResponse | null;
  readonly projectName?: string | null;
  readonly projectActive?: boolean;
  readonly deviceName?: string | null;
  readonly workspaceSlug?: string | undefined;
  readonly projectSlug?: string | undefined;
  readonly loading: boolean;
  readonly error: string | null;
  readonly initialTab?: string;
  readonly activeTabOverride?: OperationInspectorTab;
  readonly onTabChange?: (tab: OperationInspectorTab) => void;
  readonly expanded?: boolean;
  readonly onExpandedChange?: (expanded: boolean) => void;
  readonly canPlanRecovery: boolean;
  readonly storageAvailable?: boolean;
  readonly onRefresh?: () => void;
  readonly onOpenChange: (open: boolean) => void;
}

interface TimelineStage {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly status: 'completed' | 'pending' | 'failed' | 'unobserved';
  readonly timestamp: string | null;
}

function formatTraceTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatTraceSourceLabel(source: 'device' | 'transport' | 'server' | 'database'): string {
  if (source === 'device') return 'Device';
  if (source === 'transport') return 'Network';
  if (source === 'server') return 'Server';
  return 'Database';
}

function traceSourceIcon(source: 'device' | 'transport' | 'server' | 'database'): SyncLabIconName {
  if (source === 'device') return 'device';
  if (source === 'transport') return 'network';
  if (source === 'database') return 'database';
  return 'layers';
}

function traceCategoryLabel(category: string): string {
  switch (category) {
    case 'mutation':
      return 'Local mutation';
    case 'outbox':
      return 'Outbox queue';
    case 'lease':
      return 'Queue lease';
    case 'transport':
      return 'Request received';
    case 'receipt':
      return 'Idempotency receipt';
    case 'reconciliation':
      return 'Finalization';
    case 'checkpoint':
      return 'Checkpoint';
    case 'conflict':
      return 'Conflict';
    default:
      return category;
  }
}

function traceStepTitle(ev: { readonly message: string; readonly category: string }): string {
  if (ev.category === 'transport' && ev.message.startsWith('Operation received (')) {
    const typeMatch = /\((create|update|delete)\)/.exec(ev.message);
    if (typeMatch) {
      return `Received ${formatOperationTypeLabel(typeMatch[1] as 'create' | 'update' | 'delete').toLowerCase()}`;
    }
  }
  if (ev.category === 'receipt' && ev.message.includes('(applied)')) {
    return 'Idempotency receipt saved';
  }
  if (ev.category === 'receipt' && ev.message.includes('(duplicate)')) {
    return 'Duplicate delivery matched existing receipt';
  }
  if (ev.message === 'Server status finalized as applied') {
    return 'Operation marked acknowledged';
  }
  if (ev.message === 'Server status finalized as conflicted') {
    return 'Conflict recorded on server';
  }
  if (ev.message === 'Server status finalized as rejected') {
    return 'Operation rejected on server';
  }
  return ev.message;
}

function recoveryStateVisuals(state: string): { icon: SyncLabIconName; tone: SemanticTone } {
  switch (state) {
    case 'not_required':
      return { icon: 'success', tone: 'success' };
    case 'pending_delivery':
      return { icon: 'clock', tone: 'info' };
    case 'reconciliation_required':
    case 'retry_eligible':
    case 'conflict_resolution':
      return { icon: 'warning', tone: 'warning' };
    case 'correction_required':
    case 'dead_letter':
      return { icon: 'error', tone: 'danger' };
    default:
      return { icon: 'info', tone: 'neutral' };
  }
}

function stageIndicatorClass(status: TimelineStage['status']): string {
  switch (status) {
    case 'completed':
      return 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]';
    case 'failed':
      return 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]';
    case 'pending':
      return 'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]';
    case 'unobserved':
      return 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground-muted)]';
  }
}

/**
 * Adaptive, read-only Operation Details Inspector (`OPS-001`–`029`).
 * Desktop: right-side Sheet with optional expanded width.
 * Mobile: edge-to-edge full-screen Sheet with safe-area padding.
 * Consumes `evaluateOperationRecoveryEligibility` from `@synclab/core` so
 * acknowledged or normal pending operations never display dead-letter recovery actions.
 */
export function OperationDetailSheet({
  operation,
  detail,
  projectName = null,
  projectActive = true,
  deviceName = null,
  workspaceSlug,
  projectSlug,
  loading,
  error,
  initialTab = 'overview',
  activeTabOverride,
  onTabChange,
  expanded: expandedProp,
  onExpandedChange,
  canPlanRecovery,
  storageAvailable = true,
  onRefresh,
  onOpenChange,
}: OperationDetailSheetProps) {
  const navigate = useNavigate();
  const { copy } = useCopyToClipboard();
  const { notify } = useToast();

  const projectBase =
    workspaceSlug && projectSlug
      ? `/w/${encodeURIComponent(workspaceSlug)}/p/${encodeURIComponent(projectSlug)}`
      : null;

  const [internalTab, setInternalTab] = useState<OperationInspectorTab>(() =>
    normalizeOperationTab(initialTab),
  );
  const [internalExpanded, setInternalExpanded] = useState(false);

  const activeTab = activeTabOverride ?? internalTab;
  const isExpanded = expandedProp ?? internalExpanded;

  useEffect(() => {
    if (!activeTabOverride) {
      setInternalTab(normalizeOperationTab(initialTab));
    }
  }, [activeTabOverride, initialTab, operation?.operationId]);

  const handleTabChange = (next: string) => {
    const normalized = normalizeOperationTab(next);
    if (onTabChange) onTabChange(normalized);
    else setInternalTab(normalized);
  };

  const toggleExpanded = () => {
    const next = !isExpanded;
    if (onExpandedChange) onExpandedChange(next);
    else setInternalExpanded(next);
  };

  // Preserve the last opened operation & matching detail during Radix's exit slide-out
  // animation so closing never flashes an empty panel.
  const [renderedOp, setRenderedOp] = useState<ProjectOperationSummary | null>(operation);
  const [renderedDetail, setRenderedDetail] = useState<ProjectOperationDetailResponse | null>(
    detail,
  );
  if (operation && operation !== renderedOp) {
    setRenderedOp(operation);
    if (detail && detail.operation.operationId === operation.operationId) {
      setRenderedDetail(detail);
    } else if (renderedDetail?.operation.operationId !== operation.operationId) {
      setRenderedDetail(null);
    }
  } else if (
    operation &&
    detail &&
    detail !== renderedDetail &&
    detail.operation.operationId === operation.operationId
  ) {
    setRenderedDetail(detail);
  }

  const displayOp = operation ?? renderedOp;
  const displayDetail =
    displayOp && renderedDetail?.operation.operationId === displayOp.operationId
      ? renderedDetail
      : null;

  const effectiveOp = displayDetail?.operation ?? displayOp;
  const receipt = displayDetail?.receipt ?? null;
  const derivedStatus = effectiveOp ? deriveServerOpStatus(effectiveOp) : 'pending';
  const dimensions = useMemo(
    () => (effectiveOp ? buildDimensionsFromServerOp(effectiveOp, receipt) : null),
    [effectiveOp, receipt],
  );

  const trace = useMemo(() => {
    if (!effectiveOp) return null;
    return projectOperationTrace(effectiveOp.operationId, displayDetail?.traceEvents ?? []);
  }, [displayDetail?.traceEvents, effectiveOp]);

  const recovery = useMemo(() => {
    if (!effectiveOp || !dimensions) return null;
    return evaluateOperationRecoveryEligibility({
      operationId: effectiveOp.operationId,
      dimensions,
      authorized: canPlanRecovery,
      hasReceiptLookup: receipt !== null,
      projectActive,
      storageAvailable,
      errorCode: effectiveOp.errorCode,
      ...(effectiveOp.status === 'conflicted'
        ? { failureKind: 'conflict' as const }
        : effectiveOp.status === 'rejected'
          ? { failureKind: 'invalid_payload' as const }
          : {}),
    });
  }, [canPlanRecovery, dimensions, effectiveOp, projectActive, receipt, storageAvailable]);

  const safeHeaders = useMemo(
    () =>
      displayDetail?.sanitizedHeaders ??
      redactDiagnosticHeaders({
        'content-type': 'application/json',
        'x-sync-protocol': `sync/v${effectiveOp?.protocolVersion ?? 1}`,
      }),
    [displayDetail?.sanitizedHeaders, effectiveOp?.protocolVersion],
  );

  const safePayload = useMemo(
    () =>
      displayDetail?.sanitizedPayload !== undefined
        ? redactDiagnosticPayload(displayDetail.sanitizedPayload)
        : null,
    [displayDetail?.sanitizedPayload],
  );

  const lifecycleStages = useMemo<readonly TimelineStage[]>(() => {
    if (!effectiveOp) return [];
    const stages: TimelineStage[] = [
      {
        id: 'received',
        label: 'Operation received by server',
        detail: `${formatOperationTypeLabel(effectiveOp.operationType)} persisted in PostgreSQL`,
        status: 'completed',
        timestamp: effectiveOp.receivedAt,
      },
    ];
    if (receipt?.committedAt) {
      stages.push({
        id: 'receipt',
        label: 'Idempotency receipt committed',
        detail: `Outcome: ${receipt.outcome}${receipt.changeLogSequence !== null ? ` · Seq #${receipt.changeLogSequence}` : ''}`,
        status: receipt.outcome === 'applied' || receipt.outcome === 'duplicate' ? 'completed' : 'failed',
        timestamp: receipt.committedAt,
      });
    } else if (effectiveOp.status === 'pending') {
      stages.push({
        id: 'receipt',
        label: 'Authoritative receipt',
        detail: 'Not recorded yet',
        status: 'pending',
        timestamp: null,
      });
    } else if (!loading) {
      stages.push({
        id: 'receipt',
        label: 'Authoritative receipt',
        detail: error
          ? 'Receipt lookup failed'
          : 'No receipt row returned for this operation',
        status: 'unobserved',
        timestamp: null,
      });
    }

    if (effectiveOp.processedAt) {
      stages.push({
        id: 'finalized',
        label:
          effectiveOp.status === 'applied'
            ? 'Authoritative mutation finalized'
            : effectiveOp.status === 'conflicted'
              ? 'Conflict recorded for resolution'
              : 'Operation rejected by server',
        detail:
          effectiveOp.status === 'applied'
            ? `Committed at revision ${effectiveOp.resultRevision ?? '—'}`
            : effectiveOp.errorCode
              ? `Error code: ${effectiveOp.errorCode}`
              : formatOperationStatusLabel(derivedStatus),
        status: effectiveOp.status === 'applied' ? 'completed' : 'failed',
        timestamp: effectiveOp.processedAt,
      });
    } else if (effectiveOp.status === 'pending') {
      stages.push({
        id: 'finalized',
        label: 'Server finalization',
        detail: 'Awaiting authoritative processing',
        status: 'pending',
        timestamp: null,
      });
    }
    return stages;
  }, [derivedStatus, effectiveOp, error, loading, receipt]);

  const handleCopyText = async (value: string, label: string) => {
    const ok = await copy(value);
    notify({
      title: ok ? `${label} copied` : `Unable to copy ${label.toLowerCase()}`,
      variant: ok ? 'success' : 'error',
    });
  };

  const navigateAndClose = (path: string) => {
    onOpenChange(false);
    void navigate(path);
  };

  const showFooter =
    effectiveOp !== null &&
    recovery !== null &&
    (recovery.state === 'conflict_resolution' ||
      recovery.state === 'pending_delivery' ||
      recovery.state === 'reconciliation_required' ||
      recovery.state === 'dead_letter' ||
      recovery.state === 'correction_required');

  const recoveryVisuals = recovery ? recoveryStateVisuals(recovery.state) : null;

  return (
    <ResponsiveInspector
      open={operation !== null}
      onOpenChange={onOpenChange}
      expanded={isExpanded}
    >
      {effectiveOp ? (
        <Tabs
          value={activeTab}
          onValueChange={handleTabChange}
          className="flex min-h-0 min-w-0 flex-1 flex-col"
        >
          <InspectorHeader
            title="Operation details"
            badge={
              <Badge size="compact" tone={operationStatusTone(derivedStatus)}>
                {formatOperationStatusLabel(derivedStatus)}
              </Badge>
            }
            expanded={isExpanded}
            onToggleExpand={toggleExpanded}
            closeLabel="Close operation details"
            actions={
              <DropdownMenu modal={false}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="More operation actions"
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-navigation)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <Icon name="more" size={16} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[13rem]">
                  <DropdownMenuItem
                    onSelect={() => void handleCopyText(effectiveOp.operationId, 'Operation ID')}
                  >
                    <Icon name="copy" size={14} />
                    Copy operation ID
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => void handleCopyText(effectiveOp.payloadHash, 'Payload hash')}
                  >
                    <Icon name="copy" size={14} />
                    Copy payload hash
                  </DropdownMenuItem>
                  {safePayload !== null ? (
                    <DropdownMenuItem
                      onSelect={() =>
                        void handleCopyText(safeJsonStringify(safePayload, 2), 'Sanitized request')
                      }
                    >
                      <Icon name="code" size={14} />
                      Copy sanitized request
                    </DropdownMenuItem>
                  ) : null}
                  {onRefresh ? (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onSelect={onRefresh}>
                        <Icon name="refresh" size={14} />
                        Refresh details
                      </DropdownMenuItem>
                    </>
                  ) : null}
                  <DropdownMenuSeparator />
                  {projectBase ? (
                    <>
                      <DropdownMenuItem onSelect={() => navigateAndClose(`${projectBase}/data`)}>
                        <Icon name="database" size={14} />
                        Open Data Foundation
                      </DropdownMenuItem>
                      {effectiveOp.deviceId ? (
                        <DropdownMenuItem
                          onSelect={() => navigateAndClose(`${projectBase}/devices`)}
                        >
                          <Icon name="device" size={14} />
                          Open Devices
                        </DropdownMenuItem>
                      ) : null}
                    </>
                  ) : null}
                  {effectiveOp.status === 'conflicted' ? (
                    <DropdownMenuItem
                      onSelect={() =>
                        navigateAndClose(projectBase ? `${projectBase}/conflicts` : '/conflicts')
                      }
                    >
                      <Icon name="conflict" size={14} />
                      Open Conflict Studio
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem
                    onSelect={() =>
                      navigateAndClose(projectBase ? `${projectBase}/sync` : '/sync')
                    }
                  >
                    <Icon name="syncArrows" size={14} />
                    Open Push Sync
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={toggleExpanded} className="hidden sm:flex">
                    <Icon name={isExpanded ? 'sidebarClose' : 'expand'} size={14} />
                    {isExpanded ? 'Restore width' : 'Expand panel'}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            }
          />

          <InspectorIdRow
            label="Operation ID"
            value={effectiveOp.operationId}
            displayValue={formatShortId(effectiveOp.operationId)}
            copyLabel="Copy full operation ID"
            trailing={
              <span className="text-xs text-[var(--foreground-muted)]">
                {formatOperationTypeLabel(effectiveOp.operationType)}
              </span>
            }
          />

          <InspectorNavigation aria-label="Operation detail sections">
            <TabsTrigger value="overview" className="text-xs sm:text-[0.8125rem]">
              Overview
            </TabsTrigger>
            <TabsTrigger value="request" className="text-xs sm:text-[0.8125rem]">
              Request
            </TabsTrigger>
            <TabsTrigger value="receipt" className="text-xs sm:text-[0.8125rem]">
              Receipt
            </TabsTrigger>
            <TabsTrigger value="recovery" className="text-xs sm:text-[0.8125rem]">
              Recovery
            </TabsTrigger>
            <TabsTrigger value="traces" className="text-xs sm:text-[0.8125rem]">
              Traces
            </TabsTrigger>
          </InspectorNavigation>

          <InspectorContent>
            {error ? (
              <div className="mb-4">
                <InspectorErrorState
                  description={error}
                  {...(onRefresh
                    ? {
                        action: (
                          <Button size="compact" variant="outline" onClick={onRefresh}>
                            Retry
                          </Button>
                        ),
                      }
                    : {})}
                />
              </div>
            ) : null}

            {/* OVERVIEW */}
            <TabsContent value="overview" className="mt-0 space-y-5">
              <InspectorSection title="Summary">
                <InspectorMetadata>
                  <InspectorMetadataRow
                    label="Operation type"
                    value={formatOperationTypeLabel(effectiveOp.operationType)}
                  />
                  {projectName ? (
                    <InspectorMetadataRow
                      label="Project"
                      value={
                        projectBase ? (
                          <Link
                            to={projectBase}
                            onClick={() => onOpenChange(false)}
                            className="underline-offset-4 hover:underline"
                          >
                            {projectName}
                          </Link>
                        ) : (
                          projectName
                        )
                      }
                    />
                  ) : null}
                  <InspectorMetadataRow
                    label="Collection"
                    value={
                      projectBase && (effectiveOp.collectionName || effectiveOp.collectionSlug) ? (
                        <Link
                          to={`${projectBase}/data`}
                          onClick={() => onOpenChange(false)}
                          className="underline-offset-4 hover:underline"
                        >
                          {effectiveOp.collectionName ?? effectiveOp.collectionSlug}
                        </Link>
                      ) : (
                        effectiveOp.collectionName ?? effectiveOp.collectionSlug ?? 'Unknown'
                      )
                    }
                  />
                  <InspectorMetadataRow
                    label="Record"
                    mono
                    value={
                      <Tooltip content={effectiveOp.recordId}>
                        <span>{formatShortId(effectiveOp.recordId)}</span>
                      </Tooltip>
                    }
                  />
                  <InspectorMetadataRow
                    label="Source device"
                    value={
                      effectiveOp.deviceId ? (
                        projectBase ? (
                          <Link
                            to={`${projectBase}/devices`}
                            onClick={() => onOpenChange(false)}
                            className="underline-offset-4 hover:underline"
                          >
                            {deviceName ?? formatShortId(effectiveOp.deviceId)}
                          </Link>
                        ) : (
                          deviceName ?? formatShortId(effectiveOp.deviceId)
                        )
                      ) : (
                        '—'
                      )
                    }
                  />
                  <InspectorMetadataRow
                    label="Revision"
                    mono
                    value={`${effectiveOp.baseRevision ?? '—'} → ${effectiveOp.resultRevision ?? '—'}`}
                  />
                  <InspectorMetadataRow
                    label="Received"
                    value={<Timestamp value={effectiveOp.receivedAt} mode="local" />}
                  />
                  <InspectorMetadataRow
                    label="Processed"
                    value={
                      effectiveOp.processedAt ? (
                        <Timestamp value={effectiveOp.processedAt} mode="local" />
                      ) : (
                        '—'
                      )
                    }
                  />
                  <InspectorMetadataRow
                    label="Sync status"
                    value={formatOperationStatusLabel(derivedStatus)}
                  />
                </InspectorMetadata>
              </InspectorSection>

              <InspectorSection
                title="Observed lifecycle"
                description="Derived strictly from persisted server observations."
              >
                <ol className="space-y-3" aria-label="Observed operation lifecycle">
                  {lifecycleStages.map((stage, idx) => {
                    const isLast = idx === lifecycleStages.length - 1;
                    return (
                      <li key={stage.id} className="relative flex items-start gap-3">
                        {!isLast ? (
                          <span
                            aria-hidden="true"
                            className="absolute top-6 bottom-[-0.75rem] left-[0.6875rem] w-px bg-[var(--border)]"
                          />
                        ) : null}
                        <span
                          aria-hidden="true"
                          className={cn(
                            'mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border',
                            stageIndicatorClass(stage.status),
                          )}
                        >
                          <Icon
                            name={
                              stage.status === 'completed'
                                ? 'check'
                                : stage.status === 'failed'
                                  ? 'error'
                                  : stage.status === 'pending'
                                    ? 'clock'
                                    : 'minus'
                            }
                            size={12}
                          />
                        </span>
                        <div className="min-w-0 flex-1 space-y-0.5 pb-0.5">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <p className="text-xs font-medium text-[var(--foreground)]">
                              {stage.label}
                            </p>
                            {stage.timestamp ? (
                              <span className="text-[0.6875rem] text-[var(--foreground-muted)]">
                                {formatRelativeTime(stage.timestamp)}
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                            {stage.detail}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <p className="pt-1 text-[0.6875rem] leading-relaxed text-[var(--foreground-muted)]">
                  Client-side OPFS mutation and outbox stages on remote devices are not observable
                  from authoritative server records alone.
                </p>
              </InspectorSection>

              <Accordion title="Technical metadata">
                <InspectorMetadata>
                  <InspectorMetadataRow
                    label="Full operation ID"
                    value={
                      <CopyableValue
                        value={effectiveOp.operationId}
                        displayValue={formatShortId(effectiveOp.operationId)}
                        label="Copy full operation ID"
                      />
                    }
                  />
                  <InspectorMetadataRow
                    label="Full record ID"
                    value={
                      <CopyableValue
                        value={effectiveOp.recordId}
                        displayValue={formatShortId(effectiveOp.recordId)}
                        label="Copy full record ID"
                      />
                    }
                  />
                  <InspectorMetadataRow
                    label="Payload hash"
                    value={
                      <CopyableValue
                        value={effectiveOp.payloadHash}
                        displayValue={formatShortId(effectiveOp.payloadHash)}
                        label="Copy payload hash"
                      />
                    }
                  />
                  <InspectorMetadataRow
                    label="Protocol version"
                    mono
                    value={`sync/v${effectiveOp.protocolVersion}`}
                  />
                  {effectiveOp.errorCode ? (
                    <InspectorMetadataRow
                      label="Error code"
                      mono
                      value={effectiveOp.errorCode}
                    />
                  ) : null}
                  {dimensions ? (
                    <>
                      <InspectorMetadataRow
                        label="Local mutation"
                        value={formatOperationDimensionLabel(dimensions.localMutation)}
                      />
                      <InspectorMetadataRow
                        label="Delivery state"
                        value={formatOperationDimensionLabel(dimensions.delivery)}
                      />
                      <InspectorMetadataRow
                        label="Authoritative outcome"
                        value={formatOperationDimensionLabel(dimensions.authoritativeOutcome)}
                      />
                      <InspectorMetadataRow
                        label="Receipt observation"
                        value={formatOperationDimensionLabel(dimensions.receipt)}
                      />
                    </>
                  ) : null}
                </InspectorMetadata>
              </Accordion>
            </TabsContent>

            {/* REQUEST */}
            <TabsContent value="request" className="mt-0 space-y-4">
              {loading && !displayDetail ? (
                <InspectorLoading rows={6} />
              ) : (
                <>
                  <InspectorSection
                    title="Sanitized payload"
                    description="Sensitive fields are redacted server-side before inspection. Request replay is disabled."
                  >
                    {safePayload !== null ? (
                      <JsonViewer
                        value={safePayload}
                        title={`${effectiveOp.operationType}.payload.json`}
                        redactSecrets
                        defaultExpandedDepth={2}
                        maxHeight={isExpanded ? 520 : 340}
                      />
                    ) : (
                      <InspectorEmptyState
                        icon="code"
                        title="Payload unavailable"
                        description="Authoritative payload details could not be loaded for this operation."
                      />
                    )}
                  </InspectorSection>

                  <Accordion title="Diagnostic headers & envelope metadata">
                    <div className="space-y-3">
                      <InspectorMetadata>
                        <InspectorMetadataRow
                          label="Operation type"
                          value={formatOperationTypeLabel(effectiveOp.operationType)}
                        />
                        <InspectorMetadataRow
                          label="Protocol version"
                          mono
                          value={`sync/v${effectiveOp.protocolVersion}`}
                        />
                        <InspectorMetadataRow
                          label="Base revision"
                          mono
                          value={effectiveOp.baseRevision ?? '—'}
                        />
                        <InspectorMetadataRow
                          label="Payload hash"
                          mono
                          value={formatShortId(effectiveOp.payloadHash)}
                        />
                      </InspectorMetadata>
                      <JsonViewer
                        value={safeHeaders}
                        title="sanitized-headers.json"
                        redactSecrets
                        defaultExpandedDepth={1}
                        maxHeight={220}
                      />
                    </div>
                  </Accordion>
                </>
              )}
            </TabsContent>

            {/* RECEIPT */}
            <TabsContent value="receipt" className="mt-0 space-y-4">
              {loading && !displayDetail ? (
                <InspectorLoading rows={6} />
              ) : receipt ? (
                <InspectorSection
                  title="Authoritative receipt"
                  description="Persisted idempotency receipt from PostgreSQL."
                >
                  <InspectorMetadata>
                    <InspectorMetadataRow
                      label="Receipt status"
                      value={
                        <Badge
                          size="compact"
                          tone={
                            receipt.outcome === 'applied' || receipt.outcome === 'duplicate'
                              ? 'success'
                              : 'warning'
                          }
                        >
                          {receipt.outcome}
                        </Badge>
                      }
                    />
                    <InspectorMetadataRow
                      label="Receipt ID"
                      value={
                        <CopyableValue
                          value={receipt.receiptId}
                          displayValue={formatShortId(receipt.receiptId)}
                          label="Copy receipt ID"
                        />
                      }
                    />
                    <InspectorMetadataRow
                      label="Original operation ID"
                      value={
                        <CopyableValue
                          value={effectiveOp.operationId}
                          displayValue={formatShortId(effectiveOp.operationId)}
                          label="Copy operation ID"
                        />
                      }
                    />
                    <InspectorMetadataRow
                      label="Authoritative revision"
                      mono
                      value={receipt.resultingRevision ?? '—'}
                    />
                    <InspectorMetadataRow
                      label="Change-log sequence"
                      mono
                      value={receipt.changeLogSequence ?? '—'}
                    />
                    <InspectorMetadataRow
                      label="Committed"
                      value={
                        receipt.committedAt ? (
                          <Timestamp value={receipt.committedAt} mode="local" />
                        ) : (
                          '—'
                        )
                      }
                    />
                    {receipt.conflictId ? (
                      <InspectorMetadataRow
                        label="Conflict ID"
                        mono
                        value={formatShortId(receipt.conflictId)}
                      />
                    ) : null}
                    {receipt.errorCode ? (
                      <InspectorMetadataRow label="Error code" mono value={receipt.errorCode} />
                    ) : null}
                    <InspectorMetadataRow
                      label="Fingerprint"
                      value={
                        <CopyableValue
                          value={receipt.fingerprint}
                          displayValue={formatShortId(receipt.fingerprint)}
                          label="Copy fingerprint"
                        />
                      }
                    />
                    {receipt.expiresAt ? (
                      <InspectorMetadataRow
                        label="Expires"
                        value={<Timestamp value={receipt.expiresAt} mode="local" />}
                      />
                    ) : null}
                  </InspectorMetadata>
                  <p className="pt-1 text-[0.6875rem] leading-relaxed text-[var(--foreground-muted)]">
                    Server receipt availability does not prove another browser replica has applied
                    this receipt locally in OPFS.
                  </p>
                </InspectorSection>
              ) : error ? (
                <InspectorEmptyState
                  icon="warning"
                  title="Receipt retrieval failed"
                  description="Could not query the authoritative receipt repository for this operation."
                />
              ) : (
                <InspectorEmptyState
                  icon="inbox"
                  title="No receipt recorded"
                  description="A missing receipt does not prove rollback or non-execution. Reconcile before retrying."
                />
              )}
            </TabsContent>

            {/* RECOVERY */}
            <TabsContent value="recovery" className="mt-0 space-y-5">
              {recovery && recoveryVisuals ? (
                <>
                  <div className="flex items-start gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-4">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full border',
                        recoveryVisuals.tone === 'success'
                          ? 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]'
                          : recoveryVisuals.tone === 'warning'
                            ? 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]'
                            : recoveryVisuals.tone === 'danger'
                              ? 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]'
                              : recoveryVisuals.tone === 'info'
                                ? 'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]'
                                : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground-muted)]',
                      )}
                    >
                      <Icon name={recoveryVisuals.icon} size={16} />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-sm font-semibold text-[var(--foreground)]">
                        {recovery.label}
                      </h3>
                      <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                        {recovery.summary}
                      </p>
                    </div>
                  </div>

                  <InspectorSection title="Recovery information">
                    <InspectorMetadata>
                      <InspectorMetadataRow label="Operation envelope" value="Immutable" />
                      <InspectorMetadataRow
                        label="Retry identity"
                        value={
                          recovery.generatesNewOperationId
                            ? 'New linked operation'
                            : 'Original operation ID'
                        }
                      />
                      <InspectorMetadataRow
                        label="Recovery eligibility"
                        value={
                          <Badge size="compact" tone={recoveryVisuals.tone}>
                            {recovery.eligibilityLabel}
                          </Badge>
                        }
                      />
                    </InspectorMetadata>
                  </InspectorSection>

                  {recovery.eligibleActions.length > 0 ? (
                    <InspectorSection
                      title="Available workflows"
                      description="Recovery actions execute only through authorized domain workflows."
                    >
                      <div className="flex flex-wrap gap-2">
                        {recovery.eligibleActions.map((act) => (
                          <Badge key={act} size="compact" tone="neutral">
                            {formatRecoveryActionLabel(act)}
                          </Badge>
                        ))}
                      </div>
                    </InspectorSection>
                  ) : null}

                  {recovery.blockedReasons.length > 0 ? (
                    <InspectorSection title="Notes & restrictions">
                      <ul className="space-y-1.5 text-xs text-[var(--foreground-muted)]">
                        {recovery.blockedReasons.map((reason) => (
                          <li key={reason} className="flex items-start gap-2">
                            <Icon
                              name="info"
                              size={13}
                              className="mt-0.5 shrink-0 text-[var(--foreground-subtle)]"
                            />
                            <span>{reason}</span>
                          </li>
                        ))}
                      </ul>
                    </InspectorSection>
                  ) : null}

                  <Accordion title="Technical guarantees">
                    <div className="space-y-2 text-xs leading-relaxed text-[var(--foreground-muted)]">
                      <p>{recovery.technicalNote}</p>
                      <p>
                        This inspector is read-only and never modifies immutable operation
                        envelopes, leases, checkpoints, or receipt state.
                      </p>
                    </div>
                  </Accordion>
                </>
              ) : null}
            </TabsContent>

            {/* TRACES */}
            <TabsContent value="traces" className="mt-0 space-y-4">
              {loading && !displayDetail ? (
                <InspectorLoading rows={5} />
              ) : trace && trace.eventCount > 0 ? (
                (() => {
                  const firstTs = Date.parse(trace.events[0]?.observedAt ?? '');
                  const lastTs = Date.parse(
                    trace.events[trace.events.length - 1]?.observedAt ?? '',
                  );
                  const totalSpanMs =
                    Number.isFinite(firstTs) && Number.isFinite(lastTs) && lastTs > firstTs
                      ? lastTs - firstTs
                      : null;

                  return (
                    <>
                      {/* Compact coverage summary */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5">
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge
                              size="compact"
                              tone={
                                trace.completeness === 'complete-for-recorded-boundary'
                                  ? 'success'
                                  : 'warning'
                              }
                            >
                              {trace.completeness === 'complete-for-recorded-boundary'
                                ? 'Complete trace'
                                : 'Server trace only'}
                            </Badge>
                            <span className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                              {trace.eventCount} step{trace.eventCount === 1 ? '' : 's'}
                              {totalSpanMs !== null
                                ? ` · ${totalSpanMs} ms span`
                                : trace.totalObservedDurationMs > 0
                                  ? ` · ${trace.totalObservedDurationMs} ms`
                                  : ''}
                            </span>
                          </div>
                          {trace.completeness !== 'complete-for-recorded-boundary' ? (
                            <p className="text-[0.6875rem] text-[var(--foreground-muted)]">
                              Local device outbox events are not captured on the server.
                            </p>
                          ) : null}
                        </div>
                      </div>

                      {/* Chronological connected vertical trace timeline */}
                      <ol
                        className="space-y-0"
                        aria-label="Recorded trace events"
                      >
                        {trace.events.map((ev, index) => {
                          const isLast = index === trace.events.length - 1;
                          const evTs = Date.parse(ev.observedAt);
                          const deltaMs =
                            index > 0 && Number.isFinite(firstTs) && Number.isFinite(evTs)
                              ? Math.max(0, evTs - firstTs)
                              : null;

                          return (
                            <li key={ev.eventId} className="relative flex items-start gap-3 pb-3 last:pb-0">
                              {!isLast ? (
                                <span
                                  aria-hidden="true"
                                  className="absolute top-7 bottom-0 left-[0.8125rem] w-px bg-[var(--border)]"
                                />
                              ) : null}
                              <span
                                aria-hidden="true"
                                className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[var(--foreground-secondary)]"
                              >
                                <Icon name={traceSourceIcon(ev.source)} size={13} />
                              </span>

                              <Collapsible className="min-w-0 flex-1 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] transition-colors hover:border-[var(--border-strong)]">
                                <CollapsibleTrigger className="group flex w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-panel)] px-3.5 py-2.5 text-left transition-colors hover:bg-[var(--surface-hover)]/45 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)] data-[state=open]:rounded-b-none">
                                  <div className="min-w-0 space-y-0.5">
                                    <p className="text-xs font-medium text-[var(--foreground)]">
                                      {index + 1}. {traceStepTitle(ev)}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.6875rem] text-[var(--foreground-muted)]">
                                      <span className="font-mono tabular-nums">
                                        {formatTraceTime(ev.observedAt)}
                                      </span>
                                      {ev.durationMs !== null ? (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums">
                                            {ev.durationMs} ms
                                          </span>
                                        </>
                                      ) : deltaMs !== null && deltaMs > 0 ? (
                                        <>
                                          <span aria-hidden="true">·</span>
                                          <span className="font-mono tabular-nums">
                                            +{deltaMs} ms
                                          </span>
                                        </>
                                      ) : null}
                                    </div>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-1.5">
                                    <Badge size="compact" tone="neutral">
                                      {formatTraceSourceLabel(ev.source)}
                                    </Badge>
                                    <Icon
                                      name="chevronDown"
                                      size={14}
                                      className="text-[var(--foreground-muted)] transition-transform group-data-[state=open]:rotate-180"
                                    />
                                  </div>
                                </CollapsibleTrigger>

                                <CollapsibleContent className="border-t border-[var(--border)] px-3.5 py-2.5">
                                  <InspectorMetadata>
                                    <InspectorMetadataRow
                                      label="Stage"
                                      value={traceCategoryLabel(ev.category)}
                                    />
                                    <InspectorMetadataRow
                                      label="Durability"
                                      value={
                                        ev.durability === 'durable'
                                          ? 'Durable record'
                                          : 'Transient observation'
                                      }
                                    />
                                    <InspectorMetadataRow
                                      label="Duration"
                                      mono
                                      value={
                                        ev.durationMs !== null ? `${ev.durationMs} ms` : 'Not measured'
                                      }
                                    />
                                    <InspectorMetadataRow
                                      label="Event ID"
                                      mono
                                      value={ev.eventId}
                                    />
                                    {ev.correlationId ? (
                                      <InspectorMetadataRow
                                        label="Correlation ID"
                                        mono
                                        value={ev.correlationId}
                                      />
                                    ) : null}
                                  </InspectorMetadata>
                                </CollapsibleContent>
                              </Collapsible>
                            </li>
                          );
                        })}
                      </ol>

                      {trace.missingSegments.length > 0 ? (
                        <Accordion title="Not recorded in this trace">
                          <ul className="space-y-1.5 text-xs text-[var(--foreground-muted)]">
                            {trace.missingSegments.map((seg) => (
                              <li key={seg} className="flex items-start gap-2">
                                <Icon
                                  name="info"
                                  size={13}
                                  className="mt-0.5 shrink-0 text-[var(--foreground-subtle)]"
                                />
                                <span>{seg}</span>
                              </li>
                            ))}
                          </ul>
                        </Accordion>
                      ) : null}
                    </>
                  );
                })()
              ) : (
                <InspectorEmptyState
                  icon="activity"
                  title="No trace events recorded"
                  description="No durable spans were recorded for this operation yet. Missing spans are never fabricated."
                />
              )}
            </TabsContent>
          </InspectorContent>

          {showFooter && recovery ? (
            <InspectorFooter>
              {recovery.state === 'conflict_resolution' ? (
                <Button
                  asChild
                  size="sm"
                  variant="primary"
                  trailingIcon={<Icon name="arrowRight" size={14} />}
                >
                  <Link
                    to={projectBase ? `${projectBase}/conflicts` : '/conflicts'}
                    onClick={() => onOpenChange(false)}
                  >
                    Open Conflict Studio
                  </Link>
                </Button>
              ) : (
                <Button
                  asChild
                  size="sm"
                  variant="outline"
                  trailingIcon={<Icon name="arrowRight" size={14} />}
                >
                  <Link
                    to={projectBase ? `${projectBase}/sync` : '/sync'}
                    onClick={() => onOpenChange(false)}
                  >
                    Open Push Sync
                  </Link>
                </Button>
              )}
            </InspectorFooter>
          ) : null}
        </Tabs>
      ) : null}
    </ResponsiveInspector>
  );
}
