import { useId, useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Popover, PopoverContent, PopoverTrigger } from '../overlays/index.js';
import { Input, type InputProps } from './index.js';

export function Form({ className, ...props }: ComponentProps<'form'>) {
  return <form className={cn('grid min-w-0 gap-5', className)} {...props} />;
}

export function InputGroup({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-wrap items-center gap-2 [&>input]:flex-[1_1_10rem]',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** One real input preserves paste, password-manager autofill and screen-reader editing. */
export function InputOTP({ className, maxLength = 6, ...props }: Omit<InputProps, 'type'>) {
  return (
    <Input
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern={`[0-9]{${maxLength}}`}
      maxLength={maxLength}
      className={cn('font-mono tracking-[.4em] tabular-nums', className)}
      {...props}
    />
  );
}

export interface DatePickerProps {
  readonly id?: string;
  readonly name?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onValueChange?: (isoDate: string) => void;
  readonly placeholder?: string;
  readonly disabled?: boolean;
  readonly invalid?: boolean;
  readonly required?: boolean;
  readonly 'aria-label'?: string;
  readonly 'aria-describedby'?: string;
  readonly className?: string;
}

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

function parseIsoDate(iso: string | undefined): Date | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
    return null;
  }
  return date;
}

function toIsoDate(date: Date): string {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatDisplayDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function buildCalendarCells(
  year: number,
  month: number,
): readonly { date: Date; inMonth: boolean }[] {
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells: { date: Date; inMonth: boolean }[] = [];

  for (let i = firstDay - 1; i >= 0; i--) {
    cells.push({ date: new Date(year, month, -i), inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ date: new Date(year, month, d), inMonth: true });
  }
  let nextDay = 1;
  while (cells.length < 42) {
    cells.push({ date: new Date(year, month + 1, nextDay++), inMonth: false });
  }
  return cells;
}

/**
 * Custom Expo-inspired accessible DatePicker popover built on @synclab/ui Popover.
 * Emits standard YYYY-MM-DD ISO strings, respects light/dark tokens, and avoids native OS calendar chrome.
 */
export function DatePicker({
  id,
  name,
  value,
  defaultValue = '',
  onValueChange,
  placeholder = 'Select a date',
  disabled = false,
  invalid = false,
  required = false,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  className,
}: DatePickerProps) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(defaultValue);
  const currentIso = isControlled ? value : internalValue;
  const selectedDate = useMemo(() => parseIsoDate(currentIso), [currentIso]);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(() => (selectedDate ?? today).getFullYear());
  const [viewMonth, setViewMonth] = useState(() => (selectedDate ?? today).getMonth());

  const commitValue = (nextIso: string) => {
    if (!isControlled) setInternalValue(nextIso);
    onValueChange?.(nextIso);
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      const anchor = selectedDate ?? today;
      setViewYear(anchor.getFullYear());
      setViewMonth(anchor.getMonth());
    }
    setOpen(nextOpen);
  };

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(undefined, {
    month: 'long',
    year: 'numeric',
  });
  const cells = useMemo(() => buildCalendarCells(viewYear, viewMonth), [viewYear, viewMonth]);

  return (
    <>
      {name ? <input type="hidden" name={name} value={currentIso} required={required} /> : null}
      <Popover open={open} onOpenChange={handleOpenChange}>
        <PopoverTrigger asChild>
          <button
            id={triggerId}
            type="button"
            disabled={disabled}
            aria-label={ariaLabel}
            aria-describedby={ariaDescribedBy}
            aria-invalid={invalid || undefined}
            className={cn(
              'flex h-[var(--control-default)] w-full min-w-0 cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--background)] px-4 text-left text-sm transition-colors duration-[var(--duration-fast)]',
              'enabled:hover:border-[var(--text-mute)] focus-visible:border-[var(--interactive-outline)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--focus-ring)]',
              'disabled:cursor-not-allowed disabled:opacity-50',
              invalid &&
                'border-[var(--danger-foreground)] focus-visible:outline-[var(--danger-foreground)]',
              selectedDate ? 'text-[var(--foreground)]' : 'text-[var(--text-subtle)]',
              className,
            )}
          >
            <span className="truncate tabular-nums">
              {selectedDate ? formatDisplayDate(selectedDate) : placeholder}
            </span>
            <Icon name="calendar" size={15} className="shrink-0 text-[var(--foreground-muted)]" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={6}
          className="w-[17.5rem] rounded-[var(--radius-menu)] p-3.5"
        >
          <div className="space-y-3">
            {/* Month header */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[var(--foreground)]">{monthLabel}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => shiftMonth(-1)}
                  className="grid size-7 cursor-pointer place-items-center rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--foreground-muted)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Icon name="arrowLeft" size={13} />
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => shiftMonth(1)}
                  className="grid size-7 cursor-pointer place-items-center rounded-full border border-[var(--border)] bg-[var(--background)] text-[var(--foreground-muted)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
                >
                  <Icon name="arrowRight" size={13} />
                </button>
              </div>
            </div>

            {/* Weekday labels */}
            <div className="grid grid-cols-7 gap-0.5 text-center">
              {WEEKDAYS.map((day) => (
                <span
                  key={day}
                  className="py-1 text-[0.6875rem] font-medium text-[var(--foreground-subtle)]"
                >
                  {day}
                </span>
              ))}
            </div>

            {/* Day cells */}
            <div
              role="grid"
              aria-label={monthLabel}
              className="grid grid-cols-7 gap-0.5 text-center"
            >
              {cells.map((cell) => {
                const iso = toIsoDate(cell.date);
                const isSelected = selectedDate ? isSameDay(cell.date, selectedDate) : false;
                const isToday = isSameDay(cell.date, today);
                return (
                  <button
                    key={iso}
                    type="button"
                    aria-label={cell.date.toDateString()}
                    aria-pressed={isSelected}
                    onClick={() => {
                      commitValue(iso);
                      setOpen(false);
                    }}
                    className={cn(
                      'mx-auto grid size-8 cursor-pointer place-items-center rounded-full text-xs font-medium tabular-nums transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                      isSelected
                        ? 'bg-[var(--primary)] font-semibold text-[var(--primary-foreground)]'
                        : isToday
                          ? 'text-[var(--foreground)] shadow-[inset_0_0_0_1px_var(--interactive-outline)] hover:bg-[var(--surface-hover)]'
                          : cell.inMonth
                            ? 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]'
                            : 'text-[var(--foreground-subtle)]/45 hover:bg-[var(--surface-hover)] hover:text-[var(--foreground-muted)]',
                    )}
                  >
                    {cell.date.getDate()}
                  </button>
                );
              })}
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-2.5">
              <button
                type="button"
                onClick={() => {
                  commitValue('');
                  setOpen(false);
                }}
                className="h-7 cursor-pointer rounded-[var(--radius-button)] px-2.5 text-xs font-medium text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                Clear
              </button>
              <button
                type="button"
                onClick={() => {
                  commitValue(toIsoDate(today));
                  setViewYear(today.getFullYear());
                  setViewMonth(today.getMonth());
                  setOpen(false);
                }}
                className="h-7 cursor-pointer rounded-[var(--radius-button)] border border-[var(--border)] bg-[var(--background)] px-3 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                Today
              </button>
            </div>
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}

/** Free-text combobox with native keyboard suggestions. Use Select for restricted values. */
export function Combobox({
  suggestions,
  ...props
}: Omit<InputProps, 'type' | 'list'> & { readonly suggestions: readonly string[] }) {
  const id = useId();
  return (
    <>
      <Input list={id} {...props} />
      <datalist id={id}>
        {suggestions.map((option) => (
          <option key={option} value={option} />
        ))}
      </datalist>
    </>
  );
}
