import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import {
  Background,
  BackgroundVariant,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  useViewport,
  type Edge,
  type Node,
  type NodeProps,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { SDK_LIFECYCLE_TRANSITIONS, type SdkLifecycleState } from '@synclab/sdk';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  InlineCode,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tooltip,
  cn,
  type SyncLabIconName,
} from '@synclab/ui';
import { DocsContent } from '../docs/mdx/DocsContent';
import { SdkInspectorOverlay } from './SdkInspectorOverlay';

type CanvasMode = 'pan' | 'select';
type LayoutOrientation = 'horizontal' | 'vertical';

interface StateMeta {
  readonly group: string;
  readonly description: string;
  readonly operations: string;
  readonly resources: string;
  readonly events: string;
  readonly col: number;
  readonly row: number;
  readonly vCol: number;
  readonly vRow: number;
}

const STATE_META: Readonly<Record<SdkLifecycleState, StateMeta>> = {
  created: {
    group: 'Initialization',
    description: 'Client constructed and config validated synchronously; storage is not open yet.',
    operations: 'initialize(), subscribe(), getStatus(), dispose()',
    resources: 'None open',
    events: 'status',
    col: 0,
    row: 0,
    vCol: 0,
    vRow: 0,
  },
  initializing: {
    group: 'Initialization',
    description: 'Opening the storage adapter, running schema checks, and loading local metadata.',
    operations: 'dispose() (cancels initialization)',
    resources: 'Opening storage',
    events: 'status, error',
    col: 0,
    row: 1,
    vCol: 0,
    vRow: 1,
  },
  ready: {
    group: 'Initialization',
    description: 'Local storage is open and ready for reads, mutations, or starting sync.',
    operations: 'start(), collection.*, push(), pull(), sync(), stop(), dispose()',
    resources: 'Storage open',
    events: 'status, operation, change',
    col: 0,
    row: 2,
    vCol: 0,
    vRow: 2,
  },
  starting: {
    group: 'Active execution',
    description: 'Enabling wakeup coalescing and registering auth/realtime listeners.',
    operations: 'dispose()',
    resources: 'Starting listeners',
    events: 'status, error',
    col: 1,
    row: 0.7,
    vCol: 0,
    vRow: 3,
  },
  running: {
    group: 'Active execution',
    description: 'Normal active state accepting local mutations and bounded sync cycles.',
    operations: 'collection.*, sync(), push(), pull(), pause(), stop(), dispose()',
    resources: 'Storage + listeners active',
    events: 'status, operation, change, conflict, error',
    col: 1,
    row: 2,
    vCol: 0,
    vRow: 4,
  },
  paused: {
    group: 'Pausing & stopping',
    description: 'Synchronization suspended while local reads and outbox writes remain available.',
    operations: 'collection.*, start() / resume(), stop(), dispose()',
    resources: 'Storage open; sync paused',
    events: 'status, operation',
    col: 2,
    row: 0,
    vCol: 0,
    vRow: 5,
  },
  stopping: {
    group: 'Pausing & stopping',
    description: 'Aborting active sync requests and detaching wakeup listeners gracefully.',
    operations: 'dispose()',
    resources: 'Closing sync handles',
    events: 'status',
    col: 2,
    row: 1.2,
    vCol: 1,
    vRow: 5,
  },
  stopped: {
    group: 'Pausing & stopping',
    description: 'Sync stopped cleanly; storage stays accessible until restarted or disposed.',
    operations: 'start(), collection.*, dispose()',
    resources: 'Storage open; sync stopped',
    events: 'status',
    col: 2,
    row: 2.4,
    vCol: 0.5,
    vRow: 6,
  },
  recovering: {
    group: 'Failure & recovery',
    description: 'Reconciling uncertain operations (outcome_unknown) or re-opening degraded state.',
    operations: 'getStatus(), getPendingOperations(), dispose()',
    resources: 'Recovery in progress',
    events: 'status, operation, error',
    col: 3,
    row: 0,
    vCol: 1,
    vRow: 4,
  },
  degraded: {
    group: 'Failure & recovery',
    description: 'Running with partial capability (for example open circuit breaker or failed pull).',
    operations: 'collection.*, sync(), start(), pause(), stop(), dispose()',
    resources: 'Storage open; degraded transport',
    events: 'status, error',
    col: 3,
    row: 1.2,
    vCol: 1,
    vRow: 3,
  },
  failed: {
    group: 'Failure & recovery',
    description: 'Initialization or startup failed; inspect structured SdkError before retrying.',
    operations: 'initialize(), dispose()',
    resources: 'Partially initialized or closed',
    events: 'status, error',
    col: 3,
    row: 2.4,
    vCol: 1,
    vRow: 2,
  },
  disposing: {
    group: 'Disposal',
    description: 'Draining cancellation signals, removing listeners, and closing storage handles.',
    operations: 'None (fencing late responses)',
    resources: 'Releasing',
    events: 'status',
    col: 4,
    row: 0.7,
    vCol: 1,
    vRow: 0,
  },
  disposed: {
    group: 'Disposal',
    description: 'Terminal state. Subscriptions cleared and late async responses fenced permanently.',
    operations: 'getStatus(), getDiagnostics()',
    resources: 'Released',
    events: 'None',
    col: 4,
    row: 2,
    vCol: 1,
    vRow: 1,
  },
};

