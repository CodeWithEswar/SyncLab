import { useMemo, useRef, useState } from 'react';
import type { OutboxStatus, QueueEventRecord } from '@synclab/core';
import {
  Badge,
  Button,
  Card,
  CopyableValue,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
  Input,
  KeyValueList,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ScrollArea,
  Select,
  SystemStateIllustration,
  Timestamp,
  Tooltip,
  useToast,
  type SyncLabIconName,
} from '@synclab/ui';
import { OUTBOX_STATE_META } from './scenarios';

export type InvariantStatus = 'not_checked' | 'passed' | 'failed';

export interface EventTimelineProps {
  readonly events: readonly QueueEventRecord[];
  readonly invariantStatus: InvariantStatus;
  readonly onInspectOperation?: (operationId: string) => void;
  readonly onViewDiagnostics?: () => void;
}

const EVENT_STATUS_FILTER = [
  { value: 'all', label: 'All states' },
  { value: 'pending', label: 'Pending' },
  { value: 'claimed', label: 'Claimed' },
  { value: 'in_flight', label: 'In flight' },
  { value: 'acknowledged', label: 'Acknowledged' },
  { value: 'retry_waiting', label: 'Retry waiting' },
  { value: 'outcome_unknown', label: 'Outcome unknown' },
  { value: 'conflict', label: 'Conflict' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'dead_letter', label: 'Dead letter' },
] as const;

const PAGE_SIZE = 15;

function eventIconAndTitle(evt: QueueEventRecord): {
  readonly icon: SyncLabIconName;
  readonly title: string;
} {
  switch (evt.toStatus) {
    case 'pending':
      return {
        icon: evt.fromStatus ? 'recovery' : 'add',
        title:
          evt.fromStatus === 'dead_letter'
            ? 'Dead-letter reprocessed'
            : evt.fromStatus === 'claimed'
              ? 'Claim recovered to pending'
              : 'Operation queued',
      };
    case 'claimed':
      return { icon: 'lock', title: 'Batch claimed' };
    case 'in_flight':
      return { icon: 'syncArrows', title: 'Dispatched in flight' };
    case 'acknowledged':
      return { icon: 'success', title: 'Receipt confirmed' };
    case 'retry_waiting':
      return { icon: 'replay', title: 'Retry scheduled' };
    case 'outcome_unknown':
      return { icon: 'warning', title: 'Outcome unknown' };
    case 'conflict':
      return { icon: 'conflict', title: 'Conflict detected' };
    case 'rejected':
      return { icon: 'error', title: 'Operation rejected' };
    case 'dead_letter':
      return { icon: 'alert', title: 'Moved to dead letter' };
  }
}

