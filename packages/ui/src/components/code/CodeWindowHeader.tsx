import { Fragment, useEffect, useRef, useState } from 'react';
import type { CanonicalLanguage } from '../../foundations/syntax/language-registry.js';
import { Icon, type SyncLabIconName } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Popover, PopoverContent, PopoverTrigger } from '../overlays/index.js';

export type CodeStatusTone = 'info' | 'warning' | 'danger';

export interface CodeStatusInfo {
  readonly title: string;
  readonly description: string;
  readonly tone?: CodeStatusTone;
  readonly href?: string;
  readonly hrefLabel?: string;
}

export type CodeBrandName = CanonicalLanguage | 'pnpm' | 'npm' | 'yarn' | 'bun';

/**
 * Decorative macOS-style window indicator dots.
 * Strictly non-interactive (`aria-hidden="true"`) so they never masquerade as OS controls.
 */
export function MacWindowDots({ className }: { readonly className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('inline-flex shrink-0 items-center gap-1.5 select-none', className)}
    >
      <span className="size-[9px] rounded-full bg-[#ff5f57]/85" />
      <span className="size-[9px] rounded-full bg-[#febc2e]/85" />
      <span className="size-[9px] rounded-full bg-[#28c840]/85" />
    </span>
  );
}

/**
 * Lightweight, offline-safe official-color SVG brand icons for code languages
 * and package managers. Falls back to Hugeicons for generic languages.
 */
