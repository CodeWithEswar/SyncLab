import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  Select,
  SystemStateIllustration,
  Timestamp,
  useToast,
  type SyncLabIconName,
} from '@synclab/ui';
import type { PushExecutionSummary, PushTimelineEntry } from '@synclab/core';
import { humanizeSyncLifecycle } from './sync-types';

export interface ExecutionTimelineProps {
  readonly runs: readonly PushExecutionSummary[];
  readonly selectedRunId: string | null;
  readonly onSelectRun: (runId: string) => void;
  readonly onClearHistory?: () => void;
}

type EventFilter = 'all' | 'warnings' | 'failures' | 'success';

const FILTER_OPTIONS = [
  { value: 'all', label: 'All events' },
  { value: 'success', label: 'Completed' },
  { value: 'warnings', label: 'Warnings & unknown' },
  { value: 'failures', label: 'Failures' },
] as const;

function describeEntry(entry: PushTimelineEntry): {
  readonly title: string;
  readonly icon: SyncLabIconName;
  readonly toneClass: string;
  readonly category: EventFilter;
} {
  const lower = entry.message.toLowerCase();
  if (lower.includes('lost') || (entry.stage !== 'reconciling' && lower.includes('unknown'))) {
    return {
      title: 'Response interrupted — awaiting confirmation',
      icon: 'warning',
      toneClass:
        'text-[var(--warning-foreground)] border-[var(--warning-border)] bg-[var(--warning-bg)]',
      category: 'warnings',
    };
  }
  switch (entry.stage) {
    case 'preparing':
      return {
        title: 'Preparing synchronization',
        icon: 'clock',
        toneClass:
          'text-[var(--foreground-muted)] border-[var(--border-strong)] bg-[var(--surface)]',
        category: 'all',
      };
    case 'claiming':
      return {
        title: 'Operations reserved',
        icon: 'queue',
        toneClass:
          'text-[var(--interactive-foreground)] border-[var(--interactive-outline)]/60 bg-[var(--surface)]',
        category: 'all',
      };
    case 'pushing':
      return {
        title: 'Sending changes',
        icon: 'syncArrows',
        toneClass:
          'text-[var(--interactive-foreground)] border-[var(--interactive-outline)]/60 bg-[var(--surface)]',
        category: 'all',
      };
    case 'reconciling':
      return {
        title: 'Checking server receipts',
        icon: 'check',
        toneClass:
          'text-[var(--success-foreground)] border-[var(--success-border)] bg-[var(--success-bg)]',
        category: 'success',
      };
    case 'completed':
      return {
        title: 'Synchronization completed',
        icon: 'success',
        toneClass:
          'text-[var(--success-foreground)] border-[var(--success-border)] bg-[var(--success-bg)]',
        category: 'success',
      };
    case 'offline':
      return {
        title: 'Transport offline',
        icon: 'warning',
        toneClass:
          'text-[var(--warning-foreground)] border-[var(--warning-border)] bg-[var(--warning-bg)]',
        category: 'warnings',
      };
    case 'blocked':
    case 'cancelled':
      return {
        title: entry.stage === 'blocked' ? 'Execution blocked' : 'Execution cancelled',
        icon: 'info',
        toneClass:
          'text-[var(--warning-foreground)] border-[var(--warning-border)] bg-[var(--warning-bg)]',
        category: 'warnings',
      };
    case 'failed':
      return {
        title: 'Request failed',
        icon: 'error',
        toneClass:
          'text-[var(--danger-foreground)] border-[var(--danger-border)] bg-[var(--danger-bg)]',
        category: 'failures',
      };
    default:
      return {
        title: entry.stage,
        icon: 'info',
        toneClass:
          'text-[var(--foreground-muted)] border-[var(--border-strong)] bg-[var(--surface)]',
        category: 'all',
      };
  }
}

