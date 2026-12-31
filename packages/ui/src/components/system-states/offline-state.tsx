import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Button } from '../primitives/Button.js';
import { SystemState } from './system-state.js';
import type { SystemStateScope } from './types.js';

export interface OfflineStateProps {
  readonly variant?: 'banner' | 'state';
  readonly title?: string;
  readonly description?: string;
  readonly reconnecting?: boolean;
  readonly nextRetrySeconds?: number;
  readonly onReconnect?: () => void;
  readonly scope?: SystemStateScope;
  readonly className?: string;
}

/**
 * Offline & reconnecting state. Prefers a non-blocking banner when local-first features stay usable.
 */
export function OfflineState({
  variant = 'state',
  title = "You're offline",
  description = 'Supported local operations remain available. Reconnect to synchronize pending changes.',
  reconnecting = false,
  nextRetrySeconds,
  onReconnect,
  scope = 'content',
  className,
}: OfflineStateProps) {
  const retryText =
    nextRetrySeconds !== undefined && nextRetrySeconds > 0
      ? `Next retry in ${Math.ceil(nextRetrySeconds)}s`
      : null;

  if (variant === 'banner') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          'flex flex-wrap items-center justify-between gap-3 border-b border-[var(--warning-border)] bg-[var(--warning-bg)] px-4 py-2 text-xs text-[var(--foreground)]',
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Icon
            name={reconnecting ? 'refresh' : 'networkOff'}
            size={14}
            className={cn('text-[var(--warning-foreground)]', reconnecting && 'animate-spin')}
          />
          <span className="font-medium">{reconnecting ? 'Reconnecting…' : title}</span>
          <span className="hidden text-[var(--foreground-muted)] sm:inline">{description}</span>
          {retryText ? (
            <span className="font-mono text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
              · {retryText}
            </span>
          ) : null}
        </div>
        {onReconnect ? (
          <Button variant="outline" size="compact" loading={reconnecting} onClick={onReconnect}>
            Reconnect
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <SystemState
      illustration="network-reconnecting"
      badge={reconnecting ? 'RECONNECTING' : 'OFFLINE'}
      badgeTone="warning"
      title={reconnecting ? 'Reconnecting to SyncLab' : title}
      description={retryText ? `${description} ${retryText}.` : description}
      scope={scope}
      role="status"
      ariaLive="polite"
      primaryAction={
        onReconnect ? (
          <Button
            variant="primary"
            size="sm"
            loading={reconnecting}
            onClick={onReconnect}
            leadingIcon={<Icon name="refresh" size={14} />}
          >
            Reconnect now
          </Button>
        ) : undefined
      }
      className={className}
    />
  );
}
