import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getSmoothStepPath,
  getViewportForBounds,
  useReactFlow,
  useViewport,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type {
  MerkleComparisonResult,
  MerkleLeafEntry,
  MerkleNode,
  MerkleTree,
} from '@synclab/algorithms';
import {
  Badge,
  Button,
  Checkbox,
  CopyableValue,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  Select,
  Sheet,
  SheetContent,
  Tooltip,
  cn,
  type SyncLabIconName,
} from '@synclab/ui';

export interface MerkleRadixCanvasProps {
  readonly sourceTree: MerkleTree;
  readonly targetTree: MerkleTree;
  readonly comparison: MerkleComparisonResult;
  readonly sourceLabel: string;
  readonly targetLabel: string;
  readonly verifiedAt?: string;
}

type NodeStatus = 'match' | 'divergent' | 'missing';
type NodeKind = 'root' | 'branch' | 'leaf' | 'tombstone' | 'missing';
type LayoutDirection = 'TB' | 'LR';
type ViewScope = 'combined' | 'source' | 'peer';

interface MerkleGraphNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly label: string;
  readonly kind: NodeKind;
  readonly depth: number;
  readonly status: NodeStatus;
  readonly sourceDigest: string | null;
  readonly targetDigest: string | null;
  readonly recordCount: number;
  readonly tombstoneCount: number;
  readonly childCount: number;
  readonly stateKind: string | null;
  readonly hasHiddenChildren: boolean;
  readonly isExpanded: boolean;
}

interface MerkleFlowNodeData {
  readonly node: MerkleGraphNode;
  readonly direction: LayoutDirection;
  readonly onToggleExpand: (id: string) => void;
  readonly onInspect: (id: string) => void;
  readonly [key: string]: unknown;
}

const NODE_W = 228;
const NODE_H = 104;
const GAP_X = 28;
const GAP_Y = 58;
const MAX_VISIBLE_NODES = 120;

function shortHash(hash: string | null): string {
  if (!hash) return 'missing';
  return hash.slice(0, 10);
}

function statusTone(status: NodeStatus): 'success' | 'danger' | 'warning' {
  if (status === 'match') return 'success';
  if (status === 'missing') return 'warning';
  return 'danger';
}

function statusLabel(status: NodeStatus): string {
  if (status === 'match') return 'Match';
  if (status === 'missing') return 'Missing';
  return 'Divergent';
}

function statusIcon(kind: NodeKind, status: NodeStatus): SyncLabIconName {
  if (kind === 'root') return 'hierarchy';
  if (kind === 'tombstone') return 'delete';
  if (kind === 'missing' || status === 'missing') return 'warning';
  if (kind === 'leaf') return 'commit';
  return 'folder';
}

