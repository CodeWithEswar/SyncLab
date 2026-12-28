import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Drawer, DrawerContent, Tooltip } from '../overlays/index.js';
import { IconButton } from '../primitives/Button.js';

export interface SidebarContextValue {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly toggleSidebar: () => void;
  readonly mobileOpen: boolean;
  readonly setMobileOpen: (open: boolean) => void;
}

const SidebarContext = createContext<SidebarContextValue | null>(null);

export interface SidebarProviderProps {
  readonly children: ReactNode;
  /** Controlled desktop expanded state. */
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
  readonly defaultOpen?: boolean;
  /** Controlled mobile drawer open state. */
  readonly mobileOpen?: boolean;
  readonly onMobileOpenChange?: (open: boolean) => void;
}

/**
 * Shared Sidebar state provider supporting controlled external stores (e.g. Zustand)
 * and mobile Sheet navigation without duplicating state.
 */
export function SidebarProvider({
  children,
  open: controlledOpen,
  onOpenChange,
  defaultOpen = true,
  mobileOpen: controlledMobileOpen,
  onMobileOpenChange,
}: SidebarProviderProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const [uncontrolledMobileOpen, setUncontrolledMobileOpen] = useState(false);

  const open = controlledOpen ?? uncontrolledOpen;
  const mobileOpen = controlledMobileOpen ?? uncontrolledMobileOpen;

  const setOpen = useCallback(
    (next: boolean) => {
      if (onOpenChange) {
        onOpenChange(next);
      } else {
        setUncontrolledOpen(next);
      }
    },
    [onOpenChange],
  );

  const setMobileOpen = useCallback(
    (next: boolean) => {
      if (onMobileOpenChange) {
        onMobileOpenChange(next);
      } else {
        setUncontrolledMobileOpen(next);
      }
    },
    [onMobileOpenChange],
  );

  const toggleSidebar = useCallback(() => {
    setOpen(!open);
  }, [open, setOpen]);

  const value = useMemo<SidebarContextValue>(
    () => ({ open, setOpen, toggleSidebar, mobileOpen, setMobileOpen }),
    [open, setOpen, toggleSidebar, mobileOpen, setMobileOpen],
  );

  return (
    <SidebarContext.Provider value={value}>
      <div
        data-sidebar-state={open ? 'expanded' : 'collapsed'}
        className="flex h-dvh min-h-0 w-full min-w-0 overflow-hidden bg-[var(--background)] text-[var(--foreground)]"
      >
        {children}
      </div>
    </SidebarContext.Provider>
  );
}

export function useSidebar(): SidebarContextValue {
  const context = useContext(SidebarContext);
  if (!context) {
    throw new Error('useSidebar must be used within a SidebarProvider.');
  }
  return context;
}

export interface SidebarProps extends HTMLAttributes<HTMLElement> {
  readonly 'aria-label'?: string;
}

/**
 * Persistent desktop sidebar (`256px` expanded, `60px` collapsed icon rail)
 * plus an accessible mobile Sheet drawer rendered from the same children tree.
 */
