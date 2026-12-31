import type { ReactNode } from 'react';
import { Icon, cn, type SyncLabIconName } from '@synclab/ui';

export type DocsCalloutType = 'note' | 'tip' | 'info' | 'important' | 'warning' | 'danger';

export interface DocsCalloutProps {
  readonly type?: DocsCalloutType | undefined;
  readonly title?: string | undefined;
  readonly children: ReactNode;
  readonly className?: string | undefined;
}

const CALLOUT_META: Readonly<
  Record<
    DocsCalloutType,
    { icon: SyncLabIconName; defaultTitle: string; container: string; iconColor: string }
  >
> = {
  note: {
    icon: 'info',
    defaultTitle: 'Note',
    container: 'border-[var(--border-strong)] bg-[var(--sidebar)]',
    iconColor: 'text-[var(--foreground-muted)]',
  },
  tip: {
    icon: 'sparkles',
    defaultTitle: 'Tip',
    container: 'border-[var(--success-border)] bg-[var(--success-bg)]/60',
    iconColor: 'text-[var(--success-foreground)]',
  },
  info: {
    icon: 'info',
    defaultTitle: 'Info',
    container: 'border-[var(--information-border)] bg-[var(--information-bg)]/55',
    iconColor: 'text-[var(--information-foreground)]',
  },
  important: {
    icon: 'alert',
    defaultTitle: 'Important',
    container: 'border-[var(--interactive-outline)]/60 bg-[var(--selected-background)]/45',
    iconColor: 'text-[var(--interactive-foreground)]',
  },
  warning: {
    icon: 'warning',
    defaultTitle: 'Warning',
    container: 'border-[var(--warning-border)] bg-[var(--warning-bg)]/65',
    iconColor: 'text-[var(--warning-foreground)]',
  },
  danger: {
    icon: 'error',
    defaultTitle: 'Danger',
    container: 'border-[var(--danger-border)] bg-[var(--danger-bg)]/65',
    iconColor: 'text-[var(--danger-foreground)]',
  },
};

/**
 * Restrained static documentation callout (no role="alert" so screen readers
 * are not interrupted unexpectedly during page load).
 */
export function DocsCallout({ type = 'note', title, children, className }: DocsCalloutProps) {
  const meta = CALLOUT_META[type];
  const resolvedTitle = title ?? meta.defaultTitle;

  return (
    <aside
      data-callout={type}
      className={cn(
        'my-5 flex gap-3 rounded-[var(--radius-panel)] border px-4 py-3.5 text-sm leading-relaxed text-[var(--foreground-secondary)]',
        meta.container,
        className,
      )}
    >
      <Icon name={meta.icon} size={17} className={cn('mt-0.5 shrink-0', meta.iconColor)} />
      <div className="min-w-0 flex-1 space-y-1">
        {resolvedTitle ? (
          <p className="text-[0.8125rem] font-semibold text-[var(--foreground)]">{resolvedTitle}</p>
        ) : null}
        <div className="[&>p]:m-0 [&>p+p]:mt-2">{children}</div>
      </div>
    </aside>
  );
}
