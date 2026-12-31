import type { ButtonHTMLAttributes, ReactNode } from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { useTheme } from '../../providers/ThemeProvider.js';
import { Icon, type SyncLabIconName } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../overlays/index.js';
import { Button } from '../primitives/Button.js';

export const Tabs = TabsPrimitive.Root;

export function TabsList({
  'aria-label': label,
  variant = 'segmented',
  children,
  className,
}: {
  readonly 'aria-label'?: string;
  readonly variant?: 'segmented' | 'underline' | 'compact';
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <TabsPrimitive.List
      data-tabs={variant}
      aria-label={label}
      className={cn(
        'group/tabs scrollbar-none inline-flex max-w-full items-center gap-1 overflow-x-auto overscroll-x-contain rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-1',
        variant === 'underline' &&
          'flex w-full gap-1 rounded-none border-0 border-b border-[var(--border)] bg-transparent p-0 sm:gap-2',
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
        'relative inline-flex h-8 max-w-full shrink-0 cursor-pointer truncate items-center justify-center rounded-full px-3 text-[0.8125rem] font-medium whitespace-nowrap text-[var(--foreground-muted)] transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
        'hover:text-[var(--foreground)] data-[state=active]:bg-[var(--surface-elevated)] data-[state=active]:text-[var(--foreground)]',
        'group-data-[tabs=underline]/tabs:h-10 group-data-[tabs=underline]/tabs:rounded-none group-data-[tabs=underline]/tabs:px-2.5 group-data-[tabs=underline]/tabs:focus-visible:rounded-[var(--radius-sm)] group-data-[tabs=underline]/tabs:focus-visible:-outline-offset-2',
        'group-data-[tabs=underline]/tabs:data-[state=active]:bg-transparent group-data-[tabs=underline]/tabs:data-[state=active]:after:absolute group-data-[tabs=underline]/tabs:data-[state=active]:after:inset-x-1 group-data-[tabs=underline]/tabs:data-[state=active]:after:bottom-0 group-data-[tabs=underline]/tabs:data-[state=active]:after:h-[2px] group-data-[tabs=underline]/tabs:data-[state=active]:after:rounded-full group-data-[tabs=underline]/tabs:data-[state=active]:after:bg-[var(--foreground)]',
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
      className={cn('mt-3 min-w-0 rounded-[var(--radius-panel)]', className)}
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
  onNavigate,
  className,
}: {
  readonly items: readonly BreadcrumbItem[];
  readonly onNavigate?: (href: string) => void;
  readonly className?: string;
}) {
  return (
    <nav aria-label="Breadcrumb" className={cn('min-w-0', className)}>
      <ol className="flex min-w-0 items-center gap-1.5 text-[0.8125rem] text-[var(--foreground-muted)]">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li
              key={`${item.label}-${index}`}
              className={cn(
                'min-w-0 items-center gap-1.5',
                isLast ? 'inline-flex' : 'hidden sm:inline-flex',
              )}
            >
              {item.href && !isLast ? (
                <a
                  href={item.href}
                  title={item.label}
                  onClick={(event) => {
                    if (
                      !onNavigate ||
                      !item.href ||
                      event.defaultPrevented ||
                      event.button !== 0 ||
                      event.metaKey ||
                      event.ctrlKey ||
                      event.shiftKey ||
                      event.altKey
                    ) {
                      return;
                    }
                    event.preventDefault();
                    onNavigate(item.href);
                  }}
                  className="truncate hover:text-[var(--foreground)] hover:underline underline-offset-4"
                >
                  {item.label}
                </a>
              ) : (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  title={item.label}
                  className={cn('truncate', isLast && 'font-medium text-[var(--foreground)]')}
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
  readonly icon?: SyncLabIconName;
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
        'inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0.5',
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
            title={option.label}
            tabIndex={selected ? 0 : -1}
            onKeyDown={(event) => {
              const offset =
                event.key === 'ArrowRight' || event.key === 'ArrowDown'
                  ? 1
                  : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
                    ? -1
                    : 0;
              if (!offset && event.key !== 'Home' && event.key !== 'End') return;
              event.preventDefault();
              const i =
                event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? options.length - 1
                    : (options.indexOf(option) + offset + options.length) % options.length;
              const next = options[i];
              if (next) {
                onValueChange(next.value);
                event.currentTarget.parentElement?.querySelectorAll('button')[i]?.focus();
              }
            }}
            aria-checked={selected}
            onClick={() => onValueChange(option.value)}
            className={cn(
              'inline-flex items-center justify-center min-h-8 rounded-full px-3 text-[0.8125rem] font-medium [overflow-wrap:anywhere] transition-colors',
              selected
                ? 'bg-[var(--selected)] text-[var(--foreground)]'
                : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
            )}
          >
            {option.icon ? (
              <>
                <Icon name={option.icon} size={16} />
                <span className="sr-only">{option.label}</span>
              </>
            ) : (
              option.label
            )}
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
        'inline-flex w-full cursor-pointer items-center gap-2 rounded-[var(--radius-navigation)] px-3 py-1.5 text-left text-[0.8125rem] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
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
        'flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] px-2.5 py-2',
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

const THEME_OPTIONS = [
  { value: 'system', label: 'Auto', icon: 'themeAuto' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
] as const;

export function ThemeSwitcher() {
  const { mode, setMode } = useTheme();
  const current = THEME_OPTIONS.find((option) => option.value === mode) ?? THEME_OPTIONS[0];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Color theme: ${current.label}`}
          className="group inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--sidebar)] px-3 text-[0.8125rem] font-medium whitespace-nowrap text-[var(--foreground)] transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <Icon
            name={current.icon}
            size={16}
            className="text-[var(--foreground-muted)] transition-colors duration-[var(--duration-fast)] group-hover:text-[var(--foreground)]"
          />
          <span>{current.label}</span>
          <Icon
            name="chevronDown"
            size={14}
            className="text-[var(--foreground-muted)] motion-safe:transition-transform motion-safe:duration-[var(--duration-fast)] group-data-[state=open]:rotate-180"
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40 min-w-36 rounded-[var(--radius-xxl)] p-2">
        {THEME_OPTIONS.map((option) => {
          const active = option.value === mode;
          return (
            <DropdownMenuItem
              key={option.value}
              onSelect={() => setMode(option.value)}
              className={cn(
                'gap-2.5 rounded-[var(--radius-xl)] px-3 py-2',
                active && 'font-medium text-[var(--foreground)]',
              )}
            >
              <Icon
                name={option.icon}
                size={16}
                className={active ? 'text-[var(--foreground)]' : 'text-[var(--foreground-muted)]'}
              />
              <span className="flex-1">{option.label}</span>
              {active ? <Icon name="check" size={15} className="text-[var(--foreground)]" /> : null}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
