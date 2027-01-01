import { useEffect, useState } from 'react';
import type { MerkleComparisonResult, MerkleNode, MerkleTree } from '@synclab/algorithms';
import { Badge, Button, CopyableValue, Icon, cn } from '@synclab/ui';

export interface MerkleTreeInspectorProps {
  readonly sourceTree: MerkleTree;
  readonly targetTree: MerkleTree;
  readonly comparison: MerkleComparisonResult;
  readonly sourceLabel: string;
  readonly targetLabel: string;
}

function shortDigest(digest: string): string {
  return digest.slice(0, 8);
}

interface DigestComparisonProps {
  readonly label: string;
  readonly sourceDigest: string | null;
  readonly targetDigest: string | null;
  readonly isMismatched: boolean;
}

function DigestComparison({
  label,
  sourceDigest,
  targetDigest,
  isMismatched,
}: DigestComparisonProps) {
  if (!isMismatched && sourceDigest) {
    return (
      <div className="flex min-w-0 items-center gap-1.5 pl-7 sm:pl-0">
        <span className="font-mono text-[10px] uppercase tracking-wide text-[var(--foreground-muted)] sm:hidden">
          sha
        </span>
        <CopyableValue
          value={sourceDigest}
          displayValue={shortDigest(sourceDigest)}
          label={`Matching digest for ${label}`}
          className="rounded-full px-2.5 py-0.5 text-[11px]"
        />
      </div>
    );
  }

  return (
    <div className="grid min-w-0 grid-cols-1 gap-1.5 pl-7 sm:flex sm:flex-wrap sm:items-center sm:gap-2 sm:pl-0">
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--surface-elevated)] font-mono text-[10px] font-semibold text-[var(--foreground-muted)]"
          title="Source digest"
        >
          S
        </span>
        {sourceDigest ? (
          <CopyableValue
            value={sourceDigest}
            displayValue={shortDigest(sourceDigest)}
            label={`Source digest for ${label}`}
            className="rounded-full px-2.5 py-0.5 text-[11px]"
          />
        ) : (
          <span className="font-mono text-[11px] text-[var(--foreground-muted)]">missing</span>
        )}
      </div>

      <span className="hidden text-[11px] text-[var(--foreground-muted)] sm:inline" aria-hidden>
        ≠
      </span>

      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--danger-soft)]/50 font-mono text-[10px] font-semibold text-[var(--danger)]"
          title="Target digest"
        >
          T
        </span>
        {targetDigest ? (
          <CopyableValue
            value={targetDigest}
            displayValue={shortDigest(targetDigest)}
            label={`Target digest for ${label}`}
            className="rounded-full px-2.5 py-0.5 text-[11px]"
          />
        ) : (
          <span className="font-mono text-[11px] text-[var(--foreground-muted)]">missing</span>
        )}
      </div>
    </div>
  );
}

interface BranchRowProps {
  readonly path: string;
  readonly sourceNode: MerkleNode | undefined;
  readonly targetNode: MerkleNode | undefined;
  readonly mismatchedSet: ReadonlySet<string>;
  readonly depth: number;
  readonly defaultOpen: boolean;
}

