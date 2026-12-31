import type { ReactNode } from 'react';
import { Icon } from '../../icons/index.js';
import { Button } from '../primitives/Button.js';
import { SystemState } from './system-state.js';
import type { SystemStateScope } from './types.js';

export type RecoveryStateVariant =
  | 'storage-init'
  | 'quota-exceeded'
  | 'worker-terminated'
  | 'integrity-failure'
  | 'recovery-required'
  | 'unsupported-storage'
  | 'session-expired';

export interface RecoveryStateProps {
  readonly variant: RecoveryStateVariant;
  readonly title?: string;
  readonly description?: string;
  readonly onPrimary?: () => void;
  readonly primaryLabel?: string;
  readonly secondaryAction?: ReactNode;
  readonly scope?: SystemStateScope;
  readonly className?: string;
}

const VARIANT_META: Readonly<
  Record<
    RecoveryStateVariant,
    {
      code: string;
      title: string;
      description: string;
      illustration: 'storage-recovery' | 'session-expired';
      primary: string;
    }
  >
> = {
  'storage-init': {
    code: 'STORAGE_INIT',
    title: 'Local storage could not start',
    description:
      'SQLite failed to initialize. Existing local data has not been automatically cleared.',
    illustration: 'storage-recovery',
    primary: 'Retry initialization',
  },
  'quota-exceeded': {
    code: 'STORAGE_QUOTA',
    title: 'Browser storage is full',
    description:
      'Free up disk space or inspect pending operations before writing additional local records.',
    illustration: 'storage-recovery',
    primary: 'Inspect storage',
  },
  'worker-terminated': {
    code: 'WORKER_STOPPED',
    title: 'Storage worker interrupted',
    description:
      'The background database worker stopped unexpectedly. Restart the worker to resume safely.',
    illustration: 'storage-recovery',
    primary: 'Restart worker',
  },
  'integrity-failure': {
    code: 'INTEGRITY_CHECK',
    title: 'Database recovery required',
    description:
      'An integrity check flagged local storage. Open Recovery Studio before modifying pending data.',
    illustration: 'storage-recovery',
    primary: 'Open Recovery Studio',
  },
  'recovery-required': {
    code: 'RECOVERY_REQUIRED',
    title: 'Pending operations need review',
    description:
      'Interrupted operations were preserved locally. Review and resume them through Recovery Studio.',
    illustration: 'storage-recovery',
    primary: 'Open Recovery Studio',
  },
  'unsupported-storage': {
    code: 'STORAGE_UNSUPPORTED',
    title: 'Persistent storage unavailable',
    description:
      'This browser context does not expose required OPFS/SQLite features. Read-only inspection remains available.',
    illustration: 'storage-recovery',
    primary: 'Continue',
  },
  'session-expired': {
    code: 'SESSION_EXPIRED',
    title: 'Session expired',
    description:
      'Sign in again to continue accessing cloud workspaces. Your current destination will be restored.',
    illustration: 'session-expired',
    primary: 'Sign in again',
  },
};

/**
 * Specialized recovery states for local storage failures and expired sessions.
 * Never deletes databases or discards pending operations automatically.
 */
export function RecoveryState({
  variant,
  title,
  description,
  onPrimary,
  primaryLabel,
  secondaryAction,
  scope = 'content',
  className,
}: RecoveryStateProps) {
  const meta = VARIANT_META[variant];
  return (
    <SystemState
      titleAs={scope === 'panel' || scope === 'inline' ? 'h2' : 'h1'}
      illustration={meta.illustration}
      badge={meta.code}
      badgeTone="warning"
      title={title ?? meta.title}
      description={description ?? meta.description}
      scope={scope}
      role="alert"
      primaryAction={
        onPrimary ? (
          <Button
            variant="primary"
            size="sm"
            onClick={onPrimary}
            leadingIcon={
              <Icon name={variant === 'session-expired' ? 'shield' : 'recovery'} size={14} />
            }
          >
            {primaryLabel ?? meta.primary}
          </Button>
        ) : undefined
      }
      secondaryAction={secondaryAction}
      className={className}
    />
  );
}
