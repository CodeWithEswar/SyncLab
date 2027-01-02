import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  CausalityEngine,
  ConflictDetectionEngine,
  ConflictResolutionEngine,
  DEFAULT_CONSERVATIVE_POLICY,
  evaluateNonNegativeInventoryConstraint,
  type DetectionResult,
  type ResolutionStrategyId,
} from '@synclab/core';
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SegmentedControl,
  Select,
  Skeleton,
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
  cn,
} from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useProjectRealtimeScope } from '../../lib/realtime/useRealtimeSync';
import { useAuth } from '../auth/providers/AuthProvider';
import { DeviceArtwork } from '../devices/DeviceArtwork';
import type { DeviceRegistryScopeOverride } from '../devices/registry';
import { useSimulationReplicas } from '../devices/SimulationReplicas';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import {
  useProjectQuery,
  useProjectsQuery,
  useWorkspaceQuery,
  useWorkspacesListQuery,
} from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { ProjectConflictsPanel } from './ProjectConflictsPanel';
import { VisualMergePanel } from './VisualMergePanel';

const LAST_CONFLICTS_PROJECT_KEY = 'synclab.conflicts.lastProject.v1';

interface SavedProjectRef {
  readonly workspaceSlug: string;
  readonly projectSlug: string;
}

function readLastConflictsProject(): SavedProjectRef | null {
  try {
    const raw = window.localStorage.getItem(LAST_CONFLICTS_PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedProjectRef>;
    if (
      typeof parsed.workspaceSlug === 'string' &&
      parsed.workspaceSlug.length > 0 &&
      typeof parsed.projectSlug === 'string' &&
      parsed.projectSlug.length > 0
    ) {
      return { workspaceSlug: parsed.workspaceSlug, projectSlug: parsed.projectSlug };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastConflictsProject(ref: SavedProjectRef): void {
  try {
    window.localStorage.setItem(LAST_CONFLICTS_PROJECT_KEY, JSON.stringify(ref));
  } catch {
    // Ignore storage quota errors.
  }
}

const NOW = '2026-12-28T12:00:00.000Z';
const T0 = BigInt(Date.parse(NOW));
const BASE_RECORD = { name: 'Laptop', quantity: 100, price: 45000 };

type ConflictPreset =
  'same' | 'disjoint' | 'update_delete' | 'equivalent' | 'inventory' | 'missing_base';

const SCENARIO_OPTIONS: readonly { value: ConflictPreset; label: string; hint: string }[] = [
  {
    value: 'same',
    label: 'Same field conflict',
    hint: 'Both replicas concurrently modify quantity (90 vs 80).',
  },
  {
    value: 'disjoint',
    label: 'Different fields',
    hint: 'Disjoint field edits (name vs price) — merge candidate only.',
  },
  {
    value: 'update_delete',
    label: 'Update / Delete',
    hint: 'Local update competes with a remote tombstone.',
  },
  {
    value: 'equivalent',
    label: 'Equivalent changes',
    hint: 'Both replicas independently write the identical value.',
  },
  {
    value: 'inventory',
    label: 'Inventory constraint',
    hint: 'Combined sales exceed stock (70 + 50 > 100).',
  },
  {
    value: 'missing_base',
    label: 'Missing base',
    hint: 'Common ancestor unavailable — never fabricated.',
  },
];

const LAB_STRATEGY_OPTIONS = [
  { value: 'operation-based-merge', label: 'Operation-based merge (deltas)' },
  { value: 'server-wins', label: 'Server wins (authoritative B)' },
  { value: 'last-write-wins', label: 'Last-write-wins (policy guarded)' },
  { value: 'first-write-wins', label: 'First-write-wins (logical order)' },
  { value: 'client-wins', label: 'Client wins (policy guarded)' },
  { value: 'three-way-merge', label: 'Three-way merge (disjoint fields)' },
  { value: 'manual-resolution', label: 'Manual resolution (custom value)' },
] as const;

const CLASSIFICATION_REFERENCE = [
  {
    type: 'overlapping_field_changes',
    disposition: 'requires_resolution',
    summary: 'Two concurrent edits change the exact same field path.',
  },
  {
    type: 'structural_field_conflict',
    disposition: 'requires_resolution',
    summary: 'Parent/child structural overlap (e.g. /address vs /address/city).',
  },
  {
    type: 'non_overlapping_field_changes',
    disposition: 'requires_resolution',
    summary: 'Disjoint paths — merge candidate ONLY, never auto-merged (CON-018).',
  },
  {
    type: 'concurrent_update_delete',
    disposition: 'requires_resolution',
    summary: 'Local update competes with remote tombstone — no silent resurrection (CON-017).',
  },
  {
    type: 'domain_constraint_conflict',
    disposition: 'requires_resolution',
    summary: 'Combined edits violate an authoritative business rule (CON-019).',
  },
  {
    type: 'missing_base_version',
    disposition: 'awaiting_evidence',
    summary: 'Common ancestor unavailable — never fabricated (CON-010).',
  },
] as const;

function ConflictLaboratoryContent({
  override,
}: {
  readonly override?: DeviceRegistryScopeOverride;
}) {
  const { picker, a, b, workspaceId, projectId } = useSimulationReplicas(override);
  const sourceId = a?.identity.replicaId ?? 'rep-a';
  const peerId = b?.identity.replicaId ?? 'rep-b';
  const sourceName = a?.config.displayName ?? 'Device A';
  const peerName = b?.config.displayName ?? 'Device B';
  const DOMAIN = workspaceId + ':' + projectId;

  const [tab, setTab] = useState('lab');
  const [preset, setPreset] = useState<ConflictPreset>('same');
  const [compareView, setCompareView] = useState<'fields' | 'json'>('fields');
  const [evidenceOpen, setEvidenceOpen] = useState(false);

  const [localName, setLocalName] = useState('Laptop');
  const [localQty, setLocalQty] = useState('90');
  const [localPrice, setLocalPrice] = useState('45000');

  const [remoteName, setRemoteName] = useState('Laptop');
  const [remoteQty, setRemoteQty] = useState('80');
  const [remotePrice, setRemotePrice] = useState('45000');
  const [remoteDeleted, setRemoteDeleted] = useState(false);
  const [baseAvailable, setBaseAvailable] = useState(true);

  const [selectedStrategy, setSelectedStrategy] =
    useState<ResolutionStrategyId>('operation-based-merge');
  const [deltaA, setDeltaA] = useState('-10');
  const [deltaB, setDeltaB] = useState('-20');
  const [manualReason, setManualReason] = useState('Verified combined stock count');
  const [manualQty, setManualQty] = useState('70');

  const applyPreset = (next: ConflictPreset) => {
    setPreset(next);
    setBaseAvailable(next !== 'missing_base');
    setRemoteDeleted(next === 'update_delete');
    if (next === 'same') {
      setLocalName('Laptop');
      setLocalQty('90');
      setLocalPrice('45000');
      setRemoteName('Laptop');
      setRemoteQty('80');
      setRemotePrice('45000');
    } else if (next === 'disjoint') {
      setLocalName('Laptop Pro');
      setLocalQty('100');
      setLocalPrice('45000');
      setRemoteName('Laptop');
      setRemoteQty('100');
      setRemotePrice('42000');
    } else if (next === 'update_delete') {
      setLocalName('Laptop');
      setLocalQty('90');
      setLocalPrice('45000');
    } else if (next === 'equivalent') {
      setLocalName('Laptop');
      setLocalQty('100');
      setLocalPrice('40000');
      setRemoteName('Laptop');
      setRemoteQty('100');
      setRemotePrice('40000');
    } else if (next === 'inventory') {
      setLocalName('Laptop');
      setLocalQty('30');
      setLocalPrice('45000');
      setRemoteName('Laptop');
      setRemoteQty('50');
      setRemotePrice('45000');
    } else {
      setLocalName('Laptop');
      setLocalQty('90');
      setLocalPrice('45000');
      setRemoteName('Laptop');
      setRemoteQty('80');
      setRemotePrice('45000');
    }
  };

  const swapSides = () => {
    setLocalName(remoteName);
    setLocalQty(remoteQty);
    setLocalPrice(remotePrice);
    setRemoteName(localName);
    setRemoteQty(localQty);
    setRemotePrice(localPrice);
    setRemoteDeleted(false);
  };

  const resolutionPreview = useMemo(() => {
    const causality = new CausalityEngine();
    const resolver = new ConflictResolutionEngine();
    const clkA = causality.advanceLocalMutation(
      causality.createInitialClockState(sourceId, DOMAIN, NOW),
      T0,
      NOW,
    ).serializedEventClock;
    const clkB = causality.advanceLocalMutation(
      causality.createInitialClockState(peerId, DOMAIN, NOW),
      T0 + 5_000n,
      NOW,
    ).serializedEventClock;

    const dA = Math.trunc(Number(deltaA) || 0);
    const dB = Math.trunc(Number(deltaB) || 0);
    const mQ = Math.trunc(Number(manualQty) || 0);

    return resolver.previewResolution(
      {
        conflictId: 'lab-cnf-1',
        evidenceVersion: 1,
        workspaceId,
        projectId,
        collectionId: 'inventory',
        recordId: 'item-1',
        recordIncarnation: 'inc-1',
        domainKind: 'inventory',
        classification: 'overlapping_field_changes',
        authoritativeRevision: '13',
        schemaVersion: 1,
        policy: {
          ...DEFAULT_CONSERVATIVE_POLICY,
          allowedStrategies: [
            'operation-based-merge',
            'server-wins',
            'last-write-wins',
            'first-write-wins',
            'client-wins',
            'three-way-merge',
            'manual-resolution',
          ],
        },
        basePayload: BASE_RECORD,
        local: {
          replicaId: sourceId,
          operationId: 'lab-op-a',
          fingerprint: 'a'.repeat(64),
          revision: '12',
          deletedAt: null,
          payload: { ...BASE_RECORD, quantity: 100 + dA },
          clock: clkA,
        },
        remote: {
          replicaId: peerId,
          operationId: 'lab-op-b',
          fingerprint: 'b'.repeat(64),
          revision: '13',
          deletedAt: null,
          payload: { ...BASE_RECORD, quantity: 100 + dB },
          clock: clkB,
        },
        explicitOperations: [
          { operationId: 'lab-op-a', recordIncarnation: 'inc-1', delta: dA },
          { operationId: 'lab-op-b', recordIncarnation: 'inc-1', delta: dB },
        ],
        alreadyAppliedOperationIds: new Set(['lab-op-b']),
        manualPayload: { ...BASE_RECORD, quantity: mQ },
        manualReason,
      },
      selectedStrategy,
    );
  }, [
    sourceId,
    peerId,
    workspaceId,
    projectId,
    DOMAIN,
    deltaA,
    deltaB,
    manualQty,
    manualReason,
    selectedStrategy,
  ]);

  const detection: DetectionResult = useMemo(() => {
    const causality = new CausalityEngine();
    const detector = new ConflictDetectionEngine();
    const clkA = causality.advanceLocalMutation(
      causality.createInitialClockState(sourceId, DOMAIN, NOW),
      T0,
      NOW,
    ).serializedEventClock;
    const clkB = causality.advanceLocalMutation(
      causality.createInitialClockState(peerId, DOMAIN, NOW),
      T0 + 5_000n,
      NOW,
    ).serializedEventClock;

    const toNum = (v: string, fallback: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : fallback;
    };

    return detector.detect({
      workspaceId,
      projectId,
      collectionId: 'inventory',
      recordId: 'item-1',
      causalDomainId: DOMAIN,
      baseRevision: '12',
      basePayload: baseAvailable ? BASE_RECORD : null,
      local: {
        operationId: 'lab-op-a',
        fingerprint: 'a'.repeat(64),
        mutationType: 'update',
        revision: '12',
        schemaVersion: 1,
        deletedAt: null,
        payload: {
          name: localName,
          quantity: toNum(localQty, 100),
          price: toNum(localPrice, 45000),
        },
        causalContext: clkA,
      },
      remote: {
        operationId: 'lab-op-b',
        fingerprint: 'b'.repeat(64),
        mutationType: remoteDeleted ? 'delete' : 'update',
        revision: '13',
        schemaVersion: 1,
        deletedAt: remoteDeleted ? NOW : null,
        payload: remoteDeleted
          ? null
          : {
              name: remoteName,
              quantity: toNum(remoteQty, 100),
              price: toNum(remotePrice, 45000),
            },
        causalContext: clkB,
      },
      domainConstraintEvaluator: evaluateNonNegativeInventoryConstraint,
    });
  }, [
    sourceId,
    peerId,
    workspaceId,
    projectId,
    DOMAIN,
    baseAvailable,
    localName,
    localPrice,
    localQty,
    remoteDeleted,
    remoteName,
    remotePrice,
    remoteQty,
  ]);

  const resultLabel =
    detection.kind === 'conflict'
      ? detection.classification
      : detection.kind === 'merge-candidate'
        ? detection.classification
        : detection.kind === 'insufficient-evidence'
          ? detection.classification
          : detection.kind;

  const resultTone =
    detection.kind === 'conflict'
      ? 'danger'
      : detection.kind === 'merge-candidate' || detection.kind === 'insufficient-evidence'
        ? 'warning'
        : 'success';

  const evidence =
    detection.kind === 'conflict' ||
    detection.kind === 'merge-candidate' ||
    detection.kind === 'insufficient-evidence'
      ? detection.evidence
      : null;

  const overlappingSet = new Set(evidence?.overlappingFieldPaths ?? []);
  const activeScenarioMeta = SCENARIO_OPTIONS.find((s) => s.value === preset);

  const fields = [
    {
      key: 'name',
      label: 'name',
      type: 'text' as const,
      base: BASE_RECORD.name,
      local: localName,
      remote: remoteName,
      setLocal: setLocalName,
      setRemote: setRemoteName,
      localId: 'con-la',
      remoteId: 'con-rn',
    },
    {
      key: 'quantity',
      label: 'quantity',
      type: 'number' as const,
      base: String(BASE_RECORD.quantity),
      local: localQty,
      remote: remoteQty,
      setLocal: setLocalQty,
      setRemote: setRemoteQty,
      localId: 'con-lq',
      remoteId: 'con-rq',
    },
    {
      key: 'price',
      label: 'price',
      type: 'number' as const,
      base: String(BASE_RECORD.price),
      local: localPrice,
      remote: remotePrice,
      setLocal: setLocalPrice,
      setRemote: setRemotePrice,
      localId: 'con-lp',
      remoteId: 'con-rp',
    },
  ];

  const getFieldState = (f: (typeof fields)[number]) => {
    const path = `/${f.key}`;
    if (remoteDeleted) return 'deleted' as const;
    if (!baseAvailable) return 'unknown' as const;
    if (overlappingSet.has(path) || overlappingSet.has(f.key)) return 'conflict' as const;
    const localChanged = f.local !== f.base;
    const remoteChanged = f.remote !== f.base;
    if (localChanged && remoteChanged && f.local !== f.remote) return 'conflict' as const;
    if (localChanged && remoteChanged && f.local === f.remote) return 'equivalent' as const;
    if (localChanged || remoteChanged) return 'modified' as const;
    return 'unchanged' as const;
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="warning" size="compact">
          Preview isolated
        </Badge>
        <Badge tone={resultTone} size="compact">
          {resultLabel}
        </Badge>
      </div>

      {picker}

      <Tabs value={tab} onValueChange={setTab} className="w-full min-w-0">
        <div className="scrollbar-none overflow-x-auto pb-1">
          <TabsList className="inline-flex flex-nowrap">
            <TabsTrigger value="lab" className="whitespace-nowrap">
              Three-Way Conflict Lab
            </TabsTrigger>
            <TabsTrigger value="resolve" className="whitespace-nowrap">
              Resolution Laboratory
            </TabsTrigger>
            <TabsTrigger value="merge" className="whitespace-nowrap">
              Visual Merge Studio
            </TabsTrigger>
            <TabsTrigger value="registry" className="whitespace-nowrap">
              Classification Reference
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="lab" className="min-w-0 space-y-4 pt-2">
          {/* Compact scenario control toolbar */}
          <Card className="flex w-full min-w-0 flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:p-4">
            <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
              <div className="min-w-0 sm:w-60">
                <Select
                  aria-label="Conflict scenario"
                  value={preset}
                  onValueChange={(v) => applyPreset(v as ConflictPreset)}
                  options={SCENARIO_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
                />
              </div>
              <p className="min-w-0 text-xs text-[var(--foreground-muted)] sm:truncate">
                {activeScenarioMeta?.hint ?? ''}
              </p>
            </div>

            <div className="flex w-full shrink-0 items-center justify-between gap-2 sm:w-auto sm:justify-end">
              <Badge tone={resultTone} size="compact" className="truncate">
                {resultLabel}
              </Badge>

              <div className="flex shrink-0 items-center gap-1.5">
                <SegmentedControl
                  aria-label="Comparison view"
                  value={compareView}
                  onValueChange={setCompareView}
                  options={[
                    { value: 'fields', label: 'Fields' },
                    { value: 'json', label: 'JSON' },
                  ]}
                  className="h-9 [&>button]:h-full [&>button]:min-h-0 [&>button]:px-3 [&>button]:text-xs"
                />

                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="icon"
                      size="compact"
                      aria-label="Validation boundary details"
                      className="size-8 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                    >
                      <Icon name="info" size={14} />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-80 space-y-2 p-3.5 text-xs">
                    <p className="font-semibold text-[var(--foreground)]">
                      Authoritative validation boundary
                    </p>
                    <p className="leading-relaxed text-[var(--foreground-muted)]">
                      Runs the real @synclab/core detection and resolution engines locally without
                      mutating production records, receipts, or clocks (CON-002, RES-010–RES-012).
                      Previews must always be revalidated against the current revision before
                      commit.
                    </p>
                  </PopoverContent>
                </Popover>

                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      variant="icon"
                      size="compact"
                      aria-label="Conflict actions"
                      className="size-8 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0"
                    >
                      <Icon name="more" size={14} />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-[13rem]">
                    <DropdownMenuLabel>Scenario</DropdownMenuLabel>
                    <DropdownMenuItem onSelect={swapSides}>
                      <Icon name="syncArrows" size={14} />
                      Swap local &amp; remote
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setBaseAvailable((v) => !v)}>
                      <Icon name="layers" size={14} />
                      {baseAvailable ? 'Hide base (missing)' : 'Restore base (rev 12)'}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => applyPreset('same')}>
                      <Icon name="refresh" size={14} />
                      Reset scenario
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          </Card>

          {/* Aligned Git-merge-editor style Three-Way Comparison */}
          {compareView === 'fields' ? (
            <Card className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]">
              {/* Desktop aligned header row */}
              <div className="hidden grid-cols-[7.5rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_6.5rem] items-center gap-3 border-b border-[var(--border)] bg-[var(--surface-elevated)]/40 px-4 py-2.5 text-xs font-semibold text-[var(--foreground)] md:grid">
                <span>Field</span>
                <span className="flex items-center gap-1.5">
                  Base <span className="font-mono text-[var(--foreground-muted)]">rev 12</span>
                </span>
                <span className="flex min-w-0 items-center gap-1.5">
                  {a ? (
                    <DeviceArtwork profile={a.config.profile} className="h-5 w-6 shrink-0" />
                  ) : null}
                  <span className="truncate">Local · {sourceName}</span>
                </span>
                <span className="flex min-w-0 items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    {b ? (
                      <DeviceArtwork profile={b.config.profile} className="h-5 w-6 shrink-0" />
                    ) : null}
                    <span className="truncate">Remote · {peerName}</span>
                  </span>
                  <label className="flex shrink-0 items-center gap-1.5 text-[0.6875rem] font-normal text-[var(--foreground-muted)]">
                    <Switch
                      id="con-del"
                      aria-label="Delete remote record"
                      checked={remoteDeleted}
                      onCheckedChange={setRemoteDeleted}
                    />
                    Del
                  </label>
                </span>
                <span className="text-right">Status</span>
              </div>

              {/* Mobile tombstone toggle */}
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)]/35 px-4 py-2.5 md:hidden">
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Delete remote record (tombstone)
                </span>
                <Switch
                  aria-label="Delete remote record"
                  checked={remoteDeleted}
                  onCheckedChange={setRemoteDeleted}
                />
              </div>

              <div className="divide-y divide-[var(--border)]">
                {fields.map((f) => {
                  const st = getFieldState(f);
                  const rowTint =
                    st === 'conflict' || st === 'deleted'
                      ? 'bg-[var(--danger-subtle)]/35'
                      : st === 'modified'
                        ? 'bg-[var(--info-bg)]/20'
                        : st === 'equivalent'
                          ? 'bg-[var(--success-subtle)]/25'
                          : '';
                  return (
                    <div
                      key={f.key}
                      className={cn(
                        'grid grid-cols-1 gap-2.5 px-4 py-3 md:grid-cols-[7.5rem_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_6.5rem] md:items-center md:gap-3',
                        rowTint,
                      )}
                    >
                      <div className="flex items-center justify-between md:block">
                        <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                          {f.label}
                        </span>
                        <Badge
                          tone={
                            st === 'conflict' || st === 'deleted'
                              ? 'danger'
                              : st === 'equivalent'
                                ? 'success'
                                : st === 'modified' || st === 'unknown'
                                  ? 'warning'
                                  : 'neutral'
                          }
                          size="compact"
                          className="md:hidden"
                        >
                          {st}
                        </Badge>
                      </div>

                      <div className="flex items-center justify-between rounded-[var(--radius-panel)] border border-[var(--border)]/70 bg-[var(--background)]/40 px-3 py-1.5 font-mono text-xs text-[var(--foreground-secondary)] md:block">
                        <span className="font-sans text-[0.6875rem] text-[var(--foreground-muted)] md:hidden">
                          Base
                        </span>
                        <span>{baseAvailable ? f.base : 'Missing'}</span>
                      </div>

                      <div className="min-w-0 space-y-1">
                        <FieldLabel htmlFor={f.localId} className="text-[0.6875rem] md:sr-only">
                          Local {f.label}
                        </FieldLabel>
                        <Input
                          id={f.localId}
                          type={f.type}
                          value={f.local}
                          onChange={(e) => f.setLocal(e.target.value)}
                          className="h-9 font-mono text-xs"
                        />
                      </div>

                      <div className="min-w-0 space-y-1">
                        <FieldLabel htmlFor={f.remoteId} className="text-[0.6875rem] md:sr-only">
                          Remote {f.label}
                        </FieldLabel>
                        {remoteDeleted ? (
                          <div className="flex h-9 items-center rounded-[var(--radius-control)] border border-dashed border-[var(--danger-border)] px-3 font-mono text-xs text-[var(--danger-foreground)]">
                            tombstone (deleted)
                          </div>
                        ) : (
                          <Input
                            id={f.remoteId}
                            type={f.type}
                            value={f.remote}
                            onChange={(e) => f.setRemote(e.target.value)}
                            className="h-9 font-mono text-xs"
                          />
                        )}
                      </div>

                      <div className="hidden justify-end md:flex">
                        <Badge
                          tone={
                            st === 'conflict' || st === 'deleted'
                              ? 'danger'
                              : st === 'equivalent'
                                ? 'success'
                                : st === 'modified' || st === 'unknown'
                                  ? 'warning'
                                  : 'neutral'
                          }
                          size="compact"
                        >
                          {st}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              <Card className="space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-xs font-semibold text-[var(--foreground)]">Base (rev 12)</h2>
                <CodeBlock
                  language="json"
                  code={
                    baseAvailable
                      ? JSON.stringify(BASE_RECORD, null, 2)
                      : 'null // missing_base_version'
                  }
                />
              </Card>
              <Card className="space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-xs font-semibold text-[var(--foreground)]">
                  Local · {sourceName}
                </h2>
                <CodeBlock
                  language="json"
                  code={JSON.stringify(
                    { name: localName, quantity: Number(localQty), price: Number(localPrice) },
                    null,
                    2,
                  )}
                />
              </Card>
              <Card className="space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-xs font-semibold text-[var(--foreground)]">
                  Remote · {peerName}
                </h2>
                <CodeBlock
                  language="json"
                  code={
                    remoteDeleted
                      ? JSON.stringify({ deletedAt: NOW }, null, 2)
                      : JSON.stringify(
                          {
                            name: remoteName,
                            quantity: Number(remoteQty),
                            price: Number(remotePrice),
                          },
                          null,
                          2,
                        )
                  }
                />
              </Card>
            </div>
          )}

          {/* Compact Detection Evidence Summary */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <span className="text-xs text-[var(--foreground-muted)]">Outcome</span>
              <span className="font-mono text-sm font-bold text-[var(--foreground)]">
                {detection.kind}
              </span>
            </Card>
            <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <span className="text-xs text-[var(--foreground-muted)]">Classification</span>
              <span className="truncate font-mono text-xs font-bold text-[var(--foreground)]">
                {resultLabel}
              </span>
            </Card>
            <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <span className="text-xs text-[var(--foreground-muted)]">Causal relation</span>
              <span className="font-mono text-sm font-bold text-[var(--foreground)]">
                {evidence?.causalRelationship ?? 'n/a'}
              </span>
            </Card>
            <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <span className="text-xs text-[var(--foreground-muted)]">Overlapping paths</span>
              <span className="truncate font-mono text-xs font-bold text-[var(--foreground)]">
                {evidence && evidence.overlappingFieldPaths.length > 0
                  ? evidence.overlappingFieldPaths.join(', ')
                  : 'none'}
              </span>
            </Card>
          </div>

          <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <Collapsible open={evidenceOpen} onOpenChange={setEvidenceOpen}>
              <div className="flex items-center justify-between gap-2">
                <p className="min-w-0 text-xs text-[var(--foreground-secondary)]">
                  {detection.kind === 'no-conflict'
                    ? detection.reason
                    : detection.kind === 'invalid-input'
                      ? detection.message
                      : detection.evidence.explanation}
                </p>
                <CollapsibleTrigger asChild>
                  <Button variant="ghost" size="compact" className="shrink-0 whitespace-nowrap">
                    {evidenceOpen ? 'Hide evidence' : 'Technical details'}
                  </Button>
                </CollapsibleTrigger>
              </div>
              <CollapsibleContent className="pt-3">
                <dl className="divide-y divide-[var(--border)] rounded-[var(--radius-panel)] border border-[var(--border)] px-3 text-xs">
                  <div className="flex items-center justify-between gap-2 py-2">
                    <dt className="text-[var(--foreground-muted)]">Evidence completeness</dt>
                    <dd className="font-mono text-[var(--foreground)]">
                      {evidence?.evidenceCompleteness ?? 'complete'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-2">
                    <dt className="text-[var(--foreground-muted)]">Retry disposition</dt>
                    <dd className="font-mono text-[var(--foreground)]">
                      {evidence?.retryDisposition ?? 'n/a'}
                    </dd>
                  </div>
                </dl>
              </CollapsibleContent>
            </Collapsible>
          </Card>
        </TabsContent>

        <TabsContent value="resolve" className="min-w-0 space-y-4 pt-2">
          <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Inventory Conflict Resolution Preview
              </h2>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setSelectedStrategy('operation-based-merge');
                  setDeltaA('-10');
                  setDeltaB('-20');
                  setManualQty('70');
                  setManualReason('Verified combined stock count');
                }}
              >
                Reset laboratory
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <FormField>
                <FieldLabel htmlFor="res-strat">Resolution strategy</FieldLabel>
                <Select
                  id="res-strat"
                  value={selectedStrategy}
                  onValueChange={(v) => setSelectedStrategy(v as ResolutionStrategyId)}
                  options={LAB_STRATEGY_OPTIONS}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="res-da">Device A delta</FieldLabel>
                <Input
                  id="res-da"
                  type="number"
                  value={deltaA}
                  onChange={(e) => setDeltaA(e.target.value)}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="res-db">Device B delta</FieldLabel>
                <Input
                  id="res-db"
                  type="number"
                  value={deltaB}
                  onChange={(e) => setDeltaB(e.target.value)}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="res-mq">Manual quantity</FieldLabel>
                <Input
                  id="res-mq"
                  type="number"
                  value={manualQty}
                  onChange={(e) => setManualQty(e.target.value)}
                />
              </FormField>
            </div>

            {selectedStrategy === 'manual-resolution' ? (
              <FormField>
                <FieldLabel htmlFor="res-reason">Resolution reason</FieldLabel>
                <Input
                  id="res-reason"
                  value={manualReason}
                  onChange={(e) => setManualReason(e.target.value)}
                />
              </FormField>
            ) : null}
          </Card>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <span className="text-xs text-[var(--foreground-muted)]">Decision kind</span>
              <span className="font-mono text-sm font-bold text-[var(--foreground)]">
                {resolutionPreview.decision.kind}
              </span>
            </Card>
            <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <span className="text-xs text-[var(--foreground-muted)]">Proposed quantity</span>
              <span className="font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                {resolutionPreview.decision.kind === 'proposed' ||
                resolutionPreview.decision.kind === 'no-change'
                  ? String(resolutionPreview.decision.plan.proposedPayload?.['quantity'] ?? '—')
                  : '—'}
              </span>
            </Card>
            <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <span className="text-xs text-[var(--foreground-muted)]">Committed?</span>
              <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                No (preview only)
              </span>
            </Card>
            <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <span className="text-xs text-[var(--foreground-muted)]">Validation checks</span>
              <span className="font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                {resolutionPreview.validationFindings.filter((f) => f.status === 'passed').length}/
                {resolutionPreview.validationFindings.length}
              </span>
            </Card>
          </div>

          <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 text-xs text-[var(--foreground-secondary)]">
            {resolutionPreview.decision.kind === 'proposed' ||
            resolutionPreview.decision.kind === 'no-change'
              ? resolutionPreview.decision.plan.explanation
              : resolutionPreview.decision.kind === 'blocked'
                ? resolutionPreview.decision.message
                : resolutionPreview.decision.kind === 'manual-required'
                  ? resolutionPreview.decision.reasons.join(' ')
                  : resolutionPreview.decision.reason}
          </Card>

          <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <h2 className="mb-2 text-sm font-semibold text-[var(--foreground)]">
              Policy &amp; domain validation
            </h2>
            <ExpandableTable title="Validation findings">
              <Table className="min-w-[42rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap">Check</TableHead>
                    <TableHead className="whitespace-nowrap">Status</TableHead>
                    <TableHead>Detail</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resolutionPreview.validationFindings.map((f) => (
                    <TableRow key={f.checkId}>
                      <TableCell className="text-xs font-medium whitespace-nowrap">
                        {f.label}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge
                          tone={
                            f.status === 'passed'
                              ? 'success'
                              : f.status === 'failed'
                                ? 'danger'
                                : 'warning'
                          }
                          size="compact"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {f.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="min-w-[16rem] text-xs">{f.message}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ExpandableTable>
          </Card>
        </TabsContent>

        <TabsContent value="merge" className="min-w-0 pt-2">
          <VisualMergePanel />
        </TabsContent>

        <TabsContent value="registry" className="min-w-0 pt-2">
          <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
            <h2 className="mb-2 text-sm font-semibold text-[var(--foreground)]">
              Conflict classification registry
            </h2>
            <ExpandableTable title={`Classifications (${CLASSIFICATION_REFERENCE.length})`}>
              <Table className="min-w-[38rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Classification</TableHead>
                    <TableHead>Retry disposition</TableHead>
                    <TableHead>Semantics</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {CLASSIFICATION_REFERENCE.map((item) => (
                    <TableRow key={item.type}>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        {item.type}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge tone="neutral" size="compact" className="shrink-0 whitespace-nowrap">
                          {item.disposition}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">{item.summary}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ExpandableTable>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function AuthenticatedConflictsShell() {
  const { config } = useOutletContext<ShellOutletContext>();
  const navigate = useNavigate();
  const params = useParams<{ workspaceSlug?: string; projectSlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const isInsideProjectShell = Boolean(params.workspaceSlug && params.projectSlug);

  const wsParam = isInsideProjectShell ? params.workspaceSlug : (searchParams.get('ws') ?? undefined);
  const projectParam = isInsideProjectShell
    ? params.projectSlug
    : (searchParams.get('project') ?? undefined);

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectedWsSlug, setSelectedWsSlug] = useState<string | null>(null);
  const [section, setSection] = useState<'conflicts' | 'history' | 'laboratory'>('conflicts');

  const routeWorkspaceQuery = useWorkspaceQuery(isInsideProjectShell ? params.workspaceSlug : undefined);
  const activeWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (isInsideProjectShell && routeWorkspaceQuery.data) {
      return routeWorkspaceQuery.data;
    }
    if (wsParam) {
      const m = workspaces.find((ws) => ws.slug === wsParam);
      if (m) return m;
    }
    const last = readLastConflictsProject();
    if (last) {
      const m = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [isInsideProjectShell, routeWorkspaceQuery.data, workspaces, wsParam]);

  const routeProjectQuery = useProjectQuery(
    isInsideProjectShell ? activeWorkspace?.id : undefined,
    isInsideProjectShell ? params.projectSlug : undefined,
  );
  const projectsQuery = useProjectsQuery(activeWorkspace?.id);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const targetProject: ProjectDto | null = useMemo(() => {
    if (isInsideProjectShell && routeProjectQuery.data) {
      return routeProjectQuery.data;
    }
    if (projectParam) {
      const m = projects.find((p) => p.slug === projectParam);
      if (m) return m;
    }
    const last = readLastConflictsProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const m = projects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return projects.find((p) => p.status === 'active') ?? projects[0] ?? null;
  }, [activeWorkspace, isInsideProjectShell, projectParam, projects, routeProjectQuery.data]);

  // Separate selector browsing state so clicking another workspace in the popover
  // immediately displays that workspace's projects without URL wsParam overriding it.
  const selectorWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (selectedWsSlug) {
      const m = workspaces.find((ws) => ws.slug === selectedWsSlug);
      if (m) return m;
    }
    return activeWorkspace;
  }, [activeWorkspace, selectedWsSlug, workspaces]);

  const selectorProjectsQuery = useProjectsQuery(selectorWorkspace?.id);
  const selectorProjects = useMemo(
    () => selectorProjectsQuery.data ?? [],
    [selectorProjectsQuery.data],
  );

  useProjectRealtimeScope(config, activeWorkspace?.id, targetProject?.id);

  useEffect(() => {
    if (isInsideProjectShell || !activeWorkspace || !targetProject) return;
    writeLastConflictsProject({
      workspaceSlug: activeWorkspace.slug,
      projectSlug: targetProject.slug,
    });
    if (wsParam !== activeWorkspace.slug || projectParam !== targetProject.slug) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('ws', activeWorkspace.slug);
          next.set('project', targetProject.slug);
          return next;
        },
        { replace: true },
      );
    }
  }, [activeWorkspace, isInsideProjectShell, projectParam, setSearchParams, targetProject, wsParam]);

  const handleSelectWorkspace = useCallback((ws: WorkspaceSummaryDto) => {
    setSelectedWsSlug(ws.slug);
  }, []);

  const handleSelectProject = useCallback(
    (ws: WorkspaceSummaryDto, proj: ProjectDto) => {
      writeLastConflictsProject({ workspaceSlug: ws.slug, projectSlug: proj.slug });
      setSelectedWsSlug(ws.slug);
      if (isInsideProjectShell) {
        void navigate(
          `/w/${encodeURIComponent(ws.slug)}/p/${encodeURIComponent(proj.slug)}/conflicts`,
        );
      } else {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set('ws', ws.slug);
            next.set('project', proj.slug);
            return next;
          },
          { replace: true },
        );
      }
    },
    [isInsideProjectShell, navigate, setSearchParams],
  );

  if (
    workspacesQuery.isLoading ||
    (isInsideProjectShell && (routeWorkspaceQuery.isLoading || routeProjectQuery.isLoading)) ||
    (activeWorkspace && projectsQuery.isLoading && !isInsideProjectShell)
  ) {
    return (
      <PageLayout variant="wide" className="gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
        <Skeleton className="h-[4.5rem] w-full" />
        <Skeleton className="h-24 w-full rounded-[var(--radius-card)]" />
        <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />
      </PageLayout>
    );
  }

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      {!isInsideProjectShell ? (
        <PageHeader
          title="Conflicts"
          actionsClassName="w-full sm:w-auto"
          actions={
            <ProjectScopeSelector
              workspaces={workspaces}
              selectedWorkspace={selectorWorkspace}
              projects={selectorProjects}
              selectedProject={
                selectorWorkspace?.id === activeWorkspace?.id ? targetProject : null
              }
              loading={workspacesQuery.isLoading || selectorProjectsQuery.isLoading}
              onSelectWorkspace={handleSelectWorkspace}
              onSelectProject={handleSelectProject}
              className="w-full sm:w-auto sm:min-w-[15rem] sm:max-w-[22rem]"
            />
          }
        />
      ) : null}

      {!activeWorkspace || !targetProject ? (
        <EmptyState
          titleAs="h2"
          icon="conflict"
          title="Select a project to manage conflicts"
          description="Connect a workspace and project to inspect concurrent edits, apply validated resolutions, and verify convergence."
          primaryAction={
            activeWorkspace ? (
              <Button asChild size="sm" variant="primary">
                <Link to={`/w/${encodeURIComponent(activeWorkspace.slug)}/projects`}>
                  Create or select project
                </Link>
              </Button>
            ) : (
              <Button asChild size="sm" variant="primary">
                <Link to="/workspaces">Open workspaces</Link>
              </Button>
            )
          }
        />
      ) : (
        <Tabs
          value={section}
          onValueChange={(v) => setSection(v as 'conflicts' | 'history' | 'laboratory')}
          className="w-full min-w-0"
        >
          <div className="scrollbar-none overflow-x-auto pb-1">
            <TabsList aria-label="Conflict Studio sections" className="inline-flex flex-nowrap">
              <TabsTrigger value="conflicts" className="whitespace-nowrap">
                Conflicts
              </TabsTrigger>
              <TabsTrigger value="history" className="whitespace-nowrap">
                History
              </TabsTrigger>
              <TabsTrigger value="laboratory" className="whitespace-nowrap">
                Laboratory
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="conflicts" className="min-w-0 pt-2">
            <ProjectConflictsPanel
              apiBaseUrl={config.VITE_API_BASE_URL}
              workspaceId={activeWorkspace.id}
              projectId={targetProject.id}
              mode="open"
              onOpenLaboratory={() => setSection('laboratory')}
            />
          </TabsContent>

          <TabsContent value="history" className="min-w-0 pt-2">
            <ProjectConflictsPanel
              apiBaseUrl={config.VITE_API_BASE_URL}
              workspaceId={activeWorkspace.id}
              projectId={targetProject.id}
              mode="history"
              onOpenLaboratory={() => setSection('laboratory')}
            />
          </TabsContent>

          <TabsContent value="laboratory" className="min-w-0 pt-2">
            <ConflictLaboratoryContent
              override={{
                workspaceSlug: activeWorkspace.slug,
                projectSlug: targetProject.slug,
                cloud: true,
              }}
            />
          </TabsContent>
        </Tabs>
      )}
    </PageLayout>
  );
}

export default function ConflictStudioPage() {
  const { accessMode } = useAuth();
  if (accessMode === 'authenticated') {
    return <AuthenticatedConflictsShell />;
  }
  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      <PageHeader title="Conflicts" />
      <ConflictLaboratoryContent />
    </PageLayout>
  );
}