function BranchRow({
  path,
  sourceNode,
  targetNode,
  mismatchedSet,
  depth,
  defaultOpen,
}: BranchRowProps) {
  const label = path || 'root';
  const isMismatched =
    mismatchedSet.has(label) ||
    !sourceNode ||
    !targetNode ||
    sourceNode.digest !== targetNode.digest;
  const isLeaf =
    (sourceNode?.isLeaf ?? false) ||
    (targetNode?.isLeaf ?? false) ||
    (Object.keys(sourceNode?.children ?? {}).length === 0 &&
      Object.keys(targetNode?.children ?? {}).length === 0);

  const [open, setOpen] = useState(defaultOpen || isMismatched);

  useEffect(() => {
    if (isMismatched && depth === 0) {
      setOpen(true);
    }
  }, [isMismatched, depth]);

  const childKeys = Array.from(
    new Set([
      ...Object.keys(sourceNode?.children ?? {}),
      ...Object.keys(targetNode?.children ?? {}),
    ]),
  ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const leafKeys = Array.from(
    new Set([
      ...(sourceNode?.entries.map((e) => e.recordId) ?? []),
      ...(targetNode?.entries.map((e) => e.recordId) ?? []),
    ]),
  ).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

  const recordCount = Math.max(sourceNode?.recordCount ?? 0, targetNode?.recordCount ?? 0);
  const canExpand = isLeaf ? leafKeys.length > 0 : childKeys.length > 0;

  return (
    <div className="min-w-0">
      <div
        className={cn(
          'flex min-w-0 flex-col gap-2 rounded-[var(--radius-panel)] px-3 py-2.5 text-xs transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-3',
          isMismatched
            ? 'border border-[var(--danger)]/35 bg-[var(--danger-soft)]/20'
            : 'border border-transparent bg-[var(--surface-elevated)]/25 hover:border-[var(--border)] hover:bg-[var(--surface-elevated)]/40',
        )}
      >
        {/* Header row: node identity left + status badge anchored top-right on mobile */}
        <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
            {canExpand ? (
              <Button
                type="button"
                variant="ghost"
                size="compact"
                aria-expanded={open}
                aria-label={`${open ? 'Collapse' : 'Expand'} branch ${label}`}
                onClick={() => setOpen((prev) => !prev)}
                className="size-6 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name={open ? 'chevronDown' : 'arrowRight'} size={13} />
              </Button>
            ) : (
              <span className="inline-flex size-6 shrink-0 items-center justify-center text-[var(--foreground-muted)]">
                <Icon name="commit" size={12} />
              </span>
            )}
            <span
              className={cn(
                'size-2 shrink-0 rounded-full',
                isMismatched ? 'bg-[var(--danger)]' : 'bg-[var(--success)]',
              )}
              aria-hidden="true"
            />
            <span className="truncate font-mono font-semibold text-[var(--foreground)]">
              {label === 'root' ? 'root' : `bucket/${label}`}
            </span>
            <span className="shrink-0 text-[11px] text-[var(--foreground-muted)] tabular-nums">
              {recordCount} {recordCount === 1 ? 'rec' : 'recs'}
            </span>
            {isLeaf ? (
              <Badge
                tone="neutral"
                size="sm"
                className="hidden shrink-0 whitespace-nowrap sm:inline-flex"
              >
                leaf
              </Badge>
            ) : null}
          </div>

          <Badge
            tone={isMismatched ? 'danger' : 'success'}
            size="sm"
            className="shrink-0 whitespace-nowrap sm:hidden"
          >
            {isMismatched ? 'mismatch' : 'match'}
          </Badge>
        </div>

        {/* Digest comparison + desktop status badge */}
        <div className="flex min-w-0 items-center justify-between gap-2.5 sm:justify-end">
          <DigestComparison
            label={label}
            sourceDigest={sourceNode?.digest ?? null}
            targetDigest={targetNode?.digest ?? null}
            isMismatched={isMismatched}
          />
          <Badge
            tone={isMismatched ? 'danger' : 'success'}
            size="sm"
            className="hidden shrink-0 whitespace-nowrap sm:inline-flex"
          >
            {isMismatched ? 'mismatch' : 'match'}
          </Badge>
        </div>
      </div>

      {open && canExpand ? (
        <div className="mt-1 ml-3 space-y-1 border-l border-[var(--border)] pl-2.5 sm:ml-4 sm:space-y-1.5 sm:pl-3.5">
          {isLeaf
            ? leafKeys.map((recId) => {
                const sEntry = sourceNode?.entries.find((e) => e.recordId === recId);
                const tEntry = targetNode?.entries.find((e) => e.recordId === recId);
                const entryMismatch = !sEntry || !tEntry || sEntry.digest !== tEntry.digest;
                return (
                  <div
                    key={`${path}-${recId}`}
                    className={cn(
                      'flex min-w-0 flex-col gap-2 rounded-[var(--radius-panel)] px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:gap-3',
                      entryMismatch
                        ? 'border border-[var(--danger)]/30 bg-[var(--danger-soft)]/15'
                        : 'border border-transparent bg-[var(--surface)]/70',
                    )}
                  >
                    <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
                      <div className="flex min-w-0 items-center gap-2">
                        <Icon
                          name="commit"
                          size={12}
                          className={cn(
                            'shrink-0',
                            entryMismatch ? 'text-[var(--danger)]' : 'text-[var(--success)]',
                          )}
                        />
                        <span className="truncate font-mono font-medium text-[var(--foreground)]">
                          {recId}
                        </span>
                        <span className="shrink-0 font-mono text-[11px] text-[var(--foreground-muted)]">
                          {sEntry?.stateKind ?? tEntry?.stateKind ?? 'missing'}
                        </span>
                      </div>
                      <Badge
                        tone={entryMismatch ? 'danger' : 'success'}
                        size="sm"
                        className="shrink-0 whitespace-nowrap sm:hidden"
                      >
                        {entryMismatch ? 'divergent' : 'match'}
                      </Badge>
                    </div>

                    <div className="flex min-w-0 items-center justify-between gap-2.5 sm:justify-end">
                      <DigestComparison
                        label={recId}
                        sourceDigest={sEntry?.digest ?? null}
                        targetDigest={tEntry?.digest ?? null}
                        isMismatched={entryMismatch}
                      />
                      <Badge
                        tone={entryMismatch ? 'danger' : 'success'}
                        size="sm"
                        className="hidden shrink-0 whitespace-nowrap sm:inline-flex"
                      >
                        {entryMismatch ? 'divergent' : 'match'}
                      </Badge>
                    </div>
                  </div>
                );
              })
            : childKeys.map((bucket) => {
                const nextPath = path ? `${path}/${bucket}` : bucket;
                return (
                  <BranchRow
                    key={nextPath}
                    path={nextPath}
                    sourceNode={sourceNode?.children[bucket]}
                    targetNode={targetNode?.children[bucket]}
                    mismatchedSet={mismatchedSet}
                    depth={depth + 1}
                    defaultOpen={false}
                  />
                );
              })}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Interactive radix Merkle tree inspector backed by real `@synclab/algorithms`
 * SHA-256 node digests and `compareMerkleTrees` traversal outcomes.
 */
export function MerkleTreeInspector({
  sourceTree,
  targetTree,
  comparison,
  sourceLabel,
  targetLabel,
}: MerkleTreeInspectorProps) {
  const mismatchedSet = new Set(comparison.mismatchedBranches);
  const rootMismatch = sourceTree.root.digest !== targetTree.root.digest;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2.5 border-b border-[var(--border)] pb-3 text-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-0.5">
          <p className="text-[var(--foreground)]">
            <span className="font-semibold">{sourceLabel}</span>{' '}
            <span className="text-[var(--foreground-muted)]">vs</span>{' '}
            <span className="font-semibold">{targetLabel}</span>
          </p>
          <p className="font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums">
            branching {sourceTree.manifest.branchingFactor} · depth {sourceTree.manifest.maxDepth} ·{' '}
            {sourceTree.manifest.nodeCount} node
            {sourceTree.manifest.nodeCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <Badge tone="success" size="sm" className="shrink-0 whitespace-nowrap tabular-nums">
            {comparison.excludedBranches} excluded
          </Badge>
          <Badge
            tone={comparison.mismatchedBranches.length > 0 ? 'danger' : 'neutral'}
            size="sm"
            className="shrink-0 whitespace-nowrap tabular-nums"
          >
            {comparison.mismatchedBranches.length} mismatched
          </Badge>
        </div>
      </div>

      <BranchRow
        path=""
        sourceNode={sourceTree.root}
        targetNode={targetTree.root}
        mismatchedSet={mismatchedSet}
        depth={0}
        defaultOpen={rootMismatch}
      />
    </div>
  );
}
