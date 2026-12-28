import { useMemo, useState } from 'react';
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
import { VisualMergePanel } from './VisualMergePanel';

const NOW = '2026-12-28T12:00:00.000Z';
const T0 = BigInt(Date.parse(NOW));
const DOMAIN = 'lab-ws:lab-prj';

const BASE_RECORD = { name: 'Laptop', quantity: 100, price: 45000 };

const LAB_STRATEGY_OPTIONS = [
  { value: 'operation-based-merge', label: 'Operation-based merge (deltas -10, -20)' },
  { value: 'server-wins', label: 'Server wins (preserve authoritative B)' },
  { value: 'last-write-wins', label: 'Last-write-wins (blocked on inventory by default)' },
  { value: 'first-write-wins', label: 'First-write-wins (logical order)' },
  { value: 'client-wins', label: 'Client wins (blocked without policy override)' },
  { value: 'three-way-merge', label: 'Three-way merge (requires disjoint fields)' },
  { value: 'manual-resolution', label: 'Manual resolution (custom value + reason)' },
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

export default function ConflictStudioPage() {
  const [localName, setLocalName] = useState('Laptop');
  const [localQty, setLocalQty] = useState('90');
  const [localPrice, setLocalPrice] = useState('45000');

  const [remoteName, setRemoteName] = useState('Laptop');
  const [remoteQty, setRemoteQty] = useState('80');
  const [remotePrice, setRemotePrice] = useState('45000');
  const [remoteDeleted, setRemoteDeleted] = useState(false);
  const [baseAvailable, setBaseAvailable] = useState(true);

  // Resolution Laboratory state (isolated preview — never commits to production).
  const [selectedStrategy, setSelectedStrategy] =
    useState<ResolutionStrategyId>('operation-based-merge');
  const [deltaA, setDeltaA] = useState('-10');
  const [deltaB, setDeltaB] = useState('-20');
  const [manualReason, setManualReason] = useState('Verified combined stock count');
  const [manualQty, setManualQty] = useState('70');

  const resolutionPreview = useMemo(() => {
    const causality = new CausalityEngine();
    const resolver = new ConflictResolutionEngine();
    const clkA = causality.advanceLocalMutation(
      causality.createInitialClockState('rep-a', DOMAIN, NOW),
      T0,
      NOW,
    ).serializedEventClock;
    const clkB = causality.advanceLocalMutation(
      causality.createInitialClockState('rep-b', DOMAIN, NOW),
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
        workspaceId: 'lab-ws',
        projectId: 'lab-prj',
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
          replicaId: 'rep-a',
          operationId: 'lab-op-a',
          fingerprint: 'a'.repeat(64),
          revision: '12',
          deletedAt: null,
          payload: { ...BASE_RECORD, quantity: 100 + dA },
          clock: clkA,
        },
        remote: {
          replicaId: 'rep-b',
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
  }, [deltaA, deltaB, manualQty, manualReason, selectedStrategy]);

  const detection: DetectionResult = useMemo(() => {
    const causality = new CausalityEngine();
    const detector = new ConflictDetectionEngine();
    const clkA = causality.advanceLocalMutation(
      causality.createInitialClockState('rep-a', DOMAIN, NOW),
      T0,
      NOW,
    ).serializedEventClock;
    const clkB = causality.advanceLocalMutation(
      causality.createInitialClockState('rep-b', DOMAIN, NOW),
      T0,
      NOW,
    ).serializedEventClock;

    const toNum = (v: string, fallback: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : fallback;
    };

    return detector.detect({
      workspaceId: 'lab-ws',
      projectId: 'lab-prj',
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
    baseAvailable,
    localName,
    localPrice,
    localQty,
    remoteDeleted,
    remoteName,
    remotePrice,
    remoteQty,
  ]);

  const applyPreset = (
    preset: 'same' | 'disjoint' | 'update_delete' | 'equivalent' | 'inventory' | 'missing_base',
  ) => {
    setBaseAvailable(preset !== 'missing_base');
    setRemoteDeleted(preset === 'update_delete');
    if (preset === 'same') {
      setLocalName('Laptop');
      setLocalQty('90');
      setLocalPrice('45000');
      setRemoteName('Laptop');
      setRemoteQty('80');
      setRemotePrice('45000');
    } else if (preset === 'disjoint') {
      setLocalName('Laptop Pro');
      setLocalQty('100');
      setLocalPrice('45000');
      setRemoteName('Laptop');
      setRemoteQty('100');
      setRemotePrice('42000');
    } else if (preset === 'update_delete') {
      setLocalName('Laptop');
      setLocalQty('90');
      setLocalPrice('45000');
    } else if (preset === 'equivalent') {
      setLocalName('Laptop');
      setLocalQty('100');
      setLocalPrice('40000');
      setRemoteName('Laptop');
      setRemoteQty('100');
      setRemotePrice('40000');
    } else if (preset === 'inventory') {
      // Base 100; A sells 70 (->30), B sells 50 (->50); 70+50=120 > 100
      setLocalName('Laptop');
      setLocalQty('30');
      setLocalPrice('45000');
      setRemoteName('Laptop');
      setRemoteQty('50');
      setRemotePrice('45000');
    } else if (preset === 'missing_base') {
      setLocalName('Laptop');
      setLocalQty('90');
      setLocalPrice('45000');
      setRemoteName('Laptop');
      setRemoteQty('80');
      setRemotePrice('45000');
    }
  };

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

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Conflict & Resolution Studio"
        description="Detect three-way differences, tombstones, and domain constraints, then preview deterministic resolution strategies with explicit policy validation."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">Preview isolated (no auto-commit)</Badge>
            <Badge tone={resultTone}>{resultLabel}</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Authoritative validation boundary (CON-002, RES-010–RES-012)"
        description="Both laboratories execute the real @synclab/core detection and resolution engines locally without mutating production records, receipts, or clocks. Previews must be revalidated against the current revision before commit."
      />

      <Tabs defaultValue="lab">
        <TabsList>
          <TabsTrigger value="lab">Three-Way Conflict Lab</TabsTrigger>
          <TabsTrigger value="resolve">Resolution Laboratory</TabsTrigger>
          <TabsTrigger value="merge">Visual Merge Studio</TabsTrigger>
          <TabsTrigger value="registry">Classification Reference</TabsTrigger>
        </TabsList>

        <TabsContent value="lab" className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => applyPreset('same')}>
              Same field
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyPreset('disjoint')}>
              Different fields
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyPreset('update_delete')}>
              Update / Delete
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyPreset('equivalent')}>
              Equivalent changes
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyPreset('inventory')}>
              Inventory constraint
            </Button>
            <Button size="sm" variant="outline" onClick={() => applyPreset('missing_base')}>
              Missing base
            </Button>
          </div>

          <div className="grid gap-3 lg:grid-cols-3">
            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Base version (rev 12)
                </span>
              </PanelHeader>
              <PanelBody className="space-y-3">
                {baseAvailable ? (
                  <KeyValueList
                    items={[
                      { label: 'name', value: BASE_RECORD.name, mono: true },
                      { label: 'quantity', value: String(BASE_RECORD.quantity), mono: true },
                      { label: 'price', value: String(BASE_RECORD.price), mono: true },
                    ]}
                  />
                ) : (
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Common ancestor unavailable — explicitly reported as missing_base_version
                    (CON-010).
                  </p>
                )}
              </PanelBody>
            </ContentPanel>

            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Local · Device A
                </span>
              </PanelHeader>
              <PanelBody className="space-y-3">
                <FormField>
                  <FieldLabel htmlFor="con-la">Local name</FieldLabel>
                  <Input
                    id="con-la"
                    value={localName}
                    onChange={(e) => setLocalName(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="con-lq">Local quantity</FieldLabel>
                  <Input
                    id="con-lq"
                    type="number"
                    value={localQty}
                    onChange={(e) => setLocalQty(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="con-lp">Local price</FieldLabel>
                  <Input
                    id="con-lp"
                    type="number"
                    value={localPrice}
                    onChange={(e) => setLocalPrice(e.target.value)}
                  />
                </FormField>
              </PanelBody>
            </ContentPanel>

            <ContentPanel>
              <PanelHeader>
                <span className="text-xs font-medium text-[var(--foreground)]">
                  Remote · Device B (rev 13)
                </span>
              </PanelHeader>
              <PanelBody className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="con-del">Delete remote record</FieldLabel>
                  <Switch id="con-del" checked={remoteDeleted} onCheckedChange={setRemoteDeleted} />
                </div>
                {remoteDeleted ? (
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Authoritative remote tombstone active (CON-017).
                  </p>
                ) : (
                  <>
                    <FormField>
                      <FieldLabel htmlFor="con-rn">Remote name</FieldLabel>
                      <Input
                        id="con-rn"
                        value={remoteName}
                        onChange={(e) => setRemoteName(e.target.value)}
                      />
                    </FormField>
                    <FormField>
                      <FieldLabel htmlFor="con-rq">Remote quantity</FieldLabel>
                      <Input
                        id="con-rq"
                        type="number"
                        value={remoteQty}
                        onChange={(e) => setRemoteQty(e.target.value)}
                      />
                    </FormField>
                    <FormField>
                      <FieldLabel htmlFor="con-rp">Remote price</FieldLabel>
                      <Input
                        id="con-rp"
                        type="number"
                        value={remotePrice}
                        onChange={(e) => setRemotePrice(e.target.value)}
                      />
                    </FormField>
                  </>
                )}
              </PanelBody>
            </ContentPanel>
          </div>

          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Detection evidence &amp; classification
              </span>
            </PanelHeader>
            <PanelBody className="space-y-3">
              <KeyValueList
                items={[
                  { label: 'Outcome kind', value: detection.kind, mono: true },
                  { label: 'Classification', value: resultLabel, mono: true },
                  {
                    label: 'Causal relationship',
                    value: evidence?.causalRelationship ?? 'n/a',
                    mono: true,
                  },
                  {
                    label: 'Overlapping paths',
                    value:
                      evidence && evidence.overlappingFieldPaths.length > 0
                        ? evidence.overlappingFieldPaths.join(', ')
                        : 'none',
                    mono: true,
                  },
                  {
                    label: 'Evidence completeness',
                    value: evidence?.evidenceCompleteness ?? 'complete',
                    mono: true,
                  },
                  {
                    label: 'Retry disposition',
                    value: evidence?.retryDisposition ?? 'n/a',
                    mono: true,
                  },
                ]}
              />
              <p className="text-xs text-[var(--foreground-muted)]">
                {detection.kind === 'no-conflict'
                  ? detection.reason
                  : detection.kind === 'invalid-input'
                    ? detection.message
                    : detection.evidence.explanation}
              </p>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="resolve" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Inventory Conflict Resolution Preview (initial stock: 100 units)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              <KeyValueList
                items={[
                  { label: 'Decision kind', value: resolutionPreview.decision.kind, mono: true },
                  {
                    label: 'Proposed quantity',
                    value:
                      resolutionPreview.decision.kind === 'proposed' ||
                      resolutionPreview.decision.kind === 'no-change'
                        ? String(
                            resolutionPreview.decision.plan.proposedPayload?.['quantity'] ?? '—',
                          )
                        : '—',
                    mono: true,
                  },
                  {
                    label: 'Committed?',
                    value: 'false (isolated preview only)',
                    mono: true,
                  },
                  {
                    label: 'Explanation',
                    value:
                      resolutionPreview.decision.kind === 'proposed' ||
                      resolutionPreview.decision.kind === 'no-change'
                        ? resolutionPreview.decision.plan.explanation
                        : resolutionPreview.decision.kind === 'blocked'
                          ? resolutionPreview.decision.message
                          : resolutionPreview.decision.kind === 'manual-required'
                            ? resolutionPreview.decision.reasons.join(' ')
                            : resolutionPreview.decision.reason,
                  },
                ]}
              />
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
            </PanelBody>
          </ContentPanel>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Check</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Detail</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {resolutionPreview.validationFindings.map((f) => (
                <TableRow key={f.checkId}>
                  <TableCell className="text-xs font-medium">{f.label}</TableCell>
                  <TableCell>
                    <Badge
                      tone={
                        f.status === 'passed'
                          ? 'success'
                          : f.status === 'failed'
                            ? 'danger'
                            : 'warning'
                      }
                    >
                      {f.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">{f.message}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="merge">
          <VisualMergePanel />
        </TabsContent>

        <TabsContent value="registry">
          <Table>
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
                  <TableCell className="font-mono text-xs">{item.type}</TableCell>
                  <TableCell>
                    <Badge tone="neutral">{item.disposition}</Badge>
                  </TableCell>
                  <TableCell className="text-xs">{item.summary}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
