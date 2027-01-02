import { DEVICE_COLORS } from '../causality/device-colors';
import { memo, useEffect, useId, useMemo, useState, useRef, useCallback } from 'react';
import {
  MiniMap,
  MarkerType,
  useViewport,
  Background,
  BackgroundVariant,
  BaseEdge,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Badge,
  Button,
  CodeBlock,
  Drawer,
  DrawerContent,
  Icon,
  IconButton,
  SegmentedControl,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Dialog,
  DialogTitle,
  DialogOverlay,
  DialogPortal,
  DialogRawContent,
  Tooltip,
  cn,
} from '@synclab/ui';
import { canonicalizeStateValue, measureApplicationPayloadBytes } from '@synclab/algorithms';
import { CRDT_TYPE_CATALOG, type CrdtTypeId } from '@synclab/core';
import { algorithm, type Transfer } from './replica-lab';
import { IsometricDeviceSvg, type IsometricDeviceKind } from '../causality/IsometricDeviceSvg';

export interface CrdtCanvasReplicaItem {
  readonly id: string;
  readonly label: string;
  readonly subtitle?: string;
  readonly deviceKind: IsometricDeviceKind;
  readonly accent?: 'blue' | 'emerald' | 'amber' | 'neutral' | 'rose';
  readonly valueText: string;
  readonly bands: readonly {
    label: string;
    parts: readonly { actor: string; amount: string; color: string }[];
  }[];
  readonly internalSummary: string;
  readonly internalJson: string;
  readonly lastOperation: string;
  readonly lastMerge: string;
  readonly pending: number;
  readonly status: 'converged' | 'divergent' | 'unavailable';
}

export interface CrdtReplicaCanvasProps {
  readonly crdtLabel: string;
  readonly replicas: readonly CrdtCanvasReplicaItem[];
  readonly transfers: readonly Transfer[];
  readonly pending: number;
  readonly type: CrdtTypeId;
  readonly converged: boolean;
  readonly className?: string;
}

interface ReplicaNodeData extends Record<string, unknown> {
  readonly item: CrdtCanvasReplicaItem;
  readonly isometric: boolean;
  readonly selected: boolean;
  readonly vertical: boolean;
  readonly openDetails: (id: string) => void;
}

type ReplicaNode = Node<ReplicaNodeData, 'replica'>;
type TransferEdge = Edge<{ transfer: Transfer }, 'transfer'>;

function Contributions({ item }: { item: CrdtCanvasReplicaItem }) {
  return item.bands.map(({ label, parts }) => {
    const total = parts.reduce((sum, p) => sum + BigInt(p.amount), 0n);
    const description = label + ' · ' + parts.map((p) => p.actor + ' ' + p.amount).join(' · ');
    return (
      <span
        key={label}
        role="img"
        aria-label={description}
        title={description}
        className="col-span-full flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-[var(--border)]"
      >
        {parts.map((p) =>
          BigInt(p.amount) > 0n ? (
            <span
              key={p.actor}
              style={{
                background: p.color,
                flex: Number((BigInt(p.amount) * 10000n) / total) || 1,
              }}
            />
          ) : null,
        )}
      </span>
    );
  });
}
const Replica = memo(function Replica({ data }: NodeProps<ReplicaNode>) {
  const { item, isometric, selected, vertical, openDetails } = data;
  const [open, setOpen] = useState(false);
  const color = DEVICE_COLORS[item.accent ?? 'neutral'];
  return (
    <div className={cn('crdt-node', selected && 'is-selected')}>
      <Handle type="target" position={vertical ? Position.Top : Position.Left} />
      <Handle
        id="reverse-in"
        type="target"
        position={vertical ? Position.Bottom : Position.Right}
      />
      <Handle id="detour-out" type="source" position={vertical ? Position.Right : Position.Top} />
      <Handle id="detour-in" type="target" position={vertical ? Position.Right : Position.Top} />
      <Handle id="down-out" type="source" position={Position.Bottom} />
      <Handle id="down-in" type="target" position={Position.Bottom} />
      <Handle id="up-out" type="source" position={Position.Top} />
      <Handle id="up-in" type="target" position={Position.Top} />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button className="crdt-node-face" type="button">
            {isometric ? (
              <IsometricDeviceSvg
                kind={item.deviceKind}
                accent={item.accent ?? 'neutral'}
                size={56}
              />
            ) : (
              <Icon name="device" size={30} />
            )}
            <span className="min-w-0">
              <strong style={{ color }}>{item.label}</strong>
              <span className="block truncate font-mono text-lg font-bold">{item.valueText}</span>
            </span>
            <Contributions item={item} />
            <span className="col-span-full block truncate font-mono text-xs text-[var(--foreground-muted)]">
              {item.internalSummary}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent className="z-[calc(var(--z-modal)+1)] space-y-2 text-xs">
          <strong>
            {item.label} · {item.subtitle}
          </strong>
          <p className="break-all font-mono">{item.valueText}</p>
          <p>Last update · {item.lastOperation}</p>
          <p>Last merge · {item.lastMerge}</p>
          <p>{item.pending} pending · Current lab state</p>
          <Button
            size="sm"
            onClick={() => {
              setOpen(false);
              openDetails(item.id);
            }}
          >
            Open details
          </Button>
        </PopoverContent>
      </Popover>
      <Handle type="source" position={vertical ? Position.Bottom : Position.Right} />
      <Handle id="reverse-out" type="source" position={vertical ? Position.Top : Position.Left} />
    </div>
  );
});

