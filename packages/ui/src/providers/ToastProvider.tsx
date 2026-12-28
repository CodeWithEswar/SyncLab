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
import { AnimatePresence, motion } from 'framer-motion';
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
  readonly title: string;
  readonly description?: string;
  readonly variant: ToastVariant;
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

const VARIANT_META: Readonly<
  Record<ToastVariant, { icon: SyncLabIconName; accent: string; role: 'status' | 'alert' }>
> = {
  info: {
    icon: 'info',
    accent: 'text-[var(--information-foreground)] border-[var(--information-border)]',
    role: 'status',
  },
  success: {
    icon: 'success',
    accent: 'text-[var(--success-foreground)] border-[var(--success-border)]',
    role: 'status',
  },
  warning: {
    icon: 'warning',
    accent: 'text-[var(--warning-foreground)] border-[var(--warning-border)]',
    role: 'alert',
  },
  error: {
    icon: 'error',
    accent: 'text-[var(--danger-foreground)] border-[var(--danger-border)]',
    role: 'alert',
  },
  loading: {
    icon: 'loading',
    accent: 'text-[var(--foreground-muted)] border-[var(--border-strong)]',
    role: 'status',
  },
};

export interface ToastProviderProps {
  readonly children: ReactNode;
}

/**
 * Accessible toast notification provider with deduplication, bounded stack size,
 * timer cleanup, and sticky critical failure behavior.
 */
export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<readonly ActiveToast[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const counterRef = useRef(0);

  const clearTimer = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((current) => current.filter((item) => item.id !== id));
    },
    [clearTimer],
  );

  const clearAll = useCallback(() => {
    for (const timer of timersRef.current.values()) {
      clearTimeout(timer);
    }
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const notify = useCallback(
    (input: ToastInput): string => {
      const id = input.id ?? `sl-toast-${++counterRef.current}`;
      const variant = input.variant ?? 'info';
      const defaultDuration = variant === 'error' || variant === 'loading' ? 0 : 4500;
      const durationMs = input.durationMs ?? defaultDuration;

      clearTimer(id);

      const nextToast: ActiveToast = {
        id,
        title: input.title,
        variant,
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.action !== undefined ? { action: input.action } : {}),
      };

      setToasts((current) => {
        const withoutDuplicate = current.filter((item) => item.id !== id);
        return [...withoutDuplicate, nextToast].slice(-MAX_VISIBLE_TOASTS);
      });

      if (durationMs > 0) {
        const timer = setTimeout(() => {
          dismiss(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [clearTimer, dismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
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
        className="pointer-events-none fixed right-4 bottom-4 z-[var(--z-toast)] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const meta = VARIANT_META[toast.variant];
            return (
              <motion.div
                key={toast.id}
                layout
                variants={toastVariants}
                initial="hidden"
                animate="visible"
                exit="exit"
                role={meta.role}
                aria-live={meta.role === 'alert' ? 'assertive' : 'polite'}
                className={cn(
                  'pointer-events-auto flex items-start gap-3 rounded-[var(--radius-md)] border bg-[var(--surface)] p-3.5 text-sm shadow-[var(--shadow-popover)]',
                  meta.accent,
                )}
              >
                <Icon
                  name={meta.icon}
                  size={16}
                  className={cn('mt-0.5', toast.variant === 'loading' && 'animate-spin')}
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[var(--foreground)]">{toast.title}</p>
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
                        dismiss(toast.id);
                      }}
                      className="mt-2 text-xs font-medium text-[var(--foreground)] underline underline-offset-4 hover:text-[var(--foreground-secondary)]"
                    >
                      {toast.action.label}
                    </button>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(toast.id)}
                  aria-label="Dismiss notification"
                  className="rounded-[var(--radius-xs)] p-1 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                >
                  <Icon name="close" size={14} />
                </button>
              </motion.div>
            );
          })}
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
