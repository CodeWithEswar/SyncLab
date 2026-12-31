import type { HTMLAttributes } from 'react';
import { cn } from '../../utils/cn.js';

export type KbdProps = HTMLAttributes<HTMLElement>;

/**
 * Accessible keyboard keycap indicator styled with Graphite monochrome tokens.
 */
export function Kbd({ className, ...props }: KbdProps) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--background)] px-1.5 font-mono text-[0.6875rem] leading-none font-medium text-[var(--foreground-muted)] select-none',
        className,
      )}
      {...props}
    />
  );
}
