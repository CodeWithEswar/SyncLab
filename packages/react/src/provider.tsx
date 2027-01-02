import {
  Component,
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ErrorInfo,
  type ReactNode,
} from 'react';
import type { SyncClient } from '@synclab/sdk';
import {
  createSyncExternalStore,
  type SyncExternalStore,
  type SyncStatusSnapshot,
} from './store.js';

export interface SyncContextValue {
  readonly client: SyncClient;
  readonly store: SyncExternalStore;
  readonly ownership: 'external' | 'provider';
}

const SyncContext = createContext<SyncContextValue | null>(null);

export interface SyncProviderProps {
  readonly client: SyncClient;
  readonly ownership?: 'external' | 'provider';
  readonly onDisposeError?: (error: Error) => void;
  readonly autoInitialize?: boolean;
  readonly autoStart?: boolean;
  readonly children: ReactNode;
}

/**
 * Provides a stable scoped `{ client, store }` reference without broadcasting high-frequency
 * sync status through React Context (`RCT-020`).
 *
 * Defaults to `ownership="external"` so React StrictMode remounts and component unmounts
 * never dispose a caller-owned client (`RCT-007`, `RCT-019`).
 */
export function SyncProvider({
  client,
  ownership = 'external',
  onDisposeError,
  autoInitialize = false,
  autoStart = false,
  children,
}: SyncProviderProps) {
  const storeRef = useRef<{
    client: SyncClient;
    store: SyncExternalStore;
    generation: number;
  } | null>(null);
  if (!storeRef.current || storeRef.current.client !== client) {
    storeRef.current = {
      client,
      store: createSyncExternalStore(client),
      generation: (storeRef.current?.generation ?? 0) + 1,
    };
  }
  const store = storeRef.current.store;

  const contextValue = useMemo<SyncContextValue>(
    () => ({ client, store, ownership }),
    [client, store, ownership],
  );

  // Strict Mode replays effects synchronously. Dispose only after a genuine detach.
  const attached = useRef<SyncClient | null>(null);
  useEffect(() => {
    attached.current = client;
    return () => {
      attached.current = null;
      if (ownership === 'provider')
        queueMicrotask(() => {
          if (attached.current !== client)
            void client
              .dispose()
              .catch(() => onDisposeError?.(new Error('SyncProvider could not close its client.')));
        });
    };
  }, [client, ownership, onDisposeError]);
  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (autoInitialize) {
        await client.initialize();
        if (cancelled) return;
      }
      if (autoStart && !cancelled) {
        await client.start();
        if (cancelled) return;
      }
      if (!cancelled) {
        await store.refresh();
      }
    };

    void run().catch(() => {
      // Initialization errors surface via SDK 'error' events and status refresh without crashing render.
    });

    return () => {
      cancelled = true;
    };
  }, [client, store, autoInitialize, autoStart]);

  return (
    <SyncContext.Provider key={storeRef.current.generation} value={contextValue}>
      {children}
    </SyncContext.Provider>
  );
}

export function useSyncContextValue(): SyncContextValue {
  const ctx = useContext(SyncContext);
  if (!ctx) {
    throw new Error('SyncLab React hooks must be used inside <SyncProvider>.');
  }
  return ctx;
}

export interface SyncStatusRenderProps {
  readonly children: (status: SyncStatusSnapshot) => ReactNode;
}

/**
 * Headless render-prop status component independent of any CSS framework (`RCT-027`).
 */
export function SyncStatus({ children }: SyncStatusRenderProps) {
  const { store } = useSyncContextValue();
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getServerSnapshot,
  );
  return <>{children(snapshot)}</>;
}

export interface SyncErrorBoundaryProps {
  readonly children: ReactNode;
  readonly fallback: (error: Error, reset: () => void) => ReactNode;
  readonly onError?: (error: Error, info: ErrorInfo) => void;
}

interface SyncErrorBoundaryState {
  readonly error: Error | null;
}

/**
 * Optional error boundary isolating render failures without resetting databases or outboxes.
 */
export class SyncErrorBoundary extends Component<SyncErrorBoundaryProps, SyncErrorBoundaryState> {
  public override state: SyncErrorBoundaryState = { error: null };

  public static getDerivedStateFromError(error: Error): SyncErrorBoundaryState {
    return { error };
  }

  public override componentDidCatch(error: Error, info: ErrorInfo): void {
    this.props.onError?.(error, info);
  }

  private readonly reset = () => {
    this.setState({ error: null });
  };

  public override render(): ReactNode {
    if (this.state.error) {
      return this.props.fallback(this.state.error, this.reset);
    }
    return this.props.children;
  }
}
