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
import {
  CodeBrandIcon,
  CodeStatusPopover,
  MacWindowDots,
  type CodeStatusInfo,
} from './CodeWindowHeader.js';
import { CopyCodeButton } from './CopyCodeButton.js';
import { useCodeTheme } from './useCodeTheme.js';

export type CodeLineTone = 'focus' | 'added' | 'removed' | 'warning' | 'error';
export type CodeBlockVariant = 'snippet' | 'terminal';

const WRAP_PREF_KEY = 'synclab.code.wrap';
const LINE_NUMS_PREF_KEY = 'synclab.code.lineNumbers';
const PREF_EVENT = 'synclab:code-prefs';

function readBoolPref(key: string): boolean | undefined {
  if (typeof window === 'undefined') return undefined;
  try {
    const val = window.localStorage.getItem(key);
    if (val === 'true') return true;
    if (val === 'false') return false;
  } catch {
    // Ignore storage access errors (private browsing / sandboxed iframes).
  }
  return undefined;
}

function writeBoolPref(key: string, value: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, String(value));
    window.dispatchEvent(new Event(PREF_EVENT));
  } catch {
    // Ignore storage quota or permission errors.
  }
}

export interface CodeBlockProps {
  readonly code: string;
  readonly variant?: CodeBlockVariant;
  readonly language?: string;
  readonly filename?: string;
  readonly title?: string;
  readonly prompt?: string;
  readonly showLineNumbers?: boolean;
  readonly allowLineNumbersToggle?: boolean;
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
  readonly status?: CodeStatusInfo;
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
 * SyncLab's unified macOS-inspired Shiki read-only code block (CODE-001..CODE-020).
 * - Desktop / wide containers: icon-only word wrap, line numbers (snippet only), and copy controls.
 * - Mobile / narrow containers (< 480px): single horizontal three-dot overflow menu.
 * - Word wrap and line number preferences persist locally via localStorage.
 */
export function CodeBlock({
  code,
  variant = 'snippet',
  language,
  filename,
  title,
  prompt = '$',
  showLineNumbers,
  allowLineNumbersToggle = true,
  startingLine = 1,
  highlightLines,
  lineAnnotations,
  highlightWords,
  wrap,
  defaultWrap = false,
  allowWrapToggle = true,
  maxHeight,
  collapseAfterLines,
  allowCopy = true,
  allowDownload = false,
  allowExpand = false,
  sensitive = false,
  compact = false,
  themeOverride,
  footerNote,
  status,
  headerExtra,
  className,
}: CodeBlockProps) {
  const isTerminal = variant === 'terminal';
  const theme = useCodeTheme(themeOverride ?? 'dark');
  const langMeta = useMemo(() => resolveLanguage(language), [language]);

  const [internalWrap, setInternalWrap] = useState<boolean>(
    () => readBoolPref(WRAP_PREF_KEY) ?? defaultWrap,
  );
  const [internalLineNums, setInternalLineNums] = useState<boolean>(() => {
    if (isTerminal) return false;
    if (showLineNumbers !== undefined) return showLineNumbers;
    return readBoolPref(LINE_NUMS_PREF_KEY) ?? true;
  });
  const [expandedLong, setExpandedLong] = useState(false);
  const [expandDialogOpen, setExpandDialogOpen] = useState(false);
  const [tokens, setTokens] = useState<readonly HighlightLine[]>(() => buildPlainTokenLines(code));
  const [fallback, setFallback] = useState(false);
  const { copy } = useCopyToClipboard();

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncPrefs = () => {
      const savedWrap = readBoolPref(WRAP_PREF_KEY);
      if (savedWrap !== undefined) setInternalWrap(savedWrap);
      if (!isTerminal) {
        const savedLines = readBoolPref(LINE_NUMS_PREF_KEY);
        if (savedLines !== undefined) setInternalLineNums(savedLines);
      }
    };
    window.addEventListener(PREF_EVENT, syncPrefs);
    return () => window.removeEventListener(PREF_EVENT, syncPrefs);
  }, [isTerminal]);

  const toggleWrap = () => {
    const next = !(wrap ?? internalWrap);
    setInternalWrap(next);
    writeBoolPref(WRAP_PREF_KEY, next);
  };

  const toggleLineNums = () => {
    if (isTerminal) return;
    const next = !internalLineNums;
    setInternalLineNums(next);
    writeBoolPref(LINE_NUMS_PREF_KEY, next);
  };

  const isWrapped = wrap ?? internalWrap;
  const effectiveLineNums = isTerminal ? false : internalLineNums;
  const displayTitle = isTerminal
    ? (title ?? 'Terminal')
    : (filename ?? title ?? '');
  const dialogTitle = displayTitle || langMeta.label;
  const canDownload = !isTerminal && allowDownload && !sensitive;
  const canToggleLineNums = !isTerminal && allowLineNumbersToggle;

  useEffect(() => {
    let active = true;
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
            {isTerminal && idx === 0 ? (
              <span
                aria-hidden="true"
                className="mr-2 shrink-0 select-none text-[var(--code-line-number)]"
              >
                {prompt}
              </span>
            ) : isTerminal ? (
              <span aria-hidden="true" className="mr-2 inline-block w-[1ch] shrink-0 select-none" />
            ) : null}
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
      data-code-variant={variant}
      data-code-lang={langMeta.id}
      className={cn(
        'synclab-code-container min-w-0 max-w-full overflow-hidden rounded-[var(--radius-code-block)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      {/* macOS-inspired single-row window header */}
      {!compact ? (
        <div className="grid h-10 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3.5">
          <MacWindowDots />

          <div className="flex min-w-0 items-center justify-start gap-1.5">
            {isTerminal ? (
              <Icon
                name="terminal"
                size={13}
                className="shrink-0 text-[var(--foreground-muted)]"
              />
            ) : (
              <CodeBrandIcon name={langMeta.id} fallbackIcon={langMeta.icon} size={13} />
            )}
            {displayTitle ? (
              <span
                title={displayTitle}
                className="truncate font-mono text-xs font-medium text-[var(--foreground)]"
              >
                {displayTitle}
              </span>
            ) : null}
            {headerExtra}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-0.5">
            {status ? <CodeStatusPopover status={status} /> : null}

            {/* Desktop / wide container icon-only toolbar */}
            <div className="synclab-code-desktop-actions">
              {allowWrapToggle ? (
                <button
                  type="button"
                  onClick={toggleWrap}
                  aria-pressed={isWrapped}
                  aria-label={isWrapped ? 'Disable word wrap' : 'Enable word wrap'}
                  title={isWrapped ? 'Disable word wrap' : 'Enable word wrap'}
                  className={cn(
                    'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                    isWrapped
                      ? 'bg-[var(--code-selection)] text-[var(--foreground)]'
                      : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                  )}
                >
                  <Icon name="wrap" size={14} />
                </button>
              ) : null}

              {canToggleLineNums ? (
                <button
                  type="button"
                  onClick={toggleLineNums}
                  aria-pressed={effectiveLineNums}
                  aria-label={effectiveLineNums ? 'Hide line numbers' : 'Show line numbers'}
                  title={effectiveLineNums ? 'Hide line numbers' : 'Show line numbers'}
                  className={cn(
                    'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                    effectiveLineNums
                      ? 'bg-[var(--code-selection)] text-[var(--foreground)]'
                      : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                  )}
                >
                  <Icon name="list" size={14} />
                </button>
              ) : null}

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
                  title="Download"
                  className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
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
                      title="Expand code viewer"
                      className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <Icon name="expand" size={14} />
                    </button>
                  </DialogTrigger>
                  <DialogContent
                    title={
                      <span className="flex w-full min-w-0 items-center gap-2.5">
                        <span className="grid size-7 shrink-0 place-items-center rounded-[var(--radius-compact)] border border-[var(--border)] bg-[var(--sidebar)] text-[var(--foreground-muted)]">
                          <CodeBrandIcon name={langMeta.id} fallbackIcon={langMeta.icon} size={14} />
                        </span>
                        <span className="min-w-0 flex-1 truncate font-mono text-sm font-semibold">
                          {dialogTitle}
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
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={toggleWrap}
                            aria-pressed={isWrapped}
                            aria-label={isWrapped ? 'Disable word wrap' : 'Enable word wrap'}
                            title={isWrapped ? 'Disable word wrap' : 'Enable word wrap'}
                            className={cn(
                              'inline-flex size-7 cursor-pointer items-center justify-center rounded-[var(--radius-button)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                              isWrapped
                                ? 'bg-[var(--code-selection)] text-[var(--foreground)]'
                                : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
                            )}
                          >
                            <Icon name="wrap" size={14} />
                          </button>
                          {allowCopy ? <CopyCodeButton value={code} iconOnly /> : null}
                        </div>
                      </div>
                      <div className="scrollbar-premium max-h-[65dvh] overflow-auto py-3">
                        <pre className="m-0">
                          <code>{renderLines(tokens, { wrapped: isWrapped, lineNums: !isTerminal })}</code>
                        </pre>
                      </div>
                    </div>
                  </DialogContent>
                </Dialog>
              ) : null}

              {allowCopy ? (
                <CopyCodeButton
                  value={code}
                  ariaLabel={isTerminal ? 'Copy command' : 'Copy to clipboard'}
                  iconOnly
                />
              ) : null}
            </div>

            {/* Mobile / narrow container (< 480px) single three-dot overflow menu */}
            <div className="synclab-code-mobile-menu shrink-0">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Code block actions"
                    title="More actions"
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <Icon name="more" size={16} />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-[11rem]">
                  {allowCopy ? (
                    <>
                      <DropdownMenuItem onSelect={() => void copy(code)}>
                        <Icon name="copy" size={14} className="text-[var(--foreground-muted)]" />
                        <span>{isTerminal ? 'Copy command' : 'Copy code'}</span>
                      </DropdownMenuItem>
                      {(allowWrapToggle || canToggleLineNums || canDownload || allowExpand) ? (
                        <DropdownMenuSeparator />
                      ) : null}
                    </>
                  ) : null}
                  {allowWrapToggle ? (
                    <DropdownMenuItem onSelect={toggleWrap}>
                      <Icon name="wrap" size={14} className="text-[var(--foreground-muted)]" />
                      <span className="flex-1">Word wrap</span>
                      {isWrapped ? <Icon name="check" size={14} /> : null}
                    </DropdownMenuItem>
                  ) : null}
                  {canToggleLineNums ? (
                    <DropdownMenuItem onSelect={toggleLineNums}>
                      <Icon name="list" size={14} className="text-[var(--foreground-muted)]" />
                      <span className="flex-1">Line numbers</span>
                      {effectiveLineNums ? <Icon name="check" size={14} /> : null}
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
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>
      ) : null}

      {/* Viewport */}
      <div className={cn('relative', compact && allowCopy && 'flex items-start gap-1')}>
        <div
          style={maxHeight !== undefined ? { maxHeight: `${maxHeight}px` } : undefined}
          className="scrollbar-premium min-w-0 flex-1 overflow-auto py-3"
        >
          <pre className="m-0">
            <code>
              {renderLines(visibleLines, { wrapped: isWrapped, lineNums: effectiveLineNums })}
            </code>
          </pre>
        </div>
        {compact && allowCopy ? (
          <div className="shrink-0 p-2 pl-0">
            <CopyCodeButton
              value={code}
              ariaLabel={isTerminal ? 'Copy command' : 'Copy to clipboard'}
              iconOnly
            />
          </div>
        ) : null}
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

      {/* Optional footer only when explicitly requested or highlighting fell back */}
      {!compact && (footerNote || (fallback && langMeta.shikiLang)) ? (
        <div className="flex h-8 items-center justify-between gap-2 border-t border-[var(--code-border)] bg-[var(--code-footer)] px-3.5 font-mono text-[0.6875rem] text-[var(--code-line-number)]">
          <span>{fallback && langMeta.shikiLang ? `${langMeta.label} · plain fallback` : langMeta.label}</span>
          {footerNote ? <span className="tabular-nums">{footerNote}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
