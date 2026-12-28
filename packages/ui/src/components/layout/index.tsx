import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../../utils/cn.js';

export function Container({
  children,
  className,
  size = 'xl',
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly size?: 'md' | 'lg' | 'xl' | 'full';
}) {
  const maxWidth =
    size === 'md'
      ? 'max-w-3xl'
      : size === 'lg'
        ? 'max-w-5xl'
        : size === 'full'
          ? 'max-w-none'
          : 'max-w-7xl';

  return (
    <div className={cn('mx-auto w-full min-w-0 px-4 sm:px-6 lg:px-8', maxWidth, className)}>
      {children}
    </div>
  );
}

export function Stack({
  children,
  gap = 4,
  className,
}: {
  readonly children: ReactNode;
  readonly gap?: 1 | 2 | 3 | 4 | 6 | 8;
  readonly className?: string;
}) {
  const gapMap = {
    1: 'gap-1',
    2: 'gap-2',
    3: 'gap-3',
    4: 'gap-4',
    6: 'gap-6',
    8: 'gap-8',
  } as const;

  return <div className={cn('flex min-w-0 flex-col', gapMap[gap], className)}>{children}</div>;
}

export function Inline({
  children,
  gap = 2,
  className,
}: {
  readonly children: ReactNode;
  readonly gap?: 1 | 2 | 3 | 4 | 6;
  readonly className?: string;
}) {
  const gapMap = {
    1: 'gap-1',
    2: 'gap-2',
    3: 'gap-3',
    4: 'gap-4',
    6: 'gap-6',
  } as const;

  return (
    <div className={cn('flex min-w-0 flex-wrap items-center', gapMap[gap], className)}>
      {children}
    </div>
  );
}

export function Grid({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <div className={cn('grid min-w-0 gap-4', className)}>{children}</div>;
}

export function ResponsiveGrid({
  children,
  minItemWidth = '15rem',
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

export function Section({
  id,
  title,
  description,
  children,
  className,
}: {
  readonly id?: string;
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <section
      id={id}
      className={cn(
        'min-w-0 scroll-mt-20 space-y-4 border-b border-[var(--border)] pb-8 last:border-b-0',
        className,
      )}
    >
      <div className="min-w-0">
        <h2 className="text-lg font-semibold tracking-[-0.02em] text-[var(--foreground)]">
          {title}
        </h2>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm text-[var(--foreground-muted)]">{description}</p>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export function Panel({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)]',
        className,
      )}
      {...props}
    />
  );
}

export function PanelHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--sidebar)] px-4 py-3',
        className,
      )}
      {...props}
    />
  );
}

export function PanelBody({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('min-w-0 p-4', className)} {...props} />;
}

export function PanelFooter({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--sidebar)] px-4 py-2.5',
        className,
      )}
      {...props}
    />
  );
}

export function SplitLayout({
  primary,
  secondary,
  className,
}: {
  readonly primary: ReactNode;
  readonly secondary: ReactNode;
  readonly className?: string;
}) {
  return (
    <div className={cn('grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]', className)}>
      <div className="min-w-0">{primary}</div>
      <div className="min-w-0">{secondary}</div>
    </div>
  );
}

export function ScrollContainer({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return <div className={cn('min-w-0 overflow-x-auto', className)}>{children}</div>;
}

export function StickyToolbar({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <div
      className={cn(
        'sticky top-0 z-[var(--z-sticky)] border-b border-[var(--border)] bg-[var(--background)]/95 backdrop-blur-sm',
        className,
      )}
    >
      {children}
    </div>
  );
}