const MerkleNodeCard = memo(function MerkleNodeCard({
  data,
  selected,
}: NodeProps<Node<MerkleFlowNodeData>>) {
  const { node, direction, onToggleExpand, onInspect } = data;
  const isTB = direction === 'TB';
  const hasChildren = node.childCount > 0 || node.hasHiddenChildren;
  const canToggle = node.kind === 'root' || node.kind === 'branch' || hasChildren;

  return (
    <div
      role="group"
      aria-label={`Inspect Merkle node ${node.label}, ${statusLabel(node.status)}, hash ${shortHash(node.sourceDigest ?? node.targetDigest)}`}
      onClick={() => onInspect(node.id)}
      className={cn(
        'relative flex h-[104px] w-[228px] cursor-pointer flex-col justify-between rounded-[var(--radius-card)] border bg-[var(--surface)] p-3 text-[var(--foreground)] shadow-sm transition-colors',
        selected
          ? 'border-[var(--interactive-outline)] ring-2 ring-[var(--interactive-outline)]/60'
          : node.status === 'match'
            ? 'border-[var(--border)] hover:border-[var(--success)]/70'
            : node.status === 'missing'
              ? 'border-[var(--warning)]/60 hover:border-[var(--warning)]'
              : 'border-[var(--danger)]/60 hover:border-[var(--danger)]',
      )}
    >
      {node.parentId ? (
        <Handle
          type="target"
          position={isTB ? Position.Top : Position.Left}
          className="!size-2 !border-[var(--background)] !bg-[var(--border-strong)]"
        />
      ) : null}

      <div className="flex min-w-0 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={cn(
              'grid size-7 shrink-0 place-items-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/60',
              node.status === 'match'
                ? 'text-[var(--success)]'
                : node.status === 'missing'
                  ? 'text-[var(--warning)]'
                  : 'text-[var(--danger)]',
            )}
          >
            <Icon name={statusIcon(node.kind, node.status)} size={14} />
          </span>
          <div className="min-w-0">
            <p className="truncate font-mono text-xs font-bold leading-tight text-[var(--foreground)]">
              {node.label}
            </p>
            <p className="truncate text-[10px] text-[var(--foreground-muted)] capitalize">
              {node.kind}
            </p>
          </div>
        </div>

        <Badge tone={statusTone(node.status)} size="sm" className="shrink-0 whitespace-nowrap">
          {statusLabel(node.status)}
        </Badge>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-[var(--border)]/60 pt-1.5">
        <span className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
          {shortHash(node.sourceDigest ?? node.targetDigest)}
        </span>

        <div className="flex shrink-0 items-center gap-1.5">
          <span className="font-mono text-[10px] text-[var(--foreground-muted)] tabular-nums">
            {node.kind === 'leaf' || node.kind === 'tombstone'
              ? (node.stateKind ?? 'active')
              : `${node.recordCount} rec`}
          </span>
          {canToggle && (node.childCount > 0 || node.hasHiddenChildren) ? (
            <button
              type="button"
              aria-label={`${node.isExpanded ? 'Collapse' : 'Expand'} ${node.label}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleExpand(node.id);
              }}
              className="nodrag inline-flex size-5 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-elevated)]/70 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Icon name={node.isExpanded ? 'chevronUp' : 'chevronDown'} size={11} />
            </button>
          ) : null}
        </div>
      </div>

      {canToggle && (node.childCount > 0 || node.hasHiddenChildren) ? (
        <Handle
          type="source"
          position={isTB ? Position.Bottom : Position.Right}
          className="!size-2 !border-[var(--background)] !bg-[var(--border-strong)]"
        />
      ) : null}
    </div>
  );
});

const nodeTypes = { merkleNode: MerkleNodeCard };

interface MerkleEdgeData {
  readonly status: NodeStatus;
  readonly reducedMotion: boolean;
  readonly [key: string]: unknown;
}

/**
 * Custom React Flow edge with distinct flow animation per verification state:
 * - match: calm solid emerald line + slow pulse dot (verified sync)
 * - divergent: crimson dashed animated stream + rapid alert pulse dot (mismatch)
 * - missing: amber dashed line + gentle pulse dot (missing subtree/record on peer)
 */
const MerkleFlowEdge = memo(function MerkleFlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  data,
}: EdgeProps<Edge<MerkleEdgeData>>) {
  const status: NodeStatus = data?.status ?? 'match';
  const reducedMotion = data?.reducedMotion ?? false;
  const [edgePath] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 12,
  });

  const stroke =
    status === 'match'
      ? 'var(--success)'
      : status === 'missing'
        ? 'var(--warning)'
        : 'var(--danger)';

  const dashArray =
    status === 'match' ? undefined : status === 'missing' ? '6 5' : '8 5';
  const dur = status === 'divergent' ? '1.35s' : status === 'missing' ? '2.4s' : '3.2s';

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        {...(markerEnd ? { markerEnd } : {})}
        style={{
          stroke,
          strokeWidth: status === 'match' ? 1.75 : 2.15,
          strokeOpacity: status === 'match' ? 0.72 : 0.9,
          ...(dashArray ? { strokeDasharray: dashArray } : {}),
          ...(!reducedMotion && dashArray
            ? {
                animation: `merkle-dash-flow ${status === 'divergent' ? '0.9s' : '1.6s'} linear infinite`,
              }
            : {}),
        }}
      />
      {!reducedMotion ? (
        <circle r={status === 'match' ? 2.6 : 3.2} fill={stroke} opacity={0.95}>
          <animateMotion dur={dur} repeatCount="indefinite" path={edgePath} />
        </circle>
      ) : null}
    </>
  );
});

const edgeTypes = { merkleEdge: MerkleFlowEdge };

function ToolButton({
  label,
  icon,
  action,
  active,
  disabled = false,
}: {
  label: string;
  icon: SyncLabIconName;
  action: () => void;
  active?: boolean;
  disabled?: boolean;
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
          'size-8 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
          active && 'bg-[var(--background)] text-[var(--foreground)] shadow-sm ring-1 ring-[var(--interactive-outline)]/80',
        )}
      >
        <Icon name={icon} size={15} />
      </Button>
    </Tooltip>
  );
}

function ZoomControls({ fit }: { fit: () => void }) {
  const { zoom } = useViewport();
  const flow = useReactFlow();
  return (
    <div className="absolute bottom-3 left-2.5 z-10 flex items-center rounded-full border border-[var(--border)] bg-[var(--surface)] p-1 shadow-sm">
      <ToolButton label="Zoom out" icon="minus" action={() => void flow.zoomOut()} />
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button size="sm" variant="ghost" className="h-7 w-14 px-1 font-mono text-xs tabular-nums">
            {Math.round(zoom * 100)}%
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {[25, 50, 75, 100, 125, 150, 200].map((z) => (
            <DropdownMenuItem key={z} onSelect={() => void flow.zoomTo(z / 100)}>
              {z}%
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <ToolButton label="Zoom in" icon="add" action={() => void flow.zoomIn()} />
      <ToolButton label="Fit view" icon="expand" action={fit} />
    </div>
  );
}

function collectBranchIds(
  sNode: MerkleNode | undefined,
  tNode: MerkleNode | undefined,
  path = '',
): string[] {
  const id = path || 'root';
  const keys = Array.from(
    new Set([...Object.keys(sNode?.children ?? {}), ...Object.keys(tNode?.children ?? {})]),
  );
  const out = [id];
  for (const key of keys) {
    out.push(
      ...collectBranchIds(
        sNode?.children[key],
        tNode?.children[key],
        path ? `${path}/${key}` : key,
      ),
    );
  }
  return out;
}

function projectMerkleGraph(
  sourceRoot: MerkleNode,
  targetRoot: MerkleNode,
  mismatchedSet: ReadonlySet<string>,
  expandedIds: ReadonlySet<string>,
  viewScope: ViewScope,
  divergentOnly: boolean,
): {
  nodes: MerkleGraphNode[];
  childrenMap: Map<string, string[]>;
  truncated: boolean;
} {
  const nodes: MerkleGraphNode[] = [];
  const childrenMap = new Map<string, string[]>();
  let truncated = false;

  const visit = (
    path: string,
    parentId: string | null,
    depth: number,
    sNode: MerkleNode | undefined,
    tNode: MerkleNode | undefined,
  ): string | null => {
    if (nodes.length >= MAX_VISIBLE_NODES) {
      truncated = true;
      return null;
    }

    const effS = viewScope === 'peer' ? undefined : sNode;
    const effT = viewScope === 'source' ? undefined : tNode;

    const id = path || 'root';
    const isMissing =
      viewScope === 'combined' && (!sNode || !tNode);
    const isMismatched =
      viewScope === 'combined' &&
      (isMissing || mismatchedSet.has(id) || sNode?.digest !== tNode?.digest);
    const status: NodeStatus =
      viewScope !== 'combined' ? 'match' : isMissing ? 'missing' : isMismatched ? 'divergent' : 'match';

    if (divergentOnly && id !== 'root' && status === 'match') {
      return null;
    }

    const childKeys = Array.from(
      new Set([
        ...Object.keys(effS?.children ?? {}),
        ...Object.keys(effT?.children ?? {}),
      ]),
    ).sort();

    const leafKeys = Array.from(
      new Set([
        ...(effS?.entries.map((e) => e.recordId) ?? []),
        ...(effT?.entries.map((e) => e.recordId) ?? []),
      ]),
    ).sort();

    const isLeafContainer =
      (effS?.isLeaf ?? false) || (effT?.isLeaf ?? false) || childKeys.length === 0;
    const totalSub = isLeafContainer ? leafKeys.length : childKeys.length;
    const isExpanded = expandedIds.has(id);

    const recordCount = Math.max(effS?.recordCount ?? 0, effT?.recordCount ?? 0);
    const tombstoneCount = Math.max(effS?.tombstoneCount ?? 0, effT?.tombstoneCount ?? 0);
    const label =
      id === 'root' ? 'root' : id.includes('/') ? `bucket/${id.split('/').pop()}` : `bucket/${id}`;

    nodes.push({
      id,
      parentId,
      label,
      // Always preserve 'branch' so missing subtrees still render their source handle & child edges!
      kind: id === 'root' ? 'root' : 'branch',
      depth,
      status,
      sourceDigest: sNode?.digest ?? null,
      targetDigest: tNode?.digest ?? null,
      recordCount,
      tombstoneCount,
      childCount: totalSub,
      stateKind: null,
      hasHiddenChildren: totalSub > 0 && !isExpanded,
      isExpanded,
    });

    const childIds: string[] = [];
    if (isExpanded && totalSub > 0) {
      if (isLeafContainer) {
        for (const recId of leafKeys) {
          if (nodes.length >= MAX_VISIBLE_NODES) {
            truncated = true;
            break;
          }
          const sEntry: MerkleLeafEntry | undefined = sNode?.entries.find(
            (e) => e.recordId === recId,
          );
          const tEntry: MerkleLeafEntry | undefined = tNode?.entries.find(
            (e) => e.recordId === recId,
          );
          const leafMissing = viewScope === 'combined' && (!sEntry || !tEntry);
          const leafStatus: NodeStatus =
            viewScope !== 'combined'
              ? 'match'
              : leafMissing
                ? 'missing'
                : sEntry?.digest !== tEntry?.digest
                  ? 'divergent'
                  : 'match';
          if (divergentOnly && leafStatus === 'match') continue;

          const stateKind = sEntry?.stateKind ?? tEntry?.stateKind ?? null;
          const leafKind: NodeKind = leafMissing
            ? 'missing'
            : stateKind === 'tombstone'
              ? 'tombstone'
              : 'leaf';
          const leafId = `${id}::${recId}`;

          nodes.push({
            id: leafId,
            parentId: id,
            label: recId,
            kind: leafKind,
            depth: depth + 1,
            status: leafStatus,
            sourceDigest: sEntry?.digest ?? null,
            targetDigest: tEntry?.digest ?? null,
            recordCount: 1,
            tombstoneCount: leafKind === 'tombstone' ? 1 : 0,
            childCount: 0,
            stateKind,
            hasHiddenChildren: false,
            isExpanded: false,
          });
          childIds.push(leafId);
        }
      } else {
        for (const bucket of childKeys) {
          const nextPath = path ? `${path}/${bucket}` : bucket;
          const cid = visit(
            nextPath,
            id,
            depth + 1,
            sNode?.children[bucket],
            tNode?.children[bucket],
          );
          if (cid) childIds.push(cid);
        }
      }
    }
    childrenMap.set(id, childIds);
    return id;
  };

  visit('', null, 0, sourceRoot, targetRoot);
  return { nodes, childrenMap, truncated };
}

function layoutHierarchical(
  graphNodes: readonly MerkleGraphNode[],
  childrenMap: ReadonlyMap<string, readonly string[]>,
  direction: LayoutDirection,
): Map<string, { x: number; y: number }> {
  const isTB = direction === 'TB';
  const spanMap = new Map<string, number>();
  const unitSpan = isTB ? NODE_W : NODE_H;
  const siblingGap = isTB ? GAP_X : 20;
  const levelStep = isTB ? NODE_H + GAP_Y : NODE_W + 64;

  const measure = (id: string): number => {
    const kids = childrenMap.get(id) ?? [];
    if (kids.length === 0) {
      spanMap.set(id, unitSpan);
      return unitSpan;
    }
    const sum =
      kids.reduce((acc, cid) => acc + measure(cid), 0) +
      Math.max(0, kids.length - 1) * siblingGap;
    const span = Math.max(unitSpan, sum);
    spanMap.set(id, span);
    return span;
  };

  if (graphNodes.some((n) => n.id === 'root')) measure('root');

  const coords = new Map<string, { x: number; y: number }>();
  const place = (id: string, start: number, depth: number) => {
    const span = spanMap.get(id) ?? unitSpan;
    const center = start + span / 2 - unitSpan / 2;
    coords.set(id, isTB ? { x: center, y: depth * levelStep } : { x: depth * levelStep, y: center });

    const kids = childrenMap.get(id) ?? [];
    if (kids.length > 0) {
      const kidsTotal =
        kids.reduce((acc, cid) => acc + (spanMap.get(cid) ?? unitSpan), 0) +
        Math.max(0, kids.length - 1) * siblingGap;
      let cursor = start + (span - kidsTotal) / 2;
      for (const cid of kids) {
        const kw = spanMap.get(cid) ?? unitSpan;
        place(cid, cursor, depth + 1);
        cursor += kw + siblingGap;
      }
    }
  };

  if (graphNodes.some((n) => n.id === 'root')) place('root', 0, 0);
  return coords;
}

function MerkleInspectorBody({
  node,
  sourceLabel,
  targetLabel,
  verifiedAt,
  onToggleExpand,
  onFocus,
}: {
  node: MerkleGraphNode;
  sourceLabel: string;
  targetLabel: string;
  verifiedAt: string | undefined;
  onToggleExpand: (id: string) => void;
  onFocus: (id: string) => void;
}) {
  const canToggle = node.kind === 'root' || node.kind === 'branch';
  return (
    <div className="space-y-3.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name={statusIcon(node.kind, node.status)} size={15} className="shrink-0" />
          <span className="truncate font-mono text-sm font-semibold text-[var(--foreground)]">
            {node.label}
          </span>
        </div>
        <Badge tone={statusTone(node.status)} size="sm">
          {statusLabel(node.status)}
        </Badge>
      </div>

      <dl className="grid grid-cols-2 gap-2.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3">
        <div>
          <dt className="text-[11px] text-[var(--foreground-muted)]">Type</dt>
          <dd className="font-mono font-medium capitalize text-[var(--foreground)]">{node.kind}</dd>
        </div>
        <div>
          <dt className="text-[11px] text-[var(--foreground-muted)]">Depth</dt>
          <dd className="font-mono font-medium text-[var(--foreground)] tabular-nums">
            {node.depth}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-[var(--foreground-muted)]">Records</dt>
          <dd className="font-mono font-medium text-[var(--foreground)] tabular-nums">
            {node.recordCount}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-[var(--foreground-muted)]">Tombstones</dt>
          <dd className="font-mono font-medium text-[var(--foreground)] tabular-nums">
            {node.tombstoneCount}
          </dd>
        </div>
      </dl>

      <div className="space-y-2.5">
        <div className="space-y-1">
          <p className="text-[11px] font-medium text-[var(--foreground-muted)]">
            {sourceLabel} SHA-256
          </p>
          {node.sourceDigest ? (
            <CopyableValue
              value={node.sourceDigest}
              displayValue={`${node.sourceDigest.slice(0, 18)}…`}
              label={`Copy ${sourceLabel} SHA-256`}
              className="w-full justify-between rounded-full px-3 py-1 text-[11px]"
            />
          ) : (
            <p className="font-mono text-[11px] text-[var(--warning)]">Missing on source replica</p>
          )}
        </div>

        <div className="space-y-1">
          <p className="text-[11px] font-medium text-[var(--foreground-muted)]">
            {targetLabel} SHA-256
          </p>
          {node.targetDigest ? (
            <CopyableValue
              value={node.targetDigest}
              displayValue={`${node.targetDigest.slice(0, 18)}…`}
              label={`Copy ${targetLabel} SHA-256`}
              className="w-full justify-between rounded-full px-3 py-1 text-[11px]"
            />
          ) : (
            <p className="font-mono text-[11px] text-[var(--warning)]">Missing on target replica</p>
          )}
        </div>
      </div>

      {verifiedAt ? (
        <p className="font-mono text-[11px] text-[var(--foreground-muted)]">
          Verified {new Date(verifiedAt).toLocaleTimeString()}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2 pt-1">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-8 flex-1"
          onClick={() => onFocus(node.id)}
        >
          Focus branch
        </Button>
        {canToggle && (node.childCount > 0 || node.hasHiddenChildren) ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 flex-1"
            onClick={() => onToggleExpand(node.id)}
          >
            {node.isExpanded ? 'Collapse' : 'Expand'}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function MerkleCanvasInner({
  sourceTree,
  targetTree,
  comparison,
  sourceLabel,
  targetLabel,
  verifiedAt,
}: MerkleRadixCanvasProps) {
  const flow = useReactFlow();
  const paneRef = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 800, height: 460 });

  const [hand, setHand] = useState(false);
  const [direction, setDirection] = useState<LayoutDirection>('TB');
  const [viewScope, setViewScope] = useState<ViewScope>('combined');
  const [divergentOnly, setDivergentOnly] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [showMinimap, setShowMinimap] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [renderedNode, setRenderedNode] = useState<MerkleGraphNode | null>(null);
  const [popoverVisible, setPopoverVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isMobile, setIsMobile] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      setReducedMotion(
        mq.matches || document.documentElement.getAttribute('data-motion') === 'reduce',
      );
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const mismatchedSet = useMemo(
    () => new Set(comparison.mismatchedBranches),
    [comparison.mismatchedBranches],
  );
  const allBranches = useMemo(
    () => collectBranchIds(sourceTree.root, targetTree.root),
    [sourceTree.root, targetTree.root],
  );

  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>(['root']);
    for (const id of comparison.mismatchedBranches) initial.add(id);
    return initial;
  });

  useEffect(() => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.add('root');
      for (const id of comparison.mismatchedBranches) next.add(id);
      return next;
    });
  }, [sourceTree.root.digest, targetTree.root.digest, comparison.mismatchedBranches]);

  useEffect(() => {
    const el = paneRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(([entry]) => {
      if (entry) {
        setSize({
          width: entry.contentRect.width || 800,
          height: entry.contentRect.height || 460,
        });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const toggleExpand = useCallback((id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const expandAll = () => setExpandedIds(new Set(allBranches));
  const collapseAll = () => setExpandedIds(new Set(['root']));

  const { nodes: graphNodes, childrenMap, truncated } = useMemo(
    () =>
      projectMerkleGraph(
        sourceTree.root,
        targetTree.root,
        mismatchedSet,
        expandedIds,
        viewScope,
        divergentOnly,
      ),
    [sourceTree.root, targetTree.root, mismatchedSet, expandedIds, viewScope, divergentOnly],
  );

  const coords = useMemo(
    () => layoutHierarchical(graphNodes, childrenMap, direction),
    [graphNodes, childrenMap, direction],
  );

  const nodeMap = useMemo(() => new Map(graphNodes.map((n) => [n.id, n])), [graphNodes]);

  const rfNodes: Node<MerkleFlowNodeData>[] = useMemo(
    () =>
      graphNodes.map((n) => ({
        id: n.id,
        type: 'merkleNode',
        position: coords.get(n.id) ?? { x: 0, y: 0 },
        width: NODE_W,
        height: NODE_H,
        selected: selectedId === n.id,
        ariaLabel: `${n.label} (${statusLabel(n.status)})`,
        data: {
          node: n,
          direction,
          onToggleExpand: toggleExpand,
          onInspect: setSelectedId,
        },
      })),
    [graphNodes, coords, selectedId, direction, toggleExpand],
  );

  const rfEdges: Edge<MerkleEdgeData>[] = useMemo(
    () =>
      graphNodes
        .filter((n) => n.parentId && nodeMap.has(n.parentId))
        .map((n) => {
          const stroke =
            n.status === 'match'
              ? 'var(--success)'
              : n.status === 'missing'
                ? 'var(--warning)'
                : 'var(--danger)';
          return {
            id: `${n.parentId}->${n.id}`,
            source: n.parentId ?? 'root',
            target: n.id,
            type: 'merkleEdge',
            data: { status: n.status, reducedMotion },
            markerEnd: { type: MarkerType.ArrowClosed, color: stroke },
          };
        }),
    [graphNodes, nodeMap, reducedMotion],
  );

  const fitNodes = useCallback(
    (subsetIds?: readonly string[]) => {
      const targetNodes = subsetIds
        ? rfNodes.filter((n) => subsetIds.includes(n.id))
        : rfNodes;
      if (targetNodes.length === 0 || width <= 0 || height <= 0) return;
      const minX = Math.min(...targetNodes.map((n) => n.position.x));
      const minY = Math.min(...targetNodes.map((n) => n.position.y));
      const maxX = Math.max(...targetNodes.map((n) => n.position.x)) + NODE_W;
      const maxY = Math.max(...targetNodes.map((n) => n.position.y)) + NODE_H;
      const vp = getViewportForBounds(
        { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
        Math.max(1, width - 48),
        Math.max(1, height - 72),
        0.15,
        subsetIds ? 1.2 : 1.0,
        0.12,
      );
      void flow.setViewport({ ...vp, x: vp.x + 24, y: vp.y + 20 });
    },
    [rfNodes, width, height, flow],
  );

  useEffect(() => {
    const raf = requestAnimationFrame(() => fitNodes());
    return () => cancelAnimationFrame(raf);
  }, [direction, viewScope, divergentOnly, expandedIds.size, fitNodes]);

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (
      !(e.target instanceof HTMLElement) ||
      e.target.closest('input,textarea,select,[role=dialog],[role=menu]')
    ) {
      return;
    }
    const key = e.key.toLowerCase();
    if (key === 'v') setHand(false);
    else if (key === 'h') setHand(true);
    else if (key === 'escape') {
      if (selectedId) setSelectedId(null);
      else if (fullscreen) setFullscreen(false);
    } else if (e.key === '+' || e.key === '=') void flow.zoomIn();
    else if (e.key === '-' || e.key === '_') void flow.zoomOut();
  };

  const selectedNode = selectedId ? (nodeMap.get(selectedId) ?? null) : null;

  // Retain node content briefly on close so the popover exits smoothly (opacity + transform).
  useEffect(() => {
    if (selectedNode && !isMobile) {
      setRenderedNode(selectedNode);
      const raf = requestAnimationFrame(() => setPopoverVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    setPopoverVisible(false);
    if (!renderedNode) return;
    const timer = window.setTimeout(() => setRenderedNode(null), reducedMotion ? 0 : 220);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode, isMobile, reducedMotion]);
  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return graphNodes.filter((n) => {
      if (!q) return true;
      return (
        n.label.toLowerCase().includes(q) ||
        (n.sourceDigest ?? '').toLowerCase().includes(q) ||
        (n.targetDigest ?? '').toLowerCase().includes(q) ||
        n.kind.toLowerCase().includes(q)
      );
    });
  }, [graphNodes, searchQuery]);

  return (
    <div
      role="region"
      aria-label="Merkle Radix Tree canvas"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={cn(
        'flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]',
        fullscreen && 'fixed inset-3 z-50 shadow-2xl',
      )}
    >
      {/* Scoped keyframes for animated dashed Merkle edges */}
      <style>{`
        @keyframes merkle-dash-flow {
          from { stroke-dashoffset: 26; }
          to { stroke-dashoffset: 0; }
        }
      `}</style>
      {/* Network Playground–matched Canvas Toolbar */}
      <div className="scrollbar-none flex min-w-0 flex-nowrap items-center justify-between gap-2 overflow-x-auto border-b border-[var(--border)] bg-[var(--surface)] px-3 py-2">
        <div className="flex shrink-0 items-center gap-2">
          <div
            role="group"
            aria-label="Pointer mode"
            className="flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface-elevated)]/60 p-0.5"
          >
            <ToolButton label="Select (V)" icon="pointer" active={!hand} action={() => setHand(false)} />
            <ToolButton label="Pan (H)" icon="hand" active={hand} action={() => setHand(true)} />
          </div>

          <div className="w-32 shrink-0">
            <Select
              aria-label="Tree layout direction"
              value={direction}
              onValueChange={(v) => setDirection(v as LayoutDirection)}
              className="h-8 text-xs"
              options={[
                { value: 'TB', label: 'Top-down' },
                { value: 'LR', label: 'Left-right' },
              ]}
            />
          </div>

          <div className="w-32 shrink-0">
            <Select
              aria-label="Tree comparison view"
              value={viewScope}
              onValueChange={(v) => setViewScope(v as ViewScope)}
              className="h-8 text-xs"
              options={[
                { value: 'combined', label: 'Combined' },
                { value: 'source', label: 'Source' },
                { value: 'peer', label: 'Peer' },
              ]}
            />
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant={divergentOnly ? 'primary' : 'secondary'}
            aria-pressed={divergentOnly}
            onClick={() => setDivergentOnly((d) => !d)}
            className="h-8 shrink-0 gap-1 px-2.5 text-xs whitespace-nowrap"
          >
            <Icon name="warning" size={12} />
            <span className="hidden sm:inline">Divergent</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={expandAll}
            className="h-8 shrink-0 px-2.5 text-xs whitespace-nowrap"
          >
            Expand all
          </Button>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={collapseAll}
            className="hidden h-8 shrink-0 px-2.5 text-xs whitespace-nowrap sm:inline-flex"
          >
            Collapse
          </Button>

          <Popover open={searchOpen} onOpenChange={setSearchOpen}>
            <Tooltip content="Search Merkle tree">
              <PopoverTrigger asChild>
                <Button
                  size="compact"
                  variant="icon"
                  aria-label="Search Merkle tree"
                  className="size-8 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  <Icon name="search" size={15} />
                </Button>
              </PopoverTrigger>
            </Tooltip>
            <PopoverContent align="end" className="w-72 space-y-2.5 p-3">
              <SearchInput
                aria-label="Find Merkle node"
                placeholder="Prefix, record ID, or hash"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onClear={() => setSearchQuery('')}
              />
              <div className="scrollbar-premium max-h-56 space-y-1 overflow-y-auto pr-1">
                {searchMatches.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--foreground-muted)]">
                    No matching nodes
                  </p>
                ) : (
                  searchMatches.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setSearchOpen(false);
                        setSelectedId(n.id);
                        fitNodes([n.id]);
                      }}
                      className="flex w-full min-w-0 cursor-pointer items-center justify-between gap-2.5 rounded-[var(--radius-navigation)] px-2.5 py-1.5 text-left text-xs transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <span className="min-w-0 flex-1 truncate font-mono text-[var(--foreground)]">
                        {n.label}
                      </span>
                      <Badge
                        tone={statusTone(n.status)}
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {statusLabel(n.status)}
                      </Badge>
                    </button>
                  ))
                )}
              </div>
            </PopoverContent>
          </Popover>

          <Popover>
            <Tooltip content="Canvas settings">
              <PopoverTrigger asChild>
                <Button
                  size="compact"
                  variant="icon"
                  aria-label="Canvas settings"
                  className="size-8 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  <Icon name="layers" size={15} />
                </Button>
              </PopoverTrigger>
            </Tooltip>
            <PopoverContent align="end" className="w-48 space-y-1 p-3 text-xs">
              <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-navigation)] px-2 py-1.5 hover:bg-[var(--surface-hover)]">
                <Checkbox checked={showGrid} onCheckedChange={() => setShowGrid((g) => !g)} />
                <span>Dot grid</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 rounded-[var(--radius-navigation)] px-2 py-1.5 hover:bg-[var(--surface-hover)]">
                <Checkbox
                  checked={showMinimap}
                  onCheckedChange={() => setShowMinimap((m) => !m)}
                />
                <span>Minimap</span>
              </label>
            </PopoverContent>
          </Popover>

          <ToolButton
            label={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            icon={fullscreen ? 'close' : 'expand'}
            action={() => setFullscreen((f) => !f)}
          />
        </div>
      </div>

      {truncated ? (
        <div className="border-b border-[var(--warning)]/40 bg-[var(--warning-soft)]/15 px-3 py-1.5 text-[11px] text-[var(--foreground-muted)]">
          Showing first {MAX_VISIBLE_NODES} nodes for canvas responsiveness. Switch to List view for
          remaining branches.
        </div>
      ) : null}

      {/* Main split: React Flow canvas + optional desktop right inspector */}
      <div
        className={cn(
          'relative flex min-h-0 w-full',
          fullscreen ? 'flex-1' : 'h-[460px] shrink-0 sm:h-[540px]',
        )}
      >
        <div ref={paneRef} className="relative h-full min-w-0 flex-1 bg-[var(--canvas)]">
          <ReactFlow
            nodes={rfNodes}
            edges={rfEdges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            nodesConnectable={false}
            edgesReconnectable={false}
            deleteKeyCode={null}
            nodesDraggable={!hand}
            panOnDrag={hand || width < 650 ? true : [0, 1]}
            onPaneClick={() => setSelectedId(null)}
            minZoom={0.15}
            maxZoom={2}
            proOptions={{ hideAttribution: true }}
          >
            {showGrid ? (
              <Background
                variant={BackgroundVariant.Dots}
                gap={18}
                size={1.25}
                color="var(--border)"
              />
            ) : null}
            {showMinimap && width >= 650 && height > 300 ? (
              <MiniMap
                pannable
                zoomable
                nodeColor={(n) => {
                  const status = (n.data as MerkleFlowNodeData | undefined)?.node?.status;
                  if (status === 'divergent') return 'var(--danger)';
                  if (status === 'missing') return 'var(--warning)';
                  return 'var(--success)';
                }}
                maskColor="color-mix(in srgb,var(--surface) 65%,transparent)"
                style={{
                  width: 144,
                  height: 88,
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                }}
              />
            ) : null}
          </ReactFlow>

          <ZoomControls fit={() => fitNodes()} />

          {/* Bottom-center compact status legend */}
          <div className="pointer-events-none absolute bottom-3 left-1/2 z-10 hidden -translate-x-1/2 items-center gap-3 rounded-full border border-[var(--border)] bg-[var(--surface)]/95 px-3 py-1.5 text-[11px] text-[var(--foreground-muted)] shadow-sm sm:flex">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[var(--success)]" aria-hidden="true" />
              Match
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[var(--danger)]" aria-hidden="true" />
              Divergent
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-[var(--warning)]" aria-hidden="true" />
              Missing
            </span>
            <span className="border-l border-[var(--border)] pl-3 font-mono tabular-nums">
              {rfNodes.length} nodes · {rfEdges.length} edges
            </span>
          </div>
          {/* Desktop & tablet smooth floating popover card (animated enter & exit) */}
          {renderedNode && !isMobile ? (
            <div
              role="dialog"
              aria-label={`Inspect ${renderedNode.label}`}
              aria-hidden={!popoverVisible}
              className={cn(
                'scrollbar-premium absolute top-3 right-3 z-20 max-h-[calc(100%-5rem)] w-80 overflow-y-auto rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--popover)] p-4 shadow-[var(--shadow-popover)] will-change-transform',
                'transition-[opacity,transform] duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                popoverVisible
                  ? 'translate-x-0 scale-100 opacity-100 pointer-events-auto'
                  : 'translate-x-4 scale-95 opacity-0 pointer-events-none',
              )}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold tracking-wide text-[var(--foreground-muted)] uppercase">
                  Node inspector
                </span>
                <Button
                  type="button"
                  size="compact"
                  variant="ghost"
                  aria-label="Close inspector"
                  onClick={() => setSelectedId(null)}
                  className="size-7 min-h-0 rounded-full p-0"
                >
                  <Icon name="close" size={14} />
                </Button>
              </div>
              <MerkleInspectorBody
                node={renderedNode}
                sourceLabel={sourceLabel}
                targetLabel={targetLabel}
                verifiedAt={verifiedAt}
                onToggleExpand={toggleExpand}
                onFocus={(id) => fitNodes([id])}
              />
            </div>
          ) : null}
        </div>
      </div>

      {/* Mobile-only bottom Sheet drawer — unmounts automatically when expanding to tablet/desktop */}
      {isMobile ? (
        <Sheet
          open={selectedNode !== null}
          onOpenChange={(open) => {
            if (!open) setSelectedId(null);
          }}
        >
          <SheetContent side="bottom" title={selectedNode?.label ?? 'Merkle node'}>
            {selectedNode ? (
              <MerkleInspectorBody
                node={selectedNode}
                sourceLabel={sourceLabel}
                targetLabel={targetLabel}
                verifiedAt={verifiedAt}
                onToggleExpand={toggleExpand}
                onFocus={(id) => {
                  setSelectedId(null);
                  fitNodes([id]);
                }}
              />
            ) : null}
          </SheetContent>
        </Sheet>
      ) : null}
    </div>
  );
}

/**
 * Interactive React Flow Merkle Radix Tree canvas reusing the Network Playground
 * `@xyflow/react` infrastructure (dot grid, minimap, zoom pill, toolbar, fullscreen,
 * right inspector / mobile bottom sheet). Presentation-only — never mutates hashes.
 */
export function MerkleRadixCanvas(props: MerkleRadixCanvasProps) {
  return (
    <ReactFlowProvider>
      <MerkleCanvasInner {...props} />
    </ReactFlowProvider>
  );
}
