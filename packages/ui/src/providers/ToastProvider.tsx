import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion, type PanInfo } from 'framer-motion';
import { toastVariants } from '../foundations/motion/index.js';
import { Icon, type SyncLabIconName } from '../icons/index.js';
import { cn } from '../utils/cn.js';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error' | 'loading';

export interface ToastAction {
  readonly label: string;
  readonly onClick: () => void;
}

export interface ToastInput {
  /** Optional deduplication ID — replaces an existing active toast with the same ID. */
  readonly id?: string;
  readonly title: string;
  readonly description?: string;
  readonly variant?: ToastVariant;
  /** Duration in ms. Error/loading default to sticky (0). */
  readonly durationMs?: number;
  readonly action?: ToastAction;
}

/**
 * Future integration contract allowing the synchronization engine to emit
 * user-facing notifications without coupling the engine to React.
 */
export interface SyncNotificationEvent {
  readonly eventId: string;
  readonly severity: ToastVariant;
  readonly summary: string;
  readonly detail?: string;
}

interface ActiveToast {
  readonly id: string;
  readonly version: number;
  readonly title: string;
  readonly description?: string;
  readonly variant: ToastVariant;
  readonly durationMs: number;
  readonly action?: ToastAction;
}

export interface ToastContextValue {
  readonly toasts: readonly ActiveToast[];
  readonly notify: (input: ToastInput) => string;
  readonly dismiss: (id: string) => void;
  readonly clearAll: () => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
const MAX_VISIBLE_TOASTS = 5;
const DEFAULT_TOAST_DURATION_MS = 3000;

const VARIANT_META: Readonly<
  Record<
    ToastVariant,
    { icon: SyncLabIconName; iconTone: string; barTone: string; role: 'status' | 'alert' }
  >
> = {
  info: {
    icon: 'info',
    iconTone:
      'border-[var(--information-border)] bg-[var(--information-bg)] text-[var(--information-foreground)]',
    barTone: 'bg-[var(--information)]',
    role: 'status',
  },
  success: {
    icon: 'success',
    iconTone:
      'border-[var(--success-border)] bg-[var(--success-bg)] text-[var(--success-foreground)]',
    barTone: 'bg-[var(--success)]',
    role: 'status',
  },
  warning: {
    icon: 'warning',
    iconTone:
      'border-[var(--warning-border)] bg-[var(--warning-bg)] text-[var(--warning-foreground)]',
    barTone: 'bg-[var(--warning)]',
    role: 'alert',
  },
  error: {
    icon: 'error',
    iconTone: 'border-[var(--danger-border)] bg-[var(--danger-bg)] text-[var(--danger-foreground)]',
    barTone: 'bg-[var(--danger)]',
    role: 'alert',
  },
  loading: {
    icon: 'loading',
    iconTone: 'border-[var(--border)] bg-[var(--secondary)] text-[var(--foreground-muted)]',
    barTone: 'bg-[var(--border-strong)]',
    role: 'status',
  },
};

function ToastCard({
  toast,
  onDismiss,
}: {
  readonly toast: ActiveToast;
  readonly onDismiss: (id: string) => void;
}) {
  const meta = VARIANT_META[toast.variant];
  const hasDetails = Boolean(toast.description || toast.action);
  const [paused, setPaused] = useState(false);
  const remainingRef = useRef(toast.durationMs);
  const startedAtRef = useRef<number>(Date.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    remainingRef.current = toast.durationMs;
    setPaused(false);
  }, [toast.id, toast.version, toast.durationMs]);

