import type {
  HTMLAttributes,
  ReactNode,
  TableHTMLAttributes,
  TdHTMLAttributes,
  ThHTMLAttributes,
} from 'react';
import * as ScrollAreaPrimitive from '@radix-ui/react-scroll-area';
import type { SyncState } from '../../foundations/tokens/index.js';
import { useCopyToClipboard } from '../../hooks/useCopyToClipboard.js';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { formatTimestamp, type TimestampMode } from '../../utils/format.js';
import { StatusIndicator } from '../feedback/index.js';

export function ScrollArea({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <ScrollAreaPrimitive.Root
      className={cn('relative min-w-0 max-w-full overflow-hidden', className)}
    >
      <ScrollAreaPrimitive.Viewport
        tabIndex={0}
        className="h-full w-full rounded-[inherit] focus-visible:outline-offset-[-2px]"
      >
        {children}
      </ScrollAreaPrimitive.Viewport>
      <ScrollAreaPrimitive.Scrollbar
        orientation="vertical"
        className="flex w-2 touch-none p-0.5 select-none"
      >
        <ScrollAreaPrimitive.Thumb className="relative flex-1 rounded-full bg-[var(--scrollbar-thumb)]" />
      </ScrollAreaPrimitive.Scrollbar>
      <ScrollAreaPrimitive.Scrollbar
        orientation="horizontal"
        className="flex h-2 touch-none flex-col p-0.5 select-none"
      >
        <ScrollAreaPrimitive.Thumb className="relative flex-1 rounded-full bg-[var(--scrollbar-thumb)]" />
      </ScrollAreaPrimitive.Scrollbar>
      <ScrollAreaPrimitive.Corner />
    </ScrollAreaPrimitive.Root>
  );
}

export function Table({
  className,
  stickyHeader = false,
  ...props
}: TableHTMLAttributes<HTMLTableElement> & { readonly stickyHeader?: boolean }) {
  return (
    <div
      tabIndex={0}
      data-sticky={stickyHeader}
      className="scrollbar-premium data-[sticky=true]:max-h-80 data-[sticky=true]:[&_thead]:sticky data-[sticky=true]:[&_thead]:top-0 min-w-0 max-w-full w-full overflow-x-auto overscroll-x-contain focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)] rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)]"
    >
      <table
        className={cn('w-full border-collapse tabular-nums text-left text-[0.8125rem]', className)}
        {...props}
      />
    </div>
  );
}

export function TableCaption({ className, ...props }: HTMLAttributes<HTMLTableCaptionElement>) {
  return (
    <caption
      className={cn('px-3 py-2 text-left text-xs text-[var(--foreground-muted)]', className)}
      {...props}
    />
  );
}

export function TableHeader({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <thead
      className={cn('border-b border-[var(--border)] bg-[var(--sidebar)]', className)}
      {...props}
    />
  );
}

export function TableBody({ className, ...props }: HTMLAttributes<HTMLTableSectionElement>) {
  return (
    <tbody
      className={cn('divide-y divide-[var(--border)] bg-[var(--card)]', className)}
      {...props}
    />
  );
}

export function TableRow({ className, ...props }: HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn('transition-colors hover:bg-[var(--surface-hover)]/55', className)}
      {...props}
    />
  );
}

export function TableHead({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        'h-10 px-3.5 py-2.5 text-xs font-semibold tracking-[0.02em] whitespace-nowrap text-[var(--foreground)]',
        className,
      )}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td
      className={cn('px-3.5 py-2.5 align-top text-[var(--foreground-secondary)]', className)}
      {...props}
    />
  );
}

export interface KeyValueItem {
  readonly label: string;
  readonly value: ReactNode;
  readonly mono?: boolean;
}

