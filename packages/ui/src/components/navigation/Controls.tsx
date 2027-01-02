import { useId, type ReactNode } from 'react';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Button } from '../primitives/Button.js';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../primitives/Collapsible.js';

export function Accordion({
  title,
  children,
  variant = 'settings',
  defaultOpen = false,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly variant?: 'settings' | 'editorial';
  readonly defaultOpen?: boolean;
}) {
  return (
    <Collapsible
      defaultOpen={defaultOpen}
      data-slot="accordion"
      className="min-w-0 border-b border-[var(--border)]"
    >
      <h3 className="m-0">
        <CollapsibleTrigger
          className={cn(
            'group flex w-full items-center justify-between gap-3 rounded-[var(--radius-navigation)] text-left font-medium hover:text-[var(--foreground-secondary)]',
            variant === 'settings' ? 'py-3 text-sm' : 'py-5 text-lg tracking-tight',
          )}
        >
          {title}
          <Icon
            name={variant === 'settings' ? 'chevronDown' : 'add'}
            size={18}
            className={cn(
              'motion-safe:transition-transform',
              variant === 'settings'
                ? 'group-data-[state=open]:rotate-180'
                : 'group-data-[state=open]:rotate-45',
            )}
          />
        </CollapsibleTrigger>
      </h3>
      <CollapsibleContent className="pb-4 text-sm leading-relaxed text-[var(--foreground-muted)]">
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}

export function Toggle({
  pressed,
  onPressedChange,
  children,
  disabled = false,
}: {
  readonly pressed: boolean;
  readonly onPressedChange: (pressed: boolean) => void;
  readonly children: ReactNode;
  readonly disabled?: boolean;
}) {
  return (
    <Button
      variant={pressed ? 'secondary' : 'ghost'}
      size="sm"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={() => onPressedChange(!pressed)}
    >
      {pressed && <Icon name="check" size={14} />}
      {children}
    </Button>
  );
}

export function ToggleGroup({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0.5"
    >
      {children}
    </div>
  );
}

export function NavigationMenu({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  const id = useId();
  return (
    <nav aria-labelledby={id} className="flex min-w-0 flex-wrap items-center gap-1">
      <span className="sr-only" id={id}>
        {label}
      </span>
      {children}
    </nav>
  );
}
