import { useMemo } from 'react';
import { stripAnsi } from '../../foundations/syntax/sanitize.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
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

  return (
    <div
      className={cn(
        'min-w-0 overflow-hidden rounded-[var(--radius-lg)] border border-[var(--code-border)] bg-[var(--code-background)]',
        className,
      )}
    >
      <div className="flex h-10 min-w-0 items-center justify-between gap-2 border-b border-[var(--code-border)] bg-[var(--code-header)] px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Icon name="terminal" size={14} className="text-[var(--foreground-muted)]" />
          <span className="truncate font-mono text-xs font-medium text-[var(--foreground)]">
            {title}
          </span>
          {illustrative ? <Badge tone="neutral">Illustrative</Badge> : null}
          {exitCode !== undefined ? (
            <Badge tone={exitCode === 0 ? 'success' : 'danger'}>exit {exitCode}</Badge>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1">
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
          <pre className="mt-2 rounded-[var(--radius-xs)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-2.5 py-2 whitespace-pre text-xs leading-relaxed text-[var(--danger-foreground)]">
            <code>{safeStderr}</code>
          </pre>
        ) : null}
      </div>

      {durationMs !== undefined ? (
        <div className="flex h-7 items-center justify-between border-t border-[var(--code-border)] bg-[var(--code-footer)] px-3 font-mono text-[0.6875rem] text-[var(--code-line-number)]">
          <span>UTF-8</span>
          <span className="tabular-nums">{durationMs.toFixed(1)} ms</span>
        </div>
      ) : null}
    </div>
  );
}
