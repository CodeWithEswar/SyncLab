import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Badge,
  Button,
  CopyableValue,
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogRawContent,
  DialogTitle,
  SegmentedControl,
  Drawer,
  DrawerContent,
  Icon,
  IconButton,
  Tooltip,
  cn,
} from '@synclab/ui';
import { CausalTimeline } from './CausalTimeline';
import type { IsometricDeviceKind } from './IsometricDeviceSvg';

export type CausalEventKind =
  'local' | 'send' | 'receive' | 'mutation' | 'commit' | 'conflict' | 'rejected';
export type CausalMessageStatus = 'delivered' | 'pending' | 'dropped';

export interface CausalGraphLane {
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string;
  readonly deviceKind: IsometricDeviceKind;
  readonly accent?: 'neutral' | 'blue' | 'emerald' | 'amber' | 'rose';
  readonly currentClockText?: string;
}

export interface CausalGraphEvent {
  readonly id: string;
  readonly laneId: string;
  readonly seq: number;
  readonly kind: CausalEventKind;
  readonly title: string;
  readonly clockText: string;
  readonly prevClockText?: string | null;
  readonly clockVersion: number | null;
  readonly timestamp?: string;
  readonly operationId?: string | null;
  readonly recordId?: string | null;
  readonly messageId?: string | null;
  readonly algorithm: 'vector' | 'lamport' | 'hlc' | 'project';
  readonly deliveryStatus?: CausalMessageStatus;
  readonly predecessors?: readonly string[];
  readonly detailNote?: string;
}

export interface CausalGraphEdge {
  readonly id: string;
  readonly fromEventId: string;
  readonly toEventId: string | null;
  readonly fromLaneId: string;
  readonly toLaneId: string;
  readonly status: CausalMessageStatus;
  readonly label?: string;
}

export interface CausalEventGraphProps {
  readonly lanes: readonly CausalGraphLane[];
  readonly events: readonly CausalGraphEvent[];
  readonly edges: readonly CausalGraphEdge[];
  readonly axisLabel: string;
  readonly selectedEventId?: string | null;
  readonly onSelectEvent?: (eventId: string | null) => void;
  readonly onNavigateTarget?: (target: 'operations' | 'conflicts' | 'devices' | 'storage') => void;
  readonly project?: boolean;
  readonly emptyAction?: ReactNode;
  readonly emptyTitle?: string;
  readonly emptyDescription?: string;
  readonly className?: string;
  readonly defaultView?: 'graph' | 'list';
}

function useIsCompactInspector(panelRef: RefObject<HTMLDivElement | null>): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 960px)').matches
      : false,
  );
  useEffect(() => {
    const el = panelRef.current;
    const mq =
      typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(max-width: 960px)')
        : null;
    const update = () => {
      const narrowWindow = mq?.matches ?? false;
      const narrowPanel = el ? el.clientWidth > 0 && el.clientWidth < 640 : false;
      setCompact(narrowWindow || narrowPanel);
    };
    update();
    mq?.addEventListener('change', update);
    const observer =
      el && typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    if (el && observer) observer.observe(el);
    return () => {
      mq?.removeEventListener('change', update);
      observer?.disconnect();
    };
  }, [panelRef]);
  return compact;
}

function eventTone(
  kind: CausalEventKind,
  status?: CausalMessageStatus,
): 'danger' | 'warning' | 'info' | 'success' | 'neutral' {
  if (kind === 'conflict' || kind === 'rejected' || status === 'dropped') return 'danger';
  if (status === 'pending') return 'warning';
  if (kind === 'send') return 'info';
  if (kind === 'receive' || kind === 'commit') return 'success';
  return 'neutral';
}

