import { useMemo, useState } from 'react';
import {
  REDACTED_MARKER,
  redactSensitiveValue,
  toJsonPointer,
} from '../../foundations/syntax/sanitize.js';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { safeJsonStringify } from '../../utils/format.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../overlays/index.js';
import { Badge } from '../primitives/Badge.js';
import { CopyCodeButton } from './CopyCodeButton.js';

export interface JsonViewerProps {
  readonly value: unknown;
  readonly title?: string;
  readonly redactSecrets?: boolean;
  readonly maxDepth?: number;
  readonly maxNodes?: number;
  readonly defaultExpandedDepth?: number;
  readonly maxHeight?: number;
  readonly className?: string;
}

interface TreeNodeProps {
  readonly label: string | number | null;
  readonly value: unknown;
  readonly path: readonly (string | number)[];
  readonly depth: number;
  readonly maxDepth: number;
  readonly query: string;
  readonly expandedPaths: ReadonlySet<string>;
  readonly togglePath: (pointer: string) => void;
  readonly onCopyPointer: (pointer: string) => void;
  readonly onCopyValue: (text: string) => void;
  readonly counter: { count: number; max: number };
}

function matchesSearch(label: string | number | null, value: unknown, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  if (label !== null && String(label).toLowerCase().includes(q)) return true;
  if (value === null || typeof value !== 'object') {
    return String(value).toLowerCase().includes(q);
  }
  return safeJsonStringify(value, 0).toLowerCase().includes(q);
}

