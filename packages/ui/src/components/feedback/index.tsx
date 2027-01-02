import { SystemState } from '../system-states/system-state.js';
import type { ReactNode } from 'react';
import {
  SYNC_STATE_META,
  type SemanticTone,
  type SyncState,
} from '../../foundations/tokens/index.js';
import { Icon, type SyncLabIconName } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Badge } from '../primitives/Badge.js';
import { Button } from '../primitives/Button.js';

const TONE_CLASSES: Readonly<Record<SemanticTone, string>> = {
  neutral: 'border-[var(--neutral-border)] bg-[var(--neutral-bg)] text-[var(--neutral-foreground)]',
  success: 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]',
  warning: 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
  danger: 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]',
  info: 'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]',
  conflict:
    'border-[var(--conflict-border)] bg-[var(--conflict-bg)] text-[var(--conflict-foreground)]',
};

const STATE_ICON: Readonly<Record<SyncState, SyncLabIconName>> = {
  connected: 'network',
  disconnected: 'networkOff',
  idle: 'clock',
  synchronizing: 'syncArrows',
  pending: 'clock',
  acknowledged: 'check',
  conflict: 'conflict',
  retrying: 'refresh',
  recovering: 'recovery',
  failed: 'error',
  paused: 'pause',
  converged: 'success',
  diverged: 'conflict',
};

const TONE_ICON: Readonly<Record<SemanticTone, SyncLabIconName>> = {
  neutral: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'error',
  info: 'info',
  conflict: 'conflict',
};

export interface AlertProps {
  readonly tone?: SemanticTone;
  readonly title: string;
  readonly description?: string;
  readonly action?: ReactNode;
  readonly className?: string;
}

export function Alert({ tone = 'neutral', title, description, action, className }: AlertProps) {
  const isUrgent = tone === 'danger' || tone === 'warning';
  return (
    <div
      role={isUrgent ? 'alert' : 'status'}
      className={cn(
        'flex min-w-0 items-start gap-3 rounded-[var(--radius-panel)] border p-3.5 text-sm',
        TONE_CLASSES[tone],
        className,
      )}
    >
      <Icon name={TONE_ICON[tone]} size={16} className="mt-0.5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-[min(100%,10rem)] flex-1">
          <p className="font-medium text-[var(--foreground)]">{title}</p>
          {description ? (
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--foreground-secondary)]">
              {description}
            </p>
          ) : null}
        </div>
        {action ? <div className="w-full min-w-0 max-w-full sm:w-auto">{action}</div> : null}
      </div>
    </div>
  );
}

export interface EmptyStateProps {
  readonly icon?: SyncLabIconName;
  readonly title: string;
  readonly titleAs?: 'h1' | 'h2' | 'h3' | 'h4';
  readonly description: string;
  readonly primaryAction?: ReactNode;
  readonly secondaryAction?: ReactNode;
  readonly className?: string;
}

export function EmptyState({
  icon = 'database',
  title,
  titleAs = 'h3',
  description,
  primaryAction,
  secondaryAction,
  className,
}: EmptyStateProps) {
  const HeadingTag = titleAs;
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-dashed border-[var(--border-strong)] bg-[var(--sidebar)] px-6 py-10 text-center',
        className,
      )}
    >
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)]">
        <Icon name={icon} size={18} />
      </span>
      <HeadingTag className="mt-4 text-sm font-semibold text-[var(--foreground)]">
        {title}
      </HeadingTag>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--foreground-muted)]">
        {description}
      </p>
      {primaryAction || secondaryAction ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {primaryAction}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}

export interface ErrorStateProps {
  readonly title: string;
  readonly titleAs?: 'h1' | 'h2' | 'h3' | 'h4';
  readonly description: string;
  readonly onRetry?: () => void;
  readonly retryLabel?: string;
  readonly className?: string;
}

export function ErrorState({
  title,
  titleAs = 'h3',
  description,
  onRetry,
  retryLabel = 'Try again',
  className,
}: ErrorStateProps) {
  return (
    <SystemState
      role="alert"
      scope="panel"
      illustration="server-unavailable"
      title={title}
      titleAs={titleAs}
      description={description}
      className={className}
      primaryAction={onRetry ? <RetryAction onRetry={onRetry} label={retryLabel} /> : null}
    />
  );
}

export function LoadingState({
  label = 'Loading content…',
  className,
}: {
  readonly label?: string;
  readonly className?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-center justify-center gap-2.5 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--sidebar)] px-6 py-10 text-sm text-[var(--foreground-muted)]',
        className,
      )}
    >
      <span aria-hidden="true" className="sys-skeleton-shimmer h-3 w-10 rounded-full" />
      <span>{label}</span>
    </div>
  );
}

export function InlineError({
  message,
  className,
}: {
  readonly message: string;
  readonly className?: string;
}) {
  return (
    <p
      role="alert"
      className={cn(
        'inline-flex items-center gap-1.5 text-xs text-[var(--danger-foreground)]',
        className,
      )}
    >
      <Icon name="alert" size={13} />
      <span>{message}</span>
    </p>
  );
}

export function RetryAction({
  onRetry,
  label = 'Retry',
  loading = false,
}: {
  readonly onRetry: () => void;
  readonly label?: string;
  readonly loading?: boolean;
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      loading={loading}
      onClick={onRetry}
      leadingIcon={<Icon name="refresh" size={14} />}
    >
      {label}
    </Button>
  );
}

export function ConfirmationFeedback({
  message,
  className,
}: {
  readonly message: string;
  readonly className?: string;
}) {
  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-medium text-[var(--success-foreground)]',
        className,
      )}
    >
      <Icon name="check" size={14} />
      <span>{message}</span>
    </span>
  );
}

export interface StatusIndicatorProps {
  readonly state: SyncState;
  readonly showLabel?: boolean;
  readonly className?: string;
}

/**
 * Accessible synchronization state indicator pairing icon, and text
 * so meaning is never conveyed by color alone.
 */
export function StatusIndicator({ state, showLabel = true, className }: StatusIndicatorProps) {
  const meta = SYNC_STATE_META[state];

  return (
    <Badge
      tone={meta.tone}
      size="compact"
      title={meta.description}
      aria-label={`${meta.label}: ${meta.description}`}
      className={cn(!showLabel && 'size-6 px-0', className)}
      icon={meta.animated && showLabel ? 'loading' : STATE_ICON[state]}
    >
      {showLabel ? <span>{meta.label}</span> : <span className="sr-only">{meta.label}</span>}
    </Badge>
  );
}

export function ConnectionIndicator({
  connected,
  className,
}: {
  readonly connected: boolean;
  readonly className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 text-xs font-medium',
        connected ? 'text-[var(--success-foreground)]' : 'text-[var(--danger-foreground)]',
        className,
      )}
    >
      <Icon name={connected ? 'network' : 'networkOff'} size={14} />
      <span>{connected ? 'Connected' : 'Disconnected'}</span>
    </span>
  );
}
