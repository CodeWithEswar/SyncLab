import {
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  cn,
  type SyncLabIconName,
} from '@synclab/ui';
import type { OutboxStatus } from '@synclab/core';
import { OUTBOX_STATE_META } from './scenarios';

export interface LifecycleInspectorProps {
  readonly countsByStatus: Readonly<Record<OutboxStatus, number>>;
  readonly selectedStatus?: 'all' | OutboxStatus;
  readonly onSelectStatus: (status: OutboxStatus) => void;
}

const PRIMARY_FLOW: readonly {
  readonly status: OutboxStatus;
  readonly icon: SyncLabIconName;
  readonly dotClass: string;
}[] = [
  { status: 'pending', icon: 'clock', dotClass: 'bg-[var(--foreground-subtle)]' },
  { status: 'claimed', icon: 'lock', dotClass: 'bg-[var(--info-foreground)]' },
  { status: 'in_flight', icon: 'syncArrows', dotClass: 'bg-[var(--info-foreground)]' },
  { status: 'acknowledged', icon: 'success', dotClass: 'bg-[var(--success-foreground)]' },
];

const BRANCH_FLOW: readonly {
  readonly status: OutboxStatus;
  readonly icon: SyncLabIconName;
}[] = [
  { status: 'retry_waiting', icon: 'replay' },
  { status: 'outcome_unknown', icon: 'warning' },
  { status: 'conflict', icon: 'conflict' },
  { status: 'rejected', icon: 'error' },
  { status: 'dead_letter', icon: 'alert' },
];

export function LifecycleInspector({
  countsByStatus,
  selectedStatus,
  onSelectStatus,
}: LifecycleInspectorProps) {
  const nonZeroBranches = BRANCH_FLOW.filter((item) => countsByStatus[item.status] > 0);
  const totalBranchCount = BRANCH_FLOW.reduce((sum, item) => sum + countsByStatus[item.status], 0);

  return (
    <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
            Operation lifecycle
          </h2>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="compact"
                aria-label="Operation lifecycle explanation"
                className="size-6 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="info" size={13} />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 space-y-2.5 p-3.5 text-xs">
              <p className="font-semibold text-[var(--foreground)]">Lifecycle states</p>
              <ul className="space-y-1.5 text-[var(--foreground-muted)]">
                {PRIMARY_FLOW.map(({ status }) => {
                  const meta = OUTBOX_STATE_META[status];
                  return (
                    <li key={status} className="leading-relaxed">
                      <span className="font-medium text-[var(--foreground)]">{meta.label}:</span>{' '}
                      {meta.description}
                    </li>
                  );
                })}
              </ul>
              <p className="border-t border-[var(--border)] pt-2 text-[0.6875rem] leading-relaxed text-[var(--foreground-subtle)]">
                Operations may branch into retry, unknown outcome, conflict, rejected, or dead
                letter states depending on delivery results. Select any state to filter the Outbox.
              </p>
            </PopoverContent>
          </Popover>
        </div>

        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="compact"
              variant="ghost"
              aria-label="Other lifecycle outcomes"
              className="h-7 shrink-0 rounded-full px-2.5 text-xs whitespace-nowrap text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              Other outcomes
              {totalBranchCount > 0 ? (
                <Badge tone="warning" size="compact" className="ml-1 tabular-nums">
                  {totalBranchCount}
                </Badge>
              ) : null}
              <Icon name="chevronDown" size={13} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-[13.5rem]">
            <DropdownMenuLabel>Branch outcomes</DropdownMenuLabel>
            {BRANCH_FLOW.map(({ status, icon }) => {
              const meta = OUTBOX_STATE_META[status];
              const count = countsByStatus[status];
              return (
                <DropdownMenuItem
                  key={status}
                  onSelect={() => onSelectStatus(status)}
                  className="justify-between"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <Icon name={icon} size={14} className="text-[var(--foreground-muted)]" />
                    <span className="truncate">{meta.label}</span>
                  </span>
                  <span className="font-mono text-xs text-[var(--foreground-subtle)] tabular-nums">
                    {count}
                  </span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Primary 4 states — restrained indicators, zero colored pills, zero truncated copy */}
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {PRIMARY_FLOW.map(({ status, dotClass }) => {
          const meta = OUTBOX_STATE_META[status];
          const count = countsByStatus[status];
          const isSelected = selectedStatus === status;
          return (
            <button
              key={status}
              type="button"
              title={meta.description}
              aria-label={`${meta.label}: ${count} operations. Filter Outbox.`}
              onClick={() => onSelectStatus(status)}
              className={cn(
                'flex min-w-0 flex-col gap-1.5 rounded-[var(--radius-panel)] border px-3 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                isSelected
                  ? 'border-[var(--border-strong)] bg-[var(--selected-background)]/40'
                  : 'border-[var(--border)] bg-[var(--surface-elevated)]/40 hover:bg-[var(--surface-hover)]',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-1.5 text-xs text-[var(--foreground-muted)]">
                  <span
                    aria-hidden="true"
                    className={cn('size-2 shrink-0 rounded-full', dotClass)}
                  />
                  <span className="truncate">{meta.label}</span>
                </span>
              </div>
              <span className="font-sans text-lg font-bold leading-none text-[var(--foreground)] tabular-nums">
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Surface non-zero actionable branch outcomes directly so failures are never hidden */}
      {nonZeroBranches.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border)]/70 pt-2.5">
          {nonZeroBranches.map(({ status, icon }) => {
            const meta = OUTBOX_STATE_META[status];
            const count = countsByStatus[status];
            return (
              <button
                key={status}
                type="button"
                onClick={() => onSelectStatus(status)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1 text-xs text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name={icon} size={13} className="text-[var(--warning-foreground)]" />
                <span>{meta.label}</span>
                <span className="font-mono font-semibold tabular-nums">{count}</span>
              </button>
            );
          })}
        </div>
      ) : null}
    </Card>
  );
}
