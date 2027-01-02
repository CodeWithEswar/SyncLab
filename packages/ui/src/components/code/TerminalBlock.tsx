import { useMemo, useState } from 'react';
import { stripAnsi } from '../../foundations/syntax/sanitize.js';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '../overlays/index.js';
import { Badge } from '../primitives/Badge.js';
import {
  CodeStatusPopover,
  MacWindowDots,
  ShellCommandTokens,
  type CodeStatusInfo,
} from './CodeWindowHeader.js';
import { CopyCodeButton } from './CopyCodeButton.js';
import { useCodeTheme } from './useCodeTheme.js';

export interface TerminalBlockProps {
  readonly command: string;
  readonly output?: string;
  readonly stderr?: string;
  readonly title?: string;
  readonly prompt?: string;
  readonly exitCode?: number;
  readonly durationMs?: number;
  readonly illustrative?: boolean;
  readonly status?: CodeStatusInfo;
  readonly maxHeight?: number;
  readonly className?: string;
}

/**
 * Sanitized macOS-style terminal viewer separating commands, stdout, stderr, exit status,
 * desktop icon-only controls, and narrow-container overflow menu (CODE-010, CODE-014).
 */
export function TerminalBlock({
  command,
  output,
  stderr,
  title = 'Terminal',
  prompt = '$',
  exitCode,
  durationMs,
  illustrative = false,
  status,
  maxHeight,
  className,
}: TerminalBlockProps) {
  const theme = useCodeTheme('dark');
  const [wrapped, setWrapped] = useState(false);
  const safeCommand = useMemo(() => stripAnsi(command), [command]);
  const safeOutput = useMemo(
    () => (output !== undefined ? stripAnsi(output) : undefined),
    [output],
  );
  const safeStderr = useMemo(
    () => (stderr !== undefined ? stripAnsi(stderr) : undefined),
    [stderr],
  );
  const combinedOutput = [safeOutput, safeStderr].filter((v): v is string => Boolean(v)).join('\n');
  const { copy } = useCopyToClipboard();

  return (
    <div
      data-ui-code={theme}
      data-code-variant="terminal"
      className={cn(
        'synclab-code-container min-w-0 max-w-full overflow-hidden rounded-[var(--radius-code-block)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      <div className="grid h-10 min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3.5">
        <MacWindowDots />

        <div className="flex min-w-0 items-center justify-start gap-1.5">
          <Icon name="terminal" size={13} className="shrink-0 text-[var(--foreground-muted)]" />
          <span title={title} className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
            {title}
          </span>
          {illustrative ? (
            <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
              Illustrative
            </Badge>
          ) : null}
          {exitCode !== undefined ? (
            <Badge
              tone={exitCode === 0 ? 'success' : 'danger'}
              size="sm"
              className="shrink-0 whitespace-nowrap"
            >
              exit {exitCode}
            </Badge>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-0.5">
          {status ? <CodeStatusPopover status={status} /> : null}

          <div className="synclab-code-desktop-actions">
            <button
              type="button"
              onClick={() => setWrapped((w) => !w)}
              aria-pressed={wrapped}
              aria-label={wrapped ? 'Disable word wrap' : 'Enable word wrap'}
              title={wrapped ? 'Disable word wrap' : 'Enable word wrap'}
              className={cn(
                'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                wrapped
                  ? 'bg-[var(--code-selection)] text-[var(--foreground)]'
                  : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
              )}
            >
              <Icon name="wrap" size={14} />
            </button>

            <CopyCodeButton
              value={safeCommand}
              label="Copy command"
              copiedLabel="Copied"
              ariaLabel="Copy command"
              iconOnly
            />

            {combinedOutput ? (
              <CopyCodeButton
                value={combinedOutput}
                label="Copy output"
                copiedLabel="Copied"
                ariaLabel="Copy output"
                iconOnly
              />
            ) : null}
          </div>

          <div className="synclab-code-mobile-menu shrink-0">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Terminal actions"
                  title="More actions"
                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Icon name="more" size={16} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-[10.5rem]">
                <DropdownMenuItem onSelect={() => void copy(safeCommand)}>
                  <Icon name="copy" size={14} className="text-[var(--foreground-muted)]" />
                  <span>Copy command</span>
                </DropdownMenuItem>
                {combinedOutput ? (
                  <DropdownMenuItem onSelect={() => void copy(combinedOutput)}>
                    <Icon name="copy" size={14} className="text-[var(--foreground-muted)]" />
                    <span>Copy output</span>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setWrapped((w) => !w)}>
                  <Icon name="wrap" size={14} className="text-[var(--foreground-muted)]" />
                  <span className="flex-1">Word wrap</span>
                  {wrapped ? <Icon name="check" size={14} /> : null}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      <div
        style={maxHeight !== undefined ? { maxHeight: `${maxHeight}px` } : undefined}
        className="scrollbar-premium overflow-auto p-3.5 font-mono text-[0.8125rem] leading-[1.65]"
      >
        <div
          className={cn(
            'flex items-start gap-2 text-[var(--code-foreground)]',
            wrapped ? 'whitespace-pre-wrap break-words' : 'whitespace-pre',
          )}
        >
          <span
            className="shrink-0 select-none text-[var(--code-line-number)]"
            aria-hidden="true"
          >
            {prompt}
          </span>
          <code className="min-w-0 flex-1">
            <ShellCommandTokens command={safeCommand} />
          </code>
        </div>

        {safeOutput ? (
          <pre
            className={cn(
              'mt-2.5 border-t border-[var(--code-border)]/70 pt-2.5 text-xs leading-relaxed text-[var(--foreground-muted)]',
              wrapped ? 'whitespace-pre-wrap break-words' : 'whitespace-pre',
            )}
          >
            <code>{safeOutput}</code>
          </pre>
        ) : null}

        {safeStderr ? (
          <pre
            className={cn(
              'mt-2 rounded-[var(--radius-navigation)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs leading-relaxed text-[var(--danger-foreground)]',
              wrapped ? 'whitespace-pre-wrap break-words' : 'whitespace-pre',
            )}
          >
            <code>{safeStderr}</code>
          </pre>
        ) : null}
      </div>

      {durationMs !== undefined ? (
        <div className="flex h-8 items-center justify-between border-t border-[var(--code-border)] bg-[var(--code-footer)] px-3.5 font-mono text-[0.6875rem] text-[var(--code-line-number)]">
          <span>UTF-8</span>
          <span className="tabular-nums">{durationMs.toFixed(1)} ms</span>
        </div>
      ) : null}
    </div>
  );
}