const TransferLine = memo(function TransferLine(props: EdgeProps<TransferEdge>) {
  const { data, id, markerEnd } = props;
  if (!data) return null;
  const { sourceX: x, sourceY: y, targetX: u, targetY: v } = props;
  const path =
    props.sourceHandleId === 'detour-out'
      ? props.sourcePosition === Position.Right
        ? `M ${x} ${y} C ${x + 38} ${y} ${u + 38} ${v} ${u} ${v}`
        : `M ${x} ${y} C ${x} ${y - 46} ${u} ${v - 46} ${u} ${v}`
      : getBezierPath(props)[0];
  const status = data.transfer.status;
  const color =
    status === 'merged'
      ? 'var(--success-foreground)'
      : status === 'pending'
        ? 'var(--warning-foreground)'
        : 'var(--danger-foreground)';
  return (
    <g>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd ?? ''}
        interactionWidth={24}
        style={{
          stroke: color,
          strokeWidth: props.selected ? 3 : 2,
          strokeDasharray: status === 'merged' ? 'none' : '5 4',
        }}
      />
      {status === 'merged' && (
        <circle
          className="crdt-packet"
          r="4"
          fill={color}
          style={{ offsetPath: `path("${path}")` }}
        />
      )}
    </g>
  );
});
const nodeTypes = { replica: Replica };
const edgeTypes = { transfer: TransferLine };

function formatProjection(value: unknown) {
  return typeof value === 'bigint'
    ? value.toString()
    : JSON.stringify(value, (_, v: unknown) => (typeof v === 'bigint' ? v.toString() : v));
}
function Compare({ transfer: t, type }: { transfer: Transfer; type: CrdtTypeId }) {
  const crdt = algorithm(type);
  const [json, setJson] = useState(false);
  const meta = CRDT_TYPE_CATALOG.find((item) => item.typeId === type);
  const before = crdt.validate(t.before);
  const after = crdt.validate(t.after);
  return (
    <div className="space-y-3 text-xs">
      <strong>
        {t.sourceId} → {t.targetId} · {t.id} · {meta?.label} v1
      </strong>
      <p>
        {t.outcome} · {measureApplicationPayloadBytes(t.payload)} B · {t.attempts}{' '}
        {t.attempts === 1 ? 'application' : 'applications'} · {t.delay} ms simulated delay
      </p>
      <p>{meta?.description}</p>
      <SegmentedControl
        aria-label="Merge comparison"
        value={json ? 'json' : 'fields'}
        onValueChange={(v) => setJson(v === 'json')}
        options={[
          { value: 'fields', label: 'Fields' },
          { value: 'json', label: 'JSON' },
        ]}
      />
      {json ? (
        <CodeBlock
          language="json"
          code={canonicalizeStateValue({ source: t.payload, before, after })}
        />
      ) : (
        [
          ['Source', t.payload],
          ['Destination', before],
          ['Result', after],
        ].map(([title, state]) => (
          <div key={String(title)} className="min-w-0 break-all">
            <strong>{String(title)}</strong>
            <p className="my-1 font-mono">{formatProjection(crdt.value(state))}</p>
            {state && typeof state === 'object'
              ? Object.entries(state).map(([key, val]) => {
                  const changed =
                    title === 'Result' &&
                    before &&
                    typeof before === 'object' &&
                    canonicalizeStateValue(Reflect.get(before, key)) !==
                      canonicalizeStateValue(val);
                  return (
                    <p
                      key={key}
                      className={cn(
                        'font-mono',
                        changed
                          ? 'text-[var(--success-foreground)]'
                          : 'text-[var(--foreground-muted)]',
                      )}
                    >
                      {key} · {canonicalizeStateValue(val)}{' '}
                      {title === 'Result' ? (changed ? '(changed)' : '(preserved)') : ''}
                    </p>
                  );
                })
              : null}
          </div>
        ))
      )}
    </div>
  );
}

