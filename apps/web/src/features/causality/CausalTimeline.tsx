import { DEVICE_COLORS } from './device-colors';
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Icon, IconButton, type SyncLabIconName } from '@synclab/ui';
import type { CausalGraphEdge, CausalGraphEvent, CausalGraphLane } from './CausalEventGraph';
import { IsometricDeviceSvg } from './IsometricDeviceSvg';

interface TimelineProps {
  readonly lanes: readonly CausalGraphLane[];
  readonly events: readonly CausalGraphEvent[];
  readonly edges: readonly CausalGraphEdge[];
  readonly axisLabel: string;
  readonly project: boolean;
  readonly fullscreen: boolean;
  readonly isometric: boolean;
  readonly zoom: number;
  readonly selected: CausalGraphEvent | undefined;
  readonly paired: CausalGraphEvent | undefined;
  readonly onSelect: (id: string | null, button: HTMLButtonElement) => void;
  readonly emptyTitle: string;
  readonly emptyDescription: string;
  readonly emptyAction: ReactNode;
}

const kinds = {
  local: ['Local', 'commit', 'neutral-foreground'],
  send: ['Send', 'externalLink', 'information-foreground'],
  receive: ['Receive', 'inbox', 'success-foreground'],
  pending: ['Pending', 'clock', 'warning-foreground'],
  dropped: ['Dropped', 'close', 'danger-foreground'],
  mutation: ['Mutation', 'edit', 'neutral-foreground'],
  commit: ['Applied', 'check', 'success-foreground'],
  conflict: ['Conflict', 'conflict', 'danger-foreground'],
  rejected: ['Rejected', 'error', 'danger-foreground'],
} as const satisfies Record<string, readonly [string, SyncLabIconName, string]>;

function eventKind(event: CausalGraphEvent) {
  return event.deliveryStatus === 'pending' || event.deliveryStatus === 'dropped'
    ? event.deliveryStatus
    : event.kind;
}

const ruler = 32;
const nodeWidth = 112;
interface Point {
  x: number;
  y: number;
}

function MessagePath({
  edge,
  start,
  end,
  targetY,
  arrow,
  highlight,
  scale,
  step,
}: {
  edge: CausalGraphEdge;
  start: Point;
  end: Point | undefined;
  targetY: number;
  arrow: string;
  highlight: boolean;
  scale: number;
  step: number;
}) {
  const x = start.x + (nodeWidth * scale) / 2;
  const y = start.y;
  if (edge.status !== 'delivered') {
    const color = `var(--${kinds[edge.status][2]})`;
    const tx = x + 22 * scale;
    const ty = y + Math.sign(targetY - y) * 32 * scale;
    return (
      <g stroke={color} fill="none" strokeWidth={1.75}>
        <path d={`M${x} ${y} Q${tx} ${y} ${tx} ${ty}`} strokeDasharray="4 3" />
        <circle cx={tx} cy={ty} r={6} fill="var(--surface)" />
        <path
          d={
            edge.status === 'dropped'
              ? `M${tx - 2.5} ${ty - 2.5}l5 5m0 -5l-5 5`
              : `M${tx} ${ty - 3}v3l2 1`
          }
        />
      </g>
    );
  }
  if (!end) return null;
  const ex = end.x - (nodeWidth * scale) / 2 - 3;
  const ey = end.y;
  const bend = (step - nodeWidth * scale) * 0.65;
  // Long delayed deliveries travel between rows until the receiver column.
  const channel = y + Math.sign(ey - y) * 40 * scale;
  const path =
    end.x - start.x > step * 1.5
      ? `M${x} ${y} C${x + bend} ${y} ${x} ${channel} ${x + bend} ${channel} H${ex - bend} C${ex} ${channel} ${ex - bend} ${ey} ${ex} ${ey}`
      : `M${x} ${y} C${x + bend} ${y} ${ex - bend} ${ey} ${ex} ${ey}`;
  return (
    <g>
      <path
        d={path}
        fill="none"
        stroke={`url(#${arrow}-flow)`}
        strokeWidth={highlight ? 3 : 2}
        markerEnd={`url(#${arrow})`}
      />
      <circle
        key={highlight ? 'focus' : 'initial'}
        r={3.5}
        fill="var(--foreground)"
        className="causal-packet"
        style={{ offsetPath: `path("${path}")` }}
      />
    </g>
  );
}

