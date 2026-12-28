import { useState, type ReactNode } from 'react';
import * as AlertDialogPrimitive from '@radix-ui/react-alert-dialog';
import * as ContextMenuPrimitive from '@radix-ui/react-context-menu';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as DropdownMenuPrimitive from '@radix-ui/react-dropdown-menu';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Button } from '../primitives/Button.js';

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogPortal = DialogPrimitive.Portal;
export const DialogOverlay = DialogPrimitive.Overlay;
export const DialogRawContent = DialogPrimitive.Content;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;

export interface DialogContentProps {
  readonly title: string;
  readonly description?: string;
  readonly children: ReactNode;
  readonly className?: string;
  readonly hideCloseButton?: boolean;
}

export function DialogContent({
  title,
  description,
  children,
  className,
  hideCloseButton = false,
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)] backdrop-blur-[1px]" />
      <DialogPrimitive.Content
        className={cn(
          'fixed top-1/2 left-1/2 z-[var(--z-modal)] w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2',
          'scrollbar-premium max-h-[calc(100vh-2rem)] overflow-y-auto rounded-[var(--radius-xl)] border border-[var(--border-strong)] bg-[var(--surface)] p-6 shadow-[var(--shadow-popover)] focus:outline-none',
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <DialogPrimitive.Title className="text-base font-semibold tracking-[-0.015em] text-[var(--foreground)]">
              {title}
            </DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="mt-1.5 text-sm leading-relaxed text-[var(--foreground-muted)]">
                {description}
              </DialogPrimitive.Description>
            ) : null}
          </div>
          {!hideCloseButton ? (
            <DialogPrimitive.Close
              aria-label="Close dialog"
              className="rounded-[var(--radius-xs)] p-1.5 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
            >
              <Icon name="close" size={16} />
            </DialogPrimitive.Close>
          ) : null}
        </div>
        <div className="mt-5">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export const AlertDialog = AlertDialogPrimitive.Root;
export const AlertDialogTrigger = AlertDialogPrimitive.Trigger;

export interface AlertDialogContentProps {
  readonly title: string;
  readonly description: string;
  readonly confirmLabel?: string;
  readonly cancelLabel?: string;
  readonly destructive?: boolean;
  readonly onConfirm?: () => void;
}

export function AlertDialogContent({
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive = false,
  onConfirm,
}: AlertDialogContentProps) {
  return (
    <AlertDialogPrimitive.Portal>
      <AlertDialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)] backdrop-blur-[1px]" />
      <AlertDialogPrimitive.Content className="fixed top-1/2 left-1/2 z-[var(--z-modal)] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-[var(--radius-xl)] border border-[var(--border-strong)] bg-[var(--surface)] p-6 shadow-[var(--shadow-popover)] focus:outline-none">
        <AlertDialogPrimitive.Title className="text-base font-semibold text-[var(--foreground)]">
          {title}
        </AlertDialogPrimitive.Title>
        <AlertDialogPrimitive.Description className="mt-2 text-sm leading-relaxed text-[var(--foreground-muted)]">
          {description}
        </AlertDialogPrimitive.Description>
        <div className="mt-6 flex flex-wrap justify-end gap-2">
          <AlertDialogPrimitive.Cancel asChild>
            <Button variant="outline" size="sm">
              {cancelLabel}
            </Button>
          </AlertDialogPrimitive.Cancel>
          <AlertDialogPrimitive.Action asChild>
            <Button variant={destructive ? 'destructive' : 'primary'} size="sm" onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </AlertDialogPrimitive.Action>
        </div>
      </AlertDialogPrimitive.Content>
    </AlertDialogPrimitive.Portal>
  );
}

export const Drawer = DialogPrimitive.Root;
export const DrawerTrigger = DialogPrimitive.Trigger;
export const DrawerClose = DialogPrimitive.Close;

export interface DrawerContentProps {
  readonly title: string;
  readonly description?: string;
  readonly side?: 'right' | 'left' | 'bottom';
  readonly children: ReactNode;
  readonly className?: string;
}

