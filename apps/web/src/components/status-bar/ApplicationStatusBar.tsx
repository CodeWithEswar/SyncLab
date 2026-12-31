import { Link } from 'react-router';
import { Badge, type SemanticTone } from '@synclab/ui';
import type { ApiHealthState } from '../../hooks/useApiHealth';

export const APP_VERSION = '0.1.0';

const HEALTH_LABEL: Readonly<Record<ApiHealthState, { text: string; tone: SemanticTone }>> = {
  idle: { text: 'API unknown', tone: 'neutral' },
  checking: { text: 'API checking…', tone: 'info' },
  reachable: { text: 'API reachable', tone: 'success' },
  unreachable: { text: 'API unreachable', tone: 'warning' },
  unknown: { text: 'API unknown', tone: 'neutral' },
};

export interface ApplicationStatusBarProps {
  readonly apiHealth: ApiHealthState;
  readonly resolvedTheme: 'dark' | 'light';
  readonly isDev: boolean;
  readonly onRefreshHealth: () => void;
}

/**
 * Compact 40px developer status bar aligned pixel-for-pixel with SidebarFooter.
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
      className="flex h-10 shrink-0 items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--sidebar)] px-3 font-mono text-[0.6875rem] text-[var(--foreground-muted)]"
    >
      <div className="flex min-w-0 items-center gap-3 overflow-hidden">
        <button
          type="button"
          onClick={onRefreshHealth}
          title="Recheck API /health endpoint"
          className="inline-flex min-h-7 shrink-0 items-center rounded-full font-sans hover:bg-[var(--surface-hover)]"
        >
          <Badge
            size="compact"
            tone={healthMeta.tone}
            icon={
              apiHealth === 'checking'
                ? 'loading'
                : apiHealth === 'reachable'
                  ? 'network'
                  : 'networkOff'
            }
          >
            {healthMeta.text}
          </Badge>
        </button>
        <span className="hidden text-[var(--foreground-subtle)] sm:inline">|</span>
        <span className="hidden truncate sm:inline">{isDev ? 'Development' : 'Production'}</span>
      </div>

      <div className="flex shrink-0 items-center gap-3 tabular-nums">
        <Link
          to="/status"
          className="font-sans text-[0.6875rem] font-medium text-[var(--foreground-muted)] transition-colors hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          Status
        </Link>
        <span className="hidden text-[var(--foreground-subtle)] sm:inline">|</span>
        <span className="hidden capitalize sm:inline">{resolvedTheme}</span>
        <span>v{APP_VERSION}</span>
      </div>
    </footer>
  );
}
