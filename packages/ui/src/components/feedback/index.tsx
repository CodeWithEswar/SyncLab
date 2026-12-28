import type { ReactNode } from 'react';
import {
  SYNC_STATE_META,
  type SemanticTone,
  type SyncState,
} from '../../foundations/tokens/index.js';
import { Icon, type SyncLabIconName } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Button } from '../primitives/Button.js';
import { Spinner } from '../primitives/Misc.js';

const TONE_CLASSES: Readonly<Record<SemanticTone, string>> = {
  neutral: 'border-[var(--neutral-border)] bg-[var(--neutral-bg)] text-[var(--neutral-foreground)]',
  success: 'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]',
  warning: 'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
  danger: 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]',
  info: 'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]',
  conflict:
    'border-[var(--conflict-border)] bg-[var(--conflict-bg)] text-[var(--conflict-foreground)]',
};

const TONE_DOT: Readonly<Record<SemanticTone, string>> = {
  neutral: 'bg-[var(--neutral)]',
  success: 'bg-[var(--success)]',
  warning: 'bg-[var(--warning)]',
  danger: 'bg-[var(--danger)]',
  info: 'bg-[var(--information)]',
  conflict: 'bg-[var(--conflict)]',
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
        'flex min-w-0 items-start gap-3 rounded-[var(--radius-md)] border p-3.5 text-sm',
        TONE_CLASSES[tone],
        className,
      )}
    >
      <Icon name={TONE_ICON[tone]} size={16} className="mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-[var(--foreground)]">{title}</p>
        {description ? (
          <p className="mt-1 text-xs leading-relaxed text-[var(--foreground-secondary)]">
            {description}
          </p>
        ) : null}
        {action ? <div className="mt-2.5">{action}</div> : null}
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
  const HeadingTag = titleAs;
  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col items-center justify-center rounded-[var(--radius-lg)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-6 py-8 text-center',
        className,
      )}
    >
      <Icon name="error" size={20} className="text-[var(--danger-foreground)]" />
      <HeadingTag className="mt-3 text-sm font-semibold text-[var(--foreground)]">
        {title}
      </HeadingTag>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--foreground-secondary)]">
        {description}
      </p>
      {onRetry ? (
        <div className="mt-4">
          <RetryAction onRetry={onRetry} label={retryLabel} />
        </div>
      ) : null}
    </div>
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
      <Spinner size={16} label={label} />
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
 * Accessible synchronization state indicator pairing dot, icon/spinner, and text
 * so meaning is never conveyed by color alone.
 */
export function StatusIndicator({ state, showLabel = true, className }: StatusIndicatorProps) {
  const meta = SYNC_STATE_META[state];

  return (
    <span
      title={meta.description}
      aria-label={`${meta.label}: ${meta.description}`}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[var(--radius-xs)] border px-2 py-0.5 text-[0.6875rem] font-medium leading-tight whitespace-nowrap',
        TONE_CLASSES[meta.tone],
        className,
      )}
    >
      {meta.animated ? (
        <Icon name="loading" size={11} className="animate-spin" />
      ) : (
        <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', TONE_DOT[meta.tone])} />
      )}
      {showLabel ? <span>{meta.label}</span> : <span className="sr-only">{meta.label}</span>}
    </span>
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
