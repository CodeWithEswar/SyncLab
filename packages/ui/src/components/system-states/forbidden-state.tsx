import type { ReactNode } from 'react';
import { Icon } from '../../icons/index.js';
import { Button } from '../primitives/Button.js';
import { SystemState } from './system-state.js';
import type { SystemStateScope } from './types.js';

export interface ForbiddenStateProps {
  readonly code?: string;
  readonly title?: string;
  readonly description?: string;
  readonly scope?: SystemStateScope;
  readonly onPrimary?: () => void;
  readonly primaryLabel?: string;
  readonly secondaryAction?: ReactNode;
  readonly className?: string;
}

/**
 * 403 Forbidden state using the isometric protected infrastructure shield illustration.
 */
export function ForbiddenState({
  code = '403',
  title = 'Access restricted',
  description = "You don't have permission to access this resource.",
  scope = 'content',
  onPrimary,
  primaryLabel = 'Back to workspace',
  secondaryAction,
  className,
}: ForbiddenStateProps) {
  return (
    <SystemState
      illustration="access-denied"
      badge={code}
      badgeTone="danger"
      title={title}
      description={description}
      scope={scope}
      role="alert"
      primaryAction={
        onPrimary ? (
          <Button
            variant="primary"
            size="sm"
            onClick={onPrimary}
            leadingIcon={<Icon name="arrowLeft" size={14} />}
          >
            {primaryLabel}
          </Button>
        ) : undefined
      }
      secondaryAction={secondaryAction}
      className={className}
    />
  );
}
