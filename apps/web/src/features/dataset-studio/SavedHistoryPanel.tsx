import { useQuery } from '@tanstack/react-query';
import { formatMinorUnits } from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Timestamp,
  Tooltip,
  cn,
} from '@synclab/ui';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useAuth } from '../auth/providers/AuthProvider';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import {
  fetchDatasetRuns,
  fetchInventoryMovements,
  fetchLedgerTransactions,
  fetchProjectInvariants,
} from './datasets-api';

export interface SavedHistoryPanelProps {
  readonly apiBaseUrl: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly isCloudProject: boolean;
}

/**
 * Displays authoritative PostgreSQL dataset runs, import jobs, immutable inventory
 * movements, exact BigInt journal postings, and live invariant evaluations for the
 * selected project (`DATA-001`, `DATA-026`, `DATA-031`).
 */
export function SavedHistoryPanel({
  apiBaseUrl,
  workspaceId,
  projectId,
  isCloudProject,
}: SavedHistoryPanelProps) {
  const { identity, accessMode, getAccessToken } = useAuth();
  const enabled = isCloudProject && accessMode === 'authenticated' && Boolean(workspaceId && projectId);

  const runsQuery = useQuery({
    queryKey: queryKeys.datasets.runs(identity?.userId, workspaceId, projectId),
    enabled,
    queryFn: async () => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return fetchDatasetRuns(apiBaseUrl, token, workspaceId, projectId);
    },
  });

  const inventoryQuery = useQuery({
    queryKey: queryKeys.datasets.inventory(identity?.userId, workspaceId, projectId),
    enabled,
    queryFn: async () => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return fetchInventoryMovements(apiBaseUrl, token, workspaceId, projectId);
    },
  });

  const ledgerQuery = useQuery({
    queryKey: queryKeys.datasets.ledger(identity?.userId, workspaceId, projectId),
    enabled,
    queryFn: async () => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return fetchLedgerTransactions(apiBaseUrl, token, workspaceId, projectId);
    },
  });

  const invariantsQuery = useQuery({
    queryKey: queryKeys.datasets.invariants(identity?.userId, workspaceId, projectId),
    enabled,
    queryFn: async () => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return fetchProjectInvariants(apiBaseUrl, token, workspaceId, projectId);
    },
  });

  if (!enabled) {
    return (
      <EmptyState
        titleAs="h2"
        icon="database"
        title="Sign in with a project to view persisted history"
        description="Laboratory previews stay isolated in browser memory. Persisted generation runs, import jobs, inventory movements, and double-entry ledger postings require an authenticated project scope."
      />
    );
  }

  const loading =
    runsQuery.isLoading ||
    inventoryQuery.isLoading ||
    ledgerQuery.isLoading ||
    invariantsQuery.isLoading;

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading persisted dataset history">
        <Skeleton className="h-24 w-full rounded-[var(--radius-card)]" />
        <Skeleton className="h-48 w-full rounded-[var(--radius-card)]" />
      </div>
    );
  }

  const storageOffline =
    runsQuery.data?.storageStatus === 'not_enabled_live' ||
    inventoryQuery.data?.storageStatus === 'not_enabled_live' ||
    ledgerQuery.data?.storageStatus === 'not_enabled_live';

  const refetchAll = () => {
    void runsQuery.refetch();
    void inventoryQuery.refetch();
    void ledgerQuery.refetch();
    void invariantsQuery.refetch();
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-4">
      <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
            Persisted history
          </h2>
          <span
            aria-label={storageOffline ? 'PostgreSQL unavailable' : 'Authoritative PostgreSQL'}
            title={storageOffline ? 'PostgreSQL unavailable' : 'Authoritative PostgreSQL'}
            className={cn(
              'size-2 shrink-0 rounded-full',
              storageOffline ? 'bg-[var(--warning)]' : 'bg-[var(--success)]',
            )}
          />
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Popover>
            <Tooltip content="Storage & invariants">
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label="View storage status and invariants"
                  className="size-8 min-h-0 shrink-0 rounded-full border border-[var(--border)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  <Icon name="info" size={14} />
                </Button>
              </PopoverTrigger>
            </Tooltip>
            <PopoverContent align="end" className="w-72 space-y-2.5 p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--foreground)]">Storage &amp; checks</span>
                <Badge
                  tone={storageOffline ? 'warning' : 'success'}
                  size="compact"
                  dot
                  className="shrink-0 whitespace-nowrap"
                >
                  {storageOffline ? 'Unavailable' : 'PostgreSQL live'}
                </Badge>
              </div>
              {invariantsQuery.data?.evaluations.length ? (
                <dl className="divide-y divide-[var(--border)] border-t border-[var(--border)] pt-1">
                  {invariantsQuery.data.evaluations.map((ev) => {
                    const shortLabel =
                      ev.invariantId === 'inventory.non_negative'
                        ? 'Inventory ≥ 0'
                        : ev.invariantId === 'ledger.balanced_trial_balance'
                          ? 'Ledger balanced'
                          : ev.invariantId;
                    return (
                      <div key={ev.invariantId} className="space-y-0.5 py-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <dt className="truncate font-medium text-[var(--foreground)]">
                            {shortLabel}
                          </dt>
                          <dd>
                            <Badge
                              tone={ev.status === 'PASS' ? 'success' : 'danger'}
                              size="compact"
                              className="font-mono"
                            >
                              {ev.status}
                            </Badge>
                          </dd>
                        </div>
                        <p className="text-[0.6875rem] text-[var(--foreground-muted)]">
                          {ev.actual}
                        </p>
                      </div>
                    );
                  })}
                </dl>
              ) : (
                <p className="text-[0.6875rem] text-[var(--foreground-muted)]">
                  No invariant evaluations available yet.
                </p>
              )}
            </PopoverContent>
          </Popover>

          <Tooltip content="Refresh persisted history">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={refetchAll}
              aria-label="Refresh persisted history"
              className="shrink-0 max-sm:size-8 max-sm:min-h-0 max-sm:gap-0 max-sm:rounded-full max-sm:p-0"
            >
              <Icon name="refresh" size={14} />
              <span className="hidden sm:inline">Refresh</span>
            </Button>
          </Tooltip>
        </div>
      </div>

      {storageOffline ? (
        <Alert
          tone="warning"
          title="Authoritative dataset storage not configured"
          description="Set DATABASE_URL on the API server to persist generation runs, import jobs, inventory movements, and double-entry ledger postings in PostgreSQL."
        />
      ) : null}

      {(runsQuery.error || inventoryQuery.error || ledgerQuery.error) && (
        <Alert
          tone="danger"
          title="Unable to load persisted history"
          description={
            (runsQuery.error ?? inventoryQuery.error ?? ledgerQuery.error)?.message ??
            'Request failed.'
          }
        />
      )}

      {/* Generation runs & import jobs */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <ExpandableTable
            title={`Generation runs (${runsQuery.data?.generationRuns.length ?? 0})`}
          >
            {runsQuery.data?.generationRuns.length ? (
              <Table className="min-w-[30rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Collection</TableHead>
                    <TableHead>Seed</TableHead>
                    <TableHead className="text-right">Rows</TableHead>
                    <TableHead className="text-right">Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runsQuery.data.generationRuns.map((r) => (
                    <TableRow key={r.runId}>
                      <TableCell className="text-xs font-medium">
                        {r.collectionName ?? r.collectionSlug ?? r.collectionId.slice(0, 8)}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{r.seed}</TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {r.actualCount}/{r.requestedCount}
                      </TableCell>
                      <TableCell className="text-right">
                        <Timestamp value={r.createdAt} mode="local" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-4 text-xs text-[var(--foreground-muted)]">
                No committed generation runs recorded yet. Preview stays isolated until you click{' '}
                <strong>Commit to project</strong> in Synthetic &amp; Import.
              </p>
            )}
          </ExpandableTable>
        </Card>

        <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <ExpandableTable title={`Import jobs (${runsQuery.data?.importJobs.length ?? 0})`}>
            {runsQuery.data?.importJobs.length ? (
              <Table className="min-w-[30rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Collection</TableHead>
                    <TableHead>Lifecycle</TableHead>
                    <TableHead className="text-right">Committed</TableHead>
                    <TableHead className="text-right">Created</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {runsQuery.data.importJobs.map((j) => (
                    <TableRow key={j.jobId}>
                      <TableCell className="text-xs font-medium">
                        {j.collectionName ?? j.collectionSlug ?? j.collectionId.slice(0, 8)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          tone={
                            j.lifecycle === 'committed'
                              ? 'success'
                              : j.lifecycle === 'partial'
                                ? 'warning'
                                : 'danger'
                          }
                          size="compact"
                        >
                          {j.lifecycle}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {j.committedCount}/{j.totalItems}
                      </TableCell>
                      <TableCell className="text-right">
                        <Timestamp value={j.createdAt} mode="local" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-4 text-xs text-[var(--foreground-muted)]">
                No CSV import jobs recorded yet.
              </p>
            )}
          </ExpandableTable>
        </Card>
      </div>

      {/* Persisted Inventory Movements & Financial Ledger */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <ExpandableTable
            title={`Persisted inventory movements (${inventoryQuery.data?.movements.length ?? 0})`}
          >
            {inventoryQuery.data?.movements.length ? (
              <Table className="min-w-[30rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Warehouse</TableHead>
                    <TableHead>Command</TableHead>
                    <TableHead className="text-right">Delta</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inventoryQuery.data.movements.map((m) => (
                    <TableRow key={m.movementId}>
                      <TableCell className="font-mono text-xs">{m.productId}</TableCell>
                      <TableCell className="font-mono text-xs">{m.warehouseId}</TableCell>
                      <TableCell>
                        <Badge tone="neutral" size="compact">
                          {m.commandType.replace('inventory.', '')}
                        </Badge>
                      </TableCell>
                      <TableCell
                        className={cn(
                          'text-right font-mono text-xs font-semibold tabular-nums',
                          m.quantityDelta > 0
                            ? 'text-[var(--success-foreground)]'
                            : 'text-[var(--danger-foreground)]',
                        )}
                      >
                        {m.quantityDelta > 0 ? `+${m.quantityDelta}` : m.quantityDelta}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-4 text-xs text-[var(--foreground-muted)]">
                No authoritative inventory movements saved yet.
              </p>
            )}
          </ExpandableTable>
        </Card>

        <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <ExpandableTable
            title={`Persisted journal transactions (${ledgerQuery.data?.transactions.length ?? 0})`}
            headerActions={
              ledgerQuery.data?.accounts.length ? (
                <Popover>
                  <Tooltip content="Account balances">
                    <PopoverTrigger asChild>
                      <Button
                        type="button"
                        variant="ghost"
                        size="compact"
                        aria-label="View ledger account balances"
                        className="size-8 min-h-0 shrink-0 rounded-[var(--radius-navigation)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                      >
                        <Icon name="info" size={15} />
                      </Button>
                    </PopoverTrigger>
                  </Tooltip>
                  <PopoverContent align="end" className="w-64 space-y-2 p-3 text-xs">
                    <p className="font-semibold text-[var(--foreground)]">Account balances</p>
                    <dl className="divide-y divide-[var(--border)]">
                      {ledgerQuery.data.accounts.map((a) => (
                        <div
                          key={a.accountId}
                          className="flex items-center justify-between gap-3 py-1.5"
                        >
                          <dt className="min-w-0 truncate text-[var(--foreground-muted)]">
                            {a.name || a.accountCode}
                          </dt>
                          <dd className="shrink-0 font-mono font-medium text-[var(--foreground)] tabular-nums">
                            {formatMinorUnits(a.balanceMinor, a.currency)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </PopoverContent>
                </Popover>
              ) : null
            }
          >
            {ledgerQuery.data?.transactions.length ? (
              <Table className="min-w-[30rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead>Description</TableHead>
                    <TableHead>Currency</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Posted</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ledgerQuery.data.transactions.map((t) => (
                    <TableRow key={t.transactionId}>
                      <TableCell className="text-xs font-medium">{t.description}</TableCell>
                      <TableCell className="font-mono text-xs">{t.currency}</TableCell>
                      <TableCell>
                        <Badge tone="success" size="compact">
                          {t.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Timestamp value={t.postedAt} mode="local" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <p className="py-4 text-xs text-[var(--foreground-muted)]">
                No authoritative double-entry ledger postings saved yet.
              </p>
            )}
          </ExpandableTable>
        </Card>
      </div>
    </div>
  );
}
