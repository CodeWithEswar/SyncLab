import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { Icon } from '../../icons/index.js';
import { cn } from '../../utils/cn.js';
import { Drawer, DrawerContent, Tooltip } from '../overlays/index.js';
import { IconButton } from '../primitives/Button.js';

export const SIDEBAR_MIN_WIDTH = 216;
export const SIDEBAR_MAX_WIDTH = 340;
export const SIDEBAR_DEFAULT_WIDTH = 248;

export interface SidebarContextValue {
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly toggleSidebar: () => void;
  readonly width: number;
  readonly setWidth: (width: number) => void;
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
  /** Controlled desktop expanded width in pixels (216–340). */
  readonly width?: number;
  readonly onWidthChange?: (width: number) => void;
  readonly defaultWidth?: number;
  /** Controlled mobile drawer open state. */
  readonly mobileOpen?: boolean;
  readonly onMobileOpenChange?: (open: boolean) => void;
}

function clampSidebarWidth(value: number): number {
  if (!Number.isFinite(value)) return SIDEBAR_DEFAULT_WIDTH;
  return Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, Math.round(value)));
}

/**
 * Shared Sidebar state provider supporting controlled external stores (e.g. Zustand),
 * resizable desktop width, and mobile Sheet navigation without duplicating state.
 */
export function SidebarProvider({
  children,
  open: controlledOpen,
  onOpenChange,
  defaultOpen = true,
  width: controlledWidth,
  onWidthChange,
  defaultWidth = SIDEBAR_DEFAULT_WIDTH,
  mobileOpen: controlledMobileOpen,
  onMobileOpenChange,
}: SidebarProviderProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const [uncontrolledWidth, setUncontrolledWidth] = useState(() => clampSidebarWidth(defaultWidth));
  const [uncontrolledMobileOpen, setUncontrolledMobileOpen] = useState(false);

  const open = controlledOpen ?? uncontrolledOpen;
  const width = clampSidebarWidth(controlledWidth ?? uncontrolledWidth);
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

  const setWidth = useCallback(
    (next: number) => {
      const clamped = clampSidebarWidth(next);
      if (onWidthChange) {
        onWidthChange(clamped);
      } else {
        setUncontrolledWidth(clamped);
      }
    },
    [onWidthChange],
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
    () => ({ open, setOpen, toggleSidebar, width, setWidth, mobileOpen, setMobileOpen }),
    [open, setOpen, toggleSidebar, width, setWidth, mobileOpen, setMobileOpen],
  );

  return (
    <SidebarContext.Provider value={value}>
      <div
        data-ui-shell=""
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
  readonly mobileTitle?: React.ReactNode;
}

/**
 * Persistent desktop sidebar (`256px` expanded, `60px` collapsed icon rail)
 * plus an accessible mobile Sheet drawer rendered from the same children tree.
 */
export function Sidebar({
  children,
  className,
  style,
  'aria-label': ariaLabel = 'Primary navigation',
  mobileTitle = 'Navigation',
  ...props
}: SidebarProps) {
  const { open, width, mobileOpen, setMobileOpen } = useSidebar();
  const [resizing, setResizing] = useState(false);

  useEffect(() => {
    if (!mobileOpen || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mq = window.matchMedia('(min-width: 768px)');
    if (mq.matches) {
      setMobileOpen(false);
      return undefined;
    }
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMobileOpen(false);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mobileOpen, setMobileOpen]);

  return (
    <>
      <div className="relative hidden h-full min-h-0 shrink-0 md:flex">
        <aside
          aria-label={ariaLabel}
          data-state={open ? 'expanded' : 'collapsed'}
          data-resizing={resizing ? 'true' : 'false'}
          style={{
            ...style,
            width: open ? `${width}px` : '3.75rem',
          }}
          className={cn(
            'relative flex h-full min-h-0 shrink-0 flex-col overflow-hidden border-r border-[var(--border)] bg-[var(--sidebar)]',
            'motion-safe:transition-[width] motion-safe:duration-[var(--duration-overlay)] motion-safe:ease-[var(--ease-enter)] data-[resizing=true]:transition-none',
            className,
          )}
          {...props}
        >
          {children}
        </aside>
        <SidebarRail onDraggingChange={setResizing} />
      </div>

      <Drawer open={mobileOpen} onOpenChange={setMobileOpen}>
        <DrawerContent
          side="left"
          title={mobileTitle}
          overlayClassName="md:hidden"
          className="w-[min(17.5rem,84vw)] md:hidden"
          bodyClassName="p-0 overflow-hidden"
        >
          <div className="flex h-full flex-col bg-[var(--sidebar)]" data-mobile-sidebar="true">
            {children}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}

export function SidebarRail({
  className,
  onDraggingChange,
}: {
  readonly className?: string;
  readonly onDraggingChange?: (dragging: boolean) => void;
}) {
  const { open, width, setWidth, toggleSidebar } = useSidebar();
  const [dragging, setDragging] = useState(false);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (!open || event.button !== 0) return;
      event.preventDefault();
      const startX = event.clientX;
      const startWidth = width;
      setDragging(true);
      onDraggingChange?.(true);

      const onMove = (moveEvent: PointerEvent) => {
        setWidth(startWidth + (moveEvent.clientX - startX));
      };
      const onUp = () => {
        setDragging(false);
        onDraggingChange?.(false);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [onDraggingChange, open, setWidth, width],
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        toggleSidebar();
      } else if (open && event.key === 'ArrowLeft') {
        event.preventDefault();
        setWidth(width - 12);
      } else if (open && event.key === 'ArrowRight') {
        event.preventDefault();
        setWidth(width + 12);
      }
    },
    [open, setWidth, toggleSidebar, width],
  );

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label={open ? 'Resize sidebar' : 'Expand sidebar'}
      aria-valuemin={SIDEBAR_MIN_WIDTH}
      aria-valuemax={SIDEBAR_MAX_WIDTH}
      aria-valuenow={open ? width : 60}
      title={
        open
          ? 'Drag to resize · Double-click to reset · Enter to collapse'
          : 'Press Enter or click to expand'
      }
      onPointerDown={handlePointerDown}
      onDoubleClick={() => (open ? setWidth(SIDEBAR_DEFAULT_WIDTH) : toggleSidebar())}
      onClick={() => {
        if (!open) toggleSidebar();
      }}
      onKeyDown={handleKeyDown}
      className={cn(
        'group/rail absolute top-0 -right-1 z-[var(--z-sticky)] hidden h-full w-2 cursor-ew-resize items-center justify-center select-none focus-visible:outline-none md:flex',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-0 left-1/2 w-[2px] -translate-x-1/2 transition-colors duration-[var(--duration-fast)]',
          'group-hover/rail:bg-[var(--border-strong)] group-focus-visible/rail:bg-[var(--focus-ring)]',
          dragging && 'bg-[var(--focus-ring)]',
        )}
      />
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none relative z-10 flex h-6 w-3 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--foreground-muted)] shadow-xs transition-all duration-[var(--duration-fast)]',
          'opacity-70 group-hover/rail:border-[var(--border-strong)] group-hover/rail:text-[var(--foreground)] group-hover/rail:opacity-100',
          'group-focus-visible/rail:border-[var(--focus-ring)] group-focus-visible/rail:text-[var(--foreground)] group-focus-visible/rail:opacity-100',
          dragging && 'border-[var(--focus-ring)] text-[var(--foreground)] opacity-100',
        )}
      >
        <Icon name="gripVertical" size={11} strokeWidth={2} />
      </span>
    </div>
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
        icon={<Icon name={open ? 'sidebarClose' : 'sidebarOpen'} size={16} />}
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
        icon={<Icon name={open ? 'sidebarClose' : 'sidebarOpen'} size={16} />}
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
    <div className={cn('flex shrink-0 flex-col border-b border-[var(--border)]', className)}>
      {children}
    </div>
  );
}

