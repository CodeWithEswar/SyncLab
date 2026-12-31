import type { ReactNode } from 'react';
import { cn } from '../../utils/cn.js';

export interface SystemStateActionsProps {
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Centered responsive action row for system states (wraps gracefully at 320px).
 */
export function SystemStateActions({ children, className }: SystemStateActionsProps) {
  return (
    <div className={cn('mt-6 flex flex-wrap items-center justify-center gap-2.5', className)}>
      {children}
    </div>
  );
}
