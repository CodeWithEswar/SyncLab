import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { HighlightLine } from '../../foundations/syntax/highlight-cache.js';
import {
  buildPlainTokenLines,
  tokenizeCode,
  type SyntaxThemeName,
} from '../../foundations/syntax/highlighter.js';
import { resolveLanguage } from '../../foundations/syntax/language-registry.js';
import { sanitizeDownloadFilename } from '../../foundations/syntax/sanitize.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Dialog, DialogContent, DialogTrigger } from '../overlays/index.js';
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
  const theme = useCodeTheme(themeOverride);
  const langMeta = useMemo(() => resolveLanguage(language), [language]);
  const [internalWrap, setInternalWrap] = useState(defaultWrap);
  const [expandedLong, setExpandedLong] = useState(false);
  const [tokens, setTokens] = useState<readonly HighlightLine[]>(() => buildPlainTokenLines(code));
  const [fallback, setFallback] = useState(false);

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
      data-code-theme={theme}
      data-code-lang={langMeta.id}
      className={cn(
        'min-w-0 max-w-full overflow-hidden rounded-[var(--radius-lg)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      {/* Header */}
      {!compact ? (
        <div className="flex h-10 min-w-0 items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3">
          <div className="flex min-w-0 items-center gap-2">
            <Icon name={langMeta.icon} size={14} className="text-[var(--foreground-muted)]" />
            <span className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
              {displayTitle}
            </span>
            {headerExtra}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {allowWrapToggle ? (
              <button
                type="button"
                onClick={() => setInternalWrap((w) => !w)}
                aria-pressed={isWrapped}
                aria-label={isWrapped ? 'Disable word wrap' : 'Enable word wrap'}
                className={cn(
                  'inline-flex h-6 items-center gap-1 rounded-[var(--radius-xs)] px-1.5 font-mono text-[0.6875rem] transition-colors',
                  isWrapped
                    ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                    : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                )}
              >
                Wrap
              </button>
            ) : null}

            {canDownload ? (
              <button
                type="button"
                onClick={() =>
                  triggerDownload(code, filename ?? title, langMeta.extension, langMeta.mimeType)
                }
                aria-label={`Download ${sanitizeDownloadFilename(filename ?? title, langMeta.extension)}`}
                className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
              >
                <Icon name="storage" size={12} />
              </button>
            ) : null}

            {allowExpand ? (
              <Dialog>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    aria-label="Expand code viewer"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                  >
                    <Icon name="apps" size={12} />
                  </button>
                </DialogTrigger>
                <DialogContent
                  title={displayTitle}
                  description={`${langMeta.label} · ${totalLines} lines · UTF-8`}
                  className="w-[min(64rem,calc(100vw-2rem))]"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setInternalWrap((w) => !w)}
                        aria-pressed={isWrapped}
                        className="rounded-[var(--radius-xs)] border border-[var(--border)] px-2 py-1 text-xs text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]"
                      >
                        {isWrapped ? 'Disable wrap' : 'Enable wrap'}
                      </button>
                      {allowCopy ? <CopyCodeButton value={code} /> : null}
                    </div>
                    <div className="scrollbar-premium max-h-[65vh] overflow-auto rounded-[var(--radius-md)] border border-[var(--code-border)] bg-[var(--code-background)] py-3">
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
        </div>
      ) : null}

      {/* Viewport */}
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

      {/* Collapsible bar */}
      {collapseAfterLines !== undefined && totalLines > collapseAfterLines ? (
        <div className="flex items-center justify-between border-t border-[var(--code-border)] bg-[var(--code-header)] px-3 py-1.5">
          <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
            {shouldCollapse ? `${hiddenCount} hidden lines` : `Showing all ${totalLines} lines`}
          </span>
          <button
            type="button"
            onClick={() => setExpandedLong((prev) => !prev)}
            className="text-xs font-medium text-[var(--foreground)] underline-offset-4 hover:underline"
          >
            {shouldCollapse ? 'Expand code' : 'Collapse code'}
          </button>
        </div>
      ) : null}

      {/* Footer */}
      {!compact ? (
        <div className="flex h-7 items-center justify-between gap-2 border-t border-[var(--code-border)] bg-[var(--code-footer)] px-3 font-mono text-[0.6875rem] text-[var(--code-line-number)]">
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
