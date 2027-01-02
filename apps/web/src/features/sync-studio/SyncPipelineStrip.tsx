import { Icon, cn, type SyncLabIconName } from '@synclab/ui';

export interface SyncPipelineStage {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly icon: SyncLabIconName;
  readonly tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'info';
  readonly onClick?: () => void;
}

export interface SyncPipelineStripProps {
  readonly title?: string;
  readonly stages: readonly SyncPipelineStage[];
  readonly className?: string;
}

function dotColor(tone: SyncPipelineStage['tone']): string {
  switch (tone) {
    case 'success':
      return 'bg-[var(--success)]';
    case 'warning':
      return 'bg-[var(--warning)]';
    case 'danger':
      return 'bg-[var(--danger)]';
    case 'info':
      return 'bg-[var(--interactive-outline)]';
    default:
      return 'bg-[var(--foreground-subtle)]';
  }
}

/**
 * Compact, honest synchronization pipeline strip driven purely by actual
 * engine / PostgreSQL observations. Never fabricates animated traffic.
 */
export function SyncPipelineStrip({
  title = 'Synchronization pipeline',
  stages,
  className,
}: SyncPipelineStripProps) {
  return (
    <section
      aria-label={title}
      className={cn(
        'min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4',
        className,
      )}
    >
      <h2 className="mb-3 text-sm font-semibold text-[var(--foreground)]">{title}</h2>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {stages.map((stage, idx) => {
          const content = (
            <>
              <div className="flex min-w-0 items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/55 text-[var(--foreground)]">
                    <Icon name={stage.icon} size={15} />
                  </div>
                  <span className="truncate text-xs font-semibold text-[var(--foreground)]">
                    {stage.label}
                  </span>
                </div>
                <span
                  aria-hidden="true"
                  className={cn('size-2 shrink-0 rounded-full', dotColor(stage.tone))}
                />
              </div>
              <p className="mt-2 truncate font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
                {stage.detail}
              </p>
              {idx < stages.length - 1 ? (
                <Icon
                  name="arrowRight"
                  size={12}
                  className="pointer-events-none hidden text-[var(--foreground-subtle)] lg:absolute lg:top-1/2 lg:-right-2 lg:block lg:-translate-y-1/2"
                />
              ) : null}
            </>
          );

          const baseClasses =
            'relative flex min-w-0 flex-col rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--background)]/40 p-3 text-left transition-colors';

          if (stage.onClick) {
            return (
              <button
                key={stage.id}
                type="button"
                onClick={stage.onClick}
                className={cn(
                  baseClasses,
                  'cursor-pointer hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]',
                )}
              >
                {content}
              </button>
            );
          }

          return (
            <div key={stage.id} className={baseClasses}>
              {content}
            </div>
          );
        })}
      </div>
    </section>
  );
}
