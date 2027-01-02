import { memo, useCallback, useEffect, useRef, useState, useMemo, type KeyboardEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  MarkerType,
  useReactFlow,
  getViewportForBounds,
  useViewport,
  type NodeProps,
  type Node,
  type OnNodesChange,
  type ReactFlowProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  PresentationUndoStack,
  type TopologyNode,
  type DeviceProfile,
  type TopologyGraphProjection,
} from '@synclab/core';
import {
  Badge,
  Button,
  Checkbox,
  Icon,
  Kbd,
  type SyncLabIconName,
  Tooltip,
  Popover,
  PopoverContent,
  PopoverTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  Select,
  Dialog,
  DialogContent,
  SearchInput,
} from '@synclab/ui';
import type { TopologyLayoutMode, GraphPoint } from '@synclab/algorithms';
import { kinds, type Preferences, type Layout, type usePresentation } from './presentation';
import { DeviceArtwork } from '../devices/DeviceArtwork';
const LAYOUT_OPTIONS: { value: TopologyLayoutMode; label: string }[] = [
  { value: 'layered-horizontal', label: 'Layered horizontal' },
  { value: 'layered-vertical', label: 'Layered vertical' },
  { value: 'radial', label: 'Radial layout' },
  { value: 'manual', label: 'Manual coordinates' },
];

interface FlowNodeData {
  vertical: boolean;
  status: boolean;
  focus: () => void;
  inspect: () => void;
  readonly domain: TopologyNode;
  readonly profile?: DeviceProfile | undefined;
  readonly icon?: SyncLabIconName;
  readonly subtitle?: string;
  readonly detail?: string;
  readonly hasTarget?: boolean;
  readonly hasSource?: boolean;
  readonly [key: string]: unknown;
}

function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'running' || status === 'reachable' || status === 'ready' || status === 'active') {
    return 'success';
  }
  if (status === 'paused' || status === 'isolated' || status === 'signal_only') return 'warning';
  if (status === 'unreachable' || status === 'unavailable') return 'danger';
  return 'neutral';
}