export function KeyValueList({
  items,
  className,
}: {
  readonly items: readonly KeyValueItem[];
  readonly className?: string;
}) {
  return (
    <dl className={cn('divide-y divide-[var(--border)]', className)}>
      {items.map((item) => (
        <div
          key={item.label}
          className="flex flex-wrap items-baseline justify-between gap-2 py-2.5 text-[0.8125rem]"
        >
          <dt className="text-[var(--foreground-muted)]">{item.label}</dt>
          <dd
            className={cn(
              'min-w-0 overflow-wrap-anywhere text-[var(--foreground)]',
              item.mono && 'font-mono text-xs tabular-nums',
            )}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function DescriptionList({
  items,
  className,
}: {
  readonly items: readonly KeyValueItem[];
  readonly className?: string;
}) {
  return (
    <dl className={cn('grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] gap-4', className)}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="text-xs text-[var(--foreground-muted)]">{item.label}</dt>
          <dd
            className={cn(
              'mt-1 text-sm text-[var(--foreground)] break-words',
              item.mono && 'font-mono text-xs tabular-nums',
            )}
          >
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function MetricDisplay({
  label,
  value,
  hint,
  className,
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: string;
  readonly className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="text-xs text-[var(--foreground-muted)]">{label}</p>
      <p className="mt-1 font-mono text-lg font-medium tracking-[-0.02em] text-[var(--foreground)] tabular-nums">
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-xs text-[var(--foreground-subtle)]">{hint}</p> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  className,
}: {
  readonly label: string;
  readonly value: ReactNode;
  readonly hint?: string;
  readonly className?: string;
}) {
  return (
    <div
      className={cn(
        'min-w-0 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-4',
        className,
      )}
    >
      <MetricDisplay label={label} value={value} {...(hint !== undefined ? { hint } : {})} />
    </div>
  );
}

export function TimelineItem({
  timestamp,
  title,
  detail,
  className,
}: {
  readonly timestamp: string | number | Date;
  readonly title: string;
  readonly detail?: string;
  readonly className?: string;
}) {
  return (
    <div className={cn('relative flex gap-3 pb-4 pl-5 last:pb-0', className)}>
      <span
        aria-hidden="true"
        className="absolute top-1.5 left-0 h-2 w-2 rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)]"
      />
      <span
        aria-hidden="true"
        className="absolute top-4 bottom-0 left-[3.5px] w-px bg-[var(--border)]"
      />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-[0.8125rem] font-medium text-[var(--foreground)]">{title}</p>
          <Timestamp value={timestamp} mode="time" />
        </div>
        {detail ? <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">{detail}</p> : null}
      </div>
    </div>
  );
}

export function CopyableValue({
  value,
  displayValue,
  label = 'Copy value',
  className,
}: {
  readonly value: string;
  readonly displayValue?: string;
  readonly label?: string;
  readonly className?: string;
}) {
  const { status, copy } = useCopyToClipboard();

  return (
    <span
      className={cn(
        'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--background)] px-2.5 py-1 font-mono text-xs text-[var(--foreground)]',
        className,
      )}
    >
      <span className="min-w-0 truncate" title={value}>
        {displayValue ?? value}
      </span>
      <button
        type="button"
        onClick={() => void copy(value)}
        aria-label={
          status === 'copied' ? 'Copied to clipboard' : status === 'error' ? 'Copy failed' : label
        }
        title={
          status === 'copied' ? 'Copied' : status === 'error' ? 'Clipboard unavailable' : label
        }
        className="shrink-0 rounded-full p-0.5 text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
      >
        <Icon
          name={status === 'copied' ? 'check' : status === 'error' ? 'warning' : 'copy'}
          size={13}
        />
      </button>
    </span>
  );
}

export function Timestamp({
  value,
  mode = 'datetime',
  className,
}: {
  readonly value: string | number | Date;
  readonly mode?: TimestampMode;
  readonly className?: string;
}) {
  const iso = formatTimestamp(value, 'iso');
  const display = formatTimestamp(value, mode);
  const isHuman = mode === 'date' || mode === 'local' || mode === 'relative';
  const showLocalTooltip = isHuman || mode === 'time';
  const title =
    iso === 'Invalid time'
      ? undefined
      : showLocalTooltip
        ? `${formatTimestamp(value, 'local')} (${iso})`
        : iso;
  return (
    <time
      dateTime={iso === 'Invalid time' ? undefined : iso}
      title={title}
      className={cn(
        'text-xs text-[var(--foreground-muted)] tabular-nums whitespace-nowrap',
        isHuman ? 'font-sans' : 'font-mono',
        className,
      )}
    >
      {display}
    </time>
  );
}

export function StatusCell({ state }: { readonly state: SyncState }) {
  return <StatusIndicator state={state} />;
}
