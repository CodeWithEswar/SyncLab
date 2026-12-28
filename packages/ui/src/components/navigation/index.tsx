import type { ButtonHTMLAttributes, ReactNode } from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Button } from '../primitives/Button.js';

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <TabsPrimitive.List
      className={cn(
        'inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--sidebar)] p-1',
        className,
      )}
    >
      {children}
    </TabsPrimitive.List>
  );
}

export function TabsTrigger({
  value,
  children,
  className,
  disabled,
}: {
  readonly value: string;
  readonly children: ReactNode;
  readonly className?: string;
  readonly disabled?: boolean;
}) {
  return (
    <TabsPrimitive.Trigger
      value={value}
      disabled={disabled ?? false}
      className={cn(
        'inline-flex h-7 shrink-0 items-center justify-center rounded-[var(--radius-xs)] px-3 text-[0.8125rem] font-medium whitespace-nowrap text-[var(--foreground-muted)] transition-colors',
        'hover:text-[var(--foreground)] data-[state=active]:bg-[var(--surface-elevated)] data-[state=active]:text-[var(--foreground)]',
        'disabled:pointer-events-none disabled:opacity-40',
        className,
      )}
    >
      {children}
    </TabsPrimitive.Trigger>
  );
}

export function TabsContent({
  value,
  children,
  className,
}: {
  readonly value: string;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <TabsPrimitive.Content
      value={value}
      className={cn('mt-3 min-w-0 focus-visible:outline-none', className)}
    >
      {children}
    </TabsPrimitive.Content>
  );
}

export interface BreadcrumbItem {
  readonly label: string;
  readonly href?: string;
}

export function Breadcrumb({
  items,
  className,
}: {
  readonly items: readonly BreadcrumbItem[];
  readonly className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={cn('min-w-0', className)}>
      <ol className="flex flex-wrap items-center gap-1.5 text-[0.8125rem] text-[var(--foreground-muted)]">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="inline-flex items-center gap-1.5">
              {item.href && !isLast ? (
                <a
                  href={item.href}
                  className="hover:text-[var(--foreground)] hover:underline underline-offset-4"
                >
                  {item.label}
                </a>
              ) : (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  className={cn(isLast && 'font-medium text-[var(--foreground)]')}
                >
                  {item.label}
                </span>
              )}
              {!isLast ? (
                <span aria-hidden="true" className="text-[var(--foreground-subtle)]">
                  /
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export interface PaginationProps {
  readonly page: number;
  readonly totalPages: number;
  readonly onPageChange: (nextPage: number) => void;
  readonly className?: string;
}

export function Pagination({ page, totalPages, onPageChange, className }: PaginationProps) {
  const safeTotal = Math.max(1, totalPages);
  const safePage = Math.max(1, Math.min(page, safeTotal));

  return (
    <nav
      aria-label="Pagination"
      className={cn('flex flex-wrap items-center justify-between gap-3', className)}
    >
      <p className="font-mono text-xs text-[var(--foreground-muted)] tabular-nums">
        Page {safePage} of {safeTotal}
      </p>
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="compact"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          leadingIcon={<Icon name="arrowLeft" size={14} />}
        >
          Previous
        </Button>
        <Button
          variant="outline"
          size="compact"
          disabled={safePage >= safeTotal}
          onClick={() => onPageChange(safePage + 1)}
          trailingIcon={<Icon name="arrowRight" size={14} />}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}

export interface SegmentedOption<T extends string> {
  readonly value: T;
  readonly label: string;
}

export interface SegmentedControlProps<T extends string> {
  readonly value: T;
  readonly onValueChange: (value: T) => void;
  readonly options: readonly SegmentedOption<T>[];
  readonly 'aria-label': string;
  readonly className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  'aria-label': ariaLabel,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex flex-wrap items-center gap-0.5 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--sidebar)] p-0.5',
        className,
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onValueChange(option.value)}
            className={cn(
              'h-7 rounded-[var(--radius-xs)] px-2.5 text-xs font-medium whitespace-nowrap transition-colors',
              selected
                ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
                : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

export interface NavigationItemProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly active?: boolean;
  readonly icon?: ReactNode;
}

export function NavigationItem({
  active = false,
  icon,
  children,
  className,
  ...props
}: NavigationItemProps) {
  return (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      className={cn(
        'inline-flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-[0.8125rem] font-medium transition-colors',
        active
          ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
          : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
        className,
      )}
      {...props}
    >
      {icon}
      <span className="min-w-0 truncate">{children}</span>
    </button>
  );
}

export function Toolbar({
  children,
  'aria-label': ariaLabel = 'Toolbar',
  className,
}: {
  readonly children: ReactNode;
  readonly 'aria-label'?: string;
  readonly className?: string;
}) {
  return (
    <div
      role="toolbar"
      aria-label={ariaLabel}
      className={cn(
        'flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--sidebar)] px-3 py-2',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ToolbarGroup({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <div className={cn('flex flex-wrap items-center gap-2', className)}>{children}</div>;
}
