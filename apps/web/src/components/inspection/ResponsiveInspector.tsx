import type { ReactNode } from 'react';
import {
  Dialog,
  DialogOverlay,
  DialogPortal,
  DialogRawContent,
  cn,
} from '@synclab/ui';

export interface ResponsiveInspectorProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly expanded?: boolean;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Reusable adaptive inspection shell for detail views across SyncLab
 * (operations, records, devices, replicas, conflicts, receipts, traces, audits).
 *
 * - Mobile (`<640px`): full-screen edge-to-edge overlay with `100dvh` & safe-area support.
 * - Tablet (`640–1023px`): adaptive right-side Sheet.
 * - Desktop (`1024–1439px`): `~640px` right-side Sheet keeping list context visible.
 * - Wide desktop (`1440px+`): `~736px` right-side Sheet.
 * - Expanded mode: up to `74rem` (full width on smaller viewports).
 *
 * Uses one vertical flex column so headers and tab navigation stay pinned while
 * `InspectorContent` owns the single vertical scrolling region.
 */
export function ResponsiveInspector({
  open,
  onOpenChange,
  expanded = false,
  children,
  className,
}: ResponsiveInspectorProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="ui-drawer-overlay fixed inset-0 z-[var(--z-drawer)] bg-[var(--overlay-scrim)]" />
        <DialogRawContent
          data-edge="right"
          data-inspector="responsive"
          aria-describedby={undefined}
          className={cn(
            'ui-drawer fixed inset-0 z-[var(--z-drawer)] flex h-[100dvh] w-full max-w-full flex-col overflow-hidden border-0 border-[var(--border)] bg-[var(--popover)] shadow-[var(--shadow-popover)] focus:outline-none',
            expanded
              ? 'sm:inset-y-0 sm:left-auto sm:right-0 sm:w-full sm:border-l lg:w-[min(74rem,100vw)]'
              : 'sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[min(36rem,92vw)] sm:border-l lg:w-[min(40rem,100vw)] 2xl:w-[min(46rem,100vw)]',
            className,
          )}
        >
          {children}
        </DialogRawContent>
      </DialogPortal>
    </Dialog>
  );
}
