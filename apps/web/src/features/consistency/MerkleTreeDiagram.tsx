import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type {
  MerkleComparisonResult,
  MerkleLeafEntry,
  MerkleNode,
  MerkleTree,
} from '@synclab/algorithms';
import {
  Badge,
  Button,
  CopyableValue,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sheet,
  SheetContent,
  cn,
} from '@synclab/ui';

export interface MerkleTreeDiagramProps {
  readonly sourceTree: MerkleTree;
  readonly targetTree: MerkleTree;
  readonly comparison: MerkleComparisonResult;
  readonly sourceLabel: string;
  readonly targetLabel: string;
}

type NodeStatus = 'match' | 'divergent' | 'missing';

interface DiagramNode {
  readonly id: string;
  readonly parentId: string | null;
  readonly label: string;
  readonly kind: 'root' | 'branch' | 'leaf';
  readonly depth: number;
  readonly status: NodeStatus;
  readonly sourceDigest: string | null;
  readonly targetDigest: string | null;
  readonly recordCount: number;
  readonly tombstoneCount: number;
  readonly stateKind: string | null;
  readonly childIds: readonly string[];
  readonly hasHiddenChildren: boolean;
}

interface PositionedNode {
  readonly node: DiagramNode;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const NODE_W = 164;
const NODE_H = 74;
const LEVEL_GAP_Y = 56;
const SIBLING_GAP_X = 20;
const CANVAS_PAD = 24;
const MAX_VISIBLE_NODES = 64;

function shortHash(hash: string | null): string {
  if (!hash) return 'missing';
  return hash.slice(0, 8);
}

function statusBadgeTone(status: NodeStatus): 'success' | 'danger' | 'warning' {
  if (status === 'match') return 'success';
  if (status === 'missing') return 'warning';
  return 'danger';
}

function statusLabel(status: NodeStatus): string {
  if (status === 'match') return 'Match';
  if (status === 'missing') return 'Missing';
  return 'Divergent';
}

function buildFlatNodes(
  sourceRoot: MerkleNode,
  targetRoot: MerkleNode,
  mismatchedSet: ReadonlySet<string>,
  expandedIds: ReadonlySet<string>,
): { nodes: Map<string, DiagramNode>; rootId: string; truncated: boolean } {
  const map = new Map<string, DiagramNode>();
  let truncated = false;

  const visit = (
    path: string,
    parentId: string | null,
    depth: number,
    sNode: MerkleNode | undefined,
    tNode: MerkleNode | undefined,
  ): string => {
    const id = path || 'root';
    const isMissing = !sNode || !tNode;
    const isMismatched =
      isMissing || mismatchedSet.has(id) || sNode.digest !== tNode.digest;
    const status: NodeStatus = isMissing ? 'missing' : isMismatched ? 'divergent' : 'match';

    const childKeys = Array.from(
      new Set([...Object.keys(sNode?.children ?? {}), ...Object.keys(tNode?.children ?? {})]),
    ).sort();

    const leafKeys = Array.from(
      new Set([
        ...(sNode?.entries.map((e) => e.recordId) ?? []),
        ...(tNode?.entries.map((e) => e.recordId) ?? []),
      ]),
    ).sort();

    const isLeafContainer =
      (sNode?.isLeaf ?? false) || (tNode?.isLeaf ?? false) || childKeys.length === 0;
    const totalSubItems = isLeafContainer ? leafKeys.length : childKeys.length;
    const isExpanded = expandedIds.has(id);

    const recordCount = Math.max(sNode?.recordCount ?? 0, tNode?.recordCount ?? 0);
    const tombstoneCount = Math.max(sNode?.tombstoneCount ?? 0, tNode?.tombstoneCount ?? 0);

    const childIds: string[] = [];
    const nodeRecord: DiagramNode = {
      id,
      parentId,
      label: id === 'root' ? 'root' : id.includes('/') ? `bucket/${id.split('/').pop()}` : `bucket/${id}`,
      kind: id === 'root' ? 'root' : 'branch',
      depth,
      status,
      sourceDigest: sNode?.digest ?? null,
      targetDigest: tNode?.digest ?? null,
      recordCount,
      tombstoneCount,
      stateKind: null,
      childIds,
      hasHiddenChildren: totalSubItems > 0 && !isExpanded,
    };
    map.set(id, nodeRecord);

    if (isExpanded && totalSubItems > 0) {
      if (isLeafContainer) {
        for (const recId of leafKeys) {
          if (map.size >= MAX_VISIBLE_NODES) {
            truncated = true;
            break;
          }
          const sEntry: MerkleLeafEntry | undefined = sNode?.entries.find(
            (e) => e.recordId === recId,
          );
          const tEntry: MerkleLeafEntry | undefined = tNode?.entries.find(
            (e) => e.recordId === recId,
          );
          const leafMissing = !sEntry || !tEntry;
          const leafStatus: NodeStatus = leafMissing
            ? 'missing'
            : sEntry.digest !== tEntry.digest
              ? 'divergent'
              : 'match';
          const leafId = `${id}::${recId}`;
          map.set(leafId, {
            id: leafId,
            parentId: id,
            label: recId,
            kind: 'leaf',
            depth: depth + 1,
            status: leafStatus,
            sourceDigest: sEntry?.digest ?? null,
            targetDigest: tEntry?.digest ?? null,
            recordCount: 1,
            tombstoneCount:
              sEntry?.stateKind === 'tombstone' || tEntry?.stateKind === 'tombstone' ? 1 : 0,
            stateKind: sEntry?.stateKind ?? tEntry?.stateKind ?? null,
            childIds: [],
            hasHiddenChildren: false,
          });
          childIds.push(leafId);
        }
      } else {
        for (const bucket of childKeys) {
          if (map.size >= MAX_VISIBLE_NODES) {
            truncated = true;
            break;
          }
          const nextPath = path ? `${path}/${bucket}` : bucket;
          const cid = visit(
            nextPath,
            id,
            depth + 1,
            sNode?.children[bucket],
            tNode?.children[bucket],
          );
          childIds.push(cid);
        }
      }
    }

    return id;
  };

  const rootId = visit('', null, 0, sourceRoot, targetRoot);
  return { nodes: map, rootId, truncated };
}

function collectAllBranchIds(sNode: MerkleNode | undefined, tNode: MerkleNode | undefined, path = ''): string[] {
  const id = path || 'root';
  const childKeys = Array.from(
    new Set([...Object.keys(sNode?.children ?? {}), ...Object.keys(tNode?.children ?? {})]),
  );
  const out = [id];
  for (const key of childKeys) {
    out.push(
      ...collectAllBranchIds(
        sNode?.children[key],
        tNode?.children[key],
        path ? `${path}/${key}` : key,
      ),
    );
  }
  return out;
}

function layoutDesktopTree(
  nodes: Map<string, DiagramNode>,
  rootId: string,
): { positioned: PositionedNode[]; width: number; height: number } {
  const subtreeWidths = new Map<string, number>();

  const measure = (id: string): number => {
    const node = nodes.get(id);
    if (!node || node.childIds.length === 0) {
      subtreeWidths.set(id, NODE_W);
      return NODE_W;
    }
    const childrenW =
      node.childIds.reduce((sum, cid) => sum + measure(cid), 0) +
      Math.max(0, node.childIds.length - 1) * SIBLING_GAP_X;
    const w = Math.max(NODE_W, childrenW);
    subtreeWidths.set(id, w);
    return w;
  };

  const totalW = measure(rootId);
  const positioned: PositionedNode[] = [];
  let maxDepth = 0;

  const place = (id: string, leftX: number, depth: number) => {
    const node = nodes.get(id);
    if (!node) return;
    maxDepth = Math.max(maxDepth, depth);
    const w = subtreeWidths.get(id) ?? NODE_W;
    const x = leftX + w / 2 - NODE_W / 2;
    const y = CANVAS_PAD + depth * (NODE_H + LEVEL_GAP_Y);
    positioned.push({ node, x, y, width: NODE_W, height: NODE_H });

    if (node.childIds.length > 0) {
      const childrenTotalW =
        node.childIds.reduce((sum, cid) => sum + (subtreeWidths.get(cid) ?? NODE_W), 0) +
        Math.max(0, node.childIds.length - 1) * SIBLING_GAP_X;
      let cursorX = leftX + (w - childrenTotalW) / 2;
      for (const cid of node.childIds) {
        const cw = subtreeWidths.get(cid) ?? NODE_W;
        place(cid, cursorX, depth + 1);
        cursorX += cw + SIBLING_GAP_X;
      }
    }
  };

  place(rootId, CANVAS_PAD, 0);
  return {
    positioned,
    width: Math.max(totalW + CANVAS_PAD * 2, 560),
    height: CANVAS_PAD * 2 + (maxDepth + 1) * NODE_H + maxDepth * LEVEL_GAP_Y,
  };
}

interface NodeDetailsBodyProps {
  readonly node: DiagramNode;
  readonly sourceLabel: string;
  readonly targetLabel: string;
  readonly isExpanded: boolean;
  readonly onToggleExpand: (id: string) => void;
}

function NodeDetailsBody({
  node,
  sourceLabel,
  targetLabel,
  isExpanded,
  onToggleExpand,
}: NodeDetailsBodyProps) {
  const canToggle = node.kind !== 'leaf';
  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon
            name={
              node.kind === 'root'
                ? 'hierarchy'
                : node.kind === 'leaf'
                  ? 'commit'
                  : 'folder'
            }
            size={15}
            className="shrink-0 text-[var(--foreground-muted)]"
          />
          <span className="truncate font-mono font-semibold text-[var(--foreground)]">
            {node.label}
          </span>
        </div>
        <Badge tone={statusBadgeTone(node.status)} size="sm" className="shrink-0">
          {statusLabel(node.status)}
        </Badge>
      </div>

      <dl className="grid grid-cols-2 gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-2.5">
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
        <div>
          <dt className="text-[11px] text-[var(--foreground-muted)]">Kind</dt>
          <dd className="font-mono font-medium text-[var(--foreground)]">
            {node.stateKind ?? node.kind}
          </dd>
        </div>
      </dl>

      <div className="space-y-2">
        <div className="space-y-1">
          <p className="text-[11px] font-medium text-[var(--foreground-muted)]">
            {sourceLabel} SHA-256
          </p>
          {node.sourceDigest ? (
            <CopyableValue
              value={node.sourceDigest}
              displayValue={`${node.sourceDigest.slice(0, 16)}…`}
              label={`Copy ${sourceLabel} SHA-256 digest for ${node.label}`}
              className="w-full justify-between rounded-full px-2.5 py-1 text-[11px]"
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
              displayValue={`${node.targetDigest.slice(0, 16)}…`}
              label={`Copy ${targetLabel} SHA-256 digest for ${node.label}`}
              className="w-full justify-between rounded-full px-2.5 py-1 text-[11px]"
            />
          ) : (
            <p className="font-mono text-[11px] text-[var(--warning)]">Missing on target replica</p>
          )}
        </div>
      </div>

      {canToggle ? (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-8 w-full gap-1.5"
          onClick={() => onToggleExpand(node.id)}
        >
          <Icon name={isExpanded ? 'chevronUp' : 'chevronDown'} size={14} />
          {isExpanded ? 'Collapse branch' : 'Expand branch'}
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Interactive, responsive SVG Merkle tree visualization powered by real
 * `@synclab/algorithms` node digests and comparison outputs.
 *
 * - Desktop (`>= 760px`): horizontal hierarchical tree with curved SVG connectors
 *   and click-to-inspect `Popover` cards.
 * - Mobile / narrow (`< 760px`): vertical indented tree with crisp SVG rail
 *   connectors and bottom `Sheet` detail drawer.
 */
export function MerkleTreeDiagram({
  sourceTree,
  targetTree,
  comparison,
  sourceLabel,
  targetLabel,
}: MerkleTreeDiagramProps) {
  const reactId = useId().replace(/:/g, '');
  const gridPatternId = `merkle-grid-${reactId}`;
  const arrowMatchId = `merkle-arrow-match-${reactId}`;
  const arrowDiffId = `merkle-arrow-diff-${reactId}`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(860);

  const mismatchedSet = useMemo(
    () => new Set(comparison.mismatchedBranches),
    [comparison.mismatchedBranches],
  );

  const allBranchIds = useMemo(
    () => collectAllBranchIds(sourceTree.root, targetTree.root),
    [sourceTree.root, targetTree.root],
  );

  // Default to expanding the root (plus any mismatched branches for immediate diagnosis).
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => {
    const initial = new Set<string>(['root']);
    for (const id of comparison.mismatchedBranches) {
      initial.add(id);
    }
    return initial;
  });

  const [mobileSelectedId, setMobileSelectedId] = useState<string | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const nextWidth = entries[0]?.contentRect.width;
      if (typeof nextWidth === 'number' && nextWidth > 0) {
        setContainerWidth(nextWidth);
      }
    });
    observer.observe(el);
    setContainerWidth(el.getBoundingClientRect().width || 860);
    return () => observer.disconnect();
  }, []);

  // Re-expand divergent branches whenever the root changes.
  useEffect(() => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      next.add('root');
      for (const id of comparison.mismatchedBranches) next.add(id);
      return next;
    });
  }, [sourceTree.root.digest, targetTree.root.digest, comparison.mismatchedBranches]);

  const isDesktop = containerWidth >= 760;

  const { nodes, rootId, truncated } = useMemo(
    () => buildFlatNodes(sourceTree.root, targetTree.root, mismatchedSet, expandedIds),
    [sourceTree.root, targetTree.root, mismatchedSet, expandedIds],
  );

  const desktopLayout = useMemo(() => layoutDesktopTree(nodes, rootId), [nodes, rootId]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setExpandedIds(new Set(allBranchIds));
  const collapseAll = () => setExpandedIds(new Set(['root']));

  const posById = useMemo(() => {
    const m = new Map<string, PositionedNode>();
    for (const p of desktopLayout.positioned) m.set(p.node.id, p);
    return m;
  }, [desktopLayout.positioned]);

  const mobileSelectedNode = mobileSelectedId ? (nodes.get(mobileSelectedId) ?? null) : null;

  const renderMobileSubtree = (id: string, depth: number) => {
    const node = nodes.get(id);
    if (!node) return null;
    const isExpanded = expandedIds.has(node.id);
    const hasChildren = node.childIds.length > 0 || node.hasHiddenChildren;
    const isMatch = node.status === 'match';
    return (
      <div key={node.id} className={cn('relative min-w-0', depth > 0 && 'ml-4 pl-3')}>
        {depth > 0 ? (
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 h-full w-3 overflow-visible"
          >
            <line
              x1="0"
              y1="0"
              x2="0"
              y2="100%"
              stroke={isMatch ? 'var(--border)' : 'var(--danger)'}
              strokeWidth="1.5"
              strokeOpacity={isMatch ? '0.9' : '0.65'}
            />
            <line
              x1="0"
              y1="26"
              x2="12"
              y2="26"
              stroke={isMatch ? 'var(--border)' : 'var(--danger)'}
              strokeWidth="1.5"
              strokeOpacity={isMatch ? '0.9' : '0.65'}
            />
          </svg>
        ) : null}

        <div
          className={cn(
            'mb-2 flex min-w-0 items-center justify-between gap-2 rounded-[var(--radius-panel)] border bg-[var(--card)] p-2.5 transition-colors',
            node.status === 'match'
              ? 'border-[var(--border)]'
              : node.status === 'missing'
                ? 'border-[var(--warning)]/50'
                : 'border-[var(--danger)]/50',
          )}
        >
          <button
            type="button"
            onClick={() => setMobileSelectedId(node.id)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            aria-label={`Inspect ${node.label} (${statusLabel(node.status)})`}
          >
            <span
              className={cn(
                'flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/60',
                node.status === 'match'
                  ? 'text-[var(--success)]'
                  : node.status === 'missing'
                    ? 'text-[var(--warning)]'
                    : 'text-[var(--danger)]',
              )}
            >
              <Icon
                name={
                  node.kind === 'root'
                    ? 'hierarchy'
                    : node.kind === 'leaf'
                      ? 'commit'
                      : 'folder'
                }
                size={14}
              />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-mono text-xs font-semibold text-[var(--foreground)]">
                  {node.label}
                </span>
              </div>
              <p className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                {shortHash(node.sourceDigest)}
                {node.status !== 'match' ? ` ≠ ${shortHash(node.targetDigest)}` : ''}
              </p>
            </div>
          </button>

          <div className="flex shrink-0 items-center gap-1.5">
            <Badge tone={statusBadgeTone(node.status)} size="sm" className="whitespace-nowrap">
              {statusLabel(node.status)}
            </Badge>
            {hasChildren && node.kind !== 'leaf' ? (
              <Button
                type="button"
                variant="ghost"
                size="compact"
                aria-expanded={isExpanded}
                aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${node.label}`}
                onClick={() => toggleExpand(node.id)}
                className="size-7 min-h-0 rounded-full p-0 text-[var(--foreground-muted)]"
              >
                <Icon name={isExpanded ? 'chevronDown' : 'arrowRight'} size={13} />
              </Button>
            ) : null}
          </div>
        </div>

        {node.childIds.length > 0 ? (
          <div className="min-w-0">
            {node.childIds.map((cid) => renderMobileSubtree(cid, depth + 1))}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <div ref={containerRef} className="min-w-0 space-y-3">
      {/* Diagram controls + legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[var(--foreground-muted)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[var(--success)]" aria-hidden="true" />
            Match
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[var(--danger)]" aria-hidden="true" />
            Divergent
          </span>
          <span className="hidden font-mono text-[11px] tabular-nums sm:inline">
            branching {sourceTree.manifest.branchingFactor} · depth {sourceTree.manifest.maxDepth} ·{' '}
            {sourceTree.manifest.nodeCount} node{sourceTree.manifest.nodeCount === 1 ? '' : 's'}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 gap-1 px-2.5 text-xs"
            onClick={expandAll}
          >
            <Icon name="chevronDown" size={13} />
            Expand all
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="h-8 gap-1 px-2.5 text-xs"
            onClick={collapseAll}
          >
            <Icon name="chevronUp" size={13} />
            Collapse
          </Button>
        </div>
      </div>

      {truncated ? (
        <p className="rounded-[var(--radius-panel)] border border-[var(--warning)]/40 bg-[var(--warning-soft)]/15 px-3 py-2 text-xs text-[var(--foreground-muted)]">
          Showing the first {MAX_VISIBLE_NODES} Merkle nodes to keep the diagram responsive. Switch
          to List view to inspect remaining branches.
        </p>
      ) : null}

      {isDesktop ? (
        <div className="scrollbar-premium overflow-x-auto rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)]/60">
          <div
            className="relative mx-auto"
            style={{
              width: `${desktopLayout.width}px`,
              height: `${desktopLayout.height}px`,
            }}
          >
            {/* SVG backdrop grid + hierarchical directional connectors */}
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full"
              width={desktopLayout.width}
              height={desktopLayout.height}
            >
              <defs>
                <pattern
                  id={gridPatternId}
                  width="20"
                  height="20"
                  patternUnits="userSpaceOnUse"
                >
                  <circle cx="1" cy="1" r="1" fill="var(--border)" opacity="0.5" />
                </pattern>
                <marker
                  id={arrowMatchId}
                  viewBox="0 0 8 8"
                  refX="6"
                  refY="4"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path d="M0,1 L7,4 L0,7 Z" fill="var(--success)" />
                </marker>
                <marker
                  id={arrowDiffId}
                  viewBox="0 0 8 8"
                  refX="6"
                  refY="4"
                  markerWidth="6"
                  markerHeight="6"
                  orient="auto"
                >
                  <path d="M0,1 L7,4 L0,7 Z" fill="var(--danger)" />
                </marker>
              </defs>

              <rect width="100%" height="100%" fill={`url(#${gridPatternId})`} />

              {desktopLayout.positioned.map((pos) => {
                if (!pos.node.parentId) return null;
                const parent = posById.get(pos.node.parentId);
                if (!parent) return null;
                const x1 = parent.x + parent.width / 2;
                const y1 = parent.y + parent.height;
                const x2 = pos.x + pos.width / 2;
                const y2 = pos.y;
                const midY = (y1 + y2) / 2;
                const isMatch = pos.node.status === 'match';
                return (
                  <path
                    key={`${parent.node.id}->${pos.node.id}`}
                    d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2 - 2}`}
                    fill="none"
                    stroke={isMatch ? 'var(--success)' : 'var(--danger)'}
                    strokeWidth={isMatch ? 1.5 : 2}
                    strokeOpacity={isMatch ? 0.65 : 0.85}
                    markerEnd={`url(#${isMatch ? arrowMatchId : arrowDiffId})`}
                  />
                );
              })}
            </svg>

            {/* Interactive accessible HTML node cards */}
            {desktopLayout.positioned.map((pos) => {
              const { node } = pos;
              const isExpanded = expandedIds.has(node.id);
              return (
                <Popover key={node.id}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      aria-label={`Inspect Merkle node ${node.label}, ${statusLabel(node.status)}, hash ${shortHash(node.sourceDigest)}`}
                      style={{
                        left: `${pos.x}px`,
                        top: `${pos.y}px`,
                        width: `${pos.width}px`,
                        height: `${pos.height}px`,
                      }}
                      className={cn(
                        'absolute flex flex-col justify-between rounded-[var(--radius-panel)] border bg-[var(--card)] p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                        node.status === 'match'
                          ? 'border-[var(--border)] hover:border-[var(--success)]/70'
                          : node.status === 'missing'
                            ? 'border-[var(--warning)]/60 hover:border-[var(--warning)]'
                            : 'border-[var(--danger)]/60 hover:border-[var(--danger)]',
                      )}
                    >
                      <div className="flex min-w-0 items-center justify-between gap-1.5">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Icon
                            name={
                              node.kind === 'root'
                                ? 'hierarchy'
                                : node.kind === 'leaf'
                                  ? 'commit'
                                  : 'folder'
                            }
                            size={13}
                            className={cn(
                              'shrink-0',
                              node.status === 'match'
                                ? 'text-[var(--success)]'
                                : node.status === 'missing'
                                  ? 'text-[var(--warning)]'
                                  : 'text-[var(--danger)]',
                            )}
                          />
                          <span className="truncate font-mono text-[11px] font-semibold text-[var(--foreground)]">
                            {node.label}
                          </span>
                        </span>
                        <span
                          className={cn(
                            'size-2 shrink-0 rounded-full',
                            node.status === 'match'
                              ? 'bg-[var(--success)]'
                              : node.status === 'missing'
                                ? 'bg-[var(--warning)]'
                                : 'bg-[var(--danger)]',
                          )}
                          aria-hidden="true"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                          {shortHash(node.sourceDigest)}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-[var(--foreground-muted)] tabular-nums">
                          {node.kind === 'leaf'
                            ? node.stateKind ?? 'active'
                            : `${node.recordCount} rec${node.hasHiddenChildren ? ' +' : ''}`}
                        </span>
                      </div>
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="center" className="w-80 p-3.5">
                    <NodeDetailsBody
                      node={node}
                      sourceLabel={sourceLabel}
                      targetLabel={targetLabel}
                      isExpanded={isExpanded}
                      onToggleExpand={toggleExpand}
                    />
                  </PopoverContent>
                </Popover>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="min-w-0 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)]/40 p-3">
          {renderMobileSubtree(rootId, 0)}
        </div>
      )}

      {/* Mobile bottom sheet inspector */}
      <Sheet
        open={mobileSelectedNode !== null}
        onOpenChange={(open) => {
          if (!open) setMobileSelectedId(null);
        }}
      >
        <SheetContent side="bottom" title={mobileSelectedNode?.label ?? 'Merkle node'}>
          {mobileSelectedNode ? (
            <NodeDetailsBody
              node={mobileSelectedNode}
              sourceLabel={sourceLabel}
              targetLabel={targetLabel}
              isExpanded={expandedIds.has(mobileSelectedNode.id)}
              onToggleExpand={(id) => {
                toggleExpand(id);
                setMobileSelectedId(null);
              }}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}
