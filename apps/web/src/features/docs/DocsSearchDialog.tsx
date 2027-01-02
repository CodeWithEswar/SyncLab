import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRawContent,
  DialogTitle,
  Icon,
  Kbd,
  cn,
} from '@synclab/ui';
import { buildPublicDocsSearchIndex, type DocsSearchEntry } from './docs-registry';

export interface DocsSearchDialogProps {
  readonly entries?: readonly DocsSearchEntry[] | undefined;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSelect: (to: string) => void;
}

const SEARCH_INDEX = buildPublicDocsSearchIndex();

/**
 * Public documentation search dialog (never searches private workspace data — DOCUI-015).
 */
export function DocsSearchDialog({
  open,
  onOpenChange,
  onSelect,
  entries = SEARCH_INDEX,
}: DocsSearchDialogProps) {
  const sdk = entries[0]?.to === '/sdk';
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const results = useMemo<readonly DocsSearchEntry[]>(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries.slice(0, 12);
    const exactTitle: DocsSearchEntry[] = [];
    const partial: DocsSearchEntry[] = [];
    for (const entry of entries) {
      const titleLower = entry.title.toLowerCase();
      if (titleLower === q || titleLower.startsWith(q)) {
        exactTitle.push(entry);
      } else if (
        titleLower.includes(q) ||
        entry.description.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.keywords?.some((word) => word.toLowerCase().includes(q))
      ) {
        partial.push(entry);
      }
    }
    return [...exactTitle, ...partial].slice(0, 20);
  }, [query, entries]);
  useEffect(() => {
    if (open)
      document.getElementById('docs-result-' + activeIndex)?.scrollIntoView?.({ block: 'nearest' });
  }, [open, activeIndex]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (results.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = results[activeIndex];
      if (target) {
        onSelect(target.to);
        onOpenChange(false);
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="ui-drawer-overlay fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)]" />
        <DialogRawContent
          onKeyDown={handleKeyDown}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            inputRef.current?.focus();
          }}
          className="ui-modal fixed top-[10dvh] left-1/2 z-[var(--z-modal)] flex max-h-[80dvh] w-[min(36rem,calc(100%-1.5rem))] -translate-x-1/2 flex-col overflow-hidden rounded-[var(--radius-dialog)] border border-[var(--border)] bg-[var(--popover)] shadow-[var(--shadow-popover)] focus:outline-none"
        >
          <DialogTitle className="sr-only">Search documentation</DialogTitle>
          <DialogDescription className="sr-only">
            {entries === SEARCH_INDEX
              ? 'Search public SyncLab documentation articles, SDK methods, React hooks, CLI commands, error codes, and glossary terms.'
              : sdk
                ? 'Search SDK guides, methods and errors.'
                : 'Search components, properties, patterns and tokens.'}
          </DialogDescription>

          <div className="flex items-center gap-2.5 border-b border-[var(--border)] px-4 py-2.5">
            <Icon name="search" size={16} className="text-[var(--foreground-muted)]" />
            <input
              ref={inputRef}
              type="search"
              role="combobox"
              aria-expanded={open}
              aria-controls="docs-search-results"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search documentation"
              aria-activedescendant={
                results[activeIndex] ? 'docs-result-' + activeIndex : undefined
              }
              placeholder={
                entries === SEARCH_INDEX
                  ? 'Search documentation, SDK, hooks, CLI…'
                  : sdk
                    ? 'Search SDK…'
                    : 'Search components, props, tokens…'
              }
              className="h-9 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--background)] px-3.5 text-sm text-[var(--foreground)] placeholder:text-[var(--text-subtle)] transition-colors hover:border-[var(--text-mute)] focus-visible:border-[var(--interactive-outline)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--ring)]"
            />
            <Kbd className="hidden sm:inline-flex">Esc</Kbd>
            <DialogClose
              aria-label="Close documentation search"
              className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-icon-button)] border border-[var(--border)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <Icon name="close" size={15} />
            </DialogClose>
          </div>

          <div
            id="docs-search-results"
            role="listbox"
            aria-label="Documentation search results"
            className="scrollbar-premium max-h-[min(22rem,55dvh)] min-h-0 overflow-y-auto overscroll-contain p-2.5"
          >
            {results.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm font-medium text-[var(--foreground)]">No matching articles</p>
                <p className="mt-1 text-xs text-[var(--foreground-muted)]">
                  {entries === SEARCH_INDEX
                    ? 'Try searching for Quickstart, Lamport, createSyncClient, or Merkle Tree.'
                    : sdk
                      ? 'Try initialize or OUTCOME_UNKNOWN.'
                      : 'Try Button, loadingText or --background.'}
                </p>
              </div>
            ) : (
              results.map((entry, idx) => {
                const selected = idx === activeIndex;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="option"
                    id={'docs-result-' + idx}
                    tabIndex={-1}
                    aria-selected={selected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      onSelect(entry.to);
                      onOpenChange(false);
                    }}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-[var(--radius-navigation)] px-3 py-2.5 text-left transition-colors focus:outline-none',
                      selected
                        ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                        : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]',
                    )}
                  >
                    <Icon
                      name={entry.icon}
                      size={16}
                      className={cn(
                        'mt-0.5',
                        selected
                          ? 'text-[var(--interactive-foreground)]'
                          : 'text-[var(--foreground-muted)]',
                      )}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">{entry.title}</span>
                        <span className="shrink-0 font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                          {entry.category}
                        </span>
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-[var(--foreground-muted)]">
                        {entry.description}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </DialogRawContent>
      </DialogPortal>
    </Dialog>
  );
}
