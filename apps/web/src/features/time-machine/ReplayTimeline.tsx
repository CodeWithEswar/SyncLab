import {
  useCallback,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  formatVirtualTime,
  type ReplayEventV1,
  type ReplaySnapshotV1,
} from '@synclab/core';
import { Badge, Button, Icon, cn } from '@synclab/ui';

export interface ReplayTimelineProps {
  readonly events: readonly ReplayEventV1[];
  readonly snapshots: readonly ReplaySnapshotV1[];
  readonly sequence: number;
  /** Optional 0..1 interpolation toward the next event during active playback. */
  readonly segmentProgress?: number;
  readonly onSeek: (sequence: number) => void;
}

function categoryMeta(category: ReplayEventV1['category']): {
  label: string;
  dot: string;
  ring: string;
  stem: string;
} {
  switch (category) {
    case 'response_lost':
      return {
        label: 'Fault',
        dot: 'bg-[var(--danger)]',
        ring: 'ring-[var(--danger)]/35',
        stem: 'bg-[var(--danger)]/55',
      };
    case 'local_mutation':
      return {
        label: 'Mutation',
        dot: 'bg-[var(--warning)]',
        ring: 'ring-[var(--warning)]/35',
        stem: 'bg-[var(--warning)]/50',
      };
    case 'receipt_recovered':
    case 'sync_complete':
      return {
        label: 'Synced',
        dot: 'bg-[var(--success)]',
        ring: 'ring-[var(--success)]/35',
        stem: 'bg-[var(--success)]/50',
      };
    case 'dispatch':
      return {
        label: 'Dispatch',
        dot: 'bg-[var(--interactive-outline)]',
        ring: 'ring-[var(--interactive-outline)]/35',
        stem: 'bg-[var(--interactive-outline)]/50',
      };
    default:
      return {
        label: 'Init',
        dot: 'bg-[var(--foreground-muted)]',
        ring: 'ring-[var(--foreground-muted)]/30',
        stem: 'bg-[var(--border-strong)]',
      };
  }
}