const ALL_STATES = Object.keys(SDK_LIFECYCLE_TRANSITIONS) as readonly SdkLifecycleState[];

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 1.6;
const ZOOM_PRESETS = [40, 60, 75, 100, 125, 150] as const;

const COL_X = 185;
const ROW_Y = 76;
const V_COL_X = 152;
const V_ROW_Y = 58;

function getDefaultOrientation(): LayoutOrientation {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'horizontal';
  }
  return window.matchMedia('(max-width: 639px)').matches ? 'vertical' : 'horizontal';
}

function CanvasToolButton({
  label,
  icon,
  action,
  active,
  disabled = false,
  className = '',
}: {
  readonly label: string;
  readonly icon: SyncLabIconName;
  readonly action: () => void;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly className?: string;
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
        className={cn(
          'size-7 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:size-8',
          active &&
            'bg-[var(--background)] text-[var(--foreground)] shadow-sm ring-1 ring-[var(--interactive-outline)]/80',
          className,
        )}
      >
        <Icon name={icon} size={14} />
      </Button>
    </Tooltip>
  );
}

interface LifecycleNodeData extends Record<string, unknown> {
  readonly state: SdkLifecycleState;
  readonly isCurrent: boolean;
  readonly isNext: boolean;
  readonly isTerminal: boolean;
  readonly isFailure: boolean;
  readonly orientation: LayoutOrientation;
  readonly draggableMode: boolean;
  readonly onInspect: (state: SdkLifecycleState) => void;
}

function StateNode({ data }: NodeProps<Node<LifecycleNodeData>>) {
  const { state, isCurrent, isNext, isTerminal, isFailure, orientation, draggableMode, onInspect } =
    data;
  const targetPos = orientation === 'vertical' ? Position.Top : Position.Left;
  const sourcePos = orientation === 'vertical' ? Position.Bottom : Position.Right;

  return (
    <button
      type="button"
      onMouseDown={(e) => {
        if (!draggableMode) e.stopPropagation();
      }}
      onPointerDown={(e) => {
        if (!draggableMode) e.stopPropagation();
      }}
      onClick={(e) => {
        if (!draggableMode) {
          e.stopPropagation();
          onInspect(state);
        }
      }}
      aria-label={`Inspect lifecycle state ${state}${isCurrent ? ' (current)' : isNext ? ' (valid next state)' : ''}`}
      className={cn(
        'nopan group pointer-events-auto relative flex min-w-[122px] items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-left font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
        draggableMode ? 'cursor-grab active:cursor-grabbing' : 'nodrag cursor-pointer',
        isCurrent
          ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)] font-semibold text-[var(--foreground)]'
          : isNext
            ? 'border-[var(--success-border)] bg-[var(--card)] font-medium text-[var(--foreground)]'
            : isFailure
              ? 'border-[var(--danger-border)]/70 bg-[var(--card)] text-[var(--foreground-secondary)] opacity-85 hover:opacity-100'
              : isTerminal
                ? 'border-[var(--border-strong)] bg-[var(--sidebar)] text-[var(--foreground-muted)] opacity-80 hover:opacity-100'
                : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground-muted)] opacity-75 hover:border-[var(--border-strong)] hover:text-[var(--foreground)] hover:opacity-100',
      )}
    >
      <Handle
        type="target"
        position={targetPos}
        className="!size-1.5 !border-0 !bg-[var(--border-strong)]"
      />
      <span className="truncate">{state}</span>
      {isCurrent ? (
        <span
          aria-hidden="true"
          className="size-1.5 shrink-0 rounded-full bg-[var(--interactive-outline)]"
        />
      ) : isNext ? (
        <Icon name="arrowRight" size={11} className="shrink-0 text-[var(--success-foreground)]" />
      ) : null}
      <Handle
        type="source"
        position={sourcePos}
        className="!size-1.5 !border-0 !bg-[var(--border-strong)]"
      />
    </button>
  );
}

