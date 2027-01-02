import { Badge, Card, Icon, Separator, Skeleton, cn, type SyncLabIconName } from '@synclab/ui';
import {
  deriveServerOpStatus,
  formatOperationStatusLabel,
  formatOperationTypeLabel,
  formatRelativeTime,
  formatShortId,
  operationStatusTone,
  type ProjectOperationSummary,
} from './operations-api';

function operationTypeIcon(type: ProjectOperationSummary['operationType']): SyncLabIconName {
  if (type === 'create') return 'add';
  if (type === 'update') return 'edit';
  return 'delete';
}

export interface OperationCardProps {
  readonly operation: ProjectOperationSummary;
  readonly deviceName: string | null;
  readonly onSelect: (operation: ProjectOperationSummary) => void;
  readonly className?: string;
}

/**
 * Dedicated mobile operation card displaying only verified authoritative fields
 * (zero fabricated attempt counts or placeholder values). Opens the shared adaptive
 * `OperationDetailSheet` on activation.
 */
export function OperationCard({
  operation,
  deviceName,
  onSelect,
  className,
}: OperationCardProps) {
  const derived = deriveServerOpStatus(operation);
  const resolvedDevice =
    deviceName ?? (operation.deviceId ? formatShortId(operation.deviceId) : '—');
  const revisionLabel = `${operation.baseRevision ?? '—'} → ${operation.resultRevision ?? '—'}`;
  const collectionLabel = operation.collectionName ?? operation.collectionSlug ?? null;

  return (
    <Card
      className={cn(
        'min-w-0 p-0 overflow-hidden transition-colors hover:border-[var(--border-strong)]',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onSelect(operation)}
        className="flex w-full min-w-0 flex-col gap-3 p-3.5 text-left transition-colors hover:bg-[var(--surface-hover)]/45 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
      >
        {/* Header: operation icon, title, short ID, chevron */}
        <div className="flex w-full min-w-0 items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              aria-hidden="true"
              className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--foreground-secondary)]"
            >
              <Icon name={operationTypeIcon(operation.operationType)} size={15} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                {formatOperationTypeLabel(operation.operationType)}
              </p>
              <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
                {formatShortId(operation.operationId)}
                {collectionLabel ? ` · ${collectionLabel}` : ''}
              </p>
            </div>
          </div>
          <Icon
            name="arrowRight"
            size={16}
            className="shrink-0 text-[var(--foreground-muted)]"
          />
        </div>

        {/* Status row */}
        <div className="flex w-full min-w-0 items-center justify-between gap-2">
          <Badge size="compact" tone={operationStatusTone(derived)} className="shrink-0 whitespace-nowrap">
            {formatOperationStatusLabel(derived)}
          </Badge>
          <span className="shrink-0 whitespace-nowrap font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
            {formatRelativeTime(operation.receivedAt)}
          </span>
        </div>

        <Separator />

        {/* Essential verified metadata */}
        <dl className="grid w-full min-w-0 grid-cols-2 gap-3 text-xs">
          <div className="min-w-0">
            <dt className="text-[0.6875rem] text-[var(--foreground-muted)]">Device</dt>
            <dd className="mt-0.5 truncate font-medium text-[var(--foreground)]">
              {resolvedDevice}
            </dd>
          </div>
          <div className="min-w-0 text-right">
            <dt className="text-[0.6875rem] text-[var(--foreground-muted)]">Revision</dt>
            <dd className="mt-0.5 font-mono font-medium text-[var(--foreground)] tabular-nums">
              {revisionLabel}
            </dd>
          </div>
        </dl>
      </button>
    </Card>
  );
}

export function OperationCardSkeleton({ count = 3 }: { readonly count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading operations">
      {Array.from({ length: count }).map((_, idx) => (
        <Card key={idx} className="space-y-3 p-3.5">
          <div className="flex items-center gap-2.5">
            <Skeleton className="size-8 shrink-0 rounded-[var(--radius-navigation)]" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-3.5 w-28" />
              <Skeleton className="h-3 w-36" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-3 w-14" />
          </div>
          <Separator />
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Skeleton className="h-3 w-12" />
              <Skeleton className="h-3.5 w-24" />
            </div>
            <div className="ml-auto space-y-1">
              <Skeleton className="ml-auto h-3 w-14" />
              <Skeleton className="ml-auto h-3.5 w-16" />
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