function EventDetails({
  event: event,
  lane: lane,
  onNavigateTarget,
}: {
  readonly event: CausalGraphEvent;
  readonly lane: CausalGraphLane | undefined;
  readonly onNavigateTarget: CausalEventGraphProps['onNavigateTarget'];
}) {
  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="break-words font-bold text-[var(--foreground)]">{event.title}</p>
          <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">
            {lane?.label ?? event.laneId} · Seq #{event.seq}
          </p>
        </div>
        <Badge tone={eventTone(event.kind, event.deliveryStatus)} size="sm">
          {event.deliveryStatus ?? event.kind}
        </Badge>
      </div>

      <dl className="grid grid-cols-2 gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 p-2.5">
        <div className="min-w-0">
          <dt className="text-xs uppercase tracking-wider text-[var(--foreground-muted)]">
            Algorithm
          </dt>
          <dd className="mt-0.5 font-mono font-medium text-[var(--foreground)]">
            {event.algorithm}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs uppercase tracking-wider text-[var(--foreground-muted)]">
            Clock version
          </dt>
          <dd className="mt-0.5 font-mono font-medium text-[var(--foreground)]">
            {event.clockVersion !== null ? `v${event.clockVersion}` : 'legacy'}
          </dd>
        </div>
        {event.prevClockText ? (
          <div className="col-span-2 min-w-0">
            <dt className="text-xs uppercase tracking-wider text-[var(--foreground-muted)]">
              Previous clock
            </dt>
            <dd className="mt-0.5 break-all font-mono text-xs text-[var(--foreground-secondary)]">
              {event.prevClockText}
            </dd>
          </div>
        ) : null}
        <div className="col-span-2 min-w-0">
          <dt className="text-xs uppercase tracking-wider text-[var(--foreground-muted)]">
            Resulting clock
          </dt>
          <dd className="mt-0.5 break-all font-mono text-xs font-medium text-[var(--foreground)]">
            {event.clockText}
          </dd>
        </div>
      </dl>

      {event.operationId ? (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="shrink-0 text-xs text-[var(--foreground-muted)]">Operation</span>
          <div className="min-w-0 max-w-[70%]">
            <CopyableValue value={event.operationId} />
          </div>
        </div>
      ) : null}
      {event.recordId ? (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="shrink-0 text-xs text-[var(--foreground-muted)]">Record</span>
          <div className="min-w-0 max-w-[70%]">
            <CopyableValue value={event.recordId} />
          </div>
        </div>
      ) : null}
      {event.messageId ? (
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="shrink-0 text-xs text-[var(--foreground-muted)]">Message</span>
          <div className="min-w-0 max-w-[70%]">
            <CopyableValue value={event.messageId} />
          </div>
        </div>
      ) : null}
      {event.timestamp ? (
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-[var(--foreground-muted)]">Recorded</span>
          <span className="font-mono text-xs text-[var(--foreground-secondary)]">
            {new Date(event.timestamp).toLocaleTimeString()}
          </span>
        </div>
      ) : null}
      {event.predecessors && event.predecessors.length > 0 ? (
        <div className="space-y-1">
          <p className="text-xs uppercase tracking-wider text-[var(--foreground-muted)]">
            Causal predecessors
          </p>
          <div className="flex flex-wrap gap-1">
            {event.predecessors.map((pid) => (
              <Badge key={pid} tone="neutral" size="sm">
                {pid}
              </Badge>
            ))}
          </div>
        </div>
      ) : null}
      {event.detailNote ? (
        <p className="leading-relaxed text-[var(--foreground-muted)]">{event.detailNote}</p>
      ) : null}

      {onNavigateTarget && event.algorithm === 'project' ? (
        <div className="flex flex-wrap gap-1.5 border-t border-[var(--border)] pt-2.5">
          {event.kind === 'conflict' ? (
            <Button size="sm" variant="secondary" onClick={() => onNavigateTarget('conflicts')}>
              <Icon name="conflict" size={13} />
              Conflicts
            </Button>
          ) : null}
          {event.operationId ? (
            <Button size="sm" variant="secondary" onClick={() => onNavigateTarget('operations')}>
              <Icon name="queue" size={13} />
              Operations
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

export function CausalEventGraph({
  lanes,
  events,
  edges,
  axisLabel,
  selectedEventId,
  onSelectEvent,
  onNavigateTarget,
  emptyTitle = 'No causal events yet',
  emptyDescription = 'Add a local event or send a message to start the timeline.',
  emptyAction,
  project = false,
  className,
  defaultView = 'graph',
}: CausalEventGraphProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const mobile = useIsCompactInspector(panelRef);
  const [internalId, setInternalId] = useState<string | null>(null);
  const [view, setView] = useState(defaultView);
  const [isometric, setIsometric] = useState(true);
  const [zoom, setZoom] = useState(100);
  const [fullscreen, setFullscreen] = useState(false);
  const expandButton = useRef<HTMLButtonElement>(null);
  const origin = useRef<HTMLButtonElement | null>(null);
  const sorted = useMemo(() => [...events].sort((a, b) => a.seq - b.seq), [events]);
  const byLane = useMemo(() => new Map(lanes.map((lane) => [lane.id, lane])), [lanes]);
  const selection = selectedEventId === undefined ? internalId : selectedEventId;
  const index = sorted.findIndex((event) => event.id === selection);
  const selected = sorted[index];
  const paired = selected?.messageId
    ? sorted.find((event) => event.messageId === selected.messageId && event.id !== selected.id)
    : undefined;

  function select(id: string | null, button?: HTMLButtonElement) {
    if (button) origin.current = button;
    setInternalId(id);
    onSelectEvent?.(id);
    if (!id) {
      const target = origin.current?.isConnected ? origin.current : expandButton.current;
      target?.focus({ preventScroll: true });
    }
  }

  const details = selected && (
    <>
      <div className="mb-3 flex items-center justify-between gap-1">
        <span className="font-mono text-xs text-[var(--foreground-muted)]">
          #{selected.seq} / {sorted.length}
        </span>
        <div className="flex items-center">
          <IconButton
            aria-label="Previous event"
            icon={<Icon name="arrowLeft" />}
            disabled={index <= 0}
            onClick={() => select(sorted[index - 1]?.id ?? null)}
          />
          <IconButton
            aria-label="Next event"
            icon={<Icon name="arrowRight" />}
            disabled={index >= sorted.length - 1}
            onClick={() => select(sorted[index + 1]?.id ?? null)}
          />
          {!mobile && (
            <IconButton
              aria-label="Close inspector"
              icon={<Icon name="close" />}
              onClick={() => select(null)}
            />
          )}
        </div>
      </div>
      <EventDetails
        event={selected}
        lane={byLane.get(selected.laneId)}
        onNavigateTarget={onNavigateTarget}
      />
      {paired && (
        <Button
          size="sm"
          variant="secondary"
          className="mt-3 w-full"
          onClick={() => select(paired.id)}
        >
          <Icon name="syncArrows" size={14} />
          Go to {paired.kind} #{paired.seq}
        </Button>
      )}
    </>
  );

  const panel = (
    <div
      ref={panelRef}
      className={cn('causal-graph', fullscreen && 'is-expanded', className)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && selected && !mobile) {
          e.preventDefault();
          select(null);
        }
      }}
    >
      <div className="causal-toolbar">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="inline-flex items-center gap-2 text-sm font-bold">
            <Icon name="workflow" size={17} /> Causal event graph
          </h2>
          <span className="text-xs text-[var(--foreground-muted)] tabular-nums">
            {sorted.length} {sorted.length === 1 ? 'event' : 'events'} ·{' '}
            {project
              ? `${lanes.length} ${lanes.length === 1 ? 'replica' : 'replicas'}`
              : `${edges.length} ${edges.length === 1 ? 'message' : 'messages'}`}
          </span>
        </div>
        <div className="causal-toolbar-controls">
          <SegmentedControl<'graph' | 'list'>
            aria-label="Visualization mode"
            value={view}
            onValueChange={setView}
            options={[
              { value: 'graph', label: 'Graph' },
              { value: 'list', label: 'List' },
            ]}
          />
          {view === 'graph' && (
            <>
              <div className="causal-toolbar-icons">
                <Tooltip
                  content={isometric ? 'Use flat device icons' : 'Use isometric device icons'}
                >
                  <IconButton
                    aria-label="Isometric device icons"
                    aria-pressed={isometric}
                    icon={<Icon name={isometric ? 'cube' : 'layers'} size={15} />}
                    onClick={() => setIsometric((v) => !v)}
                  />
                </Tooltip>
                <IconButton
                  ref={expandButton}
                  aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen graph'}
                  icon={<Icon name={fullscreen ? 'close' : 'expand'} size={15} />}
                  onClick={() => setFullscreen(!fullscreen)}
                />
              </div>
              <div className="causal-zoom">
                <IconButton
                  aria-label="Zoom out"
                  disabled={zoom <= 80}
                  icon={<Icon name="minus" size={14} />}
                  onClick={() => setZoom((z) => z - 10)}
                />
                <Tooltip content="Reset zoom">
                  <button
                    type="button"
                    aria-label={`Reset zoom, ${zoom}%`}
                    className="causal-zoom-value cursor-pointer font-mono text-xs tabular-nums"
                    onClick={() => setZoom(100)}
                  >
                    {zoom}%
                  </button>
                </Tooltip>
                <IconButton
                  aria-label="Zoom in"
                  disabled={zoom >= 160}
                  icon={<Icon name="add" size={14} />}
                  onClick={() => setZoom((z) => z + 10)}
                />
              </div>
            </>
          )}
          {view !== 'graph' && (
            <IconButton
              ref={expandButton}
              aria-label={fullscreen ? 'Exit fullscreen' : 'Fullscreen graph'}
              icon={<Icon name={fullscreen ? 'close' : 'expand'} size={15} />}
              onClick={() => setFullscreen(!fullscreen)}
            />
          )}
        </div>
      </div>
      <div className="causal-body">
        {lanes.length === 0 ? (
          <div className="m-auto px-5 py-10 text-center">
            <Icon name="topology" size={24} className="mx-auto text-[var(--foreground-muted)]" />
            <p className="mt-3 text-sm font-bold">{emptyTitle}</p>
            <p className="mt-1 max-w-md text-xs text-[var(--foreground-muted)]">
              {emptyDescription}
            </p>
          </div>
        ) : view === 'graph' ? (
          <CausalTimeline
            lanes={lanes}
            events={sorted}
            edges={edges}
            axisLabel={axisLabel}
            isometric={isometric}
            zoom={zoom}
            selected={selected}
            paired={paired}
            onSelect={select}
            emptyTitle={emptyTitle}
            emptyDescription={emptyDescription}
            emptyAction={emptyAction}
            project={project}
            fullscreen={fullscreen}
          />
        ) : (
          <ol
            aria-label={axisLabel}
            className="scrollbar-premium min-w-0 flex-1 divide-y divide-[var(--border)] overflow-auto"
          >
            {sorted.length === 0 && (
              <li className="px-4 py-8 text-center text-xs text-[var(--foreground-muted)]">
                {emptyDescription}
              </li>
            )}
            {sorted.map((ev) => (
              <li key={ev.id}>
                <button
                  type="button"
                  aria-pressed={ev === selected}
                  ref={(el) => {
                    if (el && ev === selected && !mobile) el.scrollIntoView?.({ block: 'nearest' });
                  }}
                  className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-4 py-3 text-left text-xs hover:bg-[var(--surface-hover)] aria-pressed:bg-[var(--selected-background)]"
                  onClick={(e) => select(ev === selected ? null : ev.id, e.currentTarget)}
                >
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="font-mono text-[var(--foreground-muted)]">#{ev.seq}</span>
                    <strong className="truncate">{ev.title}</strong>
                    <span className="truncate">{byLane.get(ev.laneId)?.label}</span>
                    <Badge tone={eventTone(ev.kind, ev.deliveryStatus)} size="sm">
                      {ev.deliveryStatus ?? ev.kind}
                    </Badge>
                  </span>
                  <span className="break-all font-mono">{ev.clockText}</span>
                </button>
              </li>
            ))}
          </ol>
        )}
        {!mobile && selected && (
          <aside
            aria-label="Event inspector"
            className="scrollbar-premium w-[17rem] shrink-0 overflow-auto border-l border-[var(--border)] p-4"
          >
            {details}
          </aside>
        )}
      </div>
      {mobile && (
        <Drawer
          open={Boolean(selected)}
          onOpenChange={(open) => {
            if (!open) select(null);
          }}
        >
          <DrawerContent side="bottom" title="Event inspector" className="max-h-[80dvh]">
            {details}
          </DrawerContent>
        </Drawer>
      )}
    </div>
  );
  if (!fullscreen) return panel;
  return (
    <Dialog open onOpenChange={setFullscreen}>
      <DialogPortal>
        <DialogOverlay className="fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)]" />
        <DialogRawContent
          aria-describedby={undefined}
          className="fixed inset-1 z-[var(--z-modal)] outline-none sm:inset-4"
          onEscapeKeyDown={(e) => {
            if (selected) {
              e.preventDefault();
              select(null);
            }
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            expandButton.current?.focus();
          }}
        >
          <DialogTitle className="sr-only">Causal event graph</DialogTitle>
          {panel}
        </DialogRawContent>
      </DialogPortal>
    </Dialog>
  );
}