const icons: Record<TopologyNode['kind'], SyncLabIconName> = {
  'virtual-device': 'device',
  'transport-boundary': 'network',
  'synchronization-api': 'syncArrows',
  'authoritative-database': 'database',
  'realtime-service': 'bell',
};
const Card = memo(function Card({ data, selected }: NodeProps<Node<FlowNodeData>>) {
  const n = data.domain;
  const hasTarget = data.hasTarget ?? n.kind !== 'virtual-device';
  const hasSource =
    data.hasSource ?? (n.kind !== 'authoritative-database' && n.kind !== 'realtime-service');
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div
          className={
            'relative flex h-[112px] w-[230px] flex-col justify-center gap-2 rounded-[var(--radius-card)] border bg-[var(--surface)] p-3 text-[var(--foreground)] shadow-sm hover:border-[var(--foreground-muted)] ' +
            (selected
              ? 'border-[var(--interactive-outline)] ring-2 ring-[var(--interactive-outline)]'
              : 'border-[var(--border)]')
          }
        >
          {hasTarget && (
            <Handle type="target" position={data.vertical ? Position.Top : Position.Left} />
          )}
          <div className="flex items-center gap-2">
            {data.profile ? (
              <DeviceArtwork profile={data.profile} className="w-11 shrink-0" />
            ) : (
              <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--surface-hover)]">
                <Icon name={data.icon ?? icons[n.kind]} size={22} />
              </div>
            )}
            <div className="min-w-0">
              <div className="truncate text-sm font-bold" title={n.label}>
                {n.label}
              </div>
              <div className="truncate text-xs text-[var(--foreground-muted)]">
                {data.subtitle ?? kinds[n.kind]}
              </div>
            </div>
          </div>
          {data.status && (
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <Badge tone={statusTone(n.status)}>{n.status.replaceAll('_', ' ')}</Badge>
              {data.profile ? (
                <span>
                  {n.metadata['transport']} · {n.metadata['pendingOps'] ?? '—'} pending
                </span>
              ) : data.detail ? (
                <span className="truncate text-[var(--foreground-muted)]">{data.detail}</span>
              ) : null}
            </div>
          )}
          {hasSource && (
            <Handle type="source" position={data.vertical ? Position.Bottom : Position.Right} />
          )}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem onSelect={data.inspect}>Inspect</ContextMenuItem>
        <ContextMenuItem onSelect={data.focus}>Focus node</ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
});
function ports(
  hasTarget: boolean,
  hasSource: boolean,
  vertical: boolean,
): NonNullable<Node['handles']> {
  const handles: NonNullable<Node['handles']> = [];
  if (hasTarget)
    handles.push({
      type: 'target',
      position: vertical ? Position.Top : Position.Left,
      x: vertical ? 112 : -3,
      y: vertical ? -3 : 53,
      width: 6,
      height: 6,
    });
  if (hasSource)
    handles.push({
      type: 'source',
      position: vertical ? Position.Bottom : Position.Right,
      x: vertical ? 112 : 227,
      y: vertical ? 109 : 53,
      width: 6,
      height: 6,
    });
  return handles;
}
const nodeTypes = { synclabNode: Card };
function Tool({
  label,
  icon,
  action,
  active,
  disabled = false,
  className = '',
}: {
  label: string;
  icon: SyncLabIconName;
  action: () => void;
  active?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Tooltip content={label}>
      <Button
        variant="icon"
        size="compact"
        aria-label={label}
        aria-pressed={active}
        disabled={disabled}
        onClick={action}
        className={
          'size-8 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] ' +
          (active
            ? 'bg-[var(--background)] text-[var(--foreground)] shadow-sm ring-1 ring-[var(--interactive-outline)]/80 '
            : '') +
          className
        }
      >
        <Icon name={icon} size={15} />
      </Button>
    </Tooltip>
  );
}
const SHORTCUT_GROUPS: readonly {
  readonly title: string;
  readonly items: readonly { readonly label: string; readonly keys: readonly string[] }[];
}[] = [
  {
    title: 'Tools & Selection',
    items: [
      { label: 'Select mode', keys: ['V'] },
      { label: 'Pan mode', keys: ['H'] },
      { label: 'Temporary pan (hold)', keys: ['Space'] },
      { label: 'Box select', keys: ['Shift', 'Drag'] },
      { label: 'Clear selection or exit fullscreen', keys: ['Esc'] },
    ],
  },
  {
    title: 'Viewport & Zoom',
    items: [
      { label: 'Zoom in', keys: ['+'] },
      { label: 'Zoom out', keys: ['−'] },
      { label: 'Fit all nodes', keys: ['Shift', '1'] },
      { label: 'Focus selection', keys: ['Shift', '2'] },
    ],
  },
  {
    title: 'History & Help',
    items: [
      { label: 'Undo layout', keys: ['Ctrl / ⌘', 'Z'] },
      { label: 'Redo layout', keys: ['Ctrl / ⌘', 'Shift', 'Z'] },
      { label: 'Open keyboard shortcuts', keys: ['?'] },
    ],
  },
];

