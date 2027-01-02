import type { HTMLAttributes, ReactNode } from 'react';
import { Panel, cn } from '@synclab/ui';

export type PageLayoutVariant = 'standard' | 'wide' | 'full' | 'settings' | 'docs';

const VARIANT_MAX_WIDTH: Readonly<Record<PageLayoutVariant, string>> = {
  standard: 'max-w-5xl',
  wide: 'max-w-7xl',
  full: 'max-w-none',
  settings: 'max-w-4xl',
  docs: 'max-w-4xl',
};

export function PageLayout({
  variant = 'standard',
  children,
  className,
}: {
  readonly variant?: PageLayoutVariant;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <div
      className={cn(
        'mx-auto flex w-full min-w-0 flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8 has-[>[data-slot=page-header]]:pt-0',
        VARIANT_MAX_WIDTH[variant],
        className,
      )}
    >
      {children}
    </div>
  );
}

export interface PageHeaderProps {
  readonly leading?: ReactNode;
  readonly title: string;
  readonly description?: string;
  readonly status?: ReactNode;
  readonly metadata?: ReactNode;
  readonly actions?: ReactNode;
  readonly actionsClassName?: string;
  readonly tabs?: ReactNode;
  readonly className?: string;
}

export function PageHeader({
  leading,
  title,
  description,
  status,
  metadata,
  actions,
  actionsClassName,
  tabs,
  className,
}: PageHeaderProps) {
  return (
    <div
      data-slot="page-header"
      className={cn(
        'flex min-h-[4.5rem] min-w-0 flex-col justify-center gap-3 border-b border-[var(--border)] py-2.5',
        className,
      )}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="flex min-w-0 flex-[1_1_11rem] items-start gap-3">
          {leading ? <div className="shrink-0 pt-0.5">{leading}</div> : null}
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <PageTitle>{title}</PageTitle>
              {status}
            </div>
            {description ? <PageDescription>{description}</PageDescription> : null}
          </div>
        </div>
        {actions ? (
          <PageActions className={cn('shrink-0', actionsClassName)}>{actions}</PageActions>
        ) : null}
      </div>
      {metadata ? (
        <div className="flex w-full min-w-0 flex-wrap items-center gap-3 text-xs text-[var(--foreground-subtle)]">
          {metadata}
        </div>
      ) : null}
      {tabs ? <div className="min-w-0">{tabs}</div> : null}
    </div>
  );
}

export function PageTitle({ children, className }: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h1
      className={cn(
        'font-sans text-[clamp(1.375rem,2vw,1.75rem)] leading-tight font-semibold tracking-[-0.025em] text-[var(--foreground)]',
        className,
      )}
    >
      {children}
    </h1>
  );
}

export function PageDescription({ children, className }: HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn('max-w-2xl text-sm leading-relaxed text-[var(--foreground-muted)]', className)}
    >
      {children}
    </p>
  );
}

export function PageActions({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('flex min-w-0 max-w-full flex-wrap items-center gap-2', className)}>
      {children}
    </div>
  );
}

export function PageSection({ children, className }: HTMLAttributes<HTMLElement>) {
  return <section className={cn('min-w-0 space-y-3', className)}>{children}</section>;
}

export function SectionHeader({
  title,
  description,
  actions,
  className,
}: {
  readonly title: string;
  readonly description?: string;
  readonly actions?: ReactNode;
  readonly className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="min-w-0">
        <h2 className="text-sm font-semibold tracking-[-0.01em] text-[var(--foreground)]">
          {title}
        </h2>
        {description ? (
          <p className="mt-0.5 text-xs text-[var(--foreground-muted)]">{description}</p>
        ) : null}
      </div>
      {actions ? <SectionActions>{actions}</SectionActions> : null}
    </div>
  );
}

export function SectionActions({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-wrap items-center gap-2', className)}>{children}</div>;
}

export function PageToolbar({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('flex min-w-0 flex-wrap items-center justify-between gap-2', className)}>
      {children}
    </div>
  );
}

export function ContentContainer({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('min-w-0 flex-1', className)}>{children}</div>;
}

export function ContentGrid({
  children,
  minItemWidth = '16rem',
  className,
}: {
  readonly children: ReactNode;
  readonly minItemWidth?: string;
  readonly className?: string;
}) {
  return (
    <div
      className={cn('grid min-w-0 gap-4', className)}
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(min(${minItemWidth}, 100%), 1fr))` }}
    >
      {children}
    </div>
  );
}

export function ContentPanel({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return <Panel className={className}>{children}</Panel>;
}