export function CodeBrandIcon({
  name,
  fallbackIcon = 'code',
  size = 14,
  className,
}: {
  readonly name?: CodeBrandName | undefined;
  readonly fallbackIcon?: SyncLabIconName | undefined;
  readonly size?: number;
  readonly className?: string;
}) {
  if (
    !name ||
    name === 'plaintext' ||
    name === 'bash' ||
    name === 'shell' ||
    name === 'powershell' ||
    name === 'diff' ||
    name === 'markdown' ||
    name === 'dockerfile'
  ) {
    return (
      <Icon
        name={fallbackIcon}
        size={size}
        className={cn('shrink-0 text-[var(--foreground-muted)]', className)}
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn('shrink-0', className)}
    >
      {(name === 'typescript' || name === 'tsx') && (
        <>
          <rect width="20" height="20" x="2" y="2" rx="3" fill="#3178C6" />
          <path
            d="M6.4 11.4h5.4M9.1 11.4v6.7M17.6 12.6c-.45-.55-1.1-.85-1.95-.85-1.2 0-2 .65-2 1.6 0 1.05.75 1.4 2.1 1.75 1.35.35 2.15.8 2.15 2 0 1.25-1.05 2.05-2.6 2.05-1.15 0-2.05-.4-2.6-1.1"
            stroke="#fff"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {(name === 'javascript' || name === 'jsx') && (
        <>
          <rect width="20" height="20" x="2" y="2" rx="3" fill="#F7DF1E" />
          <path
            d="M11 11v5.2c0 1.3-.75 1.95-1.85 1.95-.7 0-1.25-.28-1.6-.8M17.5 12.4c-.4-.5-1-.8-1.8-.8-1.05 0-1.75.58-1.75 1.42 0 .95.68 1.28 1.85 1.6 1.2.32 1.95.75 1.95 1.82 0 1.12-.95 1.8-2.3 1.8-1 0-1.78-.34-2.25-.98"
            stroke="#18181b"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {name === 'python' && (
        <>
          <path
            d="M12 3c-3 0-4.2 1.2-4.2 3.2V8.5H12v1H5.8C3.7 9.5 2.5 10.8 2.5 13s1.1 3.5 3 3.5h1.5v-2.1c0-1.9 1.5-3.4 3.4-3.4h4.2c1.4 0 2.4-1 2.4-2.4V6.2C17 4.2 15.1 3 12 3Z"
            fill="#3776AB"
          />
          <path
            d="M12 21c3 0 4.2-1.2 4.2-3.2v-2.3H12v-1h6.2c2.1 0 3.3-1.3 3.3-3.5s-1.1-3.5-3-3.5H17v2.1c0 1.9-1.5 3.4-3.4 3.4H9.4C8 13 7 14 7 15.4v2.4C7 19.8 8.9 21 12 21Z"
            fill="#FFD43B"
          />
          <circle cx="9.6" cy="5.8" r="0.9" fill="#fff" />
          <circle cx="14.4" cy="18.2" r="0.9" fill="#fff" />
        </>
      )}
      {(name === 'sql' || name === 'postgresql') && (
        <>
          <ellipse cx="12" cy="6.2" rx="7.5" ry="2.8" fill="#336791" />
          <path
            d="M4.5 6.2v11.6c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8V6.2"
            stroke="#336791"
            strokeWidth="1.6"
            fill="#336791"
            fillOpacity="0.22"
          />
          <path
            d="M4.5 12c0 1.55 3.36 2.8 7.5 2.8s7.5-1.25 7.5-2.8"
            stroke="#336791"
            strokeWidth="1.5"
          />
        </>
      )}
      {(name === 'json' || name === 'jsonc') && (
        <>
          <rect width="20" height="20" x="2" y="2" rx="3" fill="#F59E0B" fillOpacity="0.18" stroke="#F59E0B" strokeWidth="1.4" />
          <path
            d="M9.2 7.2c-1.2 0-1.6.7-1.6 1.9v1.4c0 .9-.4 1.3-1.2 1.5.8.2 1.2.6 1.2 1.5v1.4c0 1.2.4 1.9 1.6 1.9M14.8 7.2c1.2 0 1.6.7 1.6 1.9v1.4c0 .9.4 1.3 1.2 1.5-.8.2-1.2.6-1.2 1.5v1.4c0 1.2-.4 1.9-1.6 1.9"
            stroke="#F59E0B"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </>
      )}
      {(name === 'yaml' || name === 'toml') && (
        <>
          <rect width="20" height="20" x="2" y="2" rx="3" fill="#CB171E" fillOpacity="0.16" stroke="#CB171E" strokeWidth="1.3" />
          <path
            d="M7 7.5h10M7 12h7M7 16.5h10"
            stroke="#E11D48"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </>
      )}
      {name === 'html' && (
        <>
          <path d="M4 3h16l-1.5 16L12 21l-6.5-2L4 3Z" fill="#E34F26" />
          <path d="M12 5v14l5.1-1.5L18.2 5H12Z" fill="#EF652A" />
          <path
            d="M7.5 8h9l-.3 2.5H10l.2 2h5.8l-.5 4.2-3.5 1-3.5-1-.2-2.2"
            stroke="#fff"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {name === 'css' && (
        <>
          <path d="M4 3h16l-1.5 16L12 21l-6.5-2L4 3Z" fill="#1572B6" />
          <path d="M12 5v14l5.1-1.5L18.2 5H12Z" fill="#33A9DC" />
          <path
            d="M7.5 8h9l-.4 3H9.8l.2 2h5.7l-.4 3.6-3.3.9-3.3-.9-.2-2"
            stroke="#fff"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {name === 'npm' && (
        <>
          <rect width="20" height="20" x="2" y="2" rx="2.5" fill="#CB3837" />
          <path d="M6 6h12v12h-3V9h-3v9H6V6Z" fill="#fff" />
        </>
      )}
      {name === 'pnpm' && (
        <>
          <rect x="2.5" y="2.5" width="5.5" height="5.5" rx="0.8" fill="#F9AD00" />
          <rect x="9.25" y="2.5" width="5.5" height="5.5" rx="0.8" fill="#F9AD00" />
          <rect x="16" y="2.5" width="5.5" height="5.5" rx="0.8" fill="#F9AD00" />
          <rect x="9.25" y="9.25" width="5.5" height="5.5" rx="0.8" fill="#F9AD00" />
          <rect x="16" y="9.25" width="5.5" height="5.5" rx="0.8" fill="#F9AD00" />
          <rect x="2.5" y="16" width="5.5" height="5.5" rx="0.8" fill="#71717a" />
          <rect x="9.25" y="16" width="5.5" height="5.5" rx="0.8" fill="#71717a" />
          <rect x="16" y="16" width="5.5" height="5.5" rx="0.8" fill="#71717a" />
        </>
      )}
      {name === 'yarn' && (
        <>
          <circle cx="12" cy="12" r="9.5" fill="#2C8EBB" />
          <path
            d="M8.5 16.5c2.2-.8 4-2.4 5-4.8.6-1.4.4-3-.4-4-.9-1.1-2.5-1.1-3.3.1-.7 1-.6 2.5.4 3.4M10.5 15.8c1.5.5 3.6.3 5.2-.6M7.6 13.4c.5-.2 1.2-.2 1.8 0"
            stroke="#fff"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {name === 'bun' && (
        <>
          <ellipse cx="12" cy="13.2" rx="9" ry="7.1" fill="#FBF0DF" stroke="#18181b" strokeWidth="1.2" />
          <circle cx="8.8" cy="12.8" r="1.15" fill="#18181b" />
          <circle cx="15.2" cy="12.8" r="1.15" fill="#18181b" />
          <ellipse cx="6.8" cy="14.6" rx="1.25" ry="0.7" fill="#F8A4B8" />
          <ellipse cx="17.2" cy="14.6" rx="1.25" ry="0.7" fill="#F8A4B8" />
          <path d="M10.3 15.3c.7.7 2.7.7 3.4 0" stroke="#18181b" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M9.6 6.7c.8-.9 1.6-1.1 2.4-.3.8-.8 1.6-.6 2.4.3" stroke="#C59B6D" strokeWidth="1.2" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

/**
 * Lightweight, synchronous shell command highlighter using `--code-*` theme tokens.
 * Renders pure React JSX with zero `dangerouslySetInnerHTML` and preserves exact text/whitespace.
 */
const SHELL_OPERATORS = new Set(['&&', '||', '|', ';', '\\', '>', '>>', '2>&1']);
const SHELL_SUBCOMMANDS = new Set([
  'add',
  'install',
  'i',
  'uninstall',
  'remove',
  'exec',
  'run',
  'build',
  'test',
  'dev',
  'typecheck',
  'lint',
  'start',
  'doctor',
  'init',
  'sync',
  'auth',
  'config',
  'status',
  'login',
  'verify',
  'pack',
  'check',
]);

export function ShellCommandTokens({ command }: { readonly command: string }) {
  const lines = command.split('\n');
  return (
    <>
      {lines.map((line, lineIdx) => {
        const trimmedStart = line.trimStart();
        if (trimmedStart.startsWith('#')) {
          return (
            <Fragment key={lineIdx}>
              <span style={{ color: 'var(--code-comment)' }}>{line}</span>
              {lineIdx < lines.length - 1 ? '\n' : null}
            </Fragment>
          );
        }

        const parts = line.split(/(\s+|"[^"]*"|'[^']*'|&&|\|\||[|;>\\]+)/);
        let expectExecutable = lineIdx === 0 || (lines[lineIdx - 1]?.trimEnd().endsWith('\\') === false);
        let wordIndex = 0;

        return (
          <Fragment key={lineIdx}>
            {parts.map((part, pIdx) => {
              if (!part) return null;
              if (/^\s+$/.test(part)) return <Fragment key={pIdx}>{part}</Fragment>;

              if (SHELL_OPERATORS.has(part)) {
                if (part === '&&' || part === '||' || part === '|' || part === ';') {
                  expectExecutable = true;
                  wordIndex = 0;
                }
                return (
                  <span key={pIdx} style={{ color: 'var(--code-operator)' }}>
                    {part}
                  </span>
                );
              }

              let color: string | undefined;
              if (
                (part.startsWith('"') && part.endsWith('"')) ||
                (part.startsWith("'") && part.endsWith("'"))
              ) {
                color = 'var(--code-string)';
              } else if (expectExecutable) {
                color = 'var(--code-function)';
                expectExecutable = false;
                wordIndex = 1;
              } else if (part.startsWith('-')) {
                color = 'var(--code-variable)';
                wordIndex += 1;
              } else if (wordIndex === 1 && SHELL_SUBCOMMANDS.has(part)) {
                color = 'var(--code-keyword)';
                wordIndex += 1;
              } else if (
                part.startsWith('@') ||
                part.includes('/') ||
                part.includes('.') ||
                part.includes(':')
              ) {
                color = 'var(--code-string)';
                wordIndex += 1;
              } else {
                wordIndex += 1;
              }

              return color ? (
                <span key={pIdx} style={{ color }}>
                  {part}
                </span>
              ) : (
                <Fragment key={pIdx}>{part}</Fragment>
              );
            })}
            {lineIdx < lines.length - 1 ? '\n' : null}
          </Fragment>
        );
      })}
    </>
  );
}

/**
 * Compact header info/warning popover for code block availability, prerequisites,
 * or runtime compatibility notes. Works with hover (non-touch), focus-visible, and tap/click.
 */
export function CodeStatusPopover({ status }: { readonly status: CodeStatusInfo }) {
  const [open, setOpen] = useState(false);
  const pinnedRef = useRef(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const cancelClose = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const scheduleClose = () => {
    if (pinnedRef.current) return;
    cancelClose();
    timerRef.current = window.setTimeout(() => {
      if (!pinnedRef.current) setOpen(false);
    }, 140);
  };

  const handleOpenChange = (next: boolean) => {
    cancelClose();
    setOpen(next);
    pinnedRef.current = next;
  };

  const toneClass =
    status.tone === 'danger'
      ? 'text-[var(--danger-foreground)]'
      : status.tone === 'warning'
        ? 'text-[var(--warning-foreground)]'
        : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]';

  return (
    <Popover open={open} onOpenChange={handleOpenChange} modal={false}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${status.title} — details`}
          onPointerEnter={(e) => {
            if (e.pointerType === 'touch') return;
            cancelClose();
            setOpen(true);
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'touch') return;
            scheduleClose();
          }}
          onFocus={(e) => {
            try {
              if (e.currentTarget.matches(':focus-visible')) {
                cancelClose();
                setOpen(true);
              }
            } catch {
              cancelClose();
              setOpen(true);
            }
          }}
          onBlur={scheduleClose}
          onClick={(e) => {
            if (open && !pinnedRef.current) {
              e.preventDefault();
              pinnedRef.current = true;
              setOpen(true);
            }
          }}
          className={cn(
            'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] transition-colors',
            'hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
            toneClass,
          )}
        >
          <Icon name={status.tone === 'danger' ? 'warning' : 'info'} size={15} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={6} className="w-64 p-3">
        <div
          className="space-y-1.5 text-xs leading-relaxed"
          onPointerEnter={(e) => {
            if (e.pointerType === 'touch') return;
            cancelClose();
          }}
          onPointerLeave={(e) => {
            if (e.pointerType === 'touch') return;
            scheduleClose();
          }}
        >
          <p className="font-semibold text-[var(--foreground)]">{status.title}</p>
          <p className="text-[var(--foreground-muted)]">{status.description}</p>
          {status.href && status.hrefLabel ? (
            <a
              href={status.href}
              onClick={() => {
                pinnedRef.current = false;
                setOpen(false);
              }}
              className="inline-flex items-center gap-1 pt-0.5 font-medium text-[var(--foreground)] underline-offset-4 hover:underline"
            >
              {status.hrefLabel}
              <Icon name="arrowRight" size={12} />
            </a>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
