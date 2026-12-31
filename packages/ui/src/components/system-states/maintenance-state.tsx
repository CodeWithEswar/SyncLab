import type { ReactNode } from 'react';
import { SystemState } from './system-state.js';
import type { SystemStateScope } from './types.js';

export interface MaintenanceStateProps {
  readonly title?: string;
  readonly description?: string;
  readonly scope?: SystemStateScope;
  readonly action?: ReactNode;
  readonly className?: string;
}

/**
 * Planned service maintenance state activated only from trusted configuration or server responses.
 */
export function MaintenanceState({
  title = 'Scheduled maintenance',
  description = 'SyncLab is undergoing planned maintenance. Local workspace operations remain preserved where supported.',
  scope = 'content',
  action,
  className,
}: MaintenanceStateProps) {
  return (
    <SystemState
      illustration="maintenance"
      badge="MAINTENANCE"
      badgeTone="warning"
      title={title}
      description={description}
      scope={scope}
      role="status"
      primaryAction={action}
      className={className}
    />
  );
}
