import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { HighlightLine } from '../../foundations/syntax/highlight-cache.js';
import {
  buildPlainTokenLines,
  tokenizeCode,
  type SyntaxThemeName,
} from '../../foundations/syntax/highlighter.js';
import { resolveLanguage } from '../../foundations/syntax/language-registry.js';
import { sanitizeDownloadFilename } from '../../foundations/syntax/sanitize.js';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import {
  Dialog,
  DialogContent,
  DialogTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../overlays/index.js';
import { CopyCodeButton } from './CopyCodeButton.js';
import { useCodeTheme } from './useCodeTheme.js';

export type CodeLineTone = 'focus' | 'added' | 'removed' | 'warning' | 'error';

export interface CodeBlockProps {
  readonly code: string;
  readonly language?: string;
  readonly filename?: string;
  readonly title?: string;
  readonly showLineNumbers?: boolean;
  readonly startingLine?: number;
  readonly highlightLines?: readonly number[];
  readonly lineAnnotations?: Readonly<Record<number, CodeLineTone>>;
  readonly highlightWords?: readonly string[];
  readonly wrap?: boolean;
  readonly defaultWrap?: boolean;
  readonly allowWrapToggle?: boolean;
  readonly maxHeight?: number;
  readonly collapseAfterLines?: number;
  readonly allowCopy?: boolean;
  readonly allowDownload?: boolean;
  readonly allowExpand?: boolean;
  readonly sensitive?: boolean;
  readonly compact?: boolean;
  readonly themeOverride?: SyntaxThemeName;
  readonly footerNote?: string;
  readonly headerExtra?: ReactNode;
  readonly className?: string;
}

const FONT_STYLE_ITALIC = 1;
const FONT_STYLE_BOLD = 2;
const FONT_STYLE_UNDERLINE = 4;

const TONE_CLASS: Readonly<Record<CodeLineTone, string>> = {
  focus: 'bg-[var(--code-highlight)] shadow-[inset_2px_0_0_var(--code-function)]',
  added: 'bg-[var(--code-added-bg)] shadow-[inset_2px_0_0_var(--code-added-border)]',
  removed: 'bg-[var(--code-removed-bg)] shadow-[inset_2px_0_0_var(--code-removed-border)]',
  warning: 'bg-[var(--code-warning-bg)] shadow-[inset_2px_0_0_var(--code-warning-border)]',
  error: 'bg-[var(--code-error-bg)] shadow-[inset_2px_0_0_var(--code-error-border)]',
};

const TONE_SYMBOL: Readonly<Record<CodeLineTone, string | null>> = {
  focus: null,
  added: '+',
  removed: '−',
  warning: '!',
  error: '×',
};

function renderHighlightedText(text: string, words: readonly string[] | undefined): ReactNode {
  if (!words || words.length === 0 || !text) return text;
  const escaped = words
    .map((w) => w.trim())
    .filter((w) => w.length > 0)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (escaped.length === 0) return text;

  const matcher = new RegExp(`(${escaped.join('|')})`, 'g');
  const parts = text.split(matcher);
  if (parts.length === 1) return text;

  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark key={idx} className="synclab-code-mark text-inherit">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}

function triggerDownload(code: string, filename: string | undefined, ext: string, mime: string) {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const safeName = sanitizeDownloadFilename(filename, ext);
  const blob = new Blob([code], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * SyncLab's unified Shiki-powered read-only code block (CODE-001..CODE-020).
 * Renders structured Shiki tokens as pure React JSX (zero dangerouslySetInnerHTML).
 */
export function CodeBlock({
  code,
  language,
  filename,
  title,
  showLineNumbers = false,
  startingLine = 1,
  highlightLines,
  lineAnnotations,
  highlightWords,
  wrap,
  defaultWrap = false,
  allowWrapToggle = false,
  maxHeight,
  collapseAfterLines,
  allowCopy = true,
  allowDownload = false,
  allowExpand = false,
  sensitive = false,
  compact = false,
  themeOverride,
  footerNote,
  headerExtra,
  className,
}: CodeBlockProps) {
  const theme = useCodeTheme(themeOverride ?? 'dark');
  const langMeta = useMemo(() => resolveLanguage(language), [language]);
  const [internalWrap, setInternalWrap] = useState(defaultWrap);
  const [expandedLong, setExpandedLong] = useState(false);
  const [expandDialogOpen, setExpandDialogOpen] = useState(false);
  const [tokens, setTokens] = useState<readonly HighlightLine[]>(() => buildPlainTokenLines(code));
  const [fallback, setFallback] = useState(false);
  const { copy } = useCopyToClipboard();

  const isWrapped = wrap ?? internalWrap;
  const displayTitle = filename ?? title ?? langMeta.label;
  const canDownload = allowDownload && !sensitive;

  useEffect(() => {
    let active = true;
    // Reset to plain tokens immediately on source change to avoid stale color alignment.
    setTokens(buildPlainTokenLines(code));
    void tokenizeCode(code, language, theme).then((result) => {
      if (!active) return;
      setTokens(result.lines);
      setFallback(result.fallback);
    });
    return () => {
      active = false;
    };
  }, [code, language, theme]);

  const highlightSet = useMemo(() => new Set(highlightLines ?? []), [highlightLines]);
  const totalLines = tokens.length;
  const shouldCollapse =
    collapseAfterLines !== undefined && !expandedLong && totalLines > collapseAfterLines;
  const visibleLines = shouldCollapse ? tokens.slice(0, collapseAfterLines) : tokens;
  const hiddenCount = shouldCollapse ? totalLines - collapseAfterLines : 0;

  const renderLines = (
    lines: readonly HighlightLine[],
    opts: { readonly wrapped: boolean; readonly lineNums: boolean },
  ) => (
    <div
      className={cn(
        'font-mono text-[0.8125rem] leading-[1.65] text-[var(--code-foreground)]',
        opts.wrapped ? 'whitespace-pre-wrap break-words' : 'w-max min-w-full whitespace-pre',
      )}
    >
      {lines.map((line, idx) => {
        const lineNumber = startingLine + idx;
        const annotation =
          lineAnnotations?.[lineNumber] ?? (highlightSet.has(lineNumber) ? 'focus' : undefined);
        const symbol = annotation ? TONE_SYMBOL[annotation] : null;
        return (
          <div
            key={lineNumber}
            data-line={lineNumber}
            data-line-tone={annotation}
            className={cn('flex min-h-[1.65em] px-3.5', annotation && TONE_CLASS[annotation])}
          >
            {opts.lineNums ? (
              <span className="synclab-code-line-num" aria-hidden="true">
                {lineNumber}
              </span>
            ) : null}
            {symbol ? (
              <span
                className="w-4 shrink-0 select-none text-[var(--foreground-muted)]"
                aria-label={annotation}
              >
                {symbol}
              </span>
            ) : null}
            <span className="min-w-0 flex-1">
              {line.length === 0 || (line.length === 1 && line[0]?.content === '')
                ? '\n'
                : line.map((tok, tIdx) => {
                    const style: React.CSSProperties = {};
                    if (tok.color) style.color = tok.color;
                    if (tok.fontStyle) {
                      if (tok.fontStyle & FONT_STYLE_ITALIC) style.fontStyle = 'italic';
                      if (tok.fontStyle & FONT_STYLE_BOLD) style.fontWeight = 600;
                      if (tok.fontStyle & FONT_STYLE_UNDERLINE) style.textDecoration = 'underline';
                    }
                    return (
                      <span key={tIdx} style={style}>
                        {renderHighlightedText(tok.content, highlightWords)}
                      </span>
                    );
                  })}
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      data-ui-code={theme}
      data-code-theme={theme}
      data-code-lang={langMeta.id}
      className={cn(
        'min-w-0 max-w-full overflow-hidden rounded-[var(--radius-code-block)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      {/* Header */}
      {!compact ? (
        <div className="flex h-11 min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-4">
          <div className="flex min-w-0 items-center gap-2">
            <Icon
              name={langMeta.icon}
              size={14}
              className="shrink-0 text-[var(--foreground-muted)]"
            />
            <span className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
              {displayTitle}
            </span>
            {headerExtra}
          </div>

          {/* Desktop inline actions */}
          <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
            {allowWrapToggle ? (
              <button
                type="button"
                onClick={() => setInternalWrap((w) => !w)}
                aria-pressed={isWrapped}
                aria-label={isWrapped ? 'Disable word wrap' : 'Enable word wrap'}
                className={cn(
                  'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius-button)] border px-2.5 font-mono text-[0.6875rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                  isWrapped
                    ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)]/45 text-[var(--interactive-foreground)]'
                    : 'border-transparent text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                )}
              >
                <Icon name="wrap" size={13} />
                <span>Wrap</span>
              </button>
            ) : null}

            {canDownload ? (
              <button
                type="button"
                onClick={() =>
                  triggerDownload(code, filename ?? title, langMeta.extension, langMeta.mimeType)
                }
                aria-label={`Download ${sanitizeDownloadFilename(filename ?? title, langMeta.extension)}`}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-compact)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="download" size={14} />
              </button>
            ) : null}

            {allowExpand ? (
              <Dialog open={expandDialogOpen} onOpenChange={setExpandDialogOpen}>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    aria-label="Expand code viewer"
                    className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-compact)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <Icon name="expand" size={14} />
                  </button>
                </DialogTrigger>
                <DialogContent
                  title={
                    <span className="flex w-full min-w-0 items-center gap-2.5">
                      <span className="grid size-7 shrink-0 place-items-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)]">
                        <Icon name={langMeta.icon} size={14} />
                      </span>
                      <span className="min-w-0 flex-1 truncate font-mono text-sm font-semibold">
                        {displayTitle}
                      </span>
                    </span>
                  }
                  description={`${langMeta.label} · ${totalLines} ${totalLines === 1 ? 'line' : 'lines'} · UTF-8`}
                  className="w-[min(64rem,calc(100vw-2rem))]"
                >
                  <div
                    data-ui-code={theme}
                    className="overflow-hidden rounded-[var(--radius-code-block)] border border-[var(--code-border)] bg-[var(--code-background)]"
                  >
                    <div className="flex h-10 flex-nowrap items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3.5">
                      <span className="truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
                        {langMeta.label} · {totalLines} {totalLines === 1 ? 'line' : 'lines'}
                      </span>
                      <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
                        <button
                          type="button"
                          onClick={() => setInternalWrap((w) => !w)}
                          aria-pressed={isWrapped}
                          aria-label={isWrapped ? 'Disable word wrap' : 'Enable word wrap'}
                          className={cn(
                            'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-[var(--radius-button)] border px-2.5 font-mono text-[0.6875rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                            isWrapped
                              ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)]/45 text-[var(--interactive-foreground)]'
                              : 'border-transparent text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                          )}
                        >
                          <Icon name="wrap" size={13} />
                          <span>Wrap</span>
                        </button>
                        {canDownload ? (
                          <button
                            type="button"
                            onClick={() =>
                              triggerDownload(
                                code,
                                filename ?? title,
                                langMeta.extension,
                                langMeta.mimeType,
                              )
                            }
                            aria-label={`Download ${sanitizeDownloadFilename(filename ?? title, langMeta.extension)}`}
                            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-compact)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                          >
                            <Icon name="download" size={14} />
                          </button>
                        ) : null}
                        {allowCopy ? <CopyCodeButton value={code} compact /> : null}
                      </div>
                      <div className="shrink-0 sm:hidden">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label="Expanded code actions"
                              className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                            >
                              <Icon name="more" size={16} />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="min-w-[10.5rem]">
                            <DropdownMenuItem onSelect={() => setInternalWrap((w) => !w)}>
                              <Icon
                                name="wrap"
                                size={14}
                                className="text-[var(--foreground-muted)]"
                              />
                              <span className="flex-1">Word wrap</span>
                              {isWrapped ? <Icon name="check" size={14} /> : null}
                            </DropdownMenuItem>
                            {canDownload ? (
                              <DropdownMenuItem
                                onSelect={() =>
                                  triggerDownload(
                                    code,
                                    filename ?? title,
                                    langMeta.extension,
                                    langMeta.mimeType,
                                  )
                                }
                              >
                                <Icon
                                  name="download"
                                  size={14}
                                  className="text-[var(--foreground-muted)]"
                                />
                                <span>Download</span>
                              </DropdownMenuItem>
                            ) : null}
                            {allowCopy ? (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={() => void copy(code)}>
                                  <Icon
                                    name="copy"
                                    size={14}
                                    className="text-[var(--foreground-muted)]"
                                  />
                                  <span>Copy code</span>
                                </DropdownMenuItem>
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                    <div className="scrollbar-premium max-h-[65dvh] overflow-auto py-3">
                      <pre className="m-0">
                        <code>{renderLines(tokens, { wrapped: isWrapped, lineNums: true })}</code>
                      </pre>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            ) : null}

            {allowCopy ? <CopyCodeButton value={code} compact /> : null}
          </div>

          {/* Tablet & mobile overflow menu */}
          {allowWrapToggle || canDownload || allowExpand || allowCopy ? (
            <div className="shrink-0 lg:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Code block actions"
                    className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <Icon name="more" size={16} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[10.5rem]">
                  {allowWrapToggle ? (
                    <DropdownMenuItem onSelect={() => setInternalWrap((w) => !w)}>
                      <Icon name="wrap" size={14} className="text-[var(--foreground-muted)]" />
                      <span className="flex-1">Word wrap</span>
                      {isWrapped ? <Icon name="check" size={14} /> : null}
                    </DropdownMenuItem>
                  ) : null}
                  {canDownload ? (
                    <DropdownMenuItem
                      onSelect={() =>
                        triggerDownload(
                          code,
                          filename ?? title,
                          langMeta.extension,
                          langMeta.mimeType,
                        )
                      }
                    >
                      <Icon name="download" size={14} className="text-[var(--foreground-muted)]" />
                      <span>Download</span>
                    </DropdownMenuItem>
                  ) : null}
                  {allowExpand ? (
                    <DropdownMenuItem onSelect={() => setExpandDialogOpen(true)}>
                      <Icon name="expand" size={14} className="text-[var(--foreground-muted)]" />
                      <span>Expand viewer</span>
                    </DropdownMenuItem>
                  ) : null}
                  {allowCopy && (allowWrapToggle || canDownload || allowExpand) ? (
                    <DropdownMenuSeparator />
                  ) : null}
                  {allowCopy ? (
                    <DropdownMenuItem onSelect={() => void copy(code)}>
                      <Icon name="copy" size={14} className="text-[var(--foreground-muted)]" />
                      <span>Copy code</span>
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Viewport */}
      <div className="relative">
        <div
          style={maxHeight !== undefined ? { maxHeight: `${maxHeight}px` } : undefined}
          className={cn('scrollbar-premium relative overflow-auto py-3', compact && 'pr-12')}
        >
          {compact && allowCopy ? (
            <div className="absolute top-2 right-2 z-10">
              <CopyCodeButton value={code} compact />
            </div>
          ) : null}
          <pre className="m-0">
            <code>
              {renderLines(visibleLines, { wrapped: isWrapped, lineNums: showLineNumbers })}
            </code>
          </pre>
        </div>
        {shouldCollapse ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[var(--code-background)] to-transparent"
          />
        ) : null}
      </div>

      {/* Centered icon-only Collapsible bar */}
      {collapseAfterLines !== undefined && totalLines > collapseAfterLines ? (
        <div className="flex items-center justify-center border-t border-[var(--code-border)] bg-[var(--code-header)] px-4 py-1.5">
          <button
            type="button"
            onClick={() => setExpandedLong((prev) => !prev)}
            aria-label={shouldCollapse ? 'Expand code' : 'Collapse code'}
            title={
              shouldCollapse
                ? `Expand code (${hiddenCount} hidden lines)`
                : `Collapse code (Showing all ${totalLines} lines)`
            }
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--code-background)] text-[var(--foreground-muted)] transition-colors hover:border-[var(--interactive-outline)] hover:text-[var(--interactive-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            <Icon name={shouldCollapse ? 'chevronDown' : 'chevronUp'} size={15} />
          </button>
          <span className="sr-only" aria-live="polite">
            {shouldCollapse ? `${hiddenCount} hidden lines` : `Showing all ${totalLines} lines`}
          </span>
        </div>
      ) : null}

      {/* Footer */}
      {!compact ? (
        <div className="flex h-8 items-center justify-between gap-2 border-t border-[var(--code-border)] bg-[var(--code-footer)] px-4 font-mono text-[0.6875rem] text-[var(--code-line-number)]">
          <span>
            {langMeta.label} · UTF-8{fallback && langMeta.shikiLang ? ' · plain fallback' : ''}
          </span>
          <span className="tabular-nums">
            {footerNote ?? `${totalLines} ${totalLines === 1 ? 'line' : 'lines'}`}
          </span>
        </div>
      ) : null}
    </div>
  );
}