export function ExecutionTimeline({
  runs,
  selectedRunId,
  onSelectRun,
  onClearHistory,
}: ExecutionTimelineProps) {
  const { notify } = useToast();
  const [filter, setFilter] = useState<EventFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const activeRun = runs.find((r) => r.runId === selectedRunId) ?? runs[0] ?? null;

  const filteredEntries = useMemo(() => {
    if (!activeRun) return [];
    if (filter === 'all') return activeRun.timeline;
    return activeRun.timeline.filter((e) => describeEntry(e).category === filter);
  }, [activeRun, filter]);

  const statusMeta = activeRun
    ? humanizeSyncLifecycle(activeRun.lifecycle, activeRun.unknownCount > 0)
    : humanizeSyncLifecycle('idle');

  const handleCopyDetails = async () => {
    if (!activeRun) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(activeRun, null, 2));
      notify({ title: 'Execution details copied', variant: 'success' });
    } catch {
      notify({ title: 'Clipboard unavailable', variant: 'warning' });
    }
  };

  return (
    <Card className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="text-sm font-semibold text-[var(--foreground)]">Execution timeline</h2>
          <Badge tone={statusMeta.tone} size="compact" className="shrink-0 whitespace-nowrap">
            {statusMeta.label}
          </Badge>
          {activeRun ? (
            <span className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
              {activeRun.totalDurationMs} ms
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {runs.length > 1 ? (
            <div className="w-[8.75rem]">
              <Select
                aria-label="Select execution run"
                value={activeRun?.runId ?? ''}
                onValueChange={onSelectRun}
                options={runs.map((r, i) => ({
                  value: r.runId,
                  label: `Run #${runs.length - i}`,
                }))}
              />
            </div>
          ) : null}

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="compact"
                aria-label="Timeline actions"
                className="size-8 min-h-0 rounded-full border border-[var(--border)] p-0 text-[var(--foreground-muted)] hover:text-[var(--foreground)]"
              >
                <Icon name="more" size={14} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[12rem]">
              {FILTER_OPTIONS.map((opt) => (
                <DropdownMenuItem key={opt.value} onSelect={() => setFilter(opt.value)}>
                  <span className="flex-1">{opt.label}</span>
                  {filter === opt.value ? <Icon name="check" size={14} /> : null}
                </DropdownMenuItem>
              ))}
              {activeRun ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => void handleCopyDetails()}>
                    <Icon name="copy" size={14} />
                    Copy run JSON
                  </DropdownMenuItem>
                </>
              ) : null}
              {onClearHistory && runs.length > 0 ? (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem destructive onSelect={onClearHistory}>
                    <Icon name="delete" size={14} />
                    Clear displayed history
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {!activeRun ? (
        <div className="flex flex-col items-center justify-center gap-2 py-6 text-center">
          <SystemStateIllustration kind="empty-operations" size="sm" />
          <p className="text-xs font-semibold text-[var(--foreground)]">No executions yet</p>
          <p className="max-w-xs text-xs text-[var(--foreground-muted)]">
            Queue a local record and run Sync now to trace each stage from reservation to receipt
            reconciliation.
          </p>
        </div>
      ) : filteredEntries.length === 0 ? (
        <p className="py-4 text-center text-xs text-[var(--foreground-muted)]">
          No events match the selected filter.
        </p>
      ) : (
        <ol className="relative space-y-3 pl-7 before:absolute before:top-3 before:bottom-3 before:left-[0.6875rem] before:w-px before:bg-[var(--border)]">
          {filteredEntries.map((entry) => {
            const meta = describeEntry(entry);
            const isOpen = expandedId === entry.id;
            return (
              <li key={entry.id} className="relative space-y-1.5">
                <span
                  aria-hidden="true"
                  className={`absolute top-0.5 -left-7 grid size-5 place-items-center rounded-full border ${meta.toneClass}`}
                >
                  <Icon name={meta.icon} size={11} />
                </span>

                <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => setExpandedId(isOpen ? null : entry.id)}
                      className="text-left text-xs font-semibold text-[var(--foreground)] transition-colors hover:text-[var(--interactive-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                    >
                      {meta.title}
                    </button>
                    <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                      {entry.message}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 font-mono text-[0.6875rem] text-[var(--foreground-subtle)] tabular-nums">
                    {entry.durationMs !== undefined ? <span>{entry.durationMs} ms</span> : null}
                    <Timestamp value={entry.timestamp} />
                  </div>
                </div>

                {isOpen ? (
                  <dl className="grid grid-cols-2 gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 p-2.5 font-mono text-[0.6875rem] sm:grid-cols-3">
                    <div>
                      <dt className="text-[var(--foreground-subtle)]">Stage</dt>
                      <dd className="text-[var(--foreground)]">{entry.stage}</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--foreground-subtle)]">Run ID</dt>
                      <dd className="text-[var(--foreground)]">{activeRun.runId.slice(0, 8)}</dd>
                    </div>
                    <div>
                      <dt className="text-[var(--foreground-subtle)]">Duration</dt>
                      <dd className="text-[var(--foreground)] tabular-nums">
                        {entry.durationMs !== undefined ? `${entry.durationMs} ms` : '—'}
                      </dd>
                    </div>
                  </dl>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
