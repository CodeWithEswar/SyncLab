import type { ReactNode } from 'react';
import { Icon } from '../../icons/index.js';
import { Button } from '../primitives/Button.js';
import { SystemState } from './system-state.js';
import type { SystemStateScope } from './types.js';

export interface UnavailableStateProps {
  readonly code?: '500' | '503' | '429' | string;
  readonly title?: string;
  readonly description?: string;
  readonly retryAfterSeconds?: number;
  readonly onRetry?: () => void;
  readonly retrying?: boolean;
  readonly secondaryAction?: ReactNode;
  readonly scope?: SystemStateScope;
  readonly className?: string;
}

/**
 * Infrastructure failure (500), temporary unavailability (503), and rate-limit (429) states.
 * Never fabricates estimated restoration times.
 */
export function UnavailableState({
  code = '503',
  title,
  description,
  retryAfterSeconds,
  onRetry,
  retrying = false,
  secondaryAction,
  scope = 'content',
  className,
}: UnavailableStateProps) {
  const isRateLimited = code === '429';
  const defaultTitle = isRateLimited
    ? 'Too many requests'
    : code === '500'
      ? 'Server error'
      : 'Service temporarily unavailable';
  const defaultDescription = isRateLimited
    ? 'Requests are temporarily throttled. Wait briefly before trying again.'
    : code === '500'
      ? 'The server encountered an unexpected issue while handling your request.'
      : 'This service is temporarily unreachable. Try again shortly.';
  const retryNote =
    retryAfterSeconds !== undefined && retryAfterSeconds > 0
      ? `Retry available in ${Math.ceil(retryAfterSeconds)}s.`
      : null;

  return (
    <SystemState
      illustration="server-unavailable"
      badge={code}
      badgeTone={isRateLimited ? 'warning' : 'danger'}
      title={title ?? defaultTitle}
      description={
        retryNote
          ? `${description ?? defaultDescription} ${retryNote}`
          : (description ?? defaultDescription)
      }
      scope={scope}
      role="alert"
      primaryAction={
        onRetry ? (
          <Button
            variant="primary"
            size="sm"
            loading={retrying}
            disabled={retryAfterSeconds !== undefined && retryAfterSeconds > 0}
            onClick={onRetry}
            leadingIcon={<Icon name="refresh" size={14} />}
          >
            Try again
          </Button>
        ) : undefined
      }
      secondaryAction={secondaryAction}
      className={className}
    />
  );
}
