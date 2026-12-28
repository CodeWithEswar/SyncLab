import { Icon, cn } from '@synclab/ui';
import type { ApiHealthState } from '../../hooks/useApiHealth';

export const APP_VERSION = '0.1.0';

const HEALTH_LABEL: Readonly<Record<ApiHealthState, { text: string; tone: string }>> = {
  idle: { text: 'API unknown', tone: 'text-[var(--foreground-muted)]' },
  checking: { text: 'API checking…', tone: 'text-[var(--information-foreground)]' },
  reachable: { text: 'API reachable', tone: 'text-[var(--success-foreground)]' },
  unreachable: { text: 'API unreachable', tone: 'text-[var(--warning-foreground)]' },
  unknown: { text: 'API unknown', tone: 'text-[var(--foreground-muted)]' },
};

export interface ApplicationStatusBarProps {
  readonly apiHealth: ApiHealthState;
  readonly resolvedTheme: 'dark' | 'light';
  readonly isDev: boolean;
  readonly onRefreshHealth: () => void;
}

/**
 * Compact 32px developer status bar aligned pixel-for-pixel with SidebarFooter.
 */
export function ApplicationStatusBar({
  apiHealth,
  resolvedTheme,
  isDev,
  onRefreshHealth,
}: ApplicationStatusBarProps) {
  const healthMeta = HEALTH_LABEL[apiHealth];

  return (
    <footer
      aria-label="Application status"
      className="flex h-8 shrink-0 items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--sidebar)] px-3 font-mono text-[0.6875rem] text-[var(--foreground-muted)]"
    >
      <div className="flex min-w-0 items-center gap-3 overflow-hidden">
        <button
          type="button"
          onClick={onRefreshHealth}
          title="Recheck API /health endpoint"
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-xs)] px-1 py-0.5 hover:bg-[var(--surface-hover)]',
            healthMeta.tone,
          )}
        >
          <Icon
            name={
              apiHealth === 'checking'
                ? 'loading'
                : apiHealth === 'reachable'
                  ? 'network'
                  : 'networkOff'
            }
            size={11}
            {...(apiHealth === 'checking' ? { className: 'animate-spin' } : {})}
          />
          <span>{healthMeta.text}</span>
        </button>
        <span className="hidden text-[var(--foreground-subtle)] sm:inline">|</span>
        <span className="hidden truncate sm:inline">{isDev ? 'Development' : 'Production'}</span>
      </div>

      <div className="flex shrink-0 items-center gap-3 tabular-nums">
        <span className="hidden capitalize sm:inline">{resolvedTheme}</span>
        <span>v{APP_VERSION}</span>
      </div>
    </footer>
  );
}
