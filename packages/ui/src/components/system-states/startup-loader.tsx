import { SyncLabLogo } from '../../brand/SyncLabLogo.js';
import { SystemStateIllustration } from '../../illustrations/system-states/SystemStateIllustration.js';
import { cn } from '../../utils/cn.js';

export interface StartupLoaderProps {
  /** Real initialization stage label (never fake percentages or delays). */
  readonly stage?: string;
  readonly className?: string;
}

/**
 * Branded full-viewport startup experience for cold initialization.
 * Displays real stage labels with an indeterminate indicator.
 */
export function StartupLoader({
  stage = 'Initializing application…',
  className,
}: StartupLoaderProps) {
  const reload =
    typeof document !== 'undefined' && document.documentElement.hasAttribute('data-reload');
  return (
    <main
      role="status"
      aria-live="polite"
      aria-busy="true"
      className={cn(
        'flex min-h-screen w-full flex-col items-center justify-center bg-[var(--background)] px-6 py-12 text-center text-[var(--foreground)]',
        className,
      )}
    >
      <SystemStateIllustration
        kind={reload ? 'workspace-loading' : 'startup-core'}
        size={reload ? 'sm' : 'lg'}
        className="mb-4"
      />
      <SyncLabLogo size={26} />
      <p className="mt-3 font-mono text-xs text-[var(--foreground-muted)]">
        {reload ? 'Restoring SyncLab…' : stage}
      </p>
      <div className="sys-progress-track mt-5 h-1 w-44" aria-hidden="true">
        <div className="sys-progress-bar" />
      </div>
    </main>
  );
}
