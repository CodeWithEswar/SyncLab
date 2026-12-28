import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels';
import type { ComponentPropsWithoutRef } from 'react';
import { cn } from '../../utils/cn.js';

export type ResizablePanelGroupProps = ComponentPropsWithoutRef<typeof PanelGroup>;

/**
 * Accessible resizable panel group wrapping `react-resizable-panels`.
 */
export function ResizablePanelGroup({ className, ...props }: ResizablePanelGroupProps) {
  return (
    <PanelGroup
      className={cn(
        'flex h-full w-full min-w-0 min-h-0 data-[panel-group-direction=vertical]:flex-col',
        className,
      )}
      {...props}
    />
  );
}

export const ResizablePanel = Panel;

export interface ResizableHandleProps extends ComponentPropsWithoutRef<typeof PanelResizeHandle> {
  readonly withGrip?: boolean;
}

/**
 * Keyboard-accessible resize divider between developer workspace panels.
 */
export function ResizableHandle({ withGrip = false, className, ...props }: ResizableHandleProps) {
  return (
    <PanelResizeHandle
      className={cn(
        'relative flex w-px shrink-0 items-center justify-center bg-[var(--border)] transition-colors',
        'hover:bg-[var(--border-strong)] focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--focus-ring)]',
        'after:absolute after:inset-y-0 after:left-1/2 after:w-2 after:-translate-x-1/2',
        'data-[panel-group-direction=vertical]:h-px data-[panel-group-direction=vertical]:w-full',
        'data-[panel-group-direction=vertical]:after:inset-x-0 data-[panel-group-direction=vertical]:after:inset-y-auto data-[panel-group-direction=vertical]:after:top-1/2 data-[panel-group-direction=vertical]:after:h-2 data-[panel-group-direction=vertical]:after:w-full data-[panel-group-direction=vertical]:after:-translate-x-0 data-[panel-group-direction=vertical]:after:-translate-y-1/2',
        className,
      )}
      {...props}
    >
      {withGrip ? (
        <span aria-hidden="true" className="z-10 h-6 w-1 rounded-full bg-[var(--border-strong)]" />
      ) : null}
    </PanelResizeHandle>
  );
}
