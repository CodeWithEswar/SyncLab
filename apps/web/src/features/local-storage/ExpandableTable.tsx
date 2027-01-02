import { useRef, useState, type ReactNode } from 'react';
import {
  Button,
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogRawContent,
  DialogTitle,
  Icon,
  Tooltip,
  cn,
} from '@synclab/ui';

export interface ExpandableTableProps {
  readonly title: string;
  readonly description?: string;
  readonly headerActions?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}

/**
 * Responsive independently scrollable table container with an icon-only
 * expanded dialog view matching SyncLab's `DocsTable` pattern.
 * Full-screen on mobile, centered up to 95vw on desktop, restores trigger focus on close.
 */
export function ExpandableTable({
  title,
  description,
  headerActions,
  children,
  className,
}: ExpandableTableProps) {
  const [expanded, setExpanded] = useState(false);
  const expandBtnRef = useRef<HTMLButtonElement | null>(null);

  return (
    <div className={cn('space-y-2 min-w-0', className)}>
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <h3 className="min-w-0 truncate text-xs font-semibold text-[var(--foreground)]">{title}</h3>
        <div className="flex shrink-0 items-center gap-1">
          {headerActions}
          <Tooltip content="Expand table">
            <Button
              ref={expandBtnRef}
              type="button"
              variant="ghost"
              size="compact"
              aria-label={`Expand ${title}`}
              aria-haspopup="dialog"
              aria-expanded={expanded}
              onClick={() => setExpanded(true)}
              className="size-8 min-h-0 shrink-0 rounded-[var(--radius-navigation)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <Icon name="expand" size={15} />
            </Button>
          </Tooltip>
        </div>
      </div>

      {children}

      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogPortal>
          <DialogOverlay className="ui-drawer-overlay fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)]" />
          <DialogRawContent
            onCloseAutoFocus={(event) => {
              if (expandBtnRef.current) {
                event.preventDefault();
                expandBtnRef.current.focus();
              }
            }}
            className="ui-modal fixed inset-0 z-[var(--z-modal)] flex h-[100dvh] w-screen max-w-none flex-col overflow-hidden border-0 bg-[var(--popover)] shadow-[var(--shadow-popover)] focus:outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:w-[min(72rem,95vw)] sm:max-w-[95vw] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--radius-dialog)] sm:border sm:border-[var(--border)]"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--sidebar)] px-4 py-3">
              <div className="min-w-0">
                <DialogTitle className="truncate text-sm font-semibold text-[var(--foreground)]">
                  {title}
                </DialogTitle>
                <DialogDescription className="truncate text-xs text-[var(--foreground-muted)]">
                  {description ?? 'Scroll horizontally or vertically to inspect all columns.'}
                </DialogDescription>
              </div>
              <Tooltip content="Close expanded view">
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  aria-label="Close expanded table"
                  onClick={() => setExpanded(false)}
                  className="size-9 min-h-0 shrink-0 rounded-[var(--radius-navigation)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:size-8"
                >
                  <Icon name="close" size={16} />
                </Button>
              </Tooltip>
            </div>
            <div className="scrollbar-premium min-h-0 flex-1 overflow-auto p-3 sm:p-4">
              {children}
            </div>
          </DialogRawContent>
        </DialogPortal>
      </Dialog>
    </div>
  );
}
