import type { ReactNode } from 'react';
import { Icon } from '../../icons/index.js';
import { Button } from '../primitives/Button.js';
import { SystemState } from './system-state.js';
import type { SystemStateScope } from './types.js';

export interface NotFoundStateProps {
  readonly code?: string;
  readonly title?: string;
  readonly description?: string;
  readonly resourcePath?: string;
  readonly scope?: SystemStateScope;
  readonly onPrimary?: () => void;
  readonly primaryLabel?: string;
  readonly onBack?: () => void;
  readonly onSearch?: () => void;
  readonly footer?: ReactNode;
  readonly className?: string;
}

/**
 * Missing route or resource state featuring the missing-node isometric illustration.
 */
export function NotFoundState({
  code = '404',
  title = 'Lost in the network',
  description = 'This page may have moved or no longer exists.',
  resourcePath,
  scope = 'content',
  onPrimary,
  primaryLabel = 'Back to overview',
  onBack,
  onSearch,
  footer,
  className,
}: NotFoundStateProps) {
  return (
    <SystemState
      illustration="not-found"
      badge={code}
      badgeTone="info"
      title={title}
      description={description}
      scope={scope}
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
      secondaryAction={
        onBack || onSearch ? (
          <>
            {onBack ? (
              <Button variant="outline" size="sm" onClick={onBack}>
                Go back
              </Button>
            ) : null}
            {onSearch ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={onSearch}
                leadingIcon={<Icon name="search" size={14} />}
              >
                Search SyncLab
              </Button>
            ) : null}
          </>
        ) : undefined
      }
      footer={resourcePath ? <span>Requested path: {resourcePath.slice(0, 120)}</span> : footer}
      className={className}
    />
  );
}
