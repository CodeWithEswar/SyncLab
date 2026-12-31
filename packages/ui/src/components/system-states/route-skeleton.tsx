import { cn } from '../../utils/cn.js';

export type RouteSkeletonVariant =
  | 'overview'
  | 'devices'
  | 'datasets'
  | 'playground'
  | 'operations'
  | 'conflicts'
  | 'benchmarks'
  | 'settings'
  | 'docs'
  | 'detail';

export interface RouteSkeletonProps {
  readonly variant?: RouteSkeletonVariant;
  readonly className?: string;
}

function ShimmerBar({ className }: { readonly className: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('sys-skeleton-shimmer max-w-full rounded-[var(--radius-sm)]', className)}
    />
  );
}

/**
 * Route-aware skeleton layouts rendered inside ApplicationShell so sidebar, header,
 * breadcrumbs, and status bar remain stationary during page navigation.
 */
export function RouteSkeleton({ variant = 'overview', className }: RouteSkeletonProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={`Loading ${variant} view`}
      className={cn('mx-auto w-full max-w-[1440px] space-y-6 p-4 sm:p-6', className)}
    >
      <span className="sr-only">Loading content…</span>

      {/* Common page header placeholder */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div className="min-w-0 max-w-full space-y-2.5">
          <ShimmerBar className="h-4 w-28" />
          <ShimmerBar className="h-7 w-56 sm:w-72" />
          <ShimmerBar className="h-4 w-72 max-w-full sm:w-96" />
        </div>
        <div className="flex gap-2">
          <ShimmerBar className="h-9 w-24 rounded-[var(--radius-md)]" />
          <ShimmerBar className="h-9 w-28 rounded-[var(--radius-md)]" />
        </div>
      </div>

      {variant === 'datasets' || variant === 'devices' || variant === 'operations' ? (
        <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--sidebar)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <ShimmerBar className="h-9 w-60 rounded-[var(--radius-md)]" />
            <ShimmerBar className="h-9 w-32 rounded-[var(--radius-md)]" />
          </div>
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="grid grid-cols-[1.5fr_1fr_0.8fr_0.6fr] gap-3 py-2">
              <ShimmerBar className="h-4 w-4/5" />
              <ShimmerBar className="h-4 w-3/4" />
              <ShimmerBar className="h-4 w-2/3" />
              <ShimmerBar className="h-4 w-full" />
            </div>
          ))}
        </div>
      ) : variant === 'playground' || variant === 'conflicts' ? (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <ShimmerBar className="min-h-[24rem] w-full rounded-[var(--radius-lg)] border border-[var(--border)]" />
          <div className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--sidebar)] p-4">
            <ShimmerBar className="h-5 w-32" />
            <ShimmerBar className="h-20 w-full rounded-[var(--radius-md)]" />
            <ShimmerBar className="h-20 w-full rounded-[var(--radius-md)]" />
            <ShimmerBar className="h-20 w-full rounded-[var(--radius-md)]" />
          </div>
        </div>
      ) : variant === 'settings' ? (
        <div className="max-w-3xl space-y-4">
          {Array.from({ length: 3 }, (_, index) => (
            <div
              key={index}
              className="space-y-3 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--sidebar)] p-5"
            >
              <ShimmerBar className="h-5 w-40" />
              <ShimmerBar className="h-4 w-72 max-w-full" />
              <ShimmerBar className="h-9 w-64 max-w-full rounded-[var(--radius-md)]" />
            </div>
          ))}
        </div>
      ) : variant === 'docs' ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_14rem]">
          <div className="space-y-4">
            <ShimmerBar className="h-6 w-2/3" />
            <ShimmerBar className="h-4 w-full" />
            <ShimmerBar className="h-4 w-11/12" />
            <ShimmerBar className="h-36 w-full rounded-[var(--radius-lg)]" />
            <ShimmerBar className="h-4 w-10/12" />
            <ShimmerBar className="h-4 w-9/12" />
          </div>
          <div className="hidden space-y-2.5 lg:block">
            <ShimmerBar className="h-4 w-24" />
            <ShimmerBar className="h-3.5 w-36" />
            <ShimmerBar className="h-3.5 w-32" />
            <ShimmerBar className="h-3.5 w-40" />
          </div>
        </div>
      ) : variant === 'detail' ? (
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <ShimmerBar className="h-72 w-full" />
          <div className="space-y-4">
            {Array.from({ length: 5 }, (_, index) => (
              <ShimmerBar key={index} className="h-10 w-full" />
            ))}
          </div>
        </div>
      ) : variant === 'benchmarks' ? (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <ShimmerBar key={i} className="h-24 w-full rounded-[var(--radius-lg)]" />
            ))}
          </div>
          <ShimmerBar className="h-72 w-full rounded-[var(--radius-lg)]" />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <ShimmerBar key={i} className="h-28 w-full rounded-[var(--radius-lg)]" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ShimmerBar className="h-56 w-full rounded-[var(--radius-lg)]" />
            <ShimmerBar className="h-56 w-full rounded-[var(--radius-lg)]" />
          </div>
        </div>
      )}
    </div>
  );
}
