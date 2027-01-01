import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Badge, Button, Icon, Tooltip, cn } from '@synclab/ui';
import type { CaseStudyChapter } from './types';

export interface CaseStudyChaptersProps {
  readonly chapters: readonly CaseStudyChapter[];
  readonly activeChapterId: string | null;
  readonly onSelectChapter: (chapter: CaseStudyChapter) => void;
  readonly mode: 'panel' | 'collapsible';
  readonly className?: string;
}

/**
 * Synchronized chapter list sourced strictly from verified WebVTT timestamps.
 * Reuses the Docs sidebar curved L-branch tree geometry and active path rail,
 * with single-line clamped labels and hover tooltips revealing full chapter text.
 */
export function CaseStudyChapters({
  chapters,
  activeChapterId,
  onSelectChapter,
  mode,
  className,
}: CaseStudyChaptersProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLLIElement | null>>({});
  const [expanded, setExpanded] = useState(false);
  const [branchHeight, setBranchHeight] = useState<number>(0);
  const activeChapter = chapters.find((ch) => ch.id === activeChapterId) ?? chapters[0] ?? null;

  // Measure curved active branch height aligned pixel-for-pixel to the active row midpoint.
  useLayoutEffect(() => {
    const updateBranch = () => {
      if (mode === 'collapsible' && !expanded) {
        setBranchHeight(0);
        return;
      }
      const activeEl = activeChapterId ? itemRefs.current[activeChapterId] : null;
      if (!activeEl) {
        setBranchHeight(0);
        return;
      }
      const center = activeEl.offsetTop + activeEl.offsetHeight / 2;
      setBranchHeight(Math.max(16, Math.round(center)));
    };

    updateBranch();
    const list = listRef.current;
    if (!list || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(updateBranch);
    ro.observe(list);
    return () => ro.disconnect();
  }, [activeChapterId, chapters, expanded, mode]);

  // Keep active chapter visible inside its own scroll container without scrolling the page.
  useEffect(() => {
    if (!activeChapterId || !scrollRef.current) return;
    if (mode === 'collapsible' && !expanded) return;
    const container = scrollRef.current;
    const activeEl = itemRefs.current[activeChapterId];
    if (!activeEl) return;
    const cTop = container.scrollTop;
    const cBottom = cTop + container.clientHeight;
    const elTop = activeEl.offsetTop;
    const elBottom = elTop + activeEl.offsetHeight;
    if (elTop < cTop) {
      container.scrollTop = Math.max(0, elTop - 8);
    } else if (elBottom > cBottom) {
      container.scrollTop = elBottom - container.clientHeight + 8;
    }
  }, [activeChapterId, expanded, mode]);

  if (chapters.length === 0) {
    return (
      <div
        className={cn(
          'rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4 text-xs text-[var(--foreground-muted)]',
          className,
        )}
      >
        No timed chapter markers recorded for this workflow.
      </div>
    );
  }

  const chapterRows = (
    <div
      ref={scrollRef}
      className={cn(
        'scrollbar-premium overflow-y-auto px-2.5 py-2',
        mode === 'panel' ? 'min-h-0 flex-1' : 'max-h-[20rem]',
      )}
    >
      <ul
        ref={listRef}
        aria-label="Video chapters"
        className="relative ml-1.5 list-none space-y-0.5 p-0"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-[2] w-[0.8125rem] rounded-bl-[0.5rem] border-b border-l border-[var(--foreground-secondary)] motion-safe:transition-[height,opacity] motion-safe:duration-200 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{
            height: `${branchHeight}px`,
            opacity: activeChapterId && branchHeight > 0 ? 1 : 0,
          }}
        />
        {chapters.map((chapter) => {
          const isActive = chapter.id === activeChapterId;
          return (
            <li
              key={chapter.id}
              ref={(el) => {
                itemRefs.current[chapter.id] = el;
              }}
              className="relative pl-4 before:pointer-events-none before:absolute before:top-0 before:left-0 before:h-4 before:w-[0.8125rem] before:rounded-bl-[0.5rem] before:border-b before:border-l before:border-[var(--border)] [&:not(:last-child)]:after:pointer-events-none [&:not(:last-child)]:after:absolute [&:not(:last-child)]:after:top-0 [&:not(:last-child)]:after:-bottom-0.5 [&:not(:last-child)]:after:left-0 [&:not(:last-child)]:after:w-px [&:not(:last-child)]:after:bg-[var(--border)]"
            >
              <Tooltip
                content={`${chapter.timeLabel} · ${chapter.title}`}
                side={mode === 'panel' ? 'left' : 'top'}
              >
                <button
                  type="button"
                  data-chapter-id={chapter.id}
                  aria-current={isActive ? 'true' : undefined}
                  onClick={() => onSelectChapter(chapter)}
                  className={cn(
                    'flex min-h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-full px-2.5 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]',
                    isActive
                      ? 'bg-[var(--surface-elevated)] font-medium text-[var(--foreground)]'
                      : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                  )}
                >
                  <span
                    className={cn(
                      'shrink-0 font-mono text-[11px] leading-none tabular-nums',
                      isActive
                        ? 'font-semibold text-[var(--interactive-foreground)]'
                        : 'text-[var(--foreground-subtle)]',
                    )}
                  >
                    {chapter.timeLabel}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs leading-snug">
                    {chapter.title}
                  </span>
                </button>
              </Tooltip>
            </li>
          );
        })}
      </ul>
    </div>
  );

  if (mode === 'collapsible') {
    return (
      <div
        className={cn(
          'overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]',
          className,
        )}
      >
        <Button
          variant="ghost"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="h-auto w-full justify-between rounded-none px-4 py-3 text-left hover:bg-[var(--surface-hover)] [&>span]:w-full"
        >
          <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-xs font-semibold text-[var(--foreground)]">
                Chapters
              </span>
              <Badge tone="neutral" size="compact" className="shrink-0 font-mono tabular-nums">
                {chapters.length}
              </Badge>
              {activeChapter ? (
                <span className="min-w-0 truncate text-xs font-normal text-[var(--foreground-muted)]">
                  {activeChapter.timeLabel} · {activeChapter.title}
                </span>
              ) : null}
            </span>
            <Icon
              name={expanded ? 'chevronUp' : 'chevronDown'}
              size={15}
              className="shrink-0 text-[var(--foreground-muted)]"
            />
          </span>
        </Button>
        {expanded ? <div className="border-t border-[var(--border)]">{chapterRows}</div> : null}
      </div>
    );
  }

  return (
    <aside
      aria-label="Video chapters panel"
      className={cn(
        'flex min-h-0 min-w-0 flex-col overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]',
        className,
      )}
    >
      <div className="flex shrink-0 items-center justify-between border-b border-[var(--border)] px-3.5 py-2.5">
        <span className="text-xs font-semibold text-[var(--foreground)]">Chapters</span>
        <Badge tone="neutral" size="compact" className="font-mono tabular-nums">
          {chapters.length}
        </Badge>
      </div>
      {chapterRows}
    </aside>
  );
}
