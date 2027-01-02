import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  InventoryTransactionEngine,
  evaluateInventoryInvariants,
  exportRecordsToCsv,
  type DomainCommand,
  type DomainInvariantResult,
  type ManagedDeviceRecord,
  type StockMovementRecord,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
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
  Timestamp,
  cn,
  useToast,
} from '@synclab/ui';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useAuth } from '../auth/providers/AuthProvider';
import { DeviceArtwork } from '../devices/DeviceArtwork';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { executeInventoryMovement } from './datasets-api';

export type InventoryScenarioId =
  'concurrent_valid' | 'oversell' | 'duplicate_replay' | 'warehouse_transfer';

export interface InventoryLabState {
  readonly scenario: InventoryScenarioId;
  readonly order: 'alpha_first' | 'beta_first';
  readonly initialStock: number;
  readonly alphaQty: number;
  readonly betaQty: number;
  readonly sku: string;
  readonly finalOnHand: number;
  readonly destOnHand: number | null;
  readonly alphaStatus: string;
  readonly betaStatus: string;
  readonly alphaReason: string | null;
  readonly betaReason: string | null;
  readonly movements: readonly StockMovementRecord[];
  readonly invariants: readonly DomainInvariantResult[];
  readonly timeline: readonly {
    readonly id: string;
    readonly title: string;
    readonly detail: string;
    readonly tone: 'success' | 'warning' | 'danger' | 'info';
    readonly at: string;
  }[];
  readonly executedAt: string;
}

const SCENARIO_OPTIONS: readonly { value: InventoryScenarioId; label: string; hint: string }[] = [
  {
    value: 'concurrent_valid',
    label: 'Concurrent valid sales',
    hint: 'Two replicas sell within opening stock; both commit cleanly.',
  },
  {
    value: 'oversell',
    label: 'Concurrent overselling',
    hint: 'Combined sales exceed opening stock; second sale is rejected without clamping.',
  },
  {
    value: 'duplicate_replay',
    label: 'Duplicate delivery replay',
    hint: 'Replays the exact same operationId to verify idempotent receipt handling.',
  },
  {
    value: 'warehouse_transfer',
    label: 'Atomic warehouse transfer',
    hint: 'Moves stock from wh_main to wh_reserve while conserving total inventory.',
  },
];

function badgeTone(status: string): 'success' | 'danger' | 'warning' | 'info' | 'neutral' {
  if (status === 'PASS' || status === 'accepted') return 'success';
  if (status === 'FAIL' || status === 'rejected') return 'danger';
  if (status === 'duplicate' || status === 'NOT_EVALUATED') return 'warning';
  if (status === 'BLOCKED') return 'info';
  return 'neutral';
}

export interface InventoryLabPanelProps {
  readonly apiBaseUrl?: string;
  readonly isCloudProject?: boolean;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly sourceDevice?: ManagedDeviceRecord | undefined;
  readonly peerDevice?: ManagedDeviceRecord | undefined;
  readonly result: InventoryLabState | null;
  readonly onResultChange: (next: InventoryLabState | null) => void;
}

