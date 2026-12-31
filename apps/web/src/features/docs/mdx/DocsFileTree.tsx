import { useState, type ReactNode } from 'react';
import { Icon, cn } from '@synclab/ui';

/**
 * Lightweight static project structure tree using Hugeicons and monospace labels.
 */
export function DocsFileTree({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string | undefined;
}) {
  return (
    <div
      role="tree"
      aria-label="Project directory structure"
      className={cn(
        'my-5 overflow-x-auto rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] p-3.5 font-mono text-[0.8125rem] leading-relaxed',
        className,
      )}
    >
      <ul role="group" className="m-0 list-none space-y-0.5 p-0">
        {children}
      </ul>
    </div>
  );
}

export function DocsFolder({
  name,
  defaultOpen = false,
  children,
}: {
  readonly name: string;
  readonly defaultOpen?: boolean | undefined;
  readonly children?: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <li role="treeitem" aria-expanded={open} className="list-none">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full cursor-pointer items-center gap-2 rounded-[var(--radius-compact)] px-2 py-1 text-left text-[var(--foreground)] transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
      >
        <Icon
          name="chevronDown"
          size={13}
          className={cn(
            'text-[var(--foreground-muted)] motion-safe:transition-transform',
            !open && '-rotate-90',
          )}
        />
        <Icon name="folder" size={14} className="text-[var(--foreground-muted)]" />
        <span className="truncate font-medium">{name}</span>
      </button>
      {open && children ? (
        <ul
          role="group"
          className="ml-4 list-none space-y-0.5 border-l border-[var(--border)] pl-2.5"
        >
          {children}
        </ul>
      ) : null}
    </li>
  );
}

export function DocsFile({
  name,
  highlight = false,
}: {
  readonly name: string;
  readonly highlight?: boolean | undefined;
}) {
  return (
    <li
      role="treeitem"
      aria-selected={highlight || undefined}
      className={cn(
        'flex list-none items-center gap-2 rounded-[var(--radius-compact)] px-2 py-1 pl-[1.65rem]',
        highlight
          ? 'bg-[var(--selected-background)]/50 font-medium text-[var(--interactive-foreground)]'
          : 'text-[var(--foreground-secondary)]',
      )}
    >
      <Icon
        name="code"
        size={13}
        className={
          highlight ? 'text-[var(--interactive-foreground)]' : 'text-[var(--foreground-muted)]'
        }
      />
      <span className="truncate">{name}</span>
    </li>
  );
}