const NODE_TYPES = { lifecycleState: StateNode };

function ZoomPill({
  current,
  onFit,
}: {
  readonly current: SdkLifecycleState;
  readonly onFit: () => void;
}) {
  const { zoom } = useViewport();
  const flow = useReactFlow();
  const zoomPercent = Math.round(zoom * 100);

  return (
    <div
      role="group"
      aria-label="Zoom controls"
      className="absolute bottom-2.5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 p-0.5 shadow-sm backdrop-blur-sm sm:bottom-3 sm:left-3 sm:translate-x-0 sm:p-1"
    >
      <CanvasToolButton
        label="Zoom out (−)"
        icon="minus"
        disabled={zoom <= MIN_ZOOM + 0.01}
        action={() => void flow.zoomOut({ duration: 150 })}
      />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            aria-label={`Zoom level ${zoomPercent}%`}
            className="h-7 w-12 shrink-0 whitespace-nowrap rounded-full px-1 font-mono text-xs tabular-nums sm:h-8 sm:w-14 sm:px-2"
          >
            {zoomPercent}%
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="center" className="min-w-[10rem]">
          {ZOOM_PRESETS.map((z) => (
            <DropdownMenuItem key={z} onSelect={() => void flow.zoomTo(z / 100, { duration: 150 })}>
              {z}%
            </DropdownMenuItem>
          ))}
          <DropdownMenuItem
            onSelect={() =>
              void flow.fitView({ nodes: [{ id: current }], padding: 0.5, maxZoom: 1.2, duration: 200 })
            }
          >
            Focus current ({current})
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={onFit}>Fit all</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <CanvasToolButton
        label="Zoom in (+)"
        icon="add"
        disabled={zoom >= MAX_ZOOM - 0.01}
        action={() => void flow.zoomIn({ duration: 150 })}
      />
      <CanvasToolButton label="Fit all (Shift+1)" icon="expand" action={onFit} />
    </div>
  );
}