export function SidebarContent({
  children,
  className,
  onScroll,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  const [scrolling, setScrolling] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  const handleScroll = useCallback(
    (event: React.UIEvent<HTMLDivElement>) => {
      setScrolling(true);
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
      hideTimerRef.current = window.setTimeout(() => {
        setScrolling(false);
        hideTimerRef.current = null;
      }, 700);
      onScroll?.(event);
    },
    [onScroll],
  );

  return (
    <div
      data-scrolling={scrolling ? 'true' : 'false'}
      onScroll={handleScroll}
      className={cn(
        'scrollbar-auto-hide flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto overscroll-contain px-2 py-3',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function SidebarFooter({ children, className }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex h-10 shrink-0 items-center border-t border-[var(--border)] px-2',
        className,
      )}
    >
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
        'relative flex h-9 w-full min-w-0 items-center gap-2.5 rounded-[var(--radius-lg)] px-3 py-2 text-left text-[0.8125rem] font-medium transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-[var(--sidebar-ring)]',
        'disabled:pointer-events-none disabled:opacity-45',
        isCollapsedDesktop && 'mx-auto size-9 w-9 justify-center px-0',
        active
          ? isCollapsedDesktop
            ? 'bg-[var(--sidebar-accent)] font-semibold text-[var(--sidebar-accent-foreground)]'
            : 'bg-[var(--sidebar-accent)] font-semibold text-[var(--sidebar-accent-foreground)] before:absolute before:left-1 before:h-4 before:w-0.5 before:rounded-full before:bg-[var(--interactive-outline)]'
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
