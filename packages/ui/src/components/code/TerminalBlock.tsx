import { useMemo } from 'react';
import { stripAnsi } from '../../foundations/syntax/sanitize.js';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../overlays/index.js';
import { Badge } from '../primitives/Badge.js';
import { CopyCodeButton } from './CopyCodeButton.js';

export interface TerminalBlockProps {
  readonly command: string;
  readonly output?: string;
  readonly stderr?: string;
  readonly title?: string;
  readonly prompt?: string;
  readonly exitCode?: number;
  readonly durationMs?: number;
  readonly illustrative?: boolean;
  readonly maxHeight?: number;
  readonly className?: string;
}

/**
 * Sanitized terminal session viewer separating commands, stdout, stderr, exit status,
 * and Copy Command vs Copy Output actions (CODE-010, CODE-014).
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
  maxHeight,
  className,
}: TerminalBlockProps) {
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
      data-ui-code="dark"
      className={cn(
        'min-w-0 overflow-hidden rounded-[var(--radius-code-block)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      <div className="flex h-11 min-w-0 flex-nowrap items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name="terminal" size={14} className="shrink-0 text-[var(--foreground-muted)]" />
          <span className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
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

        {/* Desktop inline actions */}
        <div className="hidden shrink-0 items-center gap-1.5 lg:flex">
          <CopyCodeButton
            value={safeCommand}
            label="Copy cmd"
            copiedLabel="Copied"
            ariaLabel="Copy command"
            compact
          />
          {combinedOutput ? (
            <CopyCodeButton
              value={combinedOutput}
              label="Copy output"
              copiedLabel="Copied"
              ariaLabel="Copy output"
              compact
            />
          ) : null}
        </div>

        {/* Tablet & mobile overflow menu */}
        <div className="shrink-0 lg:hidden">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label="Terminal actions"
                className="inline-flex size-7 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="more" size={16} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-[10rem]">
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
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div
        style={maxHeight !== undefined ? { maxHeight: `${maxHeight}px` } : undefined}
        className="scrollbar-premium overflow-auto p-3.5 font-mono text-[0.8125rem] leading-[1.65]"
      >
        <div className="flex items-start gap-2 whitespace-pre text-[var(--code-foreground)]">
          <span
            className="shrink-0 select-none text-[var(--success-foreground)]"
            aria-hidden="true"
          >
            {prompt}
          </span>
          <code className="min-w-0 flex-1">{safeCommand}</code>
        </div>

        {safeOutput ? (
          <pre className="mt-2.5 border-t border-[var(--code-border)]/70 pt-2.5 whitespace-pre text-xs leading-relaxed text-[var(--foreground-muted)]">
            <code>{safeOutput}</code>
          </pre>
        ) : null}

        {safeStderr ? (
          <pre className="mt-2 rounded-[var(--radius-navigation)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 whitespace-pre text-xs leading-relaxed text-[var(--danger-foreground)]">
            <code>{safeStderr}</code>
          </pre>
        ) : null}
      </div>

      {durationMs !== undefined ? (
        <div className="flex h-8 items-center justify-between border-t border-[var(--code-border)] bg-[var(--code-footer)] px-4 font-mono text-[0.6875rem] text-[var(--code-line-number)]">
          <span>UTF-8</span>
          <span className="tabular-nums">{durationMs.toFixed(1)} ms</span>
        </div>
      ) : null}
    </div>
  );
}
