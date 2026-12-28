import { useEffect, useMemo, useState } from 'react';
import {
  DOMAIN_CHAOS_ACTIONS,
  DOMAIN_CHAOS_ASSERTIONS,
  DOMAIN_TEMPLATES_V1,
  FinancialLedgerEngine,
  InventoryTransactionEngine,
  evaluateInventoryInvariants,
  evaluateLedgerInvariants,
  exportRecordsToCsv,
  formatMinorUnits,
  generateSyntheticDataset,
  parseCsvSafe,
  type DomainCommand,
  type DomainInvariantResult,
  type DomainType,
} from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  FieldLabel,
  FormField,
  Input,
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

const WS_ID = '11111111-1111-4111-8111-111111111111';
const PROJ_ID = '22222222-2222-4222-8222-222222222222';

function makeDomainCmd<T>(
  opId: string,
  domainType: DomainType,
  commandType: string,
  payload: T,
): DomainCommand<T> {
  return {
    commandId: `cmd_${opId}`,
    operationId: opId,
    workspaceId: WS_ID,
    projectId: PROJ_ID,
    deviceId: 'dev_studio',
    collectionId: `col_${domainType}`,
    domainType,
    commandType,
    schemaVersion: 1,
    payload,
    createdAt: '2026-12-28T12:00:00.000Z',
  };
}

function statusBadgeTone(
  status: DomainInvariantResult['status'] | string,
): 'success' | 'danger' | 'warning' | 'info' | 'neutral' {
  if (status === 'PASS' || status === 'accepted' || status === 'posted') return 'success';
  if (status === 'FAIL' || status === 'rejected') return 'danger';
  if (status === 'INCONCLUSIVE' || status === 'duplicate' || status === 'reversed')
    return 'warning';
  if (status === 'BLOCKED') return 'info';
  return 'neutral';
}