export function EventTimeline({
  events,
  invariantStatus,
  onInspectOperation,
  onViewDiagnostics,
}: EventTimelineProps) {
  const { notify } = useToast();
  const scrollTopRef = useRef<HTMLDivElement | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OutboxStatus>('all');
  const [actorFilter, setActorFilter] = useState<string>('all');
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const [clearedAtIds, setClearedAtIds] = useState<ReadonlySet<string>>(() => new Set());
  const [visibleLimit, setVisibleLimit] = useState(PAGE_SIZE);
  const [selectedEvent, setSelectedEvent] = useState<QueueEventRecord | null>(null);

  const visibleEvents = useMemo(
    () => (clearedAtIds.size === 0 ? events : events.filter((e) => !clearedAtIds.has(e.id))),
    [clearedAtIds, events],
  );

  const actorOptions = useMemo(() => {
    const actors = new Set<string>();
    for (const evt of visibleEvents) actors.add(evt.actor);
    return [
      { value: 'all', label: 'All actors' },
      ...[...actors].sort().map((actor) => ({ value: actor, label: actor })),
    ];
  }, [visibleEvents]);

  const activeFilterCount = (statusFilter !== 'all' ? 1 : 0) + (actorFilter !== 'all' ? 1 : 0);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleEvents.filter((evt) => {
      if (statusFilter !== 'all' && evt.toStatus !== statusFilter) return false;
      if (actorFilter !== 'all' && evt.actor !== actorFilter) return false;
      if (!q) return true;
      return (
        evt.operationId.toLowerCase().includes(q) ||
        evt.actor.toLowerCase().includes(q) ||
        evt.toStatus.toLowerCase().includes(q) ||
        (evt.reason?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [actorFilter, search, statusFilter, visibleEvents]);

  const displayed = filtered.slice(0, visibleLimit);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setActorFilter('all');
  };

  const handleCopyFiltered = () => {
    void navigator.clipboard?.writeText(JSON.stringify(filtered, null, 2));
    notify({
      title: 'Events copied',
      description: `${filtered.length} filtered transition(s) copied as JSON.`,
      variant: 'success',
    });
  };

  const handleClearView = () => {
    setClearedAtIds(new Set(events.map((e) => e.id)));
    notify({
      title: 'Timeline view cleared',
      description: 'Underlying queue operations and history remain intact.',
      variant: 'info',
    });
  };

  return (
    <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4">
      {/* Compact single-row header */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
            Event timeline
          </h2>
          <span className="font-mono text-xs text-[var(--foreground-subtle)] tabular-nums">
            {visibleEvents.length}
          </span>
          {invariantStatus === 'failed' ? (
            <Badge tone="danger" size="compact" className="shrink-0 whitespace-nowrap">
              Invariant issue
            </Badge>
          ) : null}
        </div>

        {/* Consolidated toolbar: Search + Filter Popover + Auto-scroll toggle + Overflow menu */}
        <div className="flex w-full min-w-0 flex-nowrap items-center gap-1.5 sm:w-auto">
          <Input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search events…"
            aria-label="Filter timeline events"
            className="h-8 min-w-0 flex-1 sm:w-44 sm:flex-none"
          />

          <Popover>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="sm"
                aria-label="Filter timeline"
                className="relative size-8 min-h-0 shrink-0 rounded-full border border-[var(--border)] bg-transparent text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="filter" size={14} />
                {activeFilterCount > 0 ? (
                  <span
                    aria-hidden="true"
                    className="absolute -top-0.5 -right-0.5 flex size-3.5 items-center justify-center rounded-full bg-[var(--primary)] font-mono text-[0.5625rem] font-bold text-[var(--primary-foreground)]"
                  >
                    {activeFilterCount}
                  </span>
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-64 space-y-3 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[var(--foreground)]">
                  Filter events
                </span>
                {activeFilterCount > 0 ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-[0.6875rem] font-medium text-[var(--interactive-foreground)] hover:underline"
                  >
                    Clear
                  </button>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <label className="text-[0.6875rem] text-[var(--foreground-muted)]">
                  Target state
                </label>
                <Select
                  aria-label="Filter events by target state"
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as 'all' | OutboxStatus)}
                  options={EVENT_STATUS_FILTER}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[0.6875rem] text-[var(--foreground-muted)]">Actor</label>
                <Select
                  aria-label="Filter events by actor"
                  value={actorFilter}
                  onValueChange={setActorFilter}
                  options={actorOptions}
                />
              </div>
            </PopoverContent>
          </Popover>

          <Tooltip
            content={
              autoScrollPaused
                ? 'Resume timeline auto-scroll'
                : 'Pause visual auto-scroll (queue engine keeps running)'
            }
          >
            <Button
              type="button"
              variant="icon"
              size="sm"
              aria-label={
                autoScrollPaused ? 'Resume timeline auto-scroll' : 'Pause timeline auto-scroll'
              }
              aria-pressed={autoScrollPaused}
              onClick={() => setAutoScrollPaused((p) => !p)}
              className="size-8 min-h-0 shrink-0 rounded-full border border-[var(--border)] bg-transparent text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <Icon name={autoScrollPaused ? 'play' : 'pause'} size={13} />
            </Button>
          </Tooltip>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="icon"
                size="sm"
                aria-label="More timeline actions"
                className="size-8 min-h-0 shrink-0 rounded-full text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="more" size={14} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[12.5rem]">
              <DropdownMenuItem
                disabled={visibleEvents.length === 0}
                onSelect={() => {
                  scrollTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                }}
              >
                <Icon name="chevronUp" size={14} />
                Jump to latest
              </DropdownMenuItem>
              <DropdownMenuItem disabled={filtered.length === 0} onSelect={handleCopyFiltered}>
                <Icon name="copy" size={14} />
                Copy filtered events
              </DropdownMenuItem>
              {onViewDiagnostics ? (
                <DropdownMenuItem onSelect={onViewDiagnostics}>
                  <Icon name="shield" size={14} />
                  View diagnostics
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem disabled={visibleEvents.length === 0} onSelect={handleClearView}>
                <Icon name="delete" size={14} />
                Clear timeline view
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Compact empty state using SyncLab's existing isometric 3D SVG */}
      {visibleEvents.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-1.5 border-t border-[var(--border)]/60 py-5 text-center">
          <SystemStateIllustration kind="empty-operations" size="sm" />
          <p className="text-xs font-semibold text-[var(--foreground)]">No events yet</p>
          <p className="max-w-xs text-xs text-[var(--foreground-muted)]">
            Run a scenario or add an operation to inspect execution events.
          </p>
          {clearedAtIds.size > 0 ? (
            <Button
              type="button"
              size="compact"
              variant="ghost"
              onClick={() => setClearedAtIds(new Set())}
              className="mt-1"
            >
              Restore hidden events
            </Button>
          ) : null}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-1.5 border-t border-[var(--border)]/60 py-5 text-center">
          <SystemStateIllustration kind="no-search-results" size="sm" />
          <p className="text-xs font-semibold text-[var(--foreground)]">No matching events</p>
          <p className="text-xs text-[var(--foreground-muted)]">
            No recorded transitions match the active filters.
          </p>
          <Button type="button" size="compact" variant="outline" onClick={clearFilters}>
            Clear filters
          </Button>
        </div>
      ) : (
        <ScrollArea className="max-h-80 border-t border-[var(--border)]/60 pt-2 pr-1">
          <div ref={scrollTopRef} />
          <ol className="relative space-y-0.5 pl-4 before:absolute before:top-2 before:bottom-2 before:left-[0.4375rem] before:w-px before:bg-[var(--border)]">
            {displayed.map((evt) => {
              const { icon, title } = eventIconAndTitle(evt);
              return (
                <li key={evt.id} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute top-2.5 -left-4 flex size-3.5 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)]"
                  >
                    <Icon name={icon} size={9} />
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedEvent(evt)}
                    className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-[var(--radius-navigation)] px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-xs font-medium text-[var(--foreground)]">{title}</span>
                      <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                        {evt.operationId.slice(0, 8)} · {evt.fromStatus ?? 'init'} → {evt.toStatus}
                      </span>
                    </div>
                    <Timestamp
                      value={evt.createdAt}
                      className="shrink-0 text-[0.6875rem] text-[var(--foreground-subtle)]"
                    />
                  </button>
                </li>
              );
            })}
          </ol>

          {filtered.length > visibleLimit ? (
            <div className="pt-2 text-center">
              <Button
                type="button"
                size="compact"
                variant="ghost"
                onClick={() => setVisibleLimit((n) => n + PAGE_SIZE)}
              >
                Show more ({filtered.length - visibleLimit} remaining)
              </Button>
            </div>
          ) : null}
        </ScrollArea>
      )}

      {/* Event Details Inspector Dialog */}
      <Dialog
        open={selectedEvent !== null}
        onOpenChange={(open) => !open && setSelectedEvent(null)}
      >
        <DialogContent
          title={selectedEvent ? eventIconAndTitle(selectedEvent).title : 'Event details'}
          description="Immutable transition metadata emitted by PersistentQueueEngine."
          className="w-[calc(100vw-2rem)] max-w-md"
        >
          {selectedEvent ? (
            <div className="space-y-4">
              <KeyValueList
                items={[
                  {
                    label: 'Event ID',
                    value: (
                      <CopyableValue
                        value={selectedEvent.id}
                        displayValue={`${selectedEvent.id.slice(0, 8)}…`}
                        label="Copy event ID"
                      />
                    ),
                  },
                  {
                    label: 'Operation ID',
                    value: (
                      <CopyableValue
                        value={selectedEvent.operationId}
                        displayValue={`${selectedEvent.operationId.slice(0, 8)}…`}
                        label="Copy operation ID"
                      />
                    ),
                  },
                  {
                    label: 'Transition',
                    value: `${selectedEvent.fromStatus ?? 'init'} → ${OUTBOX_STATE_META[selectedEvent.toStatus].label}`,
                    mono: true,
                  },
                  { label: 'Actor', value: selectedEvent.actor, mono: true },
                  {
                    label: 'Fencing token',
                    value: selectedEvent.fencingToken ? `#${selectedEvent.fencingToken}` : 'None',
                    mono: true,
                  },
                  {
                    label: 'Timestamp',
                    value: selectedEvent.createdAt,
                    mono: true,
                  },
                  ...(selectedEvent.reason
                    ? [{ label: 'Reason', value: selectedEvent.reason }]
                    : []),
                ]}
              />

              {onInspectOperation ? (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const opId = selectedEvent.operationId;
                      setSelectedEvent(null);
                      onInspectOperation(opId);
                    }}
                  >
                    Inspect operation
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