function StateMachineCanvasInner({
  current,
  mode,
  setMode,
  orientation,
  setOrientation,
  expanded,
  setExpanded,
  onInspect,
}: {
  readonly current: SdkLifecycleState;
  readonly mode: CanvasMode;
  readonly setMode: (m: CanvasMode) => void;
  readonly orientation: LayoutOrientation;
  readonly setOrientation: (o: LayoutOrientation) => void;
  readonly expanded: boolean;
  readonly setExpanded: (v: boolean | ((prev: boolean) => boolean)) => void;
  readonly onInspect: (state: SdkLifecycleState) => void;
}) {
  const flow = useReactFlow();
  const paneRef = useRef<HTMLDivElement>(null);
  const [customPositions, setCustomPositions] = useState<
    Partial<Record<SdkLifecycleState, { x: number; y: number }>>
  >({});
  const hasCustomPositions = Object.keys(customPositions).length > 0;
  const validTargets = SDK_LIFECYCLE_TRANSITIONS[current];
  const draggableMode = mode === 'select';

  const fitAll = useCallback(
    (duration = 160) => {
      void flow.fitView({
        padding: orientation === 'vertical' ? 0.16 : 0.18,
        maxZoom: 1,
        duration,
      });
    },
    [flow, orientation],
  );

  // Re-fit smoothly whenever orientation, fullscreen, or container width changes.
  useEffect(() => {
    const el = paneRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let rafId: number | null = null;
    const observer = new ResizeObserver(() => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => fitAll(0));
    });
    observer.observe(el);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [fitAll]);

  const handleOrientationChange = (next: string) => {
    const parsed: LayoutOrientation = next === 'vertical' ? 'vertical' : 'horizontal';
    setCustomPositions({});
    setOrientation(parsed);
  };

  const handleResetLayout = () => {
    setCustomPositions({});
    window.requestAnimationFrame(() => fitAll(180));
  };

  const handleNodesChange: OnNodesChange<Node<LifecycleNodeData>> = useCallback((changes) => {
    const posChanges = Array.from(changes).filter((c) => c.type === 'position' && c.position);
    if (!posChanges.length) return;
    setCustomPositions((prev) => {
      const next = { ...prev };
      for (const c of posChanges) {
        if (c.type === 'position' && c.position) {
          next[c.id as SdkLifecycleState] = c.position;
        }
      }
      return next;
    });
  }, []);

  const nodes = useMemo<Node<LifecycleNodeData>[]>(
    () =>
      ALL_STATES.map((state) => {
        const meta = STATE_META[state];
        const basePos =
          orientation === 'vertical'
            ? { x: meta.vCol * V_COL_X + 16, y: meta.vRow * V_ROW_Y + 18 }
            : { x: meta.col * COL_X + 16, y: meta.row * ROW_Y + 20 };
        const override = customPositions[state];
        return {
          id: state,
          type: 'lifecycleState',
          position: override ?? basePos,
          initialWidth: 130,
          initialHeight: 36,
          data: {
            state,
            isCurrent: state === current,
            isNext: validTargets.includes(state),
            isTerminal: state === 'disposed',
            isFailure: state === 'failed' || state === 'degraded',
            orientation,
            draggableMode,
            onInspect,
          },
          draggable: draggableMode,
        };
      }),
    [current, validTargets, orientation, customPositions, draggableMode, onInspect],
  );

  const edges = useMemo<Edge[]>(() => {
    const out: Edge[] = [];
    for (const from of ALL_STATES) {
      const targets = SDK_LIFECYCLE_TRANSITIONS[from];
      for (const to of targets) {
        if (
          to === 'disposing' &&
          from !== current &&
          from !== 'created' &&
          from !== 'failed' &&
          from !== 'stopped'
        ) {
          continue;
        }
        const isOutgoing = from === current;
        out.push({
          id: `${from}->${to}`,
          source: from,
          target: to,
          type: 'smoothstep',
          animated: isOutgoing,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            width: 12,
            height: 12,
            color: isOutgoing ? 'var(--interactive-outline)' : 'var(--border-strong)',
          },
          style: {
            stroke: isOutgoing ? 'var(--interactive-outline)' : 'var(--border-strong)',
            strokeWidth: isOutgoing ? 1.8 : 1,
            opacity: isOutgoing ? 1 : 0.42,
          },
        });
      }
    }
    return out;
  }, [current]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const key = e.key.toLowerCase();
    if (key === 'v') setMode('select');
    else if (key === 'h') setMode('pan');
    else if (e.key === '+' || e.key === '=') void flow.zoomIn({ duration: 150 });
    else if (e.key === '-' || e.key === '_') void flow.zoomOut({ duration: 150 });
    else if (e.shiftKey && e.code === 'Digit1') fitAll(180);
    else if (key === 'escape' && expanded) setExpanded(false);
    else return;
    e.preventDefault();
  };

  return (
    <div
      className="flex h-full min-h-0 flex-col focus:outline-none"
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      {/* Playground-style top canvas toolbar */}
      <div className="scrollbar-none flex shrink-0 flex-nowrap items-center justify-between gap-1.5 overflow-x-auto border-b border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 sm:gap-2 sm:px-3 sm:py-2">
        <div className="flex min-w-0 shrink-0 items-center gap-1 sm:gap-2">
          <div
            role="group"
            aria-label="Pointer mode"
            className="flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)]/60 p-0.5"
          >
            <CanvasToolButton
              label="Select / drag nodes (V)"
              icon="pointer"
              active={mode === 'select'}
              action={() => setMode('select')}
            />
            <CanvasToolButton
              label="Pan canvas (H)"
              icon="hand"
              active={mode === 'pan'}
              action={() => setMode('pan')}
            />
          </div>

          {hasCustomPositions && (
            <CanvasToolButton label="Reset layout" icon="refresh" action={handleResetLayout} />
          )}

          {expanded && (
            <span className="hidden truncate font-mono text-xs text-[var(--foreground-muted)] sm:inline">
              {current}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <div className="w-[104px] shrink-0 sm:w-28">
            <Select
              aria-label="Layout direction"
              value={orientation}
              onValueChange={handleOrientationChange}
              className="h-7 text-[11px] sm:h-8 sm:text-xs"
              options={[
                { value: 'horizontal', label: 'Horizontal' },
                { value: 'vertical', label: 'Vertical' },
              ]}
            />
          </div>
          <CanvasToolButton
            label={expanded ? 'Exit fullscreen' : 'Fullscreen'}
            icon={expanded ? 'close' : 'expand'}
            action={() => setExpanded((v) => !v)}
          />
        </div>
      </div>

      {/* Interactive flow surface + floating pill zoom HUD */}
      <div
        ref={paneRef}
        className="relative min-h-0 flex-1 bg-[var(--sidebar)] pb-10 sm:pb-0"
      >
        <ReactFlow
          key={orientation}
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          onNodesChange={handleNodesChange}
          onNodeClick={(_, node) => onInspect(node.data.state)}
          fitView
          fitViewOptions={{
            padding: orientation === 'vertical' ? 0.16 : 0.18,
            maxZoom: 1,
          }}
          minZoom={MIN_ZOOM}
          maxZoom={MAX_ZOOM}
          proOptions={{ hideAttribution: true }}
          nodesConnectable={false}
          nodesDraggable={draggableMode}
          selectNodesOnDrag={false}
          panOnDrag
          zoomOnScroll={false}
          zoomOnPinch
          onlyRenderVisibleElements={false}
        >
          <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} color="var(--border)" />
        </ReactFlow>
        <ZoomPill current={current} onFit={() => fitAll(180)} />
      </div>
    </div>
  );
}