  useEffect(() => {
    if (toast.durationMs <= 0) return undefined;
    if (paused) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const elapsed = Date.now() - startedAtRef.current;
      remainingRef.current = Math.max(0, remainingRef.current - elapsed);
      return undefined;
    }

    startedAtRef.current = Date.now();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onDismiss(toast.id);
    }, remainingRef.current);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [paused, toast.id, toast.version, toast.durationMs, onDismiss]);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (
      info.offset.x > 72 ||
      info.velocity.x > 400 ||
      info.offset.x < -120 ||
      info.velocity.x < -600
    ) {
      onDismiss(toast.id);
    }
  };

  return (
    <motion.div
      layout
      variants={toastVariants}
      initial="hidden"
      animate="visible"
      exit="exit"
      drag="x"
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={{ left: 0.12, right: 0.72 }}
      dragMomentum={false}
      onDragStart={() => setPaused(true)}
      onDragEnd={handleDragEnd}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      role={meta.role}
      aria-live={meta.role === 'alert' ? 'assertive' : 'polite'}
      className={cn(
        'pointer-events-auto relative flex cursor-grab touch-pan-y gap-3 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--popover)] px-4 py-3 text-sm shadow-[var(--shadow-popover)] select-none active:cursor-grabbing',
        hasDetails ? 'items-start py-3.5' : 'items-center',
        toast.durationMs > 0 && 'pb-3.5',
      )}
    >
      <span
        aria-hidden="true"
        className={cn('grid size-8 shrink-0 place-items-center rounded-full border', meta.iconTone)}
      >
        <Icon
          name={meta.icon}
          size={16}
          className={cn(toast.variant === 'loading' && 'motion-safe:animate-spin')}
        />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[0.8125rem] font-semibold leading-snug text-[var(--foreground)]">
          {toast.title}
        </p>
        {toast.description ? (
          <p className="mt-1 text-xs leading-relaxed text-[var(--foreground-muted)]">
            {toast.description}
          </p>
        ) : null}
        {toast.action ? (
          <button
            type="button"
            onClick={() => {
              toast.action?.onClick();
              onDismiss(toast.id);
            }}
            className="mt-2 inline-flex min-h-7 cursor-pointer items-center rounded-[var(--radius-button)] border border-[var(--border-strong)] bg-[var(--background)] px-3 text-xs font-medium text-[var(--foreground)] transition-colors hover:border-[var(--interactive-outline)] hover:text-[var(--interactive-foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
          >
            {toast.action.label}
          </button>
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(toast.id)}
        aria-label="Dismiss notification"
        className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
      >
        <Icon name="close" size={14} />
      </button>

      {toast.durationMs > 0 ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] bg-[var(--border)]/60"
        >
          <span
            key={`${toast.id}-${toast.version}`}
            className={cn('ui-toast-progress block h-full w-full', meta.barTone)}
            style={{
              animationDuration: `${toast.durationMs}ms`,
              animationPlayState: paused ? 'paused' : 'running',
            }}
          />
        </span>
      ) : null}
    </motion.div>
  );
}

export interface ToastProviderProps {
  readonly children: ReactNode;
}

/**
 * Accessible toast notification provider with deduplication, bounded stack size,
 * timed progress bar, hover/focus pause, swipe-to-dismiss drag, and sticky error behavior.
 */
export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<readonly ActiveToast[]>([]);
  const counterRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((item) => item.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    setToasts([]);
  }, []);

  const notify = useCallback((input: ToastInput): string => {
    const version = ++counterRef.current;
    const id = input.id ?? `sl-toast-${version}`;
    const variant = input.variant ?? 'info';
    const defaultDuration =
      variant === 'error' || variant === 'loading' ? 0 : DEFAULT_TOAST_DURATION_MS;
    const durationMs = input.durationMs ?? defaultDuration;

    const nextToast: ActiveToast = {
      id,
      version,
      title: input.title,
      variant,
      durationMs,
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.action !== undefined ? { action: input.action } : {}),
    };

    setToasts((current) => {
      const withoutDuplicate = current.filter(
        (item) =>
          item.id !== id &&
          (input.id !== undefined ||
            item.title !== input.title ||
            item.variant !== variant ||
            item.description !== input.description ||
            item.action !== input.action),
      );
      return [...withoutDuplicate, nextToast].slice(-MAX_VISIBLE_TOASTS);
    });

    return id;
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({ toasts, notify, dismiss, clearAll }),
    [toasts, notify, dismiss, clearAll],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        role="region"
        aria-label="Notifications"
        className="pointer-events-none fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(2.5rem+env(safe-area-inset-bottom))] z-[var(--z-toast)] flex w-[min(24rem,calc(100%-2rem))] flex-col gap-2"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => (
            <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider.');
  }
  return context;
}
