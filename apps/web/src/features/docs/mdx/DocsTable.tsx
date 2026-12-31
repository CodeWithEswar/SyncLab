import { useRef, useState, type TableHTMLAttributes } from 'react';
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

const DEFAULT_TABLE_LABEL = 'Scrollable documentation table';

/**
 * Independently scrollable responsive documentation table with an icon-only
 * expanded dialog view. Single source of truth for all MDX/docs tables —
 * preserves default table styling, scroll positions, theme tokens, and focus.
 */
export function DocsTable({
  children,
  className,
  id,
  'aria-label': ariaLabel = DEFAULT_TABLE_LABEL,
  ...props
}: TableHTMLAttributes<HTMLTableElement>) {
  const [expanded, setExpanded] = useState(false);
  const expandButtonRef = useRef<HTMLButtonElement | null>(null);

  const hasCustomLabel = ariaLabel !== DEFAULT_TABLE_LABEL;
  const dialogTitle = hasCustomLabel ? ariaLabel : 'Expanded table';

  return (
    <div className="my-5 w-full min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)]">
      <div
        className={cn(
          'flex min-h-11 items-center gap-2 border-b border-[var(--border)] bg-[var(--sidebar)] pr-1 pl-3.5 sm:min-h-10 sm:pr-1.5',
          hasCustomLabel ? 'justify-between' : 'justify-end',
        )}
      >
        {hasCustomLabel ? (
          <span className="min-w-0 truncate text-xs font-medium text-[var(--foreground-muted)]">
            {ariaLabel}
          </span>
        ) : null}
        <Tooltip content="Expand table">
          <Button
            ref={expandButtonRef}
            type="button"
            variant="ghost"
            size="compact"
            aria-label="Expand table"
            aria-haspopup="dialog"
            aria-expanded={expanded}
            onClick={() => setExpanded(true)}
            className="size-11 min-h-0 shrink-0 rounded-[var(--radius-navigation)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:size-8"
          >
            <Icon name="expand" size={16} />
          </Button>
        </Tooltip>
      </div>

      <div
        role="region"
        aria-label={ariaLabel}
        tabIndex={0}
        className="scrollbar-premium w-full overflow-x-auto overscroll-x-contain focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--focus-ring)]"
      >
        <table
          id={id}
          className={cn('w-full border-collapse text-left text-sm leading-relaxed', className)}
          {...props}
        >
          {children}
        </table>
      </div>

      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogPortal>
          <DialogOverlay className="ui-drawer-overlay fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)]" />
          <DialogRawContent
            onCloseAutoFocus={(event) => {
              if (expandButtonRef.current) {
                event.preventDefault();
                expandButtonRef.current.focus();
              }
            }}
            className="ui-modal fixed inset-0 z-[var(--z-modal)] flex h-[100dvh] w-screen max-w-none flex-col overflow-hidden border-0 bg-[var(--popover)] shadow-[var(--shadow-popover)] focus:outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-auto sm:max-h-[90dvh] sm:w-fit sm:min-w-[min(42rem,95vw)] sm:max-w-[95vw] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[var(--radius-dialog)] sm:border sm:border-[var(--border)]"
          >
            <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--sidebar)] pt-[max(0.75rem,env(safe-area-inset-top))] pr-[max(0.75rem,env(safe-area-inset-right))] pb-3 pl-[max(1rem,env(safe-area-inset-left))] sm:px-5 sm:py-3">
              <DialogTitle className="min-w-0 truncate text-sm font-semibold tracking-[-0.01em] text-[var(--foreground)]">
                {dialogTitle}
              </DialogTitle>
              <DialogDescription className="sr-only">
                Expanded documentation table view with horizontal and vertical scrolling. Press
                Escape to close.
              </DialogDescription>
              <Tooltip content="Close expanded table">
                <Button
                  type="button"
                  variant="ghost"
                  size="compact"
                  aria-label="Close expanded table"
                  onClick={() => setExpanded(false)}
                  className="size-11 min-h-0 shrink-0 rounded-[var(--radius-navigation)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:size-8"
                >
                  <Icon name="close" size={16} />
                </Button>
              </Tooltip>
            </div>

            <div className="scrollbar-premium min-h-0 flex-1 overflow-auto overscroll-contain pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)]">
              <table
                className={cn(
                  'w-full border-collapse text-left text-sm leading-relaxed [&_thead]:sticky [&_thead]:top-0 [&_thead]:z-10 [&_thead_th]:shadow-[inset_0_-1px_0_var(--border)]',
                  className,
                )}
                {...props}
              >
                {children}
              </table>
            </div>
          </DialogRawContent>
        </DialogPortal>
      </Dialog>
    </div>
  );
}
