import type { ReactNode } from 'react';
import { Icon } from '../../icons/index.js';
import { Button } from '../primitives/Button.js';
import { ErrorDetails } from './error-details.js';
import { SystemState } from './system-state.js';
import type { SanitizedErrorDiagnostic, SystemStateScope } from './types.js';

export interface SystemErrorStateProps {
  readonly code?: string;
  readonly title?: string;
  readonly titleAs?: 'h1' | 'h2' | 'h3' | 'h4';
  readonly description?: string;
  readonly scope?: SystemStateScope;
  readonly onRetry?: () => void;
  readonly retryLabel?: string;
  readonly retrying?: boolean;
  readonly secondaryAction?: ReactNode;
  readonly diagnostic?: SanitizedErrorDiagnostic;
  readonly footer?: ReactNode;
  readonly className?: string;
}

/**
 * Neutral Graphite route/panel error state with isometric illustration and expandable diagnostics.
 */
export function SystemErrorState({
  code = 'RENDER_ERROR',
  title = 'Something went wrong',
  titleAs = 'h1',
  description = "We couldn't load this part of your workspace. Try again or return to the overview.",
  scope = 'content',
  onRetry,
  retryLabel = 'Try again',
  retrying = false,
  secondaryAction,
  diagnostic,
  footer,
  className,
}: SystemErrorStateProps) {
  return (
    <SystemState
      illustration="route-error"
      badge={code}
      badgeTone="danger"
      title={title}
      titleAs={titleAs}
      description={description}
      scope={scope}
      role="alert"
      ariaLive="assertive"
      primaryAction={
        onRetry ? (
          <Button
            variant="primary"
            size="sm"
            loading={retrying}
            onClick={onRetry}
            leadingIcon={<Icon name="refresh" size={14} />}
          >
            {retryLabel}
          </Button>
        ) : undefined
      }
      secondaryAction={secondaryAction}
      details={diagnostic ? <ErrorDetails diagnostic={diagnostic} /> : undefined}
      footer={footer}
      className={className}
    />
  );
}
