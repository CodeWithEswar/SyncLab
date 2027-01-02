import type { ReactNode } from 'react';
import {
  Alert,
  DialogClose,
  DialogTitle,
  EmptyState,
  Icon,
  Skeleton,
  TabsList,
  Tooltip,
  cn,
  useCopyToClipboard,
  type EmptyStateProps,
  type SemanticTone,
} from '@synclab/ui';

export interface InspectorHeaderProps {
  readonly title: string;
  readonly badge?: ReactNode;
  readonly expanded?: boolean;
  readonly onToggleExpand?: () => void;
  readonly actions?: ReactNode;
  readonly closeLabel?: string;
  readonly className?: string;
}

/**
 * Compact sticky inspector header with title, status badge, optional expand/restore
 * toggle, contextual overflow menu slot, and a single accessible close button.
 */
export function InspectorHeader({
  title,
  badge,
  expanded = false,
  onToggleExpand,
  actions,
  closeLabel = 'Close inspector',
  className,
}: InspectorHeaderProps) {
  return (
    <header
      className={cn(
        'flex shrink-0 items-center justify-between gap-2.5 border-b border-[var(--border)] px-4 py-3 sm:px-5',
        className,
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <DialogTitle className="truncate text-[0.9375rem] font-bold tracking-[-0.015em] text-[var(--foreground)]">
          {title}
        </DialogTitle>
        {badge ? <div className="shrink-0">{badge}</div> : null}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {actions}
        {onToggleExpand ? (
          <Tooltip content={expanded ? 'Restore panel width' : 'Expand panel'}>
            <button
              type="button"
              onClick={onToggleExpand}
              aria-label={expanded ? 'Restore panel width' : 'Expand panel'}
              aria-pressed={expanded}
              className="hidden h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-navigation)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] sm:inline-flex"
            >
              <Icon name={expanded ? 'sidebarClose' : 'expand'} size={15} />
            </button>
          </Tooltip>
        ) : null}
        <Tooltip content={closeLabel}>
          <DialogClose
            aria-label={closeLabel}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-[var(--border)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
          >
            <Icon name="close" size={15} />
          </DialogClose>
        </Tooltip>
      </div>
    </header>
  );
}

export interface InspectorIdRowProps {
  readonly label: string;
  readonly value: string;
  readonly displayValue?: string;
  readonly copyLabel?: string;
  readonly trailing?: ReactNode;
  readonly className?: string;
}

/**
 * Compact monospace identifier row with truncated display, full-value tooltip,
 * and one-click copy without heavy input-like borders.
 */
export function InspectorIdRow({
  label,
  value,
  displayValue,
  copyLabel = `Copy ${label.toLowerCase()}`,
  trailing,
  className,
}: InspectorIdRowProps) {
  const { status, copy } = useCopyToClipboard();

  return (
    <div
      className={cn(
        'flex shrink-0 flex-wrap items-center justify-between gap-2 px-4 pt-2.5 pb-1 sm:px-5',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-2 text-xs">
        <span className="shrink-0 text-[var(--foreground-muted)]">{label}</span>
        <Tooltip content={value}>
          <span className="truncate font-mono text-xs text-[var(--foreground)] tabular-nums">
            {displayValue ?? value}
          </span>
        </Tooltip>
        <button
          type="button"
          onClick={() => void copy(value)}
          aria-label={status === 'copied' ? `${label} copied` : copyLabel}
          title={status === 'copied' ? 'Copied' : copyLabel}
          className="inline-flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
        >
          <Icon
            name={status === 'copied' ? 'check' : status === 'error' ? 'warning' : 'copy'}
            size={13}
            {...(status === 'copied' ? { className: 'text-[var(--success-foreground)]' } : {})}
          />
        </button>
      </div>
      {trailing ? <div className="shrink-0">{trailing}</div> : null}
    </div>
  );
}

export interface InspectorNavigationProps {
  readonly 'aria-label': string;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Compact underline tab navigation bar pinned beneath the inspector identity strip.
 * Scrolls horizontally on narrow mobile screens without wrapping or page overflow.
 */
export function InspectorNavigation({
  'aria-label': ariaLabel,
  children,
  className,
}: InspectorNavigationProps) {
  return (
    <div className={cn('shrink-0 px-4 sm:px-5', className)}>
      <TabsList
        variant="underline"
        aria-label={ariaLabel}
        className="w-full justify-start gap-1 sm:gap-2"
      >
        {children}
      </TabsList>
    </div>
  );
}

export interface InspectorContentProps {
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Single primary vertical scrolling body for the inspector. Avoids nested vertical scrolling.
 */
export function InspectorContent({ children, className }: InspectorContentProps) {
  return (
    <div
      className={cn(
        'scrollbar-premium min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5',
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface InspectorFooterProps {
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Contextual footer bar. Render only when a meaningful contextual action applies.
 */
export function InspectorFooter({ children, className }: InspectorFooterProps) {
  return (
    <footer
      className={cn(
        'flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] bg-[var(--popover)] px-4 py-3 sm:px-5',
        className,
      )}
    >
      {children}
    </footer>
  );
}

export interface InspectorSectionProps {
  readonly title: string;
  readonly description?: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Clean flat section container avoiding nested card chrome inside the inspector.
 */
export function InspectorSection({
  title,
  description,
  action,
  children,
  className,
}: InspectorSectionProps) {
  return (
    <section className={cn('min-w-0 space-y-2.5', className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold tracking-[0.01em] text-[var(--foreground)]">
            {title}
          </h3>
          {description ? (
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--foreground-muted)]">
              {description}
            </p>
          ) : null}
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
      {children}
    </section>
  );
}

export interface InspectorMetadataProps {
  readonly children: ReactNode;
  readonly className?: string;
}

export function InspectorMetadata({ children, className }: InspectorMetadataProps) {
  return (
    <dl className={cn('min-w-0 divide-y divide-[var(--border)] text-xs', className)}>
      {children}
    </dl>
  );
}

export interface InspectorMetadataRowProps {
  readonly label: string;
  readonly value: ReactNode;
  readonly mono?: boolean;
  readonly className?: string;
}

export function InspectorMetadataRow({
  label,
  value,
  mono = false,
  className,
}: InspectorMetadataRowProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 items-baseline justify-between gap-4 py-2',
        className,
      )}
    >
      <dt className="shrink-0 text-[var(--foreground-muted)]">{label}</dt>
      <dd
        className={cn(
          'min-w-0 break-words text-right text-[var(--foreground)]',
          mono && 'font-mono text-[0.75rem] tabular-nums',
        )}
      >
        {value}
      </dd>
    </div>
  );
}

export function InspectorLoading({ rows = 5 }: { readonly rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading details">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center justify-between gap-4 py-1">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3.5 w-36" />
        </div>
      ))}
    </div>
  );
}

export function InspectorEmptyState(props: EmptyStateProps) {
  return (
    <EmptyState
      {...props}
      className={cn('rounded-[var(--radius-panel)] px-4 py-8', props.className)}
    />
  );
}

export function InspectorErrorState({
  title = 'Unable to load details',
  description,
  tone = 'warning',
  action,
}: {
  readonly title?: string;
  readonly description: string;
  readonly tone?: SemanticTone;
  readonly action?: ReactNode;
}) {
  return <Alert tone={tone} title={title} description={description} action={action} />;
}