export function Sidebar({
  children,
  className,
  'aria-label': ariaLabel = 'Primary navigation',
  ...props
}: SidebarProps) {
  const { open, mobileOpen, setMobileOpen } = useSidebar();

  return (
    <>
      <aside
        aria-label={ariaLabel}
        data-state={open ? 'expanded' : 'collapsed'}
        className={cn(
          'relative hidden h-full min-h-0 shrink-0 flex-col overflow-hidden border-r border-[var(--border)] bg-[var(--sidebar)] transition-[width] duration-[var(--duration-normal)] ease-[var(--ease-standard)] md:flex',
          open ? 'w-[15.5rem]' : 'w-[3.75rem]',
          className,
        )}
        {...props}
      >
        {children}
        <SidebarRail />
      </aside>

      <Drawer open={mobileOpen} onOpenChange={setMobileOpen}>
        <DrawerContent
          side="left"
          title="Navigation"
          description="SyncLab workspace navigation"
          className="w-[min(17.5rem,88vw)] p-0"
        >
          <div className="flex h-full flex-col bg-[var(--sidebar)]" data-mobile-sidebar="true">
            {children}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}

export function SidebarRail({ className }: { readonly className?: string }) {
  const { open, toggleSidebar } = useSidebar();
  return (
    <button
      type="button"
      onClick={toggleSidebar}
      aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
      title={open ? 'Collapse sidebar (Ctrl+B)' : 'Expand sidebar (Ctrl+B)'}
      className={cn(
        'absolute top-0 -right-1 z-[var(--z-sticky)] hidden h-full w-2 cursor-ew-resize bg-transparent transition-colors hover:bg-[var(--border-strong)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)] md:block',
        className,
      )}
    />
  );
}

export function SidebarTrigger({
  className,
  mode = 'auto',
}: {
  readonly className?: string;
  /** 'desktop' toggles rail, 'mobile' toggles sheet, 'auto' switches by viewport CSS. */
  readonly mode?: 'desktop' | 'mobile' | 'auto';
}) {
  const { open, toggleSidebar, mobileOpen, setMobileOpen } = useSidebar();

  if (mode === 'mobile') {
    return (
      <IconButton
        aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={mobileOpen}
        icon={<Icon name={mobileOpen ? 'close' : 'menu'} size={16} />}
        onClick={() => setMobileOpen(!mobileOpen)}
        className={className}
      />
    );
  }

  if (mode === 'desktop') {
    return (
      <IconButton
        aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
        aria-expanded={open}
        icon={<Icon name={open ? 'arrowLeft' : 'arrowRight'} size={16} />}
        onClick={toggleSidebar}
        className={className}
      />
    );
  }

  return (
    <>
      <IconButton
        aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
        aria-expanded={mobileOpen}
        icon={<Icon name="menu" size={16} />}
        onClick={() => setMobileOpen(!mobileOpen)}
        className={cn('md:hidden', className)}
      />
      <IconButton
        aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'}
        aria-expanded={open}
        icon={<Icon name={open ? 'arrowLeft' : 'arrowRight'} size={16} />}
        onClick={toggleSidebar}
        className={cn('hidden md:inline-flex', className)}
      />
    </>
  );
}

export function SidebarInset({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden', className)}>
      {children}
    </div>
  );
}

export function SidebarHeader({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('flex shrink-0 flex-col gap-2 border-b border-[var(--border)] p-3', className)}
    >
      {children}
    </div>
  );
}

export function SidebarContent({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overflow-x-hidden overscroll-contain px-2 py-3',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function SidebarFooter({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('shrink-0 border-t border-[var(--border)] p-2.5', className)}>
      {children}
    </div>
  );
}

export function SidebarGroup({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('flex flex-col gap-1', className)}>{children}</div>;
}

export function SidebarGroupLabel({ children, className }: HTMLAttributes<HTMLParagraphElement>) {
  const { open, mobileOpen } = useSidebar();
  if (!open && !mobileOpen) {
    return <span className="sr-only">{children}</span>;
  }
  return (
    <p
      className={cn(
        'px-2.5 pb-1 font-mono text-[0.6875rem] font-medium tracking-[0.06em] text-[var(--foreground-subtle)] uppercase',
        className,
      )}
    >
      {children}
    </p>
  );
}

export function SidebarMenu({ children, className }: HTMLAttributes<HTMLUListElement>) {
  return <ul className={cn('flex flex-col gap-0.5', className)}>{children}</ul>;
}

export function SidebarMenuItem({ children, className }: HTMLAttributes<HTMLLIElement>) {
  return <li className={cn('min-w-0', className)}>{children}</li>;
}

export interface SidebarMenuButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly active?: boolean;
  readonly icon?: ReactNode;
  readonly tooltip?: string;
  readonly badge?: ReactNode;
}

export function SidebarMenuButton({
  active = false,
  icon,
  tooltip,
  badge,
  children,
  className,
  ...props
}: SidebarMenuButtonProps) {
  const { open, mobileOpen } = useSidebar();
  const isCollapsedDesktop = !open && !mobileOpen;

  const button = (
    <button
      type="button"
      aria-current={active ? 'page' : undefined}
      aria-label={
        isCollapsedDesktop
          ? (tooltip ?? (typeof children === 'string' ? children : undefined))
          : undefined
      }
      className={cn(
        'flex h-8 w-full min-w-0 items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 text-left text-[0.8125rem] font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--focus-ring)]',
        'disabled:pointer-events-none disabled:opacity-45',
        isCollapsedDesktop && 'justify-center px-0',
        active
          ? 'bg-[var(--surface-elevated)] text-[var(--foreground)]'
          : 'text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]',
        className,
      )}
      {...props}
    >
      {icon}
      {!isCollapsedDesktop ? (
        <>
          <span className="min-w-0 flex-1 truncate">{children}</span>
          {badge}
        </>
      ) : null}
    </button>
  );

  if (isCollapsedDesktop && tooltip) {
    return (
      <Tooltip side="right" content={tooltip}>
        {button}
      </Tooltip>
    );
  }

  return button;
}