function JsonTreeNode({
  label,
  value,
  path,
  depth,
  maxDepth,
  query,
  expandedPaths,
  togglePath,
  onCopyPointer,
  onCopyValue,
  counter,
}: TreeNodeProps) {
  if (counter.count >= counter.max) return null;
  counter.count += 1;

  const pointer = toJsonPointer(path);
  const isArray = Array.isArray(value);
  const isObject = value !== null && typeof value === 'object';
  const entries = isObject
    ? isArray
      ? value.map((item, idx) => [idx, item] as const)
      : Object.entries(value)
    : [];
  const isExpanded = expandedPaths.has(pointer);

  if (query && !matchesSearch(label, value, query)) return null;

  const renderPrimitive = (v: unknown) => {
    if (v === undefined) {
      return <span className="italic text-[var(--foreground-subtle)]">missing</span>;
    }
    if (v === null) {
      return <span className="text-[var(--code-number)]">null</span>;
    }
    if (v === REDACTED_MARKER) {
      return <Badge tone="warning">{REDACTED_MARKER}</Badge>;
    }
    if (typeof v === 'string') {
      return <span className="break-all text-[var(--code-string)]">&quot;{v}&quot;</span>;
    }
    if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint') {
      return <span className="text-[var(--code-number)]">{String(v)}</span>;
    }
    return <span className="text-[var(--code-foreground)]">{String(v)}</span>;
  };

  return (
    <div style={{ paddingLeft: depth > 0 ? '1rem' : 0 }} className="font-mono text-xs leading-6">
      <div className="group flex min-w-0 items-center gap-1.5 rounded-[var(--radius-compact)] px-1.5 py-0.5 transition-colors hover:bg-[var(--surface-hover)]/70">
        {isObject && depth < maxDepth ? (
          <button
            type="button"
            onClick={() => togglePath(pointer)}
            aria-expanded={isExpanded}
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${pointer || 'root'}`}
            className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-compact)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
          >
            <Icon name={isExpanded ? 'chevronDown' : 'arrowRight'} size={11} />
          </button>
        ) : (
          <span className="inline-block w-4 shrink-0" />
        )}

        {label !== null ? (
          <>
            <span className="shrink-0 text-[var(--code-variable)]">
              {typeof label === 'number' ? `[${label}]` : `"${label}"`}
            </span>
            <span className="text-[var(--code-operator)]">:</span>
          </>
        ) : null}

        {isObject ? (
          <span className="text-[var(--code-comment)]">
            {isArray ? `Array(${entries.length})` : `{${entries.length}}`}
            {depth >= maxDepth ? ' [max depth]' : ''}
          </span>
        ) : (
          renderPrimitive(value)
        )}

        <span className="ml-auto hidden shrink-0 items-center gap-1 group-hover:inline-flex">
          <button
            type="button"
            onClick={() => onCopyPointer(pointer || '/')}
            title="Copy JSON Pointer path"
            className="cursor-pointer rounded-[var(--radius-button)] px-1.5 py-0.5 text-[0.625rem] text-[var(--foreground-subtle)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
          >
            path
          </button>
          <button
            type="button"
            onClick={() =>
              onCopyValue(typeof value === 'string' ? value : safeJsonStringify(value, 2))
            }
            title="Copy value"
            className="cursor-pointer rounded-[var(--radius-button)] px-1.5 py-0.5 text-[0.625rem] text-[var(--foreground-subtle)] transition-colors hover:bg-[var(--surface-elevated)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
          >
            val
          </button>
        </span>
      </div>

      {isObject && isExpanded && depth < maxDepth ? (
        <div>
          {entries.map(([key, child]) => (
            <JsonTreeNode
              key={String(key)}
              label={key}
              value={child}
              path={[...path, key]}
              depth={depth + 1}
              maxDepth={maxDepth}
              query={query}
              expandedPaths={expandedPaths}
              togglePath={togglePath}
              onCopyPointer={onCopyPointer}
              onCopyValue={onCopyValue}
              counter={counter}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function collectExpandablePaths(value: unknown, depthLimit: number, maxNodes: number): Set<string> {
  const result = new Set<string>();
  const counter = { count: 0 };
  const walk = (node: unknown, path: readonly (string | number)[], depth: number) => {
    if (counter.count >= maxNodes || depth >= depthLimit) return;
    if (node === null || typeof node !== 'object') return;
    counter.count += 1;
    result.add(toJsonPointer(path));
    if (Array.isArray(node)) {
      node.forEach((child, idx) => walk(child, [...path, idx], depth + 1));
    } else {
      for (const [key, child] of Object.entries(node)) {
        walk(child, [...path, key], depth + 1);
      }
    }
  };
  walk(value, [], 0);
  return result;
}

/**
 * Expandable JSON inspector with search, RFC 6901 pointer copy, raw/tree & compact views,
 * bounded depth/node rendering, and automatic secret redaction (CODE-011, CODE-017).
 */
export function JsonViewer({
  value,
  title = 'JSON Payload',
  redactSecrets = true,
  maxDepth = 10,
  maxNodes = 400,
  defaultExpandedDepth = 2,
  maxHeight = 380,
  className,
}: JsonViewerProps) {
  const sanitized = useMemo(
    () => (redactSecrets ? redactSensitiveValue(value, maxDepth + 1) : value),
    [maxDepth, redactSecrets, value],
  );
  const formatted = useMemo(() => safeJsonStringify(sanitized, 2), [sanitized]);
  const compactJson = useMemo(() => safeJsonStringify(sanitized, 0), [sanitized]);

  const [view, setView] = useState<'tree' | 'raw'>('tree');
  const [compactRaw, setCompactRaw] = useState(false);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(() =>
    collectExpandablePaths(sanitized, defaultExpandedDepth, maxNodes),
  );
  const { copy: copyAux } = useCopyToClipboard();

  const togglePath = (pointer: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(pointer)) next.delete(pointer);
      else next.add(pointer);
      return next;
    });
  };

  const nodeCounter = { count: 0, max: maxNodes };

  return (
    <div
      data-ui-code="dark"
      className={cn(
        'min-w-0 max-w-full overflow-hidden rounded-[var(--radius-code-block)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      <div className="flex h-11 min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name="workflow" size={14} className="shrink-0 text-[var(--foreground-muted)]" />
          <span className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
            {title}
          </span>
          {redactSecrets ? (
            <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
              redacted
            </Badge>
          ) : null}
        </div>

        {/* Desktop inline controls */}
        <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
          <div
            role="group"
            aria-label="JSON view mode"
            className="inline-flex h-7 items-center gap-0.5 rounded-[var(--radius-button)] border border-[var(--code-border)] bg-[var(--code-background)] p-0.5"
          >
            <button
              type="button"
              onClick={() => setView('tree')}
              aria-pressed={view === 'tree'}
              className={cn(
                'inline-flex h-full cursor-pointer items-center rounded-[var(--radius-button)] px-2.5 text-[0.6875rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                view === 'tree'
                  ? 'bg-[var(--selected-background)]/55 text-[var(--interactive-foreground)] shadow-[inset_0_0_0_1px_var(--interactive-outline)]'
                  : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
              )}
            >
              Tree
            </button>
            <button
              type="button"
              onClick={() => setView('raw')}
              aria-pressed={view === 'raw'}
              className={cn(
                'inline-flex h-full cursor-pointer items-center rounded-[var(--radius-button)] px-2.5 text-[0.6875rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                view === 'raw'
                  ? 'bg-[var(--selected-background)]/55 text-[var(--interactive-foreground)] shadow-[inset_0_0_0_1px_var(--interactive-outline)]'
                  : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
              )}
            >
              Raw
            </button>
          </div>
          {view === 'tree' ? (
            <>
              <button
                type="button"
                onClick={() => setExpanded(collectExpandablePaths(sanitized, maxDepth, maxNodes))}
                className="inline-flex h-7 cursor-pointer items-center rounded-[var(--radius-button)] border border-transparent px-2.5 text-[0.6875rem] font-medium text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                Expand all
              </button>
              <button
                type="button"
                onClick={() => setExpanded(new Set(['']))}
                className="inline-flex h-7 cursor-pointer items-center rounded-[var(--radius-button)] border border-transparent px-2.5 text-[0.6875rem] font-medium text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                Collapse
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setCompactRaw((prev) => !prev)}
              className="inline-flex h-7 cursor-pointer items-center rounded-[var(--radius-button)] border border-transparent px-2.5 text-[0.6875rem] font-medium text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
            >
              {compactRaw ? 'Format' : 'Compact'}
            </button>
          )}
          <CopyCodeButton
            value={compactRaw && view === 'raw' ? compactJson : formatted}
            label="Copy JSON"
            ariaLabel="Copy JSON payload"
            compact
          />
        </div>

        {/* Tablet & mobile overflow menu */}
        <div className="shrink-0 lg:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="JSON actions"
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="more" size={16} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[10.5rem]">
              <DropdownMenuItem onSelect={() => setView('tree')}>
                <span className="flex-1">Tree view</span>
                {view === 'tree' ? <Icon name="check" size={14} /> : null}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setView('raw')}>
                <span className="flex-1">Raw view</span>
                {view === 'raw' ? <Icon name="check" size={14} /> : null}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              {view === 'tree' ? (
                <>
                  <DropdownMenuItem
                    onSelect={() =>
                      setExpanded(collectExpandablePaths(sanitized, maxDepth, maxNodes))
                    }
                  >
                    <span>Expand all</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setExpanded(new Set(['']))}>
                    <span>Collapse</span>
                  </DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem onSelect={() => setCompactRaw((prev) => !prev)}>
                  <span>{compactRaw ? 'Format' : 'Compact'}</span>
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() =>
                  void copyAux(compactRaw && view === 'raw' ? compactJson : formatted)
                }
              >
                <Icon name="copy" size={14} className="text-[var(--foreground-muted)]" />
                <span>Copy JSON</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {view === 'tree' ? (
        <div className="border-b border-[var(--code-border)] bg-[var(--code-background)] px-4 py-2">
          <div className="flex h-8 items-center gap-2 rounded-[var(--radius-button)] border border-[var(--code-border)] bg-[var(--code-header)]/60 px-3 transition-colors focus-within:border-[var(--interactive-outline)]">
            <Icon name="search" size={13} className="shrink-0 text-[var(--foreground-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter keys or values…"
              aria-label="Filter JSON keys or values"
              className="h-full w-full bg-transparent font-mono text-xs text-[var(--foreground)] placeholder:text-[var(--foreground-subtle)] focus:outline-none"
            />
          </div>
        </div>
      ) : null}

      <div style={{ maxHeight: `${maxHeight}px` }} className="scrollbar-premium overflow-auto p-3">
        {view === 'tree' ? (
          <JsonTreeNode
            label={null}
            value={sanitized}
            path={[]}
            depth={0}
            maxDepth={maxDepth}
            query={query.trim()}
            expandedPaths={expanded}
            togglePath={togglePath}
            onCopyPointer={(ptr) => void copyAux(ptr)}
            onCopyValue={(val) => void copyAux(val)}
            counter={nodeCounter}
          />
        ) : (
          <pre className="m-0 font-mono text-xs leading-relaxed whitespace-pre text-[var(--code-foreground)]">
            <code>{compactRaw ? compactJson : formatted}</code>
          </pre>
        )}
      </div>
    </div>
  );
}
