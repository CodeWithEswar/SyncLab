import {
  Accordion,
  CopyCodeButton,
  Icon,
  MacWindowDots,
  ShellCommandTokens,
  Tooltip,
  cn,
  useCodeTheme,
  useCopyToClipboard,
} from '@synclab/ui';

export interface CopyIconButtonProps {
  readonly value: string;
  readonly ariaLabel: string;
  readonly tooltipLabel?: string;
  readonly className?: string;
}

/**
 * Icon-only accessible clipboard trigger aligned with DESIGN.md code blocks.
 * Displays a tooltip on hover/focus and swaps to a subtle checkmark on copy.
 */
export function CopyIconButton({
  value,
  ariaLabel,
  tooltipLabel = 'Copy',
  className,
}: CopyIconButtonProps) {
  const { copy, status } = useCopyToClipboard();
  const label =
    status === 'copied' ? 'Copied' : status === 'error' ? 'Copy failed' : tooltipLabel;

  return (
    <Tooltip content={label}>
      <button
        type="button"
        onClick={() => void copy(value)}
        aria-label={ariaLabel}
        className={cn(
          'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors',
          'hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
          'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
          status === 'copied' && 'text-[var(--success-foreground)]',
          status === 'error' && 'text-[var(--danger-foreground)]',
          className,
        )}
      >
        <Icon
          name={status === 'copied' ? 'check' : status === 'error' ? 'warning' : 'copy'}
          size={14}
        />
      </button>
    </Tooltip>
  );
}

export interface SdkCommandBlockProps {
  readonly title?: string;
  readonly description?: string;
  readonly command: string;
  readonly cwd?: string;
  readonly shell?: string;
  readonly packageManagerNote?: string;
  readonly expectedOutput?: string;
  readonly outputLabel?: 'Expected output' | 'Example output';
  readonly exitCode?: number;
  readonly notes?: string;
  readonly className?: string;
}

/**
 * Compact macOS-style terminal command block sharing @synclab/ui CodeBlock tokens & window dots.
 * - Never includes the `$` prompt in copied text.
 * - Uses shared icon-only CopyCodeButton.
 */
export function SdkCommandBlock({
  title,
  description,
  command,
  cwd,
  packageManagerNote,
  expectedOutput,
  outputLabel = 'Expected output',
  exitCode,
  notes,
  className,
}: SdkCommandBlockProps) {
  const theme = useCodeTheme();
  const headerTitle = title ?? 'Terminal';

  return (
    <div
      data-ui-code={theme}
      data-code-theme={theme}
      data-code-variant="terminal"
      className={cn(
        'min-w-0 max-w-full overflow-hidden rounded-[var(--radius-code-block)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      <div className="grid h-10 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3.5">
        <MacWindowDots />

        <div className="flex min-w-0 items-center justify-start gap-1.5">
          <Icon name="terminal" size={13} className="shrink-0 text-[var(--foreground-muted)]" />
          <span
            title={headerTitle}
            className="truncate font-mono text-xs font-medium text-[var(--foreground)]"
          >
            {headerTitle}
          </span>
          {packageManagerNote ? (
            <span className="hidden shrink-0 font-mono text-[11px] text-[var(--foreground-muted)] sm:inline">
              · {packageManagerNote}
            </span>
          ) : null}
          {cwd ? (
            <span className="hidden shrink-0 font-mono text-[11px] text-[var(--code-line-number)] md:inline">
              · {cwd}
            </span>
          ) : null}
        </div>

        <CopyCodeButton
          value={command}
          ariaLabel={title ? `Copy command: ${title}` : 'Copy command'}
          iconOnly
        />
      </div>

      {description ? (
        <p className="border-b border-[var(--code-border)]/70 bg-[var(--code-header)]/50 px-3.5 py-2 text-xs leading-relaxed text-[var(--foreground-muted)]">
          {description}
        </p>
      ) : null}

      <div className="scrollbar-premium flex min-w-0 items-center overflow-x-auto px-3.5 py-2.5">
        <pre className="m-0 flex min-w-0 flex-1 items-center gap-2 font-mono text-[13px] leading-5 text-[var(--code-foreground)] whitespace-pre">
          <span aria-hidden="true" className="select-none text-[var(--code-line-number)]">
            $
          </span>
          <code>
            <ShellCommandTokens command={command} />
          </code>
        </pre>
      </div>

      {expectedOutput ? (
        <SdkCommandOutput
          label={outputLabel}
          output={expectedOutput}
          {...(exitCode !== undefined ? { exitCode } : {})}
        />
      ) : null}

      {notes ? (
        <div className="border-t border-[var(--code-border)] bg-[var(--code-header)] px-3.5">
          <Accordion title="Command notes">
            <p className="text-xs leading-relaxed text-[var(--foreground-secondary)]">{notes}</p>
          </Accordion>
        </div>
      ) : null}
    </div>
  );
}

export function SdkCommandOutput({
  label = 'Expected output',
  output,
  exitCode,
}: {
  readonly label?: string;
  readonly output: string;
  readonly exitCode?: number;
  readonly tone?: 'neutral' | 'success' | 'warning' | 'danger';
}) {
  return (
    <div className="border-t border-[var(--code-border)]">
      <div className="flex items-center justify-between gap-2 bg-[var(--code-header)] px-3.5 py-1">
        <span className="inline-flex items-center gap-2 font-mono text-[11px] text-[var(--foreground-muted)]">
          <span>{label}</span>
          {exitCode !== undefined && (
            <span className="text-[var(--code-line-number)]">exit {exitCode}</span>
          )}
        </span>
        <CopyCodeButton
          value={output}
          ariaLabel={`Copy ${label.toLowerCase()}`}
          label="Copy output"
          iconOnly
        />
      </div>
      <pre className="scrollbar-premium m-0 max-h-56 overflow-auto border-t border-[var(--code-border)]/60 px-3.5 py-2 font-mono text-xs leading-5 text-[var(--code-foreground)] whitespace-pre-wrap">
        {output}
      </pre>
    </div>
  );
}