/**
 * Interactive 13-state client lifecycle state machine generated directly from
 * `SDK_LIFECYCLE_TRANSITIONS` — reuses Playground-style canvas controls and an
 * accessible table view toggle.
 */
export function LifecycleStateDiagram({ current }: { readonly current: SdkLifecycleState }) {
  const [view, setView] = useState<'canvas' | 'list'>('canvas');
  const [mode, setMode] = useState<CanvasMode>('pan');
  const [orientation, setOrientation] = useState<LayoutOrientation>(getDefaultOrientation);
  const [expanded, setExpanded] = useState(false);
  const [inspected, setInspected] = useState<SdkLifecycleState | null>(null);
  const validTargets = SDK_LIFECYCLE_TRANSITIONS[current];
  const inspectedMeta = inspected ? STATE_META[inspected] : null;

  return (
    <section id="lifecycle-map" className="min-w-0 space-y-3">
      {/* Single balanced header row on mobile and desktop (UI-031) */}
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-2.5">
          <h2 className="sdk-heading truncate">Client state machine</h2>
          <span className="hidden shrink-0 font-mono text-xs text-[var(--foreground-muted)] sm:inline">
            Current: {current}
          </span>
        </div>

        <div
          role="group"
          aria-label="State machine view"
          className="flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)]/60 p-0.5"
        >
          <Button
            size="sm"
            variant={view === 'canvas' ? 'secondary' : 'ghost'}
            aria-pressed={view === 'canvas'}
            className="h-7 px-2.5 text-xs sm:px-3"
            onClick={() => setView('canvas')}
          >
            Diagram
          </Button>
          <Button
            size="sm"
            variant={view === 'list' ? 'secondary' : 'ghost'}
            aria-pressed={view === 'list'}
            className="h-7 px-2.5 text-xs sm:px-3"
            onClick={() => setView('list')}
          >
            Table
          </Button>
        </div>
      </div>

      {view === 'canvas' ? (
        <div
          data-mode={mode}
          className={cn(
            'sdk-graph relative w-full',
            expanded ? 'sdk-expanded h-dvh' : 'h-[400px] sm:h-[420px]',
          )}
          role="region"
          aria-label="Client lifecycle state machine diagram"
        >
          <ReactFlowProvider>
            <StateMachineCanvasInner
              current={current}
              mode={mode}
              setMode={setMode}
              orientation={orientation}
              setOrientation={setOrientation}
              expanded={expanded}
              setExpanded={setExpanded}
              onInspect={setInspected}
            />
          </ReactFlowProvider>
        </div>
      ) : (
        <LifecycleStateReferenceTable current={current} />
      )}

      <p className="sdk-note">
        <span className="sm:hidden">
          Current: <InlineCode>{current}</InlineCode>.{' '}
        </span>
        Valid transitions from <InlineCode>{current}</InlineCode>:{' '}
        {validTargets.length ? validTargets.join(', ') : 'none (terminal state)'}. Select any state
        to inspect entry conditions and operations.
      </p>

      <SdkInspectorOverlay
        open={inspected !== null}
        onOpenChange={(open) => !open && setInspected(null)}
        title={inspected ? <span className="font-mono">{inspected}</span> : 'Lifecycle state'}
        {...(inspectedMeta ? { description: inspectedMeta.group } : {})}
        dialogClassName="w-[min(34rem,calc(100%-2rem))] max-h-[85dvh]"
      >
        {inspected && inspectedMeta && (
          <div className="space-y-3 text-sm">
            <p className="text-[var(--foreground-secondary)]">{inspectedMeta.description}</p>
            <div className="grid gap-2 text-xs sm:grid-cols-2">
              <div>
                <span className="font-semibold text-[var(--foreground)]">Available APIs: </span>
                <span className="font-mono text-[var(--foreground-muted)]">
                  {inspectedMeta.operations}
                </span>
              </div>
              <div>
                <span className="font-semibold text-[var(--foreground)]">Resources: </span>
                <span className="text-[var(--foreground-muted)]">{inspectedMeta.resources}</span>
              </div>
              <div>
                <span className="font-semibold text-[var(--foreground)]">Events: </span>
                <span className="font-mono text-[var(--foreground-muted)]">
                  {inspectedMeta.events}
                </span>
              </div>
              <div>
                <span className="font-semibold text-[var(--foreground)]">Next states: </span>
                <span className="font-mono text-[var(--foreground-muted)]">
                  {SDK_LIFECYCLE_TRANSITIONS[inspected].length
                    ? SDK_LIFECYCLE_TRANSITIONS[inspected].join(', ')
                    : 'none (terminal)'}
                </span>
              </div>
            </div>
            <div className="pt-1">
              <Link
                to="/sdk/api"
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--foreground)] underline underline-offset-4"
              >
                Open Client API reference
                <Icon name="arrowRight" size={12} />
              </Link>
            </div>
          </div>
        )}
      </SdkInspectorOverlay>
    </section>
  );
}