export function DrawerContent({
  title,
  description,
  side = 'right',
  children,
  className,
}: DrawerContentProps) {
  const positionClass =
    side === 'left'
      ? 'inset-y-0 left-0 h-full w-[min(26rem,100vw)] border-r'
      : side === 'bottom'
        ? 'inset-x-0 bottom-0 max-h-[85vh] w-full border-t rounded-t-[var(--radius-xl)]'
        : 'inset-y-0 right-0 h-full w-[min(26rem,100vw)] border-l';

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-drawer)] bg-[var(--overlay-scrim)]" />
      <DialogPrimitive.Content
        className={cn(
          'fixed z-[var(--z-drawer)] flex flex-col border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow-popover)] focus:outline-none',
          positionClass,
          className,
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] px-5 py-4">
          <div className="min-w-0">
            <DialogPrimitive.Title className="text-sm font-semibold text-[var(--foreground)]">
              {title}
            </DialogPrimitive.Title>
            {description ? (
              <DialogPrimitive.Description className="mt-1 text-xs text-[var(--foreground-muted)]">
                {description}
              </DialogPrimitive.Description>
            ) : null}
          </div>
          <DialogPrimitive.Close
            aria-label="Close panel"
            className="rounded-[var(--radius-xs)] p-1.5 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
          >
            <Icon name="close" size={16} />
          </DialogPrimitive.Close>
        </div>
        <div className="scrollbar-premium min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

/**
 * Sheet alias backed by the accessible Drawer surface.
 */
export const Sheet = Drawer;
export const SheetTrigger = DrawerTrigger;
export const SheetClose = DrawerClose;
export const SheetContent = DrawerContent;

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

export function PopoverContent({
  children,
  className,
  align = 'center',
  sideOffset = 6,
}: {
  readonly children: ReactNode;
  readonly className?: string;
  readonly align?: 'start' | 'center' | 'end';
  readonly sideOffset?: number;
}) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        className={cn(
          'z-[var(--z-popover)] w-72 rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] p-4 text-sm text-[var(--foreground-secondary)] shadow-[var(--shadow-popover)] focus:outline-none',
          className,
        )}
      >
        {children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  );
}

export const TooltipProvider = TooltipPrimitive.Provider;

export interface TooltipProps {
  readonly content: ReactNode;
  readonly children: ReactNode;
  readonly side?: 'top' | 'right' | 'bottom' | 'left';
}

export function Tooltip({ content, children, side = 'top' }: TooltipProps) {
  return (
    <TooltipPrimitive.Root>
      <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
      <TooltipPrimitive.Portal>
        <TooltipPrimitive.Content
          side={side}
          sideOffset={6}
          className="z-[var(--z-tooltip)] max-w-xs rounded-[var(--radius-xs)] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs text-[var(--foreground)] shadow-[var(--shadow-subtle)]"
        >
          {content}
        </TooltipPrimitive.Content>
      </TooltipPrimitive.Portal>
    </TooltipPrimitive.Root>
  );
}

/**
 * Action menu defaulting to `modal={false}` to prevent Radix/react-remove-scroll
 * from locking `document.body` and shifting the application shell width (SCROLL-003).
 * Pass `modal={true}` explicitly when strict modal blocking is required.
 */
export function DropdownMenu({ modal = false, ...props }: DropdownMenuPrimitive.DropdownMenuProps) {
  return <DropdownMenuPrimitive.Root modal={modal} {...props} />;
}
export const DropdownMenuTrigger = DropdownMenuPrimitive.Trigger;

export function DropdownMenuContent({
  children,
  align = 'end',
  className,
}: {
  readonly children: ReactNode;
  readonly align?: 'start' | 'center' | 'end';
  readonly className?: string;
}) {
  return (
    <DropdownMenuPrimitive.Portal>
      <DropdownMenuPrimitive.Content
        align={align}
        sideOffset={6}
        className={cn(
          'scrollbar-premium z-[var(--z-popover)] max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height,24rem))] min-w-[12rem] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] p-1 shadow-[var(--shadow-popover)]',
          className,
        )}
      >
        {children}
      </DropdownMenuPrimitive.Content>
    </DropdownMenuPrimitive.Portal>
  );
}