function formatShortTime(ms: number): string {
  const clamped = Math.max(0, Math.floor(ms));
  const totalSec = Math.floor(clamped / 1_000);
  if (totalSec >= 3_600) {
    const hrs = Math.floor(totalSec / 3_600);
    const mins = Math.floor((totalSec % 3_600) / 60);
    return `${hrs}h ${String(mins).padStart(2, '0')}m`;
  }
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (totalSec >= 60) {
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  const tenths = Math.floor((clamped % 1_000) / 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

/**
 * Cinema-grade unified experiment timeline scrubber for Time Machine.
 * Combines a calibrated virtual-time ruler, floating hover preview,
 * vertical playhead needle, event stems, fault span bands, and
 * clickable snapshot diamonds on a single accessible surface.
 */
export function ReplayTimeline({
  events,
  snapshots,
  sequence,
  segmentProgress = 0,
  onSeek,
}: ReplayTimelineProps) {
  const [zoomed, setZoomed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverPct, setHoverPct] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const firstTime = events[0]?.virtualTimeMs ?? 0;
  const lastTime = events[events.length - 1]?.virtualTimeMs ?? firstTime;
  const totalSpan = Math.max(1, lastTime - firstTime);

  const getPositionPct = useCallback(
    (ev: ReplayEventV1, idx: number): number => {
      if (events.length <= 1) return 50;
      if (lastTime > firstTime) {
        return Math.max(0, Math.min(100, ((ev.virtualTimeMs - firstTime) / totalSpan) * 100));
      }
      return (idx / (events.length - 1)) * 100;
    },
    [events.length, firstTime, lastTime, totalSpan],
  );

  const findNearestIndexByClientX = useCallback(
    (clientX: number): { idx: number; pct: number } | null => {
      const el = trackRef.current;
      if (!el || events.length === 0) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return null;
      const rawPct = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < events.length; i += 1) {
        const ev = events[i];
        if (!ev) continue;
        const dist = Math.abs(getPositionPct(ev, i) - rawPct);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      return { idx: bestIdx, pct: rawPct };
    },
    [events, getPositionPct],
  );

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button[data-marker="true"]')) return;
    const hit = findNearestIndexByClientX(e.clientX);
    if (!hit) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    setHoverIdx(hit.idx);
    setHoverPct(hit.pct);
    const ev = events[hit.idx];
    if (ev) onSeek(ev.sequence);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const hit = findNearestIndexByClientX(e.clientX);
    if (!hit) return;
    setHoverIdx(hit.idx);
    setHoverPct(hit.pct);
    if (dragging) {
      const ev = events[hit.idx];
      if (ev) onSeek(ev.sequence);
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging) {
      setDragging(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore if capture already released.
      }
    }
  };

  const handlePointerLeave = () => {
    if (!dragging) {
      setHoverIdx(null);
      setHoverPct(null);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onSeek(Math.min(events.length, sequence + 1));
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onSeek(Math.max(1, sequence - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onSeek(1);
    } else if (e.key === 'End') {
      e.preventDefault();
      onSeek(events.length);
    }
  };

  if (events.length === 0) return null;

  const activeIdx = Math.max(
    0,
    events.findIndex((e) => e.sequence === sequence),
  );
  const activeEvent = events[activeIdx] ?? events[0];
  const nextEvent = events[activeIdx + 1];
  const basePct = activeEvent ? getPositionPct(activeEvent, activeIdx) : 0;
  const nextPct = nextEvent ? getPositionPct(nextEvent, activeIdx + 1) : basePct;
  const isAdvancing = segmentProgress > 0 && nextPct >= basePct;
  const playheadPct = isAdvancing
    ? basePct + (nextPct - basePct) * Math.max(0, Math.min(1, segmentProgress))
    : basePct;
  const hoverEvent = hoverIdx !== null ? events[hoverIdx] : undefined;
  const snapSeqSet = new Set(snapshots.map((s) => s.sequence));

  // Build 5 evenly spaced ruler tick marks
  const rulerTicks = [0, 25, 50, 75, 100].map((pct) => ({
    pct,
    label: formatShortTime(firstTime + (totalSpan * pct) / 100),
  }));

  // Fault spans (highlight intervals leading out of response_lost events)
  const faultSpans = events
    .map((ev, i) => {
      if (ev.category !== 'response_lost') return null;
      const start = getPositionPct(ev, i);
      const next = events[i + 1];
      const end = next ? getPositionPct(next, i + 1) : Math.min(100, start + 6);
      return { id: ev.eventId, left: start, width: Math.max(2, end - start) };
    })
    .filter((s): s is { id: string; left: number; width: number } => s !== null);

  // Clamp tooltip horizontal anchor so it never clips off either edge
  const clampedTooltipPct =
    hoverPct !== null ? Math.max(12, Math.min(88, hoverPct)) : 50;

  // Top telemetry strip: single balanced row on mobile & desktop
  return (
    <div className="space-y-2.5">
      <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2 text-[11px]">
        <div className="flex min-w-0 items-center gap-1.5">
          <div className="inline-flex min-w-0 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)]/40 px-2.5 py-0.5 font-mono tabular-nums">
            <span className="font-semibold text-[var(--foreground)]">
              {formatShortTime(activeEvent?.virtualTimeMs ?? 0)}
            </span>
            <span className="text-[var(--foreground-subtle)]">/</span>
            <span className="truncate text-[var(--foreground-muted)]">
              {formatShortTime(lastTime)}
            </span>
          </div>
          <Badge
            tone="neutral"
            size="sm"
            className="shrink-0 whitespace-nowrap font-mono tabular-nums"
          >
            {sequence}/{events.length}
          </Badge>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          <div className="hidden items-center gap-2.5 text-[var(--foreground-muted)] md:flex">
            <span className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-[var(--warning)]" aria-hidden="true" />
              Mutation
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-[var(--danger)]" aria-hidden="true" />
              Fault
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" />
              Synced
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rotate-45 rounded-[1px] bg-[var(--interactive-outline)]" aria-hidden="true" />
              Snapshot
            </span>
          </div>

          <Button
            type="button"
            variant="secondary"
            size="sm"
            aria-pressed={zoomed}
            className="h-7 shrink-0 gap-1 px-2.5 text-[11px]"
            onClick={() => setZoomed((z) => !z)}
          >
            <Icon name="search" size={12} />
            {zoomed ? '2×' : '1×'}
          </Button>
        </div>
      </div>

      {/* Unified interactive timeline stage */}
      <div className="scrollbar-premium overflow-x-auto rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)]/70">
        <div
          className={cn(
            'relative px-4 pt-9 pb-5 transition-all select-none sm:px-5',
            zoomed ? 'min-w-[180%] sm:min-w-[155%]' : 'w-full min-w-0',
          )}
        >
          {/* Floating hover / scrub preview pill */}
          {hoverEvent && hoverPct !== null ? (
            <div
              role="presentation"
              style={{ left: `calc(${clampedTooltipPct}% + 0px)` }}
              className="pointer-events-none absolute top-1.5 z-30 flex max-w-[230px] -translate-x-1/2 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--popover)] px-2.5 py-1 text-[10px] shadow-md"
            >
              <span
                className={cn('size-1.5 shrink-0 rounded-full', categoryMeta(hoverEvent.category).dot)}
                aria-hidden="true"
              />
              <span className="shrink-0 font-mono text-[var(--foreground-muted)] tabular-nums">
                #{hoverEvent.sequence} · {formatShortTime(hoverEvent.virtualTimeMs)}
              </span>
              <span className="truncate font-medium text-[var(--foreground)]">
                {hoverEvent.title}
              </span>
            </div>
          ) : null}

          {/* Unified scrub stage (non-interactive wrapper so role="slider" & marker buttons are siblings, never nested!) */}
          <div
            ref={trackRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerLeave}
            className={cn(
              'relative h-14 touch-none rounded-[var(--radius-navigation)]',
              dragging ? 'cursor-grabbing' : 'cursor-pointer',
            )}
          >
            {/* Dedicated accessible sibling slider control */}
            <div
              role="slider"
              tabIndex={0}
              aria-label="Timeline scrubber (event sequence)"
              aria-valuemin={1}
              aria-valuemax={events.length}
              aria-valuenow={sequence}
              aria-valuetext={
                activeEvent
                  ? `Event ${sequence} of ${events.length}: ${activeEvent.title} at ${formatVirtualTime(activeEvent.virtualTimeMs)}`
                  : undefined
              }
              onKeyDown={handleKeyDown}
              className="absolute inset-0 rounded-[var(--radius-navigation)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]"
            />

            {/* Ruler ticks & time labels (3 ticks on mobile to prevent collisions, 5 on sm+) */}
            <div className="pointer-events-none absolute inset-x-0 top-0 flex h-5 items-end">
              {rulerTicks.map((tick) => {
                const isIntermediate = tick.pct === 25 || tick.pct === 75;
                return (
                  <div
                    key={tick.pct}
                    style={{ left: `${tick.pct}%` }}
                    className={cn(
                      'absolute top-0 flex-col',
                      isIntermediate ? 'hidden sm:flex' : 'flex',
                      tick.pct === 0
                        ? 'items-start'
                        : tick.pct === 100
                          ? '-translate-x-full items-end'
                          : '-translate-x-1/2 items-center',
                    )}
                  >
                    <span className="whitespace-nowrap font-mono text-[9.5px] leading-none text-[var(--foreground-subtle)] tabular-nums">
                      {tick.label}
                    </span>
                    <span className="mt-1 h-1.5 w-px bg-[var(--border-strong)]/70" />
                  </div>
                );
              })}
            </div>

            {/* Secondary subtle minor ticks */}
            <div className="pointer-events-none absolute inset-x-0 top-4 flex justify-between px-0">
              {Array.from({ length: 17 }).map((_, idx) => (
                <span
                  key={idx}
                  className={cn(
                    'w-px bg-[var(--border)]',
                    idx % 4 === 0 ? 'h-2 opacity-0' : 'h-1.5 opacity-60',
                  )}
                />
              ))}
            </div>

            {/* Ghost hover vertical hairline */}
            {hoverPct !== null && !dragging ? (
              <div
                aria-hidden="true"
                style={{ left: `${hoverPct}%` }}
                className="pointer-events-none absolute top-5 bottom-1 z-10 w-px -translate-x-1/2 bg-[var(--foreground-muted)]/45"
              />
            ) : null}

            {/* Unified main track bar */}
            <div className="pointer-events-none absolute inset-x-0 top-9 h-2 -translate-y-1/2 overflow-hidden rounded-full bg-[var(--surface-elevated)] ring-1 ring-inset ring-[var(--border)]/80">
              {/* Fault window bands */}
              {faultSpans.map((span) => (
                <div
                  key={span.id}
                  aria-hidden="true"
                  style={{ left: `${span.left}%`, width: `${span.width}%` }}
                  className="absolute inset-y-0 bg-[var(--danger)]/35"
                />
              ))}

              {/* Active progress fill */}
              <div
                style={{ width: `${playheadPct}%` }}
                className={cn(
                  'h-full rounded-full bg-[var(--primary)]',
                  !dragging && !isAdvancing && 'transition-[width] duration-150 ease-out motion-reduce:transition-none',
                )}
              />
            </div>

            {/* Event pins & snapshot diamonds directly on the unified rail */}
            {events.map((ev, idx) => {
              const pct = getPositionPct(ev, idx);
              const isSnap = snapSeqSet.has(ev.sequence);
              const isCurrent = ev.sequence === sequence;
              const isPast = ev.sequence < sequence;
              const meta = categoryMeta(ev.category);

              return (
                <div
                  key={ev.eventId}
                  style={{ left: `${pct}%` }}
                  className="absolute top-9 z-20 -translate-x-1/2 -translate-y-1/2"
                >
                  {/* Vertical micro-stem for snapshots */}
                  {isSnap ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute bottom-1/2 left-1/2 h-3.5 w-px -translate-x-1/2 bg-[var(--interactive-outline)]/60"
                    />
                  ) : null}

                  <button
                    type="button"
                    data-marker="true"
                    aria-label={`Jump to event ${ev.sequence}: ${ev.title}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSeek(ev.sequence);
                    }}
                    onMouseEnter={() => {
                      setHoverIdx(idx);
                      setHoverPct(pct);
                    }}
                    onMouseLeave={() => {
                      if (!dragging) {
                        setHoverIdx(null);
                        setHoverPct(null);
                      }
                    }}
                    onFocus={() => {
                      setHoverIdx(idx);
                      setHoverPct(pct);
                    }}
                    onBlur={() => {
                      if (!dragging) {
                        setHoverIdx(null);
                        setHoverPct(null);
                      }
                    }}
                    className={cn(
                      'relative flex items-center justify-center cursor-pointer transition-transform duration-150 motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                      isSnap
                        ? cn(
                            'size-3.5 rotate-45 rounded-[2.5px] border-[1.5px] border-[var(--background)] bg-[var(--interactive-outline)] shadow-sm',
                            isCurrent
                              ? 'scale-125 ring-4 ring-[var(--interactive-outline)]/35'
                              : 'hover:scale-125',
                          )
                        : cn(
                            'rounded-full border-[1.5px] border-[var(--background)]',
                            meta.dot,
                            isCurrent
                              ? cn('size-4 scale-110 ring-4', meta.ring)
                              : isPast
                                ? 'size-2.5 opacity-95 hover:scale-125'
                                : 'size-2.5 opacity-85 hover:scale-125',
                          ),
                    )}
                  />
                </div>
              );
            })}

            {/* Vertical glowing playhead needle */}
            <div
              aria-hidden="true"
              style={{ left: `${playheadPct}%` }}
              className={cn(
                'pointer-events-none absolute top-4 bottom-0 z-20 flex -translate-x-1/2 flex-col items-center',
                !dragging && !isAdvancing && 'transition-[left] duration-150 ease-out motion-reduce:transition-none',
              )}
            >
              <span
                className={cn(
                  'h-2.5 w-2.5 rounded-full border-2 border-[var(--background)] bg-[var(--primary)] shadow-sm',
                  dragging && 'scale-125',
                )}
              />
              <span className="w-[1.5px] flex-1 bg-[var(--primary)]/85" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