export function CausalTimeline({
  lanes,
  events,
  edges,
  axisLabel,
  project,
  fullscreen,
  isometric,
  zoom,
  selected,
  paired,
  onSelect,
  emptyTitle,
  emptyDescription,
  emptyAction,
}: TimelineProps) {
  const arrow = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const gutter = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [cursor, setCursor] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const frame = events.findIndex((ev) => ev.id === cursor);
  const current = events[frame];
  const active = selected ?? current;
  const hoverEvent = events.find((ev) => ev.id === hover);
  const focusMessage = active?.messageId ?? hoverEvent?.messageId;
  const scale = zoom / 100;
  const step = Math.max(
    176 * scale,
    Math.min(
      fullscreen ? Math.max(width / 5, 240 * scale) : 260 * scale,
      width / Math.max(1, events.length),
    ),
  );
  // Use deterministic zoom-scaled row height (no ResizeObserver height feedback loop / flicker).
  const row = fullscreen ? Math.round(124 * scale) : Math.round(88 * scale);
  const plotWidth = Math.max(width, step * events.length);
  const height = row * lanes.length;

  useLayoutEffect(() => {
    const el = viewport.current;
    const labels = gutter.current;
    if (!el || !labels) return;
    const measure = () => {
      const nextWidth = Math.max(0, el.clientWidth - labels.offsetWidth);
      setWidth((prev) => (Math.abs(prev - nextWidth) >= 2 ? nextWidth : prev));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    observer.observe(labels);
    return () => observer.disconnect();
  }, [fullscreen]);

  const laneLabels = useMemo(() => new Map(lanes.map((lane) => [lane.id, lane.label])), [lanes]);
  const rows = useMemo(
    () => new Map(lanes.map((lane, i) => [lane.id, (i + 0.5) * row])),
    [lanes, row],
  );
  const points = useMemo(() => {
    const map = new Map<string, Point>();
    events.forEach((event, i) => {
      const y = rows.get(event.laneId);
      if (y !== undefined) map.set(event.id, { x: (i + 0.5) * step, y });
    });
    return map;
  }, [events, rows, step]);

  useEffect(() => {
    if (!playing) return;
    const next = events[frame + 1];
    if (selected || !next || !current) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => setCursor(next.id), 1400);
    return () => window.clearTimeout(timer);
  }, [playing, selected, current, events, frame]);

  const lastId = events.at(-1)?.id;
  useEffect(() => {
    if (!lastId) setCursor(null);
  }, [lastId]);
  const previousTail = useRef(lastId);
  useLayoutEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const follow = !project && previousTail.current !== lastId;
    previousTail.current = lastId;
    const id = active?.id ?? (follow ? lastId : undefined);
    const point = id ? points.get(id) : undefined;
    if (!point) return;
    const margin = step / 2;
    if (point.x - margin < el.scrollLeft || point.x + margin > el.scrollLeft + width)
      el.scrollLeft = Math.max(0, point.x - width / 2);
    if (
      point.y - row / 2 < el.scrollTop ||
      point.y + row / 2 > el.scrollTop + el.clientHeight - ruler
    )
      el.scrollTop = Math.max(0, point.y - (el.clientHeight - ruler) / 2);
  }, [active, points, width, step, lastId, project, row]);

  function moveTo(i: number) {
    setPlaying(false);
    setCursor(events[i]?.id ?? null);
  }

  return (
    <div className="causal-timeline">
      <div
        ref={viewport}
        className="causal-scroll scrollbar-premium"
        role="region"
        aria-label={`${axisLabel}, ${lanes.length} replicas and ${events.length} events`}
        tabIndex={0}
        onPointerDown={(e) => {
          if (
            e.pointerType !== 'mouse' ||
            e.button !== 0 ||
            !(e.target instanceof Element) ||
            e.target.closest('button')
          )
            return;
          const el = e.currentTarget;
          drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
          el.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const start = drag.current;
          if (!start) return;
          e.currentTarget.scrollLeft = start.left + start.x - e.clientX;
          e.currentTarget.scrollTop = start.top + start.y - e.clientY;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
      >
        <div ref={gutter} className="causal-labels">
          <div className="causal-ruler" style={{ height: ruler }}>
            Replica
          </div>
          {lanes.map((lane) => (
            <div key={lane.id} className="causal-lane" style={{ height: row }} title={lane.label}>
              {isometric ? (
                <IsometricDeviceSvg
                  size={44}
                  kind={lane.deviceKind}
                  accent={lane.accent ?? 'blue'}
                />
              ) : (
                <Icon
                  name={
                    lane.deviceKind === 'server'
                      ? 'database'
                      : lane.deviceKind === 'virtual'
                        ? 'cube'
                        : 'device'
                  }
                  size={20}
                />
              )}
              <div className="min-w-0">
                <strong className="block truncate">{lane.label}</strong>
                <span
                  className="block truncate font-mono"
                  style={{ color: DEVICE_COLORS[lane.accent ?? 'neutral'] }}
                >
                  {lane.currentClockText ?? lane.subtitle}
                </span>
              </div>
            </div>
          ))}
        </div>
        <div className="relative shrink-0" style={{ width: plotWidth }}>
          <div className="causal-ruler" style={{ height: ruler }}>
            {events.map((ev) => (
              <span key={ev.id} data-active={active === ev} style={{ left: points.get(ev.id)?.x }}>
                #{String(ev.seq).padStart(2, '0')}
              </span>
            ))}
          </div>
          <div className="causal-plot" style={{ height }}>
            <svg width="100%" height={height} aria-hidden="true" className="absolute inset-0">
              <defs>
                <linearGradient id={`${arrow}-flow`} x1="0" y1="0" x2="1" y2="0">
                  <stop stopColor="var(--chart-1)" />
                  <stop offset="1" stopColor="var(--chart-2)" />
                </linearGradient>
                <marker
                  id={arrow}
                  markerWidth="8"
                  markerHeight="8"
                  refX="7"
                  refY="4"
                  markerUnits="userSpaceOnUse"
                  orient="auto"
                >
                  <path d="M0 0L8 4L0 8L2 4Z" fill="var(--chart-2)" />
                </marker>
              </defs>
              {lanes.map((lane) => (
                <line
                  key={lane.id}
                  y1={rows.get(lane.id)}
                  y2={rows.get(lane.id)}
                  x2="100%"
                  stroke="var(--foreground-muted)"
                  strokeOpacity=".42"
                  strokeDasharray="4 5"
                />
              ))}
              {active && (
                <rect
                  x={(points.get(active.id)?.x ?? 0) - step / 2}
                  width={step}
                  height={height}
                  fill="var(--focus-ring)"
                  opacity=".055"
                />
              )}
              {edges.map((edge) => {
                const start = points.get(edge.fromEventId);
                const targetY = rows.get(edge.toLaneId);
                if (!start || targetY === undefined) return null;
                return (
                  <MessagePath
                    key={edge.id}
                    edge={edge}
                    start={start}
                    end={edge.toEventId ? points.get(edge.toEventId) : undefined}
                    targetY={targetY}
                    arrow={arrow}
                    scale={scale}
                    step={step}
                    highlight={Boolean(focusMessage && edge.label === focusMessage)}
                  />
                );
              })}
            </svg>
            {events.map((ev) => {
              const pt = points.get(ev.id);
              if (!pt) return null;
              const [label, icon, color] = kinds[eventKind(ev)];
              const labelText = laneLabels.get(ev.laneId);
              return (
                <button
                  key={ev.id}
                  type="button"
                  className="causal-node"
                  style={{
                    left: pt.x,
                    top: pt.y,
                    width: nodeWidth,
                    color: `var(--${color})`,
                    transform: `translate(-50%,-50%) scale(${scale})`,
                  }}
                  data-highlight={
                    ev === active ||
                    ev === paired ||
                    Boolean(focusMessage && ev.messageId === focusMessage)
                  }
                  aria-label={`${label} ${ev.clockText}, ${ev.title}, sequence ${ev.seq}, ${labelText ?? ev.laneId}`}
                  aria-pressed={ev === selected}
                  title={`#${ev.seq} · ${ev.title} · ${ev.clockText}`}
                  onMouseEnter={() => setHover(ev.id)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={(e) => {
                    if (e.currentTarget.matches(':focus-visible'))
                      e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'center' });
                  }}
                  onClick={(e) => {
                    moveTo(-1);
                    onSelect(selected === ev ? null : ev.id, e.currentTarget);
                  }}
                >
                  <span>
                    <Icon name={icon} size={14} />
                    {label}
                  </span>
                  <strong className="block truncate font-mono">{ev.clockText}</strong>
                </button>
              );
            })}
            {events.length === 0 && (
              <div className="causal-empty">
                <strong>{emptyTitle}</strong>
                <span>{emptyDescription}</span>
                {emptyAction}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="causal-footer">
        <div className="causal-legend">
          {(project
            ? (['commit', 'pending', 'conflict', 'rejected'] as const)
            : (['local', 'send', 'receive', 'pending', 'dropped'] as const)
          ).map((kind) => (
            <span key={kind} className="inline-flex items-center gap-1.5">
              <span
                style={{ background: `var(--${kinds[kind][2]})` }}
                className="size-2 shrink-0 rounded-full"
              />
              {kinds[kind][0]}
            </span>
          ))}
        </div>
        {events.length > 0 && !selected ? (
          <div className="causal-playback">
            <span className="min-w-0 truncate">
              {current ? `#${current.seq} · ${current.title}` : axisLabel}
            </span>
            <div className="causal-playback-buttons">
              <IconButton
                aria-label="Previous step"
                disabled={frame === 0}
                icon={<Icon name="skipStart" size={14} />}
                onClick={() => moveTo(frame === -1 ? events.length - 1 : frame - 1)}
              />
              <IconButton
                aria-label={playing ? 'Pause walkthrough' : 'Play walkthrough'}
                className="bg-[var(--surface-elevated)] text-[var(--foreground)]"
                icon={<Icon name={playing ? 'pause' : 'play'} size={14} />}
                onClick={() => {
                  if (!playing && (!current || frame === events.length - 1))
                    setCursor(events[0]?.id ?? null);
                  setPlaying(!playing);
                }}
              />
              <IconButton
                aria-label="Next step"
                disabled={frame === events.length - 1}
                icon={<Icon name="skipEnd" size={14} />}
                onClick={() => moveTo(frame + 1)}
              />
              {current && (
                <IconButton
                  aria-label="End walkthrough"
                  icon={<Icon name="close" size={14} />}
                  onClick={() => moveTo(-1)}
                />
              )}
            </div>
          </div>
        ) : (
          <span className="truncate">{axisLabel} →</span>
        )}
      </div>
    </div>
  );
}
