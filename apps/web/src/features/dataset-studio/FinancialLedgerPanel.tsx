import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  CURRENCY_SCALES,
  FinancialLedgerEngine,
  evaluateLedgerInvariants,
  formatMinorUnits,
  type DomainCommand,
  type DomainInvariantResult,
  type JournalTransactionRecord,
  type ManagedDeviceRecord,
} from '@synclab/core';
import {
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
  Icon,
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
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { postLedgerTransaction } from './datasets-api';

export type LedgerScenarioId = 'lost_ack_retry' | 'compensating_reversal' | 'insufficient_funds';

export interface LedgerLabState {
  readonly scenario: LedgerScenarioId;
  readonly currency: string;
  readonly cashFormatted: string;
  readonly escrowFormatted: string;
  readonly balanced: boolean;
  readonly retryStatus: string;
  readonly retryReason: string | null;
  readonly txCount: number;
  readonly transactions: readonly JournalTransactionRecord[];
  readonly invariants: readonly DomainInvariantResult[];
  readonly timeline: readonly {
    readonly id: string;
    readonly title: string;
    readonly detail: string;
    readonly tone: 'success' | 'warning' | 'danger' | 'info';
    readonly at: string;
  }[];
}

const LEDGER_SCENARIOS: readonly { value: LedgerScenarioId; label: string; hint: string }[] = [
  {
    value: 'lost_ack_retry',
    label: 'Transfer + lost-ack retry',
    hint: 'Replays the identical operationId to confirm zero double-posting.',
  },
  {
    value: 'compensating_reversal',
    label: 'Transfer + compensating reversal',
    hint: 'Reverses a posted transaction immutably with an offsetting journal.',
  },
  {
    value: 'insufficient_funds',
    label: 'Insufficient funds rejection',
    hint: 'Attempts to transfer more than available cash; rejected atomically.',
  },
];

function badgeTone(status: string): 'success' | 'danger' | 'warning' | 'info' | 'neutral' {
  if (status === 'PASS' || status === 'accepted' || status === 'posted') return 'success';
  if (status === 'FAIL' || status === 'rejected') return 'danger';
  if (status === 'duplicate' || status === 'reversed') return 'warning';
  return 'neutral';
}

export interface FinancialLedgerPanelProps {
  readonly apiBaseUrl?: string;
  readonly isCloudProject?: boolean;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly sourceDevice?: ManagedDeviceRecord | undefined;
  readonly result: LedgerLabState | null;
  readonly onResultChange: (next: LedgerLabState | null) => void;
}

export function FinancialLedgerPanel({
  apiBaseUrl,
  isCloudProject = false,
  workspaceId,
  projectId,
  sourceDevice,
  result,
  onResultChange,
}: FinancialLedgerPanelProps) {
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { identity, accessMode, getAccessToken } = useAuth();
  const cloudReady = Boolean(
    isCloudProject && accessMode === 'authenticated' && apiBaseUrl && workspaceId && projectId,
  );
  const [postingToDb, setPostingToDb] = useState(false);
  const [scenario, setScenario] = useState<LedgerScenarioId>(result?.scenario ?? 'lost_ack_retry');
  const [currency, setCurrency] = useState(result?.currency ?? 'INR');
  const [inspectTx, setInspectTx] = useState<JournalTransactionRecord | null>(null);

  const selectedMeta = LEDGER_SCENARIOS.find((s) => s.value === scenario);

  const runScenario = (overrideScenario?: LedgerScenarioId) => {
    const active = overrideScenario ?? scenario;
    const scale = CURRENCY_SCALES[currency] ?? 2;
    const mult = 10n ** BigInt(scale);
    const openingMinor = (10_000n * mult).toString();
    const transferMinor = ((active === 'insufficient_funds' ? 15_000n : 1_000n) * mult).toString();
    const nowIso = new Date().toISOString();

    const makeCmd = <T,>(opId: string, commandType: string, payload: T): DomainCommand<T> => ({
      commandId: `cmd_${opId}`,
      operationId: opId,
      workspaceId,
      projectId,
      deviceId: sourceDevice?.identity.deviceId ?? 'dev_studio',
      collectionId: 'col_ledger',
      domainType: 'financial-ledger',
      commandType,
      schemaVersion: 1,
      payload,
      createdAt: nowIso,
    });

    const ledger = new FinancialLedgerEngine();
    ledger.registerAccount({
      accountId: 'cash',
      name: 'Operating Cash',
      currency,
      kind: 'asset',
      allowNegativeBalance: false,
    });
    ledger.registerAccount({
      accountId: 'equity',
      name: 'Opening Equity',
      currency,
      kind: 'equity',
      allowNegativeBalance: true,
    });
    ledger.registerAccount({
      accountId: 'escrow',
      name: 'Settlement Escrow',
      currency,
      kind: 'asset',
      allowNegativeBalance: false,
    });

    ledger.post(
      makeCmd('led_open', 'ledger.opening-balance', {
        currency,
        description: `Opening ${formatMinorUnits(openingMinor, currency)}`,
        entries: [
          { accountId: 'cash', direction: 'debit', amountMinor: openingMinor },
          { accountId: 'equity', direction: 'credit', amountMinor: openingMinor },
        ],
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
        id: 'l-open',
        title: 'Opening balance posted',
        detail: `${formatMinorUnits(openingMinor, currency)} debited to Operating Cash.`,
        tone: 'info',
        at: nowIso,
      },
    ];

    const transferCmd = makeCmd('led_trf_1000', 'ledger.transfer', {
      currency,
      description: `Transfer ${formatMinorUnits(transferMinor, currency)}`,
      entries: [
        { accountId: 'escrow', direction: 'debit' as const, amountMinor: transferMinor },
        { accountId: 'cash', direction: 'credit' as const, amountMinor: transferMinor },
      ],
    });

    const posted = ledger.post(transferCmd);
    let retryStatus = posted.receipt.status;
    let retryReason = posted.receipt.reason;

    if (active === 'lost_ack_retry') {
      const retried = ledger.post(transferCmd);
      retryStatus = retried.receipt.status;
      retryReason = 'Replayed identical operationId without duplicating journal entries.';
      timeline.push(
        {
          id: 'l-post',
          title: 'Transfer committed',
          detail: `${formatMinorUnits(transferMinor, currency)} moved to Settlement Escrow.`,
          tone: 'success',
          at: nowIso,
        },
        {
          id: 'l-retry',
          title: 'Lost-ack retry intercepted',
          detail: `Replayed operationId led_trf_1000 → status "${retried.receipt.status}".`,
          tone: 'warning',
          at: nowIso,
        },
      );
    } else if (active === 'compensating_reversal' && posted.transaction) {
      const rev = ledger.reverse({
        commandId: 'cmd_rev_demo',
        operationId: 'led_rev_demo',
        workspaceId,
        projectId,
        deviceId: sourceDevice?.identity.deviceId ?? 'dev_studio',
        collectionId: 'col_ledger',
        originalTransactionId: posted.transaction.transactionId,
        reason: 'Manual reversal demo',
        reversedAt: nowIso,
      });
      retryStatus = rev.receipt.status;
      retryReason = `Compensating reversal created for ${posted.transaction.transactionId}.`;
      timeline.push(
        {
          id: 'l-post',
          title: 'Transfer committed',
          detail: `${posted.transaction.transactionId} posted immutably.`,
          tone: 'success',
          at: nowIso,
        },
        {
          id: 'l-rev',
          title: 'Compensating reversal posted',
          detail: `Original transaction marked "reversed"; history preserved.`,
          tone: 'warning',
          at: nowIso,
        },
      );
    } else {
      timeline.push({
        id: 'l-rej',
        title: 'Debit rejected atomically',
        detail: posted.receipt.reason ?? 'Account forbids negative balance.',
        tone: 'danger',
        at: nowIso,
      });
    }

    const trial = ledger.computeTrialBalance(currency);
    const invariants = evaluateLedgerInvariants(ledger, currency);
    timeline.push({
      id: 'l-inv',
      title: 'Trial balance verified',
      detail: `${trial.balanced ? 'Balanced' : 'Unbalanced'} · debits=${trial.totalDebitsMinor}, credits=${trial.totalCreditsMinor}`,
      tone: trial.balanced ? 'success' : 'danger',
      at: nowIso,
    });

    onResultChange({
      scenario: active,
      currency,
      cashFormatted: formatMinorUnits(ledger.getAccount('cash')?.balanceMinor ?? '0', currency),
      escrowFormatted: formatMinorUnits(ledger.getAccount('escrow')?.balanceMinor ?? '0', currency),
      balanced: trial.balanced,
      retryStatus,
      retryReason,
      txCount: ledger.listTransactions().length,
      transactions: ledger.listTransactions(),
      invariants,
      timeline,
    });
  };

  const handlePostLedgerToProject = async () => {
    if (!cloudReady || !apiBaseUrl || !result) return;
    setPostingToDb(true);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      const runTag = (result.timeline[0]?.at ?? '').replace(/[^0-9]/g, '').slice(0, 14);
      let posted = 0;
      let duplicates = 0;
      let rejected = 0;
      let lastError: string | null = null;

      for (const tx of result.transactions) {
        const opId = `led-${runTag}-${tx.operationId}`;
        try {
          const res = await postLedgerTransaction(apiBaseUrl, token, projectId, {
            workspaceId,
            operationId: opId,
            currency: tx.currency,
            description: tx.description,
            entries: tx.entries.map((e) => ({
              accountCode: e.accountId,
              accountName:
                e.accountId === 'cash'
                  ? 'Operating Cash'
                  : e.accountId === 'equity'
                    ? 'Opening Equity'
                    : e.accountId === 'escrow'
                      ? 'Settlement Escrow'
                      : e.accountId,
              accountKind: e.accountId === 'equity' ? 'equity' : 'asset',
              allowNegativeBalance: e.accountId === 'equity',
              direction: e.direction,
              amountMinor: e.amountMinor,
            })),
          });
          if (res.status === 'duplicate') duplicates += 1;
          else posted += 1;
        } catch (err) {
          rejected += 1;
          lastError = err instanceof Error ? err.message : 'Rejected by ledger constraint.';
        }
      }

      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.datasets.ledger(identity?.userId, workspaceId, projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: queryKeys.datasets.invariants(identity?.userId, workspaceId, projectId),
        }),
      ]);

      notify({
        title:
          posted > 0
            ? `Posted ${posted} journal transaction${posted === 1 ? '' : 's'} to PostgreSQL`
            : duplicates > 0
              ? `Already posted (${duplicates} duplicate${duplicates === 1 ? '' : 's'} skipped)`
              : 'No journal transactions posted',
        description:
          rejected > 0
            ? `${rejected} rejected (${lastError ?? 'constraint violation'}).`
            : 'Exact BigInt balances and immutable entries updated.',
        variant: rejected > 0 ? 'warning' : 'success',
      });
    } catch (err) {
      notify({
        title: 'Unable to post ledger transactions',
        description: err instanceof Error ? err.message : 'Storage unavailable.',
        variant: 'error',
      });
    } finally {
      setPostingToDb(false);
    }
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <Card className="flex w-full min-w-0 flex-col gap-2.5 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:flex-row sm:flex-nowrap sm:items-center sm:justify-between sm:p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 sm:w-64">
            <Select
              aria-label="Ledger scenario"
              value={scenario}
              onValueChange={(v) => setScenario(v as LedgerScenarioId)}
              options={LEDGER_SCENARIOS.map((o) => ({ value: o.value, label: o.label }))}
            />
          </div>
          <p className="min-w-0 text-xs text-[var(--foreground-muted)] sm:truncate">
            {selectedMeta?.hint ?? ''}
          </p>
        </div>

        <div className="flex w-full shrink-0 items-center gap-2 sm:w-auto">
          <div className="w-24 shrink-0">
            <Select
              aria-label="Currency"
              value={currency}
              onValueChange={setCurrency}
              options={Object.keys(CURRENCY_SCALES).map((code) => ({
                value: code,
                label: code,
              }))}
            />
          </div>
          <Button
            type="button"
            size="sm"
            className="flex-1 justify-center rounded-full whitespace-nowrap sm:flex-none"
            onClick={() => runScenario()}
          >
            <Icon name="play" size={13} />
            Run scenario
          </Button>
          {cloudReady && result ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              loading={postingToDb}
              loadingText="Posting…"
              className="shrink-0 rounded-full whitespace-nowrap"
              onClick={() => void handlePostLedgerToProject()}
            >
              <Icon name="database" size={13} />
              Post to project
            </Button>
          ) : null}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="sm"
                aria-label="Ledger actions"
                className="size-9 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0"
              >
                <Icon name="more" size={15} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[12rem]">
              <DropdownMenuLabel>Execution</DropdownMenuLabel>
              <DropdownMenuItem onSelect={() => runScenario()}>
                <Icon name="refresh" size={14} />
                Run again
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={!result} onSelect={() => onResultChange(null)}>
                <Icon name="delete" size={14} />
                Reset scenario
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </Card>

      {/* 4 compact KPI cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Operating Cash</span>
          <span className="font-mono text-lg font-bold text-[var(--foreground)] tabular-nums sm:text-xl">
            {result ? result.cashFormatted : '—'}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Settlement Escrow</span>
          <span className="font-mono text-lg font-bold text-[var(--foreground)] tabular-nums sm:text-xl">
            {result ? result.escrowFormatted : '—'}
          </span>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Outcome</span>
          <div className="pt-0.5">
            {result ? (
              <Badge tone={badgeTone(result.retryStatus)} size="compact">
                {result.retryStatus}
              </Badge>
            ) : (
              <span className="font-mono text-lg font-bold text-[var(--foreground)]">—</span>
            )}
          </div>
        </Card>
        <Card className="flex flex-col gap-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Journal tx count</span>
          <span className="font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
            {result ? result.txCount : '—'}
          </span>
        </Card>
      </div>

      {!result ? (
        <Card className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] px-5 py-10 text-center">
          <SystemStateIllustration kind="empty-operations" size="sm" />
          <h2 className="text-sm font-semibold text-[var(--foreground)]">No ledger run yet</h2>
          <p className="max-w-sm text-xs text-[var(--foreground-muted)]">
            Uses exact BigInt minor units ({currency} scale {CURRENCY_SCALES[currency] ?? 2}). Click{' '}
            <strong>Run scenario</strong> to post balanced journal entries.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
          <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 xl:col-span-2">
            <ExpandableTable title={`Journal transactions (${result.transactions.length})`}>
              <Table className="min-w-[34rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Transaction</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Entries</TableHead>
                    <TableHead className="text-right">Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.transactions.map((tx) => (
                    <TableRow key={tx.transactionId}>
                      <TableCell className="font-mono text-xs whitespace-nowrap">
                        {tx.transactionId}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">{tx.description}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Badge
                          tone={badgeTone(tx.status)}
                          size="compact"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {tx.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        {tx.entries.length}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        <Button size="compact" variant="ghost" onClick={() => setInspectTx(tx)}>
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
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Domain invariants</h2>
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
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Execution timeline</h2>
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
      )}

      <Dialog open={inspectTx !== null} onOpenChange={(o) => !o && setInspectTx(null)}>
        <DialogContent
          title={inspectTx ? `Journal ${inspectTx.transactionId}` : 'Transaction details'}
          description="Immutable double-entry journal record (simulated laboratory currency)."
          className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg"
        >
          {inspectTx ? (
            <CodeBlock language="json" code={JSON.stringify(inspectTx, null, 2)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
