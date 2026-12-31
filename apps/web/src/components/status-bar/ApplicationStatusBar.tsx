import { Link } from 'react-router';
import { Badge, type SemanticTone } from '@synclab/ui';
import type { ApiHealthState } from '../../hooks/useApiHealth';

export const APP_VERSION = '0.1.0';

const HEALTH_META: Readonly<Record<ApiHealthState, { title: string; tone: SemanticTone }>> = {
  idle: { title: 'View system status (API unknown)', tone: 'neutral' },
  checking: { title: 'View system status (API checking…)', tone: 'info' },
  reachable: { title: 'View system status (API reachable)', tone: 'success' },
  unreachable: { title: 'View system status (API unreachable)', tone: 'warning' },
  unknown: { title: 'View system status (API unknown)', tone: 'neutral' },
};

export interface ApplicationStatusBarProps {
  readonly apiHealth: ApiHealthState;
  readonly resolvedTheme: 'dark' | 'light';
  readonly isDev: boolean;
}

/**
 * Compact 40px developer status bar aligned pixel-for-pixel with SidebarFooter.
 * Clicking the live status badge navigates to the public `/status` portal.
 */
export function ApplicationStatusBar({
  apiHealth,
  resolvedTheme,
  isDev,
}: ApplicationStatusBarProps) {
  const healthMeta = HEALTH_META[apiHealth];

  return (
    <footer
      aria-label="Application status"
      className="flex h-10 shrink-0 items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--sidebar)] px-3 font-mono text-[0.6875rem] text-[var(--foreground-muted)]"
    >
      <div className="flex min-w-0 items-center gap-3 overflow-hidden">
        <Link
          to="/status"
          title={healthMeta.title}
          aria-label={healthMeta.title}
          className="inline-flex min-h-7 shrink-0 items-center rounded-full font-sans hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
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
            Status
          </Badge>
        </Link>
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
