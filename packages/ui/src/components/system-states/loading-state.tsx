import { SystemStateIllustration } from '../../illustrations/system-states/SystemStateIllustration.js';
import { cn } from '../../utils/cn.js';

export interface SystemLoadingStateProps {
  readonly label?: string;
  readonly detail?: string;
  readonly compact?: boolean;
  readonly className?: string;
}

/**
 * Branded isometric loading state for content initialization and refresh transitions.
 * Uses indeterminate progress without fake percentages.
 */
export function SystemLoadingState({
  label = 'Loading workspace…',
  detail,
  compact = false,
  className,
}: SystemLoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn(
        'flex flex-col items-center justify-center text-center text-[var(--foreground)]',
        compact ? 'px-4 py-8' : 'min-h-[min(52vh,26rem)] px-6 py-12',
        className,
      )}
    >
      <SystemStateIllustration
        kind="workspace-loading"
        size={compact ? 'sm' : 'md'}
        className="mb-3"
      />
      <p className="text-sm font-medium text-[var(--foreground)]">{label}</p>
      {detail ? (
        <p className="mt-1 max-w-xs text-xs text-[var(--foreground-muted)]">{detail}</p>
      ) : null}
      <div className="sys-progress-track mt-4 h-1 w-36" aria-hidden="true">
        <div className="sys-progress-bar" />
      </div>
    </div>
  );
}