export function InventoryLabPanel({
  apiBaseUrl,
  isCloudProject = false,
  workspaceId,
  projectId,
  sourceDevice,
  peerDevice,
  result,
  onResultChange,
}: InventoryLabPanelProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { identity, accessMode, getAccessToken } = useAuth();
  const cloudReady = Boolean(
    isCloudProject && accessMode === 'authenticated' && apiBaseUrl && workspaceId && projectId,
  );
  const [savingToDb, setSavingToDb] = useState(false);
  const [scenario, setScenario] = useState<InventoryScenarioId>(
    result?.scenario ?? 'concurrent_valid',
  );
  const [order, setOrder] = useState<'alpha_first' | 'beta_first'>(result?.order ?? 'alpha_first');
  const [initialStock, setInitialStock] = useState(result?.initialStock ?? 100);
  const [alphaQty, setAlphaQty] = useState(10);
  const [betaQty, setBetaQty] = useState(20);
  const [sku, setSku] = useState(result?.sku ?? 'SKU-SENSOR-01');
  const [configOpen, setConfigOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [inspectMov, setInspectMov] = useState<StockMovementRecord | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const selectedMeta = SCENARIO_OPTIONS.find((o) => o.value === scenario);
  const alphaName = sourceDevice?.config.displayName ?? 'Example source';
  const betaName = peerDevice?.config.displayName ?? 'Example peer';

  const applyScenarioDefaults = (next: InventoryScenarioId) => {
    setScenario(next);
    if (next === 'concurrent_valid') {
      setInitialStock(100);
      setAlphaQty(10);
      setBetaQty(20);
    } else if (next === 'oversell') {
      setInitialStock(100);
      setAlphaQty(70);
      setBetaQty(50);
    } else if (next === 'duplicate_replay') {
      setInitialStock(100);
      setAlphaQty(25);
      setBetaQty(25);
    } else {
      setInitialStock(100);
      setAlphaQty(40);
      setBetaQty(0);
    }
  };

  const executeScenario = (override?: {
    scenario?: InventoryScenarioId;
    order?: 'alpha_first' | 'beta_first';
  }) => {
    const activeScenario = override?.scenario ?? scenario;
    const activeOrder = override?.order ?? order;
    const safeInit = Math.max(0, Math.min(1_000_000, Math.floor(initialStock || 0)));
    const safeAlpha = Math.max(1, Math.min(1_000_000, Math.floor(alphaQty || 1)));
    const safeBeta = Math.max(1, Math.min(1_000_000, Math.floor(betaQty || 1)));
    const safeSku = sku.trim() || 'SKU-SENSOR-01';
    const nowIso = new Date().toISOString();

    const makeCmd = <T,>(
      opId: string,
      commandType: string,
      payload: T,
      devId?: string,
    ): DomainCommand<T> => ({
      commandId: `cmd_${opId}`,
      operationId: opId,
      workspaceId,
      projectId,
      deviceId: devId ?? sourceDevice?.identity.deviceId ?? 'dev_source',
      collectionId: 'col_inventory',
      domainType: 'inventory',
      commandType,
      schemaVersion: 1,
      payload,
      createdAt: nowIso,
    });

    const engine = new InventoryTransactionEngine(false);
    engine.execute(
      makeCmd('inv_open', 'inventory.receive', {
        productId: safeSku,
        warehouseId: 'wh_main',
        quantity: safeInit,
        reason: 'opening_stock',
      }),
    );

    const timeline: {
      id: string;
      title: string;
      detail: string;
      tone: 'success' | 'warning' | 'danger' | 'info';
      at: string;
    }[] = [
      {
        id: 't-init',
        title: 'Opening stock received',
        detail: `${safeInit} units of ${safeSku} in wh_main.`,
        tone: 'info',
        at: nowIso,
      },
    ];

    let alphaStatus = 'accepted';
    let betaStatus = 'not_run';
    let alphaReason: string | null = null;
    let betaReason: string | null = null;
    let destOnHand: number | null = null;

    if (activeScenario === 'warehouse_transfer') {
      const trf = engine.execute(
        makeCmd('inv_transfer', 'inventory.transfer', {
          productId: safeSku,
          warehouseId: 'wh_main',
          destinationWarehouseId: 'wh_reserve',
          quantity: safeAlpha,
          reason: 'rebalance',
        }),
      );
      alphaStatus = trf.receipt.status;
      alphaReason = trf.receipt.reason;
      destOnHand = engine.getPosition(safeSku, 'wh_reserve').onHand;
      timeline.push({
        id: 't-trf',
        title:
          trf.receipt.status === 'accepted' ? 'Atomic transfer committed' : 'Transfer rejected',
        detail:
          trf.receipt.reason ??
          `Moved ${safeAlpha} units from wh_main to wh_reserve (conserved total: ${engine.getPosition(safeSku, 'wh_main').onHand + destOnHand}).`,
        tone: trf.receipt.status === 'accepted' ? 'success' : 'danger',
        at: nowIso,
      });
    } else if (activeScenario === 'duplicate_replay') {
      const cmd = makeCmd(
        'inv_dup_sale',
        'inventory.sell',
        { productId: safeSku, warehouseId: 'wh_main', quantity: safeAlpha, reason: 'order_sale' },
        sourceDevice?.identity.deviceId ?? 'dev_source',
      );
      const first = engine.execute(cmd);
      const replay = engine.execute(cmd);
      alphaStatus = first.receipt.status;
      alphaReason = first.receipt.reason;
      betaStatus = replay.receipt.status;
      betaReason = 'Idempotent replay matched existing operationId.';
      timeline.push(
        {
          id: 't-first',
          title: `Primary delivery (${alphaName})`,
          detail: `${first.receipt.status} · ${safeAlpha} units`,
          tone: first.receipt.status === 'accepted' ? 'success' : 'danger',
          at: nowIso,
        },
        {
          id: 't-replay',
          title: 'Duplicate delivery intercepted',
          detail: `Replayed operationId inv_dup_sale → status "${replay.receipt.status}" (stock deducted once).`,
          tone: 'warning',
          at: nowIso,
        },
      );
    } else {
      const sellAlpha = () =>
        engine.execute(
          makeCmd(
            'inv_alpha',
            'inventory.sell',
            { productId: safeSku, warehouseId: 'wh_main', quantity: safeAlpha, reason: 'sale' },
            sourceDevice?.identity.deviceId ?? 'dev_source',
          ),
        );
      const sellBeta = () =>
        engine.execute(
          makeCmd(
            'inv_beta',
            'inventory.sell',
            { productId: safeSku, warehouseId: 'wh_main', quantity: safeBeta, reason: 'sale' },
            peerDevice?.identity.deviceId ?? 'dev_peer',
          ),
        );
      const first = activeOrder === 'alpha_first' ? sellAlpha() : sellBeta();
      const second = activeOrder === 'alpha_first' ? sellBeta() : sellAlpha();
      const alphaRes = activeOrder === 'alpha_first' ? first : second;
      const betaRes = activeOrder === 'alpha_first' ? second : first;
      alphaStatus = alphaRes.receipt.status;
      betaStatus = betaRes.receipt.status;
      alphaReason = alphaRes.receipt.reason;
      betaReason = betaRes.receipt.reason;

      const firstName = activeOrder === 'alpha_first' ? alphaName : betaName;
      const secondName = activeOrder === 'alpha_first' ? betaName : alphaName;
      const firstQty = activeOrder === 'alpha_first' ? safeAlpha : safeBeta;
      const secondQty = activeOrder === 'alpha_first' ? safeBeta : safeAlpha;

      timeline.push(
        {
          id: 't-1',
          title: `${firstName} processed first (${firstQty} units)`,
          detail:
            first.receipt.reason ??
            `Accepted · Remaining ${engine.getPosition(safeSku, 'wh_main').onHand}`,
          tone: first.receipt.status === 'accepted' ? 'success' : 'danger',
          at: nowIso,
        },
        {
          id: 't-2',
          title: `${secondName} processed second (${secondQty} units)`,
          detail: second.receipt.reason ?? 'Accepted cleanly against remaining stock.',
          tone: second.receipt.status === 'accepted' ? 'success' : 'danger',
          at: nowIso,
        },
      );
    }

    const invariants = evaluateInventoryInvariants(engine);
    timeline.push({
      id: 't-inv',
      title: 'Domain invariants evaluated',
      detail: `${invariants.filter((i) => i.status === 'PASS').length}/${invariants.length} checks passed.`,
      tone: invariants.every((i) => i.status === 'PASS') ? 'success' : 'danger',
      at: nowIso,
    });

    onResultChange({
      scenario: activeScenario,
      order: activeOrder,
      initialStock: safeInit,
      alphaQty: safeAlpha,
      betaQty: safeBeta,
      sku: safeSku,
      finalOnHand: engine.getPosition(safeSku, 'wh_main').onHand,
      destOnHand,
      alphaStatus,
      betaStatus,
      alphaReason,
      betaReason,
      movements: engine.listMovements(),
      invariants,
      timeline,
      executedAt: nowIso,
    });
    setExportNotice(null);
  };

  const filteredMovements = useMemo(() => {
    const items = result?.movements ?? [];
    const q = search.trim().toLowerCase();
    return items.filter((m) => {
      if (statusFilter !== 'all' && m.commandType !== statusFilter) return false;
      if (!q) return true;
      return `${m.movementId} ${m.operationId} ${m.commandType} ${m.warehouseId} ${m.productId}`
        .toLowerCase()
        .includes(q);
    });
  }, [result?.movements, search, statusFilter]);

  const handleExportCsv = () => {
    if (!result?.movements.length) return;
    const csv = exportRecordsToCsv(
      result.movements.map((m) => ({ ...m })),
      [
        'movementId',
        'operationId',
        'commandType',
        'productId',
        'warehouseId',
        'quantityDelta',
        'createdAt',
      ],
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory-movements-${result.sku.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setExportNotice(`Exported ${result.movements.length} safe CSV movements.`);
  };

  const handlePersistMovements = async () => {
    if (!cloudReady || !apiBaseUrl || !result) return;
    setSavingToDb(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      const runTag = result.executedAt.replace(/[^0-9]/g, '').slice(0, 14);
      let saved = 0;
      let duplicates = 0;
      let rejected = 0;
      let lastError: string | null = null;

      // Persist opening stock + each accepted operation once via atomic server transactions.
      const seenTransfers = new Set<string>();
      for (const m of result.movements) {
        if (m.transferGroupId) {
          if (seenTransfers.has(m.transferGroupId)) continue;
          seenTransfers.add(m.transferGroupId);
        }
        const opId = `lab-${runTag}-${m.operationId}`;
        try {
          if (m.commandType === 'inventory.transfer') {
            const pair = result.movements.find(
              (other) =>
                other.transferGroupId === m.transferGroupId &&
                other.warehouseId !== m.warehouseId,
            );
            const source = m.quantityDelta < 0 ? m : (pair ?? m);
            const dest = m.quantityDelta > 0 ? m : pair;
            const res = await executeInventoryMovement(apiBaseUrl, token, projectId, {
              workspaceId,
              operationId: opId,
              commandType: 'inventory.transfer',
              productId: source.productId,
              warehouseId: source.warehouseId,
              ...(dest ? { destinationWarehouseId: dest.warehouseId } : {}),
              quantity: Math.abs(source.quantityDelta),
              reason: source.reason,
            });
            if (res.status === 'duplicate') duplicates += 1;
            else saved += 1;
          } else {
            const cmdType =
              m.commandType === 'inventory.receive' ||
              m.commandType === 'inventory.sell' ||
              m.commandType === 'inventory.adjust'
                ? m.commandType
                : 'inventory.adjust';
            const res = await executeInventoryMovement(apiBaseUrl, token, projectId, {
              workspaceId,
              operationId: opId,
              commandType: cmdType,
              productId: m.productId,
              warehouseId: m.warehouseId,
              quantity: Math.abs(m.quantityDelta),
              ...(cmdType === 'inventory.adjust'
                ? { adjustmentSign: m.quantityDelta < 0 ? 'decrease' : 'increase' }
                : {}),
              reason: m.reason,
            });
            if (res.status === 'duplicate') duplicates += 1;
            else saved += 1;
          }
        } catch (err) {
          rejected += 1;
          lastError = err instanceof Error ? err.message : 'Rejected by server constraint.';
        }
      }

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.datasets.inventory(identity?.userId, workspaceId, projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.datasets.invariants(identity?.userId, workspaceId, projectId),
        }),
      ]);

      notify({
        title:
          saved > 0
            ? `Saved ${saved} inventory movement${saved === 1 ? '' : 's'} to PostgreSQL`
            : duplicates > 0
              ? `Already saved (${duplicates} duplicate${duplicates === 1 ? '' : 's'} skipped)`
              : 'No movements saved',
        description:
          rejected > 0
            ? `${rejected} rejected (${lastError ?? 'constraint violation'}).`
            : 'Authoritative movement history and positions updated.',
        variant: rejected > 0 ? 'warning' : 'success',
      });
    } catch (err) {
      notify({
        title: 'Unable to save inventory movements',
        description: err instanceof Error ? err.message : 'Storage unavailable.',
        variant: 'error',
      });
    } finally {
      setSavingToDb(false);
    }
  };

  const acceptedCount = result
    ? [result.alphaStatus, result.betaStatus].filter((s) => s === 'accepted').length
    : null;
  const rejectedCount = result
    ? [result.alphaStatus, result.betaStatus].filter((s) => s === 'rejected').length
    : null;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      {/* Compact scenario control toolbar */}
      <Card className="flex w-full min-w-0 flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 sm:w-64">
            <Select
              aria-label="Inventory scenario"
              value={scenario}
              onValueChange={(v) => applyScenarioDefaults(v as InventoryScenarioId)}
              options={SCENARIO_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            />
          </div>
          <p className="min-w-0 text-xs text-[var(--foreground-muted)] sm:truncate">
            {selectedMeta?.hint ?? ''}
          </p>
        </div>

        <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
          <Button
            type="button"
            size="sm"
            className="flex-1 justify-center rounded-full whitespace-nowrap sm:flex-none"
            onClick={() => executeScenario()}
          >
            <Icon name="play" size={13} />
            Run scenario
          </Button>
          {cloudReady && result ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={savingToDb}
              loadingText="Saving…"
              className="shrink-0 rounded-full whitespace-nowrap"
              onClick={() => void handlePersistMovements()}
            >
              <Icon name="database" size={13} />
              Save to project
            </Button>
          ) : null}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Processing order"
                className="size-9 min-h-0 shrink-0 rounded-full p-0"
              >
                <Icon name="settings" size={14} />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 space-y-3 p-3.5 text-xs">
              <FormField>
                <FieldLabel htmlFor="inv-order">Authoritative processing order</FieldLabel>
                <Select
                  id="inv-order"
                  value={order}
                  onValueChange={(val) =>
                    setOrder(val === 'beta_first' ? 'beta_first' : 'alpha_first')
                  }
                  options={[
                    { value: 'alpha_first', label: `${alphaName} first, then ${betaName}` },
                    { value: 'beta_first', label: `${betaName} first, then ${alphaName}` },
                  ]}
                />
              </FormField>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() => setConfigOpen(true)}
              >
                Edit quantities &amp; SKU…
              </Button>
            </PopoverContent>
          </Popover>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="sm"
                aria-label="Inventory actions"
                className="size-9 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0"
              >
                <Icon name="more" size={15} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[13rem]">
              <DropdownMenuLabel>Execution</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => executeScenario()}>
                <Icon name="refresh" size={14} />
                Run again
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setConfigOpen(true)}>
                <Icon name="edit" size={14} />
                Configure scenario
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Export &amp; reset</DropdownMenuLabel>
              <DropdownMenuItem disabled={!result?.movements.length} onSelect={handleExportCsv}>
                <Icon name="download" size={14} />
                Export movements (CSV)
              </DropdownMenuItem>
              <DropdownMenuItem disabled={!result} onSelect={() => onResultChange(null)}>
                <Icon name="delete" size={14} />
                Reset scenario
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </Card>

      {exportNotice ? (
        <Alert tone="success" title="Export complete" description={exportNotice} />
      ) : null}

      {/* 4 compact KPI cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Initial stock</span>
          <span className="font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
            {result ? `${result.initialStock}` : `${initialStock}`}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Authoritative stock</span>
          <span className="font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
            {result ? `${result.finalOnHand} units` : '—'}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Accepted</span>
          <span className="font-mono text-2xl font-bold text-[var(--success-foreground)] tabular-nums">
            {acceptedCount ?? '—'}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Rejected</span>
          <span
            className={cn(
              'font-mono text-2xl font-bold tabular-nums',
              (rejectedCount ?? 0) > 0
                ? 'text-[var(--danger-foreground)]'
                : 'text-[var(--foreground)]',
            )}
          >
            {rejectedCount ?? '—'}
          </span>
        </Card>
      </div>

      {!result ? (
        <Card className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
          <SystemStateIllustration kind="empty-operations" size="sm" />
          <h2 className="text-sm font-semibold text-[var(--foreground)]">
            No scenario executed yet
          </h2>
          <p className="max-w-sm text-xs text-[var(--foreground-muted)]">
            Choose a scenario above and click <strong>Run scenario</strong> to evaluate immutable
            movement logs and domain invariants.
          </p>
        </Card>
      ) : (
        <>
          {/* Replica comparison cards */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[
              {
                title: alphaName,
                device: sourceDevice,
                role: 'Source replica',
                status: result.alphaStatus,
                qty: `${result.alphaQty} units`,
                reason: result.alphaReason,
              },
              {
                title: result.scenario === 'warehouse_transfer' ? 'wh_reserve' : betaName,
                device: result.scenario === 'warehouse_transfer' ? undefined : peerDevice,
                role:
                  result.scenario === 'warehouse_transfer'
                    ? 'Destination warehouse'
                    : result.scenario === 'duplicate_replay'
                      ? 'Idempotent replay'
                      : 'Peer replica',
                status: result.destOnHand !== null ? 'accepted' : result.betaStatus,
                qty:
                  result.destOnHand !== null
                    ? `${result.destOnHand} units on hand`
                    : `${result.betaQty} units`,
                reason: result.betaReason,
              },
            ].map((item) => (
              <Card
                key={item.role}
                className="flex min-w-0 items-start gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <div className="flex h-12 w-14 shrink-0 items-center justify-center rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/45 p-1">
                  {item.device ? (
                    <DeviceArtwork profile={item.device.config.profile} className="h-9 w-12" />
                  ) : (
                    <Icon name="storage" size={20} className="text-[var(--foreground-muted)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--foreground)]">
                      {item.title}
                    </span>
                    <Badge
                      tone={badgeTone(item.status)}
                      size="compact"
                      className="whitespace-nowrap"
                    >
                      {item.status}
                    </Badge>
                  </div>
                  <p className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
                    {item.role} · {item.qty}
                  </p>
                  {item.reason ? (
                    <p className="text-xs leading-relaxed text-[var(--foreground-secondary)]">
                      {item.reason}
                    </p>
                  ) : null}
                </div>
              </Card>
            ))}
          </div>

          {/* Movement history & invariants */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-2">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <Input
                  aria-label="Filter movements"
                  placeholder="Search movements…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="h-8 sm:max-w-xs"
                />
                <div className="w-full sm:w-44">
                  <Select
                    aria-label="Movement type filter"
                    value={statusFilter}
                    onValueChange={setStatusFilter}
                    options={[
                      { value: 'all', label: 'All types' },
                      { value: 'inventory.receive', label: 'Receive' },
                      { value: 'inventory.sell', label: 'Sell' },
                      { value: 'inventory.transfer', label: 'Transfer' },
                    ]}
                  />
                </div>
              </div>

              <ExpandableTable title={`Immutable movements (${filteredMovements.length})`}>
                <Table className="min-w-[36rem]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Movement</TableHead>
                      <TableHead>Command</TableHead>
                      <TableHead>Warehouse</TableHead>
                      <TableHead className="text-right">Delta</TableHead>
                      <TableHead className="text-right">Details</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredMovements.map((m) => (
                      <TableRow key={m.movementId}>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {m.movementId}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          <Badge
                            tone="neutral"
                            size="compact"
                            className="shrink-0 whitespace-nowrap"
                          >
                            {m.commandType.replace('inventory.', '')}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-xs whitespace-nowrap">
                          {m.warehouseId}
                        </TableCell>
                        <TableCell
                          className={cn(
                            'text-right font-mono text-xs font-semibold whitespace-nowrap tabular-nums',
                            m.quantityDelta > 0
                              ? 'text-[var(--success-foreground)]'
                              : 'text-[var(--danger-foreground)]',
                          )}
                        >
                          {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap">
                          <Button size="compact" variant="ghost" onClick={() => setInspectMov(m)}>
                            Inspect
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ExpandableTable>
            </Card>

            <div className="flex min-w-0 flex-col gap-4">
              <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Domain invariants
                </h2>
                <ul className="divide-y divide-[var(--border)] text-xs">
                  {result.invariants.map((inv) => (
                    <li key={inv.invariantId} className="space-y-1 py-2.5 first:pt-0 last:pb-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[0.6875rem] text-[var(--foreground)]">
                          {inv.invariantId}
                        </span>
                        <Badge
                          tone={badgeTone(inv.status)}
                          size="compact"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {inv.status}
                        </Badge>
                      </div>
                      <p className="text-[var(--foreground-muted)]">{inv.actual}</p>
                    </li>
                  ))}
                </ul>
              </Card>

              <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Execution timeline
                </h2>
                <ol className="space-y-2.5 text-xs">
                  {result.timeline.map((step, i) => (
                    <li
                      key={step.id}
                      className="relative grid grid-cols-[0.75rem_minmax(0,1fr)] gap-x-2.5"
                    >
                      <div className="relative flex justify-center" aria-hidden="true">
                        {i < result.timeline.length - 1 ? (
                          <span className="absolute top-3 bottom-[-0.75rem] w-px bg-[var(--border)]" />
                        ) : null}
                        <span
                          className={cn(
                            'mt-1 size-2 shrink-0 rounded-full',
                            step.tone === 'success'
                              ? 'bg-[var(--success)]'
                              : step.tone === 'danger'
                                ? 'bg-[var(--danger)]'
                                : step.tone === 'warning'
                                  ? 'bg-[var(--warning)]'
                                  : 'bg-[var(--interactive-outline)]',
                          )}
                        />
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-medium text-[var(--foreground)]">{step.title}</span>
                          <Timestamp
                            value={step.at}
                            mode="time"
                            className="shrink-0 text-[0.6875rem] text-[var(--foreground-muted)]"
                          />
                        </div>
                        <p className="text-[var(--foreground-muted)]">{step.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </Card>
            </div>
          </div>
        </>
      )}

      {/* Scenario configuration dialog */}
      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent
          title="Configure inventory scenario"
          description="Adjust opening stock, SKU, and per-replica quantities before running."
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-md"
          footer={
            <div className="flex w-full justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setConfigOpen(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setConfigOpen(false);
                  executeScenario();
                }}
              >
                Apply &amp; run
              </Button>
            </div>
          }
        >
          <div className="grid gap-3">
            <FormField>
              <FieldLabel htmlFor="inv-sku">Product SKU</FieldLabel>
              <Input id="inv-sku" value={sku} onChange={(e) => setSku(e.target.value)} />
            </FormField>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <FormField>
                <FieldLabel htmlFor="inv-init">Initial stock</FieldLabel>
                <Input
                  id="inv-init"
                  type="number"
                  min={0}
                  value={initialStock}
                  onChange={(e) => setInitialStock(Number(e.target.value))}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="inv-alpha">{alphaName} qty</FieldLabel>
                <Input
                  id="inv-alpha"
                  type="number"
                  min={1}
                  value={alphaQty}
                  onChange={(e) => setAlphaQty(Number(e.target.value))}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="inv-beta">{betaName} qty</FieldLabel>
                <Input
                  id="inv-beta"
                  type="number"
                  min={1}
                  value={betaQty}
                  onChange={(e) => setBetaQty(Number(e.target.value))}
                />
              </FormField>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Movement inspector dialog */}
      <Dialog open={inspectMov !== null} onOpenChange={(o) => !o && setInspectMov(null)}>
        <DialogContent
          title={inspectMov ? `Movement ${inspectMov.movementId}` : 'Movement details'}
          description="Immutable stock movement record emitted by InventoryTransactionEngine."
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg"
        >
          {inspectMov ? (
            <CodeBlock language="json" code={JSON.stringify(inspectMov, null, 2)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