export default function DatasetStudioPage() {
  // --- Interactive Inventory Lab ---
  const [invOrder, setInvOrder] = useState<'alpha_first' | 'beta_first'>('alpha_first');
  const [invScenario, setInvScenario] = useState<'concurrent_valid' | 'oversell'>(
    'concurrent_valid',
  );
  const [invResult, setInvResult] = useState<{
    readonly finalOnHand: number;
    readonly alphaStatus: string;
    readonly betaStatus: string;
    readonly alphaReason: string | null;
    readonly betaReason: string | null;
    readonly movements: number;
    readonly invariants: readonly DomainInvariantResult[];
  } | null>(null);

  const runInventoryLab = (mode: 'concurrent_valid' | 'oversell' = invScenario) => {
    setInvScenario(mode);
    const engine = new InventoryTransactionEngine(false);
    engine.execute(
      makeDomainCmd('inv_open', 'inventory', 'inventory.receive', {
        productId: 'SKU-SENSOR-01',
        warehouseId: 'wh_main',
        quantity: 100,
      }),
    );
    const alphaQty = mode === 'oversell' ? 70 : 10;
    const betaQty = mode === 'oversell' ? 50 : 20;
    const first =
      invOrder === 'alpha_first'
        ? engine.execute(
            makeDomainCmd('inv_alpha', 'inventory', 'inventory.sell', {
              productId: 'SKU-SENSOR-01',
              warehouseId: 'wh_main',
              quantity: alphaQty,
            }),
          )
        : engine.execute(
            makeDomainCmd('inv_beta', 'inventory', 'inventory.sell', {
              productId: 'SKU-SENSOR-01',
              warehouseId: 'wh_main',
              quantity: betaQty,
            }),
          );
    const second =
      invOrder === 'alpha_first'
        ? engine.execute(
            makeDomainCmd('inv_beta', 'inventory', 'inventory.sell', {
              productId: 'SKU-SENSOR-01',
              warehouseId: 'wh_main',
              quantity: betaQty,
            }),
          )
        : engine.execute(
            makeDomainCmd('inv_alpha', 'inventory', 'inventory.sell', {
              productId: 'SKU-SENSOR-01',
              warehouseId: 'wh_main',
              quantity: alphaQty,
            }),
          );
    const alphaRes = invOrder === 'alpha_first' ? first : second;
    const betaRes = invOrder === 'alpha_first' ? second : first;
    setInvResult({
      finalOnHand: engine.getPosition('SKU-SENSOR-01', 'wh_main').onHand,
      alphaStatus: alphaRes.receipt.status,
      betaStatus: betaRes.receipt.status,
      alphaReason: alphaRes.receipt.reason,
      betaReason: betaRes.receipt.reason,
      movements: engine.listMovements().length,
      invariants: evaluateInventoryInvariants(engine),
    });
  };

  // --- Interactive Double-Entry Financial Ledger ---
  const [ledgerSummary, setLedgerSummary] = useState<{
    readonly cashFormatted: string;
    readonly escrowFormatted: string;
    readonly balanced: boolean;
    readonly retryStatus: string;
    readonly txCount: number;
    readonly reversed: boolean;
    readonly invariants: readonly DomainInvariantResult[];
  } | null>(null);

  const runLedgerDemo = (withReversal: boolean) => {
    const ledger = new FinancialLedgerEngine();
    ledger.registerAccount({
      accountId: 'cash',
      name: 'Operating Cash',
      currency: 'INR',
      kind: 'asset',
      allowNegativeBalance: false,
    });
    ledger.registerAccount({
      accountId: 'equity',
      name: 'Opening Equity',
      currency: 'INR',
      kind: 'equity',
      allowNegativeBalance: true,
    });
    ledger.registerAccount({
      accountId: 'escrow',
      name: 'Settlement Escrow',
      currency: 'INR',
      kind: 'asset',
      allowNegativeBalance: false,
    });
    ledger.post(
      makeDomainCmd('led_open', 'financial-ledger', 'ledger.opening-balance', {
        currency: 'INR',
        description: 'Opening ₹10,000.00',
        entries: [
          { accountId: 'cash', direction: 'debit', amountMinor: '1000000' },
          { accountId: 'equity', direction: 'credit', amountMinor: '1000000' },
        ],
      }),
    );
    const transferCmd = makeDomainCmd('led_trf_1000', 'financial-ledger', 'ledger.transfer', {
      currency: 'INR',
      description: 'Transfer ₹1,000.00',
      entries: [
        { accountId: 'escrow', direction: 'debit' as const, amountMinor: '100000' },
        { accountId: 'cash', direction: 'credit' as const, amountMinor: '100000' },
      ],
    });
    const posted = ledger.post(transferCmd);
    // Simulate lost response retry with identical operationId:
    const retried = ledger.post(transferCmd);
    if (withReversal && posted.transaction) {
      ledger.reverse({
        commandId: 'cmd_rev_demo',
        operationId: 'led_rev_demo',
        workspaceId: WS_ID,
        projectId: PROJ_ID,
        deviceId: 'dev_studio',
        collectionId: 'col_ledger',
        originalTransactionId: posted.transaction.transactionId,
        reason: 'Manual reversal demo',
        reversedAt: '2026-12-28T12:05:00.000Z',
      });
    }
    const trial = ledger.computeTrialBalance('INR');
    setLedgerSummary({
      cashFormatted: formatMinorUnits(ledger.getAccount('cash')?.balanceMinor ?? '0', 'INR'),
      escrowFormatted: formatMinorUnits(ledger.getAccount('escrow')?.balanceMinor ?? '0', 'INR'),
      balanced: trial.balanced,
      retryStatus: retried.receipt.status,
      txCount: ledger.listTransactions().length,
      reversed: withReversal,
      invariants: evaluateLedgerInvariants(ledger, 'INR'),
    });
  };

  // --- Synthetic Data Generator & Safe CSV Preview ---
  const [genDomain, setGenDomain] = useState<DomainType>('inventory');
  const [genSeed, setGenSeed] = useState('synclab-2026');
  const [genSearch, setGenSearch] = useState('');
  const [csvInput, setCsvInput] = useState(
    'sku,name,qty\nSKU-01,"Sensor, Pro",15\nSKU-02,"=SUM(A1)",3',
  );

  const [generated, setGenerated] = useState<{
    readonly configFingerprint: string;
    readonly records: readonly Record<string, unknown>[];
  }>({ configFingerprint: '', records: [] });

  useEffect(() => {
    let cancelled = false;
    void generateSyntheticDataset({
      domainType: genDomain,
      seed: genSeed,
      count: 6,
      schemaVersion: 1,
      includeEdgeCases: true,
    }).then((res) => {
      if (!cancelled) {
        setGenerated({
          configFingerprint: res.configFingerprint,
          records: res.records,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [genDomain, genSeed]);

  const filteredRecords = useMemo(() => {
    const q = genSearch.trim().toLowerCase();
    if (!q) return generated.records;
    return generated.records.filter((r) => JSON.stringify(r).toLowerCase().includes(q));
  }, [generated.records, genSearch]);

  const csvCheck = useMemo(() => parseCsvSafe(csvInput), [csvInput]);
  const csvSafeExport = useMemo(() => {
    const first = generated.records[0];
    return first ? exportRecordsToCsv(generated.records.slice(0, 2), Object.keys(first)) : '';
  }, [generated.records]);

  return (
    <PageLayout>
      <PageHeader
        title="Dataset & Transaction Studio"
        description="Dynamic schemas, immutable inventory movements, exact BigInt double-entry ledger, synthetic datasets, and domain invariants."
      />

      <Alert
        tone="warning"
        title="Laboratory Simulation Notice"
        description="All inventory and financial ledger engines run in an educational laboratory context only. No real banking, payment, or production ERP guarantees apply (DATA-033)."
      />

      <Tabs defaultValue="inventory">
        <TabsList aria-label="Dataset Studio sections">
          <TabsTrigger value="overview">Templates</TabsTrigger>
          <TabsTrigger value="inventory">Inventory Lab</TabsTrigger>
          <TabsTrigger value="ledger">Financial Ledger</TabsTrigger>
          <TabsTrigger value="synthetic">Synthetic &amp; Import</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4 pt-4">
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {DOMAIN_TEMPLATES_V1.map((tpl) => (
              <ContentPanel key={tpl.templateId}>
                <PanelHeader>
                  <div>
                    <h2 className="text-sm font-medium text-[var(--foreground)]">{tpl.name}</h2>
                    <p className="text-xs text-[var(--foreground-muted)]">
                      {`v${tpl.version} · ${tpl.conflictStrategy}`}
                    </p>
                  </div>
                </PanelHeader>
                <PanelBody className="space-y-2 text-xs text-[var(--foreground-muted)]">
                  <p>{tpl.description}</p>
                  <div className="flex flex-wrap gap-1">
                    {tpl.supportedCommands.slice(0, 3).map((cmd) => (
                      <Badge key={cmd} tone="neutral">
                        {cmd}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-[11px]">{tpl.laboratoryOnlyNotice}</p>
                </PanelBody>
              </ContentPanel>
            ))}
          </div>
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-medium text-[var(--foreground)]">
                  Chaos Studio &amp; Playground Integration
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  {`${DOMAIN_CHAOS_ACTIONS.length} registered domain actions · ${DOMAIN_CHAOS_ASSERTIONS.length} invariant assertions`}
                </p>
              </div>
            </PanelHeader>
            <PanelBody className="flex flex-wrap gap-1.5">
              {DOMAIN_CHAOS_ASSERTIONS.map((a) => (
                <Badge key={a} tone="info">
                  {a}
                </Badge>
              ))}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="inventory" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-medium text-[var(--foreground)]">
                  Distributed Inventory Lab
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Initial stock: 100 units · Immutable movements with authoritative validation and
                  zero silent clamping.
                </p>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <FormField className="w-56">
                  <FieldLabel htmlFor="inv-order">Authoritative processing order</FieldLabel>
                  <Select
                    id="inv-order"
                    value={invOrder}
                    onValueChange={(val) =>
                      setInvOrder(val === 'beta_first' ? 'beta_first' : 'alpha_first')
                    }
                    options={[
                      { value: 'alpha_first', label: 'Alpha first, then Beta' },
                      { value: 'beta_first', label: 'Beta first, then Alpha' },
                    ]}
                  />
                </FormField>
                <Button size="sm" onClick={() => runInventoryLab('concurrent_valid')}>
                  Reconnect &amp; synchronize (10 / 20)
                </Button>
                <Button size="sm" variant="destructive" onClick={() => runInventoryLab('oversell')}>
                  Load concurrent overselling (70 / 50)
                </Button>
              </div>

              {invResult ? (
                <div className="space-y-3">
                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                      <span className="text-xs text-[var(--foreground-muted)]">
                        Authoritative stock
                      </span>
                      <p className="font-mono text-2xl font-semibold text-[var(--foreground)]">
                        {invResult.finalOnHand} units
                      </p>
                    </div>
                    <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                      <span className="text-xs text-[var(--foreground-muted)]">Device Alpha</span>
                      <div className="mt-1 flex items-center gap-2">
                        <Badge tone={statusBadgeTone(invResult.alphaStatus)}>
                          {invResult.alphaStatus}
                        </Badge>
                        {invResult.alphaReason ? (
                          <span className="text-xs text-[var(--foreground-muted)]">
                            {invResult.alphaReason}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                      <span className="text-xs text-[var(--foreground-muted)]">Device Beta</span>
                      <div className="mt-1 flex items-center gap-2">
                        <Badge tone={statusBadgeTone(invResult.betaStatus)}>
                          {invResult.betaStatus}
                        </Badge>
                        {invResult.betaReason ? (
                          <span className="text-xs text-[var(--foreground-muted)]">
                            {invResult.betaReason}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Invariant</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Actual</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {invResult.invariants.map((inv) => (
                        <TableRow key={inv.invariantId}>
                          <TableCell className="font-mono text-xs">{inv.invariantId}</TableCell>
                          <TableCell>
                            <Badge tone={statusBadgeTone(inv.status)}>{inv.status}</Badge>
                          </TableCell>
                          <TableCell className="text-xs">{inv.actual}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Run either scenario above to evaluate real movement logs and domain invariants.
                </p>
              )}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="ledger" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-medium text-[var(--foreground)]">
                  Exact Double-Entry Financial Ledger
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  BigInt minor units (INR scale 2, JPY scale 0, KWD scale 3) · Lost-ack idempotency
                  &amp; immutable compensating reversals.
                </p>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => runLedgerDemo(false)}>
                  Run ₹1,000 transfer + lost-ack retry
                </Button>
                <Button size="sm" variant="outline" onClick={() => runLedgerDemo(true)}>
                  Run transfer + compensating reversal
                </Button>
              </div>
              {ledgerSummary ? (
                <div className="space-y-3">
                  <div className="grid gap-3 md:grid-cols-4">
                    <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                      <span className="text-xs text-[var(--foreground-muted)]">Operating Cash</span>
                      <p className="font-mono text-lg font-semibold">
                        {ledgerSummary.cashFormatted}
                      </p>
                    </div>
                    <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                      <span className="text-xs text-[var(--foreground-muted)]">
                        Settlement Escrow
                      </span>
                      <p className="font-mono text-lg font-semibold">
                        {ledgerSummary.escrowFormatted}
                      </p>
                    </div>
                    <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                      <span className="text-xs text-[var(--foreground-muted)]">Retry outcome</span>
                      <div className="mt-1">
                        <Badge tone={statusBadgeTone(ledgerSummary.retryStatus)}>
                          {ledgerSummary.retryStatus}
                        </Badge>
                      </div>
                    </div>
                    <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                      <span className="text-xs text-[var(--foreground-muted)]">
                        Journal tx count
                      </span>
                      <p className="font-mono text-lg font-semibold">{ledgerSummary.txCount}</p>
                    </div>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Invariant</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Evidence</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ledgerSummary.invariants.map((inv) => (
                        <TableRow key={inv.invariantId}>
                          <TableCell className="font-mono text-xs">{inv.invariantId}</TableCell>
                          <TableCell>
                            <Badge tone={statusBadgeTone(inv.status)}>{inv.status}</Badge>
                          </TableCell>
                          <TableCell className="text-xs">{inv.actual}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="synthetic" className="space-y-4 pt-4">
          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-medium text-[var(--foreground)]">
                  Seeded Synthetic Data Generator
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  {`Deterministic fingerprint: ${generated.configFingerprint.slice(0, 16)}… · Synthetic @example.invalid domains only.`}
                </p>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <FormField className="w-52">
                  <FieldLabel htmlFor="gen-domain">Template domain</FieldLabel>
                  <Select
                    id="gen-domain"
                    value={genDomain}
                    onValueChange={(val) => setGenDomain(val as DomainType)}
                    options={DOMAIN_TEMPLATES_V1.map((t) => ({
                      value: t.templateId,
                      label: t.name,
                    }))}
                  />
                </FormField>
                <FormField className="w-44">
                  <FieldLabel htmlFor="gen-seed">Deterministic seed</FieldLabel>
                  <Input
                    id="gen-seed"
                    value={genSeed}
                    onChange={(e) => setGenSeed(e.target.value)}
                  />
                </FormField>
                <FormField className="w-52">
                  <FieldLabel htmlFor="gen-search">Filter generated rows</FieldLabel>
                  <Input
                    id="gen-search"
                    placeholder="Search records..."
                    value={genSearch}
                    onChange={(e) => setGenSearch(e.target.value)}
                  />
                </FormField>
              </div>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>ID</TableHead>
                    <TableHead>Payload Preview</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredRecords.map((r) => (
                    <TableRow key={String(r['id'])}>
                      <TableCell className="font-mono text-xs">
                        {String(r['id']).slice(0, 12)}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{JSON.stringify(r)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <div className="rounded border border-[var(--border)] bg-[var(--surface)] p-3">
                <p className="text-xs font-medium text-[var(--foreground)]">
                  Formula-Injection-Safe CSV Export Preview (DATA-023)
                </p>
                <pre className="mt-1 overflow-x-auto font-mono text-[11px] text-[var(--foreground-muted)]">
                  {csvSafeExport}
                </pre>
              </div>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <div>
                <h2 className="text-sm font-medium text-[var(--foreground)]">
                  Safe CSV Import Validator (RFC 4180)
                </h2>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Blocks oversized payloads, prototype keys, and malformed quoting before any
                  mutation.
                </p>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-2">
              <FormField>
                <FieldLabel htmlFor="csv-import-text">CSV input sample</FieldLabel>
                <Input
                  id="csv-import-text"
                  value={csvInput}
                  onChange={(e) => setCsvInput(e.target.value)}
                />
              </FormField>
              <p className="text-xs text-[var(--foreground-muted)]">
                Status:{' '}
                <Badge tone={csvCheck.ok ? 'success' : 'danger'}>
                  {csvCheck.ok ? `VALID (${csvCheck.rows.length} rows)` : 'REJECTED'}
                </Badge>
              </p>
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