function Zoom({ focus, reset }: { focus: string | null; reset: () => void }) {
  const { zoomIn, zoomOut, fitView } = useReactFlow();
  const { zoom } = useViewport();
  return (
    <div className="crdt-zoom">
      <IconButton
        aria-label="Zoom out"
        icon={<Icon name="minus" size={14} />}
        onClick={() => void zoomOut()}
      />
      <span className="min-w-10 text-center font-mono text-xs">{Math.round(zoom * 100)}%</span>
      <IconButton
        aria-label="Zoom in"
        icon={<Icon name="add" size={14} />}
        onClick={() => void zoomIn()}
      />
      <IconButton
        aria-label="Fit view"
        icon={<Icon name="expand" size={14} />}
        onClick={() => void fitView({ padding: 0.18, maxZoom: 1.3 })}
      />
      <IconButton
        aria-label="Reset layout"
        icon={<Icon name="refresh" size={14} />}
        onClick={reset}
      />
      {focus && (
        <IconButton
          aria-label="Focus selected replica"
          icon={<Icon name="search" size={14} />}
          onClick={() => void fitView({ nodes: [{ id: focus }], maxZoom: 1.5 })}
        />
      )}
    </div>
  );
}

function Canvas({
  replicas,
  transfers,
  converged,
  crdtLabel,
  pending,
  type,
}: CrdtReplicaCanvasProps) {
  const [mode, setMode] = useState<'graph' | 'list'>('graph');
  const [expanded, setExpanded] = useState(false);
  const [iso, setIso] = useState(true);
  const [map, setMap] = useState(false);
  const [width, setWidth] = useState(1000);
  const [selected, select] = useState<string | null>(null);
  const [positions, move] = useState<Record<string, { x: number; y: number }>>({});
  const [reset, refresh] = useState(0);
  const frame = useRef<HTMLDivElement>(null);
  const expand = useRef<HTMLButtonElement>(null);
  const id = useId();
  const flow = useReactFlow<ReplicaNode, TransferEdge>();
  const vertical = width < 650;
  const small = width < 900;
  const replica = replicas.find((r) => r.id === selected);
  const chosen = transfers.find((t) => 'edge-' + t.sequence === selected);
  const openDetails = useCallback((key: string) => select(key), []);
  useEffect(() => {
    const el = frame.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded]);
  useEffect(() => {
    move({});
  }, [vertical]);
  const nodes = useMemo<ReplicaNode[]>(
    () =>
      replicas.map((item, i) => ({
        id: item.id,
        type: 'replica',
        position:
          positions[item.id] ??
          (vertical
            ? { x: 0, y: i * 168 }
            : { x: (i < 3 ? i : 5 - i) * 320, y: Math.floor(i / 3) * 188 }),
        selected: selected === item.id,
        ariaLabel: item.label + ' · ' + item.valueText,
        data: { item, isometric: iso, selected: item.id === selected, openDetails, vertical },
      })),
    [replicas, positions, iso, selected, vertical, openDetails],
  );
  const edges = useMemo<TransferEdge[]>(() => {
    const routes = new Set<string>();
    return transfers.flatMap((t) => {
      if (t.sourceId === t.targetId) return [];
      const route = [t.sourceId, t.targetId].sort().join('-');
      if (routes.has(route)) return [];
      routes.add(route);
      const source = nodes.find((node) => node.id === t.sourceId)?.position;
      const target = nodes.find((node) => node.id === t.targetId)?.position;
      if (!source || !target) return [];
      const dx = target.x - source.x,
        dy = target.y - source.y;
      const detour = vertical ? Math.abs(dy) > 230 : Math.abs(dy) < 80 && Math.abs(dx) > 430;
      const handles = detour
        ? { sourceHandle: 'detour-out', targetHandle: 'detour-in' }
        : !vertical && Math.abs(dy) > 120
          ? {
              sourceHandle: dy > 0 ? 'down-out' : 'up-out',
              targetHandle: dy > 0 ? 'up-in' : 'down-in',
            }
          : (vertical ? dy : dx) < 0
            ? { sourceHandle: 'reverse-out', targetHandle: 'reverse-in' }
            : {};
      const key = 'edge-' + t.sequence;
      return [
        {
          id: key,
          source: t.sourceId,
          target: t.targetId,
          type: 'transfer' as const,
          selected: selected === key,
          ...handles,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color:
              t.status === 'merged'
                ? 'var(--success-foreground)'
                : t.status === 'pending'
                  ? 'var(--warning-foreground)'
                  : 'var(--danger-foreground)',
          },
          ariaLabel: `${t.sourceId} to ${t.targetId}, ${t.status}`,
          data: { transfer: t },
        },
      ];
    });
  }, [transfers, selected, nodes, vertical]);
  const inspecting = Boolean(replica || chosen);
  useEffect(() => {
    if (mode !== 'graph' || typeof requestAnimationFrame === 'undefined') return;
    const handle = requestAnimationFrame(
      () => void flow.fitView({ padding: 0.18, maxZoom: vertical ? 1 : 1.3 }),
    );
    return () => cancelAnimationFrame(handle);
  }, [mode, vertical, width, expanded, inspecting, replicas.length, reset, flow]);

  const details = replica ? (
    <div className="space-y-3 break-all text-xs">
      <p>
        {replica.label} · actor {replica.id} · {crdtLabel}
      </p>
      <strong className="block font-mono text-base">{replica.valueText}</strong>
      <p>{replica.lastOperation}</p>
      <p>{replica.lastMerge}</p>
      <p>{replica.pending} pending transfers</p>
      <CodeBlock language="json" code={replica.internalJson} />
    </div>
  ) : chosen ? (
    <Compare transfer={chosen} type={type} />
  ) : null;
  const title = replica ? 'Replica state' : 'Transfer details';
  const content = (
    <div
      className={cn('crdt-canvas', expanded && 'is-expanded')}
      ref={frame}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && inspecting && !small) select(null);
      }}
    >
      <div className="crdt-toolbar">
        <div className="flex flex-wrap items-center gap-2">
          <Icon name="topology" />
          <h2 className="text-sm font-bold">Replica state graph</h2>
          <Badge size="sm" tone={!converged ? 'warning' : pending ? 'info' : 'success'}>
            {!converged ? 'Divergent' : pending ? 'Equal · pending' : 'Converged'}
          </Badge>
          <span className="text-xs text-[var(--foreground-muted)]">{crdtLabel}</span>
        </div>
        <div className="flex items-center gap-1">
          <SegmentedControl<'graph' | 'list'>
            aria-label="Replica view"
            value={mode}
            onValueChange={setMode}
            options={[
              { value: 'graph', label: 'Graph' },
              { value: 'list', label: 'List' },
            ]}
          />
          {mode === 'graph' && (
            <>
              <Tooltip content="Isometric devices">
                <IconButton
                  aria-label="Isometric devices"
                  aria-pressed={iso}
                  icon={<Icon name={iso ? 'cube' : 'layers'} />}
                  onClick={() => setIso(!iso)}
                />
              </Tooltip>
              <Tooltip content="Minimap">
                <IconButton
                  aria-label="Minimap"
                  aria-pressed={map}
                  icon={<Icon name="dashboard" />}
                  onClick={() => setMap(!map)}
                />
              </Tooltip>
            </>
          )}
          <IconButton
            ref={expand}
            aria-label={expanded ? 'Exit fullscreen' : 'Fullscreen graph'}
            icon={<Icon name={expanded ? 'close' : 'expand'} />}
            onClick={() => setExpanded(!expanded)}
          />
        </div>
      </div>
      <div
        className="crdt-viewport"
        style={
          expanded
            ? undefined
            : {
                height: vertical
                  ? Math.min(710, replicas.length * 168 + 110)
                  : replicas.length > 3
                    ? 480
                    : 300,
              }
        }
      >
        {mode === 'graph' ? (
          <div className="crdt-plot relative min-w-0 flex-1">
            <ReactFlow<ReplicaNode, TransferEdge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              nodesConnectable={false}
              edgesReconnectable={false}
              deleteKeyCode={null}
              onNodesChange={(changes) => {
                for (const c of changes) {
                  if (c.type === 'position' && c.position) {
                    const p = c.position;
                    move((prev) => ({ ...prev, [c.id]: p }));
                  }
                }
              }}
              onPaneClick={() => select(null)}
              onEdgeClick={(_, e) => select(e.id)}
              onEdgesChange={(changes) => {
                for (const c of changes) if (c.type === 'select' && c.selected) select(c.id);
              }}
              fitView
              fitViewOptions={{ padding: 0.18, maxZoom: vertical ? 1 : 1.3 }}
              minZoom={0.25}
              maxZoom={2}
              zoomOnScroll={false}
              zoomOnPinch
              proOptions={{ hideAttribution: true }}
            >
              <Background
                id={id}
                variant={BackgroundVariant.Dots}
                gap={16}
                size={1.15}
                color="color-mix(in srgb,var(--foreground-muted) 24%,transparent)"
              />
              {map && (
                <MiniMap
                  pannable
                  zoomable
                  nodeColor="var(--foreground-muted)"
                  maskColor="color-mix(in srgb,var(--surface) 65%,transparent)"
                  style={{ background: 'var(--surface)', width: 112, height: 72, borderRadius: 12 }}
                />
              )}
            </ReactFlow>
            <Zoom
              focus={replica?.id ?? null}
              reset={() => {
                move({});
                refresh((n) => n + 1);
              }}
            />
          </div>
        ) : (
          <div className="scrollbar-premium min-w-0 flex-1 overflow-auto">
            {replicas.map((r) => (
              <button
                className="flex w-full cursor-pointer flex-wrap justify-between gap-2 border-b border-[var(--border)] p-4 text-xs hover:bg-[var(--surface-hover)]"
                type="button"
                key={r.id}
                onClick={() => select(r.id)}
              >
                <strong>{r.label}</strong>
                <span className="break-all font-mono">
                  {r.valueText} · {r.internalSummary}
                </span>
              </button>
            ))}
            {transfers.map((t) => (
              <Button
                className="h-auto max-w-full whitespace-normal"
                key={t.sequence}
                variant="ghost"
                size="sm"
                onClick={() => select('edge-' + t.sequence)}
              >
                {t.id} · {t.sourceId} → {t.targetId} · {t.outcome}
              </Button>
            ))}
          </div>
        )}
        {details && !small && (
          <aside
            className="scrollbar-premium w-80 min-w-64 resize-x overflow-auto border-l border-[var(--border)] bg-[var(--surface)] p-4"
            style={{ maxWidth: '50%' }}
          >
            <div className="mb-3 flex items-center justify-between text-sm">
              <strong>{title}</strong>
              <IconButton
                aria-label="Close inspector"
                icon={<Icon name="close" />}
                onClick={() => select(null)}
              />
            </div>
            {details}
          </aside>
        )}
      </div>
      <div className="crdt-toolbar text-xs text-[var(--foreground-muted)]">
        <span>
          {replicas.length} replicas · {pending} pending · Latest transfer per pair
        </span>
        <div className="flex flex-wrap gap-1">
          {edges.length === 0
            ? 'Select a replica to inspect its state.'
            : edges.map((edge) => (
                <Button
                  key={edge.id}
                  variant="secondary"
                  size="compact"
                  onClick={() => select(edge.id)}
                >
                  {edge.source} → {edge.target} · {edge.data?.transfer.status}
                </Button>
              ))}
        </div>
      </div>
      {small && (
        <Drawer
          open={inspecting}
          onOpenChange={(open) => {
            if (!open) select(null);
          }}
        >
          <DrawerContent title={title} side="bottom">
            {details}
          </DrawerContent>
        </Drawer>
      )}
    </div>
  );
  return expanded ? (
    <Dialog open onOpenChange={setExpanded}>
      <DialogPortal>
        <DialogOverlay className="fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)]" />
        <DialogRawContent
          className="fixed inset-1 z-[var(--z-modal)] sm:inset-4"
          aria-describedby={undefined}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            expand.current?.focus();
          }}
          onEscapeKeyDown={(e) => {
            if (inspecting) {
              e.preventDefault();
              select(null);
            }
          }}
        >
          <DialogTitle className="sr-only">Replica state graph</DialogTitle>
          {content}
        </DialogRawContent>
      </DialogPortal>
    </Dialog>
  ) : (
    content
  );
}

export function CrdtReplicaCanvas(props: CrdtReplicaCanvasProps) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}