const settings = {
  grid: 'Dot grid',
  snap: 'Snap to grid',
  minimap: 'Minimap',
  labels: 'Edge labels',
  status: 'Runtime status',
  locked: 'Lock layout',
} as const;
function isSetting(key: string): key is keyof typeof settings {
  return Object.hasOwn(settings, key);
}
function Zoom({ fit, focus }: { fit: () => void; focus: () => void }) {
  const { zoom } = useViewport();
  const flow = useReactFlow();
  return (
    <div className="absolute bottom-2 left-1/2 z-10 flex -translate-x-1/2 items-center rounded-full border border-[var(--border)] bg-[var(--surface)] p-0.5 shadow-sm sm:bottom-3 sm:left-2 sm:translate-x-0 sm:p-1">
      <Tool
        label="Zoom out (−)"
        icon="minus"
        action={() => void flow.zoomOut()}
        className="size-7 sm:size-8"
      />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 w-12 whitespace-nowrap px-1 font-mono text-xs sm:h-8 sm:w-16 sm:px-2 sm:text-sm"
          >
            {Math.round(zoom * 100)}%
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          {[25, 50, 75, 100, 125, 150, 200].map((z) => (
            <DropdownMenuItem key={z} onSelect={() => void flow.zoomTo(z / 100)}>
              {z}%
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem onSelect={focus}>Focus selection</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Tool
        label="Zoom in (+)"
        icon="add"
        action={() => void flow.zoomIn()}
        className="size-7 sm:size-8"
      />
      <Tool
        label="Fit all (Shift+1)"
        icon="expand"
        action={fit}
        className="size-7 sm:size-8"
      />
    </div>
  );
}
// Keep transient positions inside the flow surface. Neither the toolbar nor the
// project projection participates in pointer-move renders.
function DragSurface({ nodes = [], onNodesChange, ...props }: ReactFlowProps<Node<FlowNodeData>>) {
  const [preview, move] = useState<Record<string, GraphPoint>>({});
  const change: OnNodesChange<Node<FlowNodeData>> = (list) => {
    const positions = Array.from(list).filter((c) => c.type === 'position');
    if (positions.length) {
      if (positions.some((c) => c.dragging)) {
        move((previous) => {
          const next = { ...previous };
          for (const c of positions) if (c.position) next[c.id] = c.position;
          return next;
        });
        if (Array.from(list).some((c) => c.type === 'select')) onNodesChange?.(list);
        return;
      }
      move({});
    }
    onNodesChange?.(list);
  };
  return (
    <ReactFlow<Node<FlowNodeData>>
      {...props}
      nodes={nodes.map((n) => {
        const position = preview[n.id];
        return position ? { ...n, position, dragging: true } : n;
      })}
      onNodesChange={change}
    />
  );
}

export function Canvas({
  graph,
  prefs,
  set,
  selection,
  select,
  profiles,
  fullscreen,
  expand,
  ariaLabel,
  flexibleHandles,
  layerLabels,
  nodeAppearance,
  dashedEdges,
}: {
  graph: TopologyGraphProjection;
  prefs: Preferences;
  set: ReturnType<typeof usePresentation>['set'];
  selection: string[];
  select: (ids: string[]) => void;
  profiles: Map<string, DeviceProfile>;
  fullscreen: boolean;
  expand: () => void;
  ariaLabel?: string;
  flexibleHandles?: boolean;
  layerLabels?: Partial<Record<TopologyNode['kind'], string>>;
  nodeAppearance?: (node: TopologyNode) => {
    readonly icon: SyncLabIconName;
    readonly subtitle: string;
    readonly detail?: string;
  };
  dashedEdges?: ReadonlySet<string>;
}) {
  const flow = useReactFlow();

  const pane = useRef<HTMLDivElement>(null);
  const [{ width, height }, measure] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) measure({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    if (pane.current) observer.observe(pane.current);
    return () => observer.disconnect();
  }, []);
  const [hand, pan] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [help, showHelp] = useState(false);
  const [search, find] = useState('');
  const [open, toggle] = useState(false);
  const [history] = useState(() => new PresentationUndoStack<Layout>(30));

  const effectiveHand = hand || spaceHeld;

  useEffect(() => {
    const clearSpace = () => setSpaceHeld(false);
    const onKeyUp = (e: globalThis.KeyboardEvent) => {
      if (e.code === 'Space') setSpaceHeld(false);
    };
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearSpace);
    return () => {
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearSpace);
    };
  }, []);

  const visible = useMemo(
    () => graph.nodes.filter((n) => !prefs.hidden.includes(n.kind)),
    [graph, prefs.hidden],
  );
  const ids = new Set(visible.map((n) => n.id));
  const fit = useCallback(
    (targets?: string[], readable = false) => {
      const subset = targets ? visible.filter((n) => targets.includes(n.id)) : visible;
      if (!subset.length || !width || !height) return;
      const x = Math.min(...subset.map((n) => n.position.x)),
        y = Math.min(...subset.map((n) => n.position.y));
      const bounds = {
        x,
        y,
        width: Math.max(...subset.map((n) => n.position.x)) + 230 - x,
        height: Math.max(...subset.map((n) => n.position.y)) + 112 - y,
      };
      const viewport = getViewportForBounds(
        bounds,
        Math.max(1, width - 56),
        Math.max(1, height - 86),
        0.05,
        targets ? 1.35 : 1.15,
        0.08,
      );
      const first = subset[0];
      if (readable && first && viewport.zoom < 0.8) {
        const zoom = Math.min(0.84, (width - 28) / 230);
        void flow.setViewport({
          zoom,
          x: (width - 230 * zoom) / 2 - first.position.x * zoom,
          y: Math.max(18, (height - 68 - 112 * zoom) * 0.14) - first.position.y * zoom,
        });
      } else void flow.setViewport({ ...viewport, x: viewport.x + 28, y: viewport.y + 16 });
    },
    [visible, width, height, flow],
  );
  const focus = () =>
    fit(
      selection.flatMap((id) => {
        const edge = graph.edges.find((e) => e.id === id);
        return edge ? [edge.sourceNodeId, edge.targetNodeId] : [id];
      }),
    );
  const graphKey = useMemo(() => visible.map((n) => n.id).join('|'), [visible]);
  const fitted = useRef(false);
  const [revision, refit] = useState(0);
  const last = useRef('');
  useEffect(() => {
    if (!width || !height || !visible.length) return;
    const size = width + 'x' + height + ':' + revision + ':' + graphKey;
    if (last.current === size) return;
    const frame = requestAnimationFrame(() => {
      if (
        !fitted.current &&
        prefs.viewport &&
        prefs.viewport.width === width &&
        prefs.viewport.height === height
      )
        void flow.setViewport(prefs.viewport);
      else fit(undefined, width < 650);
      fitted.current = true;
      last.current = size;
    });
    return () => cancelAnimationFrame(frame);
  }, [width, height, visible.length, revision, graphKey, flow, prefs.viewport, fit]);
  function layout(next: Layout | null, record = true, auto = true) {
    if (!next || prefs.locked) return;
    if (record) history.record(prefs.layout);
    set((p) => ({ ...p, layout: next }));
    if (auto) refit((v) => v + 1);
  }
  const undo = () => {
    if (!prefs.locked) layout(history.undo(prefs.layout), false);
  };
  const redo = () => {
    if (!prefs.locked) layout(history.redo(prefs.layout), false);
  };
  const positions = () => graph.nodes.map((n) => ({ id: n.id, ...n.position }));
  function arrange(value: string) {
    const mode = LAYOUT_OPTIONS.find((o) => o.value === value)?.value;
    if (mode)
      layout({
        mode,
        vertical: mode === 'manual' ? prefs.layout.vertical : mode === 'layered-vertical',
        positions: mode === 'manual' ? positions() : [],
      });
  }
  const changes: OnNodesChange<Node<FlowNodeData>> = (list) => {
    const next = new Set(selection);
    const points: Record<string, GraphPoint> = {};
    let moved = false,
      drag = false,
      changed = false;
    for (const c of list) {
      if (c.type === 'select') {
        changed = true;
        if (c.selected) {
          for (const id of next) if (!ids.has(id)) next.delete(id);
          next.add(c.id);
        } else next.delete(c.id);
      }
      if (!prefs.locked && c.type === 'position' && c.position) {
        points[c.id] = c.position;
        moved = true;
        drag ||= Boolean(c.dragging);
      }
    }
    if (changed) select([...next]);
    if (moved) {
      if (!drag)
        layout(
          {
            mode: 'manual',
            vertical: prefs.layout.vertical,
            positions: positions().map((p) => ({ ...p, ...points[p.id] })),
          },
          true,
          false,
        );
    }
  };
  const cards = useMemo(
    () =>
      visible.map((n) => {
        const appearance = nodeAppearance?.(n);
        const hasTarget = flexibleHandles
          ? graph.edges.some((e) => e.targetNodeId === n.id)
          : n.kind !== 'virtual-device';
        const hasSource = flexibleHandles
          ? graph.edges.some((e) => e.sourceNodeId === n.id)
          : n.kind !== 'authoritative-database' && n.kind !== 'realtime-service';
        return {
          id: n.id,
          type: 'synclabNode',
          width: 230,
          height: 112,
          measured: { width: 230, height: 112 },
          handles: ports(hasTarget, hasSource, prefs.layout.vertical),
          ariaLabel: n.label,
          position: n.position,
          data: {
            domain: n,
            vertical: prefs.layout.vertical,
            status: prefs.status,
            profile: profiles.get(n.id),
            hasTarget,
            hasSource,
            ...(appearance ? { ...appearance } : {}),
            inspect: () => select([n.id]),
            focus: () => {
              select([n.id]);
              fit([n.id]);
            },
          },
        };
      }),
    [visible, graph.edges, flexibleHandles, nodeAppearance, prefs.layout.vertical, prefs.status, profiles, select, fit],
  );
  const nodes = cards.map((n) => ({
    ...n,

    selected: selection.includes(n.id),
  }));
  const edges = graph.edges
    .filter((e) => ids.has(e.sourceNodeId) && ids.has(e.targetNodeId))
    .map((e) => {
      const selected = selection.includes(e.id);
      const lit =
        selected || selection.includes(e.sourceNodeId) || selection.includes(e.targetNodeId);
      const stroke =
        e.state === 'isolated'
          ? 'var(--warning)'
          : e.state === 'failure'
            ? 'var(--danger)'
            : lit
              ? 'var(--interactive-outline)'
              : 'var(--foreground-muted)';
      return {
        id: e.id,
        source: e.sourceNodeId,
        target: e.targetNodeId,
        selected,
        label: prefs.labels ? e.label : undefined,
        labelStyle: { fill: 'var(--foreground)', fontSize: 11 },
        labelBgStyle: { fill: 'var(--surface)' },
        markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
        style: {
          stroke,
          strokeWidth: lit ? 3 : 1.6,
          strokeDasharray: e.state === 'isolated' || dashedEdges?.has(e.id) ? '5 4' : undefined,
        },
      };
    });
  function keys(e: KeyboardEvent<HTMLDivElement>) {
    if (
      e.defaultPrevented ||
      e.altKey ||
      !(e.target instanceof HTMLElement) ||
      e.target.closest(
        'input,textarea,select,[contenteditable=true],[role=dialog],[role=menu],[role=listbox]',
      ) ||
      !e.currentTarget.contains(e.target)
    )
      return;
    const key = e.key.toLowerCase();
    if (e.code === 'Space' && !e.ctrlKey && !e.metaKey) {
      if (e.target.closest('button,a,[role=button]')) return;
      if (!e.repeat) setSpaceHeld(true);
      e.preventDefault();
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (key === 'z') {
        if (!prefs.locked) {
          if (e.shiftKey) {
            if (history.canRedo()) redo();
          } else if (history.canUndo()) {
            undo();
          }
        }
      } else if (key === 'y') {
        if (!prefs.locked && history.canRedo()) redo();
      } else return;
    } else if (e.key === '?') showHelp(true);
    else if (key === 'v') pan(false);
    else if (key === 'h') pan(true);
    else if (e.key === '+' || e.key === '=') void flow.zoomIn();
    else if (e.key === '-' || e.key === '_') void flow.zoomOut();
    else if (e.shiftKey && e.code === 'Digit1') fit();
    else if (e.shiftKey && e.code === 'Digit2') {
      if (selection.length) focus();
    } else if (key === 'escape') {
      if (selection.length) select([]);
      else if (fullscreen) expand();
    } else return;
    e.preventDefault();
  }
  const reset = () => arrange(width < 900 ? 'layered-vertical' : 'layered-horizontal');
  return (
    <div
      className="flex h-full min-w-0 flex-col"
      onKeyDown={keys}
      tabIndex={0}
      role="region"
      aria-label={ariaLabel ?? 'Topology canvas'}
    >
      <div className="scrollbar-none flex min-w-0 flex-nowrap items-center justify-between gap-1 overflow-x-auto border-b border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 sm:gap-2 sm:px-3 sm:py-2">
        {/* Left: tool mode pill + history + layout selector */}
        <div className="flex min-w-0 shrink-0 items-center gap-1 sm:gap-2">
          <div
            role="group"
            aria-label="Pointer mode"
            className="flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)]/60 p-0.5"
          >
            <Tool
              label="Select (V)"
              icon="pointer"
              active={!hand}
              action={() => pan(false)}
              className="size-7"
            />
            <Tool
              label="Pan (H)"
              icon="hand"
              active={hand}
              action={() => pan(true)}
              className="size-7"
            />
          </div>

          <span className="hidden h-5 w-px shrink-0 bg-[var(--border)] sm:block" aria-hidden />

          <div
            role="group"
            aria-label="Layout history"
            className="hidden shrink-0 items-center gap-0.5 sm:flex"
          >
            <Tool
              label="Undo layout"
              icon="undo"
              action={undo}
              disabled={!history.canUndo() || prefs.locked}
            />
            <Tool
              label="Redo layout"
              icon="redo"
              action={redo}
              disabled={!history.canRedo() || prefs.locked}
            />
          </div>

          <span className="hidden h-5 w-px shrink-0 bg-[var(--border)] sm:block" aria-hidden />

          <div className="w-[100px] min-w-0 shrink-0 sm:w-36">
            <Select
              aria-label="Layout algorithm"
              value={prefs.layout.mode}
              disabled={prefs.locked}
              onValueChange={arrange}
              className="h-8 text-[11px] sm:text-xs"
              options={LAYOUT_OPTIONS.map((o) => ({
                ...o,
                label: o.label
                  .replace('Layered horizontal', 'Horizontal')
                  .replace('Layered vertical', 'Vertical')
                  .replace(' coordinates', ''),
              }))}
            />
          </div>
        </div>

        {/* Right: utility actions */}
        <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
          <Popover open={open} onOpenChange={toggle}>
            <Tooltip content="Find node">
              <PopoverTrigger asChild>
                <Button
                  size="compact"
                  variant="icon"
                  aria-label="Find node"
                  className="size-7 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:size-8"
                >
                  <Icon name="search" size={14} />
                </Button>
              </PopoverTrigger>
            </Tooltip>
            <PopoverContent align="end" className="w-64 space-y-2 p-3">
              <SearchInput
                aria-label="Search topology"
                placeholder="Name, type or replica"
                value={search}
                onChange={(e) => find(e.target.value)}
              />
              <div className="scrollbar-premium max-h-60 space-y-0.5 overflow-auto">
                {visible
                  .filter((n) =>
                    [n.label, n.kind, n.metadata['replicaId']]
                      .join(' ')
                      .toLowerCase()
                      .includes(search.toLowerCase()),
                  )
                  .map((n) => (
                    <Button
                      key={n.id}
                      size="sm"
                      variant="ghost"
                      className="w-full justify-start text-xs"
                      onClick={() => {
                        toggle(false);
                        select([n.id]);
                        fit([n.id]);
                      }}
                    >
                      <span className="truncate">{n.label}</span>
                    </Button>
                  ))}
              </div>
            </PopoverContent>
          </Popover>

          <Popover>
            <Tooltip content="View settings">
              <PopoverTrigger asChild>
                <Button
                  size="compact"
                  variant="icon"
                  aria-label="View settings"
                  className="size-7 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:size-8"
                >
                  <Icon name="layers" size={14} />
                </Button>
              </PopoverTrigger>
            </Tooltip>
            <PopoverContent
              align="end"
              className="max-h-[70dvh] w-56 space-y-3 overflow-auto p-3 text-xs"
            >
              <div className="space-y-0.5">
                <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-[var(--foreground-muted)] uppercase">
                  Display
                </p>
                {Object.keys(settings)
                  .filter(isSetting)
                  .map((k) => {
                    const id = `topology-setting-${k}`;
                    return (
                      <label
                        key={k}
                        htmlFor={id}
                        className="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-navigation)] px-2 py-1.5 text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)]"
                      >
                        <Checkbox
                          id={id}
                          checked={prefs[k]}
                          onCheckedChange={() => set((p) => ({ ...p, [k]: !p[k] }))}
                        />
                        <span>{settings[k]}</span>
                      </label>
                    );
                  })}
              </div>
              <div className="space-y-0.5 border-t border-[var(--border)] pt-2.5">
                <p className="px-2 pb-1 text-[11px] font-semibold tracking-wide text-[var(--foreground-muted)] uppercase">
                  Visible layers
                </p>
                {[...new Set(graph.nodes.map((n) => n.kind))].map((k) => {
                  const id = `topology-layer-${k}`;
                  return (
                    <label
                      key={k}
                      htmlFor={id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-navigation)] px-2 py-1.5 text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)]"
                    >
                      <Checkbox
                        id={id}
                        checked={!prefs.hidden.includes(k)}
                        onCheckedChange={() => {
                          select([]);
                          set((p) => ({
                            ...p,
                            hidden: p.hidden.includes(k)
                              ? p.hidden.filter((x) => x !== k)
                              : [...p.hidden, k],
                          }));
                          refit((v) => v + 1);
                        }}
                      />
                      <span>{layerLabels?.[k] ?? kinds[k]}</span>
                    </label>
                  );
                })}
              </div>
            </PopoverContent>
          </Popover>

          <Tool
            label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            icon={fullscreen ? 'close' : 'expand'}
            action={expand}
            className="size-7 sm:size-8"
          />

          <DropdownMenu modal={false}>
            <Tooltip content="More actions">
              <DropdownMenuTrigger asChild>
                <Button
                  variant="icon"
                  size="compact"
                  aria-label="More actions"
                  className="size-7 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:size-8"
                >
                  <Icon name="more" size={14} />
                </Button>
              </DropdownMenuTrigger>
            </Tooltip>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem
                onSelect={undo}
                disabled={!history.canUndo() || prefs.locked}
                className="sm:hidden"
              >
                <Icon name="undo" size={14} className="mr-2" />
                Undo layout
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={redo}
                disabled={!history.canRedo() || prefs.locked}
                className="sm:hidden"
              >
                <Icon name="redo" size={14} className="mr-2" />
                Redo layout
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={reset} disabled={prefs.locked}>
                <Icon name="recovery" size={14} className="mr-2" />
                Reset layout
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => showHelp(true)}>
                <Icon name="command" size={14} className="mr-2" />
                Keyboard shortcuts
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <Dialog open={help} onOpenChange={showHelp}>
        <DialogContent
          title="Keyboard shortcuts"
          description="Click inside the topology canvas before using single-key shortcuts."
        >
          <div className="space-y-4">
            {SHORTCUT_GROUPS.map((group, groupIdx) => (
              <div
                key={group.title}
                className={
                  groupIdx > 0
                    ? 'space-y-1.5 border-t border-[var(--border)] pt-3.5'
                    : 'space-y-1.5'
                }
              >
                <p className="text-[11px] font-semibold tracking-wide text-[var(--foreground-muted)] uppercase">
                  {group.title}
                </p>
                <div className="space-y-1">
                  {group.items.map((item) => (
                    <div
                      key={item.label}
                      className="flex items-center justify-between gap-4 rounded-[var(--radius-navigation)] px-2 py-1.5 text-xs transition-colors hover:bg-[var(--surface-hover)]/60"
                    >
                      <span className="min-w-0 text-[var(--foreground)]">{item.label}</span>
                      <span className="flex shrink-0 items-center gap-1">
                        {item.keys.map((k, idx) => (
                          <span key={k} className="inline-flex items-center gap-1">
                            {idx > 0 ? (
                              <span
                                className="text-[10px] text-[var(--foreground-muted)]"
                                aria-hidden
                              >
                                +
                              </span>
                            ) : null}
                            <Kbd>{k}</Kbd>
                          </span>
                        ))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div
            ref={pane}
            className="relative min-h-0 flex-1 bg-[var(--canvas)]"
            onPointerDown={(e) => {
              if (e.target instanceof Element && e.target.closest('.react-flow__pane'))
                e.currentTarget.parentElement?.focus({ preventScroll: true });
            }}
          >
            <DragSurface
              autoPanOnNodeDrag={false}
              autoPanOnNodeFocus={false}
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              onNodesChange={changes}
              selectNodesOnDrag={false}
              nodesDraggable={!effectiveHand && !prefs.locked}
              nodesConnectable={false}
              edgesReconnectable={false}
              deleteKeyCode={null}
              snapToGrid={prefs.snap}
              snapGrid={[18, 18]}
              panOnDrag={effectiveHand || width < 650 ? true : [1]}
              panActivationKeyCode={null}
              selectionKeyCode="Shift"
              selectionOnDrag={!effectiveHand && width >= 650}
              onPaneClick={() => select([])}
              onEdgeClick={(_, edge) => select([edge.id])}
              onEdgesChange={(list) => {
                for (const c of list) if (c.type === 'select' && c.selected) select([c.id]);
              }}
              onMoveEnd={(_, viewport) => {
                if (fitted.current)
                  set((p) => ({ ...p, viewport: { ...viewport, width, height } }));
              }}
              minZoom={0.05}
              maxZoom={2}
              proOptions={{ hideAttribution: true }}
            >
              {prefs.grid && (
                <Background
                  variant={BackgroundVariant.Dots}
                  gap={18}
                  size={1.3}
                  color="var(--border)"
                />
              )}
              {prefs.minimap && width >= 650 && height > 320 && (
                <MiniMap
                  pannable
                  zoomable
                  nodeColor="var(--foreground-muted)"
                  maskColor="color-mix(in srgb,var(--surface) 65%,transparent)"
                  style={{
                    width: 144,
                    height: 88,
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                  }}
                />
              )}
            </DragSurface>
            <Zoom fit={() => fit()} focus={() => (selection.length ? focus() : fit())} />
            {prefs.hidden.length > 0 && (
              <Button
                className="absolute top-2 left-2 z-10"
                size="sm"
                variant="outline"
                onClick={() => {
                  set((p) => ({ ...p, hidden: [] }));
                  refit((v) => v + 1);
                }}
              >
                {graph.nodes.length - visible.length} hidden · Show all
              </Button>
            )}
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={() => fit()}>Fit all</ContextMenuItem>
          <ContextMenuItem onSelect={() => set((p) => ({ ...p, locked: !p.locked }))}>
            {prefs.locked ? 'Unlock' : 'Lock'} layout
          </ContextMenuItem>
          {!prefs.locked && <ContextMenuItem onSelect={reset}>Reset layout</ContextMenuItem>}
        </ContextMenuContent>
      </ContextMenu>
    </div>
  );
}