export function DropdownMenuItem({
  children,
  destructive = false,
  onSelect,
  disabled = false,
  className,
}: {
  readonly children: ReactNode;
  readonly destructive?: boolean;
  readonly onSelect?: () => void;
  readonly disabled?: boolean;
  readonly className?: string;
}) {
  return (
    <DropdownMenuPrimitive.Item
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-[var(--radius-xs)] px-2.5 py-1.5 text-[0.8125rem] outline-none select-none',
        'data-[disabled]:pointer-events-none data-[disabled]:opacity-40',
        destructive
          ? 'text-[var(--danger-foreground)] data-[highlighted]:bg-[var(--danger-bg)]'
          : 'text-[var(--foreground-secondary)] data-[highlighted]:bg-[var(--surface-hover)] data-[highlighted]:text-[var(--foreground)]',
        className,
      )}
    >
      {children}
    </DropdownMenuPrimitive.Item>
  );
}

export function DropdownMenuSeparator() {
  return <DropdownMenuPrimitive.Separator className="my-1 h-px bg-[var(--border)]" />;
}

export const ContextMenu = ContextMenuPrimitive.Root;
export const ContextMenuTrigger = ContextMenuPrimitive.Trigger;

export function ContextMenuContent({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  return (
    <ContextMenuPrimitive.Portal>
      <ContextMenuPrimitive.Content
        className={cn(
          'z-[var(--z-popover)] min-w-[12rem] rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] p-1 shadow-[var(--shadow-popover)]',
          className,
        )}
      >
        {children}
      </ContextMenuPrimitive.Content>
    </ContextMenuPrimitive.Portal>
  );
}

export function ContextMenuItem({
  children,
  onSelect,
  className,
}: {
  readonly children: ReactNode;
  readonly onSelect?: () => void;
  readonly className?: string;
}) {
  return (
    <ContextMenuPrimitive.Item
      onSelect={onSelect}
      className={cn(
        'flex cursor-pointer items-center gap-2 rounded-[var(--radius-xs)] px-2.5 py-1.5 text-[0.8125rem] text-[var(--foreground-secondary)] outline-none select-none data-[highlighted]:bg-[var(--surface-hover)] data-[highlighted]:text-[var(--foreground)]',
        className,
      )}
    >
      {children}
    </ContextMenuPrimitive.Item>
  );
}

export interface CommandItem {
  readonly id: string;
  readonly label: string;
  readonly group?: string;
  readonly shortcut?: string;
  readonly onSelect: () => void;
}

export interface CommandDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly items: readonly CommandItem[];
  readonly placeholder?: string;
}

/**
 * Lightweight accessible CommandDialog foundation for Phase 03 command palette.
 */
export function CommandDialog({
  open,
  onOpenChange,
  items,
  placeholder = 'Search commands…',
}: CommandDialogProps) {
  const [query, setQuery] = useState('');
  const normalized = query.trim().toLowerCase();
  const filtered = normalized
    ? items.filter((item) => item.label.toLowerCase().includes(normalized))
    : items;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setQuery('');
        onOpenChange(next);
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[var(--z-modal)] bg-[var(--overlay-scrim)]" />
        <DialogPrimitive.Content
          aria-label="Command menu"
          className="fixed top-[20%] left-1/2 z-[var(--z-modal)] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-[var(--radius-xl)] border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow-popover)] focus:outline-none"
        >
          <DialogPrimitive.Title className="sr-only">Command menu</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Filter and execute available commands.
          </DialogPrimitive.Description>
          <div className="flex items-center gap-2 border-b border-[var(--border)] px-3.5">
            <Icon name="search" size={16} className="text-[var(--foreground-subtle)]" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={placeholder}
              className="h-11 w-full bg-transparent text-sm text-[var(--foreground)] placeholder:text-[var(--foreground-subtle)] focus:outline-none"
            />
          </div>
          <div
            className="scrollbar-premium max-h-72 overflow-y-auto p-1.5"
            role="listbox"
            aria-label="Commands"
          >
            {filtered.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-[var(--foreground-muted)]">
                No matching commands.
              </p>
            ) : (
              filtered.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => {
                    item.onSelect();
                    onOpenChange(false);
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-3 py-2 text-left text-sm text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:bg-[var(--surface-hover)] focus-visible:outline-none"
                >
                  <span>{item.label}</span>
                  {item.shortcut ? (
                    <kbd className="rounded border border-[var(--border)] bg-[var(--background)] px-1.5 py-0.5 font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                      {item.shortcut}
                    </kbd>
                  ) : null}
                </button>
              ))
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}