export function LifecycleStateReferenceTable({
  current,
}: {
  readonly current?: SdkLifecycleState;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>State</TableHead>
          <TableHead>Description</TableHead>
          <TableHead>Available operations</TableHead>
          <TableHead>Valid next states</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {ALL_STATES.map((state) => {
          const meta = STATE_META[state];
          const targets = SDK_LIFECYCLE_TRANSITIONS[state];
          return (
            <TableRow key={state}>
              <TableCell className="whitespace-nowrap">
                <InlineCode kind={state === current ? 'package' : 'default'}>{state}</InlineCode>
              </TableCell>
              <TableCell className="whitespace-normal text-xs">{meta.description}</TableCell>
              <TableCell className="font-mono text-xs whitespace-normal">
                {meta.operations}
              </TableCell>
              <TableCell className="font-mono text-xs whitespace-normal">
                {targets.length ? targets.join(', ') : 'none (terminal)'}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

export function LifecycleDocsSections() {
  return (
    <DocsContent>
      <h2 id="state-reference">Lifecycle state reference</h2>
      <p>
        Every transition below is derived directly from{' '}
        <InlineCode>SDK_LIFECYCLE_TRANSITIONS</InlineCode> in{' '}
        <InlineCode>packages/sdk/src/contracts.ts</InlineCode>.
      </p>
      <LifecycleStateReferenceTable />

      <h2 id="transitions">Key lifecycle stages</h2>
      <p>
        <strong>Initialization:</strong> <InlineCode>client.initialize()</InlineCode> opens the
        configured storage adapter, verifies capabilities, and transitions{' '}
        <InlineCode>created</InlineCode> → <InlineCode>initializing</InlineCode> →{' '}
        <InlineCode>ready</InlineCode>. Repeated calls reuse the active initialization promise
        instead of double-opening storage.
      </p>
      <p>
        <strong>Starting, pausing &amp; stopping:</strong> <InlineCode>client.start()</InlineCode>{' '}
        moves to <InlineCode>running</InlineCode>. Calling <InlineCode>client.pause()</InlineCode>{' '}
        suspends sync without blocking local writes. <InlineCode>client.stop()</InlineCode> aborts
        in-flight sync requests and leaves storage readable in <InlineCode>stopped</InlineCode>.
      </p>
      <p>
        <strong>Failure &amp; recovery:</strong> Transient push/pull failures trigger bounded
        retries and per-client circuit breaking, transitioning into{' '}
        <InlineCode>degraded</InlineCode> or <InlineCode>recovering</InlineCode>. Lost push
        responses record <InlineCode>outcome_unknown</InlineCode> for safe receipt reconciliation.
      </p>
      <p>
        <strong>Disposal:</strong> <InlineCode>client.dispose()</InlineCode> transitions to terminal{' '}
        <InlineCode>disposed</InlineCode>, unsubscribes all listeners, cancels pending work, and
        fences late async responses so stale data can never bleed across account switches.
      </p>
    </DocsContent>
  );
}
