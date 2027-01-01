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
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { sanitizeReturnPath } from '@synclab/permissions';
import { isWebSupabaseConfigured, type WebConfig } from '../../../env';
import { getSupabaseBrowserClient } from '../../../lib/supabase/client';
import { crossTabBus } from '../../../lib/realtime/cross-tab-bus';
import { usePreferencesStore } from '../../../stores/preferences-store';

export type AuthStatus =
  | 'initializing'
  | 'unauthenticated'
  | 'authenticating'
  | 'authenticated'
  | 'refreshing'
  | 'signing-out'
  | 'session-expired'
  | 'error';

export type AppAccessMode = 'anonymous' | 'guest' | 'authenticated';

export interface AuthenticatedIdentity {
  readonly userId: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly provider: string;
  readonly createdAt: string | null;
}

export interface AuthContextValue {
  readonly status: AuthStatus;
  readonly accessMode: AppAccessMode;
  readonly isConfigured: boolean;
  readonly identity: AuthenticatedIdentity | null;
  readonly errorMessage: string | null;
  readonly restoreSession: () => Promise<boolean>;
  /** Returns the current SDK-managed access token for API calls. */
  readonly getAccessToken: () => Promise<string | null>;
  readonly signInWithGoogle: (returnTo?: string) => Promise<void>;
  readonly enterGuestMode: () => void;
  readonly exitGuestMode: () => void;
  readonly signOut: () => Promise<void>;
  readonly clearError: () => void;
}

// Preserve a single Context instance across Vite HMR module invalidations in dev
// so `useAuth()` never loses the mounted `<AuthProvider>` wrapper.
const AUTH_CONTEXT_KEY = Symbol.for('synclab.auth.context.v1');
type GlobalWithAuthContext = typeof globalThis & {
  [AUTH_CONTEXT_KEY]?: ReturnType<typeof createContext<AuthContextValue | null>>;
};

function resolveAuthContext() {
  if (!import.meta.env.DEV) {
    return createContext<AuthContextValue | null>(null);
  }
  const g = globalThis as GlobalWithAuthContext;
  if (!g[AUTH_CONTEXT_KEY]) {
    g[AUTH_CONTEXT_KEY] = createContext<AuthContextValue | null>(null);
  }
  return g[AUTH_CONTEXT_KEY];
}

const AuthContext = resolveAuthContext();
const GUEST_STORAGE_KEY = 'synclab-guest-mode';
const PENDING_RETURN_KEY = 'synclab-auth-return-to';

function readGuestFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(GUEST_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeGuestFlag(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) window.sessionStorage.setItem(GUEST_STORAGE_KEY, 'true');
    else window.sessionStorage.removeItem(GUEST_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

export function consumePendingReturnPath(): string {
  if (typeof window === 'undefined') return '/overview';
  try {
    const raw = window.sessionStorage.getItem(PENDING_RETURN_KEY);
    window.sessionStorage.removeItem(PENDING_RETURN_KEY);
    return sanitizeReturnPath(raw, '/overview');
  } catch {
    return '/overview';
  }
}

function storePendingReturnPath(returnTo: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(PENDING_RETURN_KEY, sanitizeReturnPath(returnTo, '/overview'));
  } catch {
    // Ignore storage access errors.
  }
}

function extractIdentity(session: Session): AuthenticatedIdentity {
  const user = session.user;
  const userMeta = user.user_metadata as Record<string, unknown> | undefined;
  const appMeta = user.app_metadata as Record<string, unknown> | undefined;

  const rawName =
    typeof userMeta?.['full_name'] === 'string'
      ? userMeta['full_name']
      : typeof userMeta?.['name'] === 'string'
        ? userMeta['name']
        : 'SyncLab User';

  const rawAvatar =
    typeof userMeta?.['avatar_url'] === 'string'
      ? userMeta['avatar_url']
      : typeof userMeta?.['picture'] === 'string'
        ? userMeta['picture']
        : null;
  let safeAvatar: string | null = null;
  if (rawAvatar) {
    try {
      const parsed = new URL(rawAvatar);
      if (parsed.protocol === 'https:') safeAvatar = rawAvatar;
    } catch {
      safeAvatar = null;
    }
  }

  return {
    userId: user.id,
    displayName: rawName.trim().slice(0, 80) || 'SyncLab User',
    avatarUrl: safeAvatar,
    provider: typeof appMeta?.['provider'] === 'string' ? appMeta['provider'] : 'google',
    createdAt: user.created_at ?? null,
  };
}

export interface AuthProviderProps {
  readonly config: WebConfig;
  readonly children: ReactNode;
  /** Optional override for deterministic unit tests (never used in production). */
  readonly clientOverride?: SupabaseClient | null;
  /** Optional callback fired when authenticated user identity changes or clears (cache isolation). */
  readonly onIdentityChange?: (nextUserId: string | null) => void;
}

/**
 * Single authoritative authentication lifecycle provider.
 * Keeps tokens exclusively inside Supabase's managed session storage — never
 * duplicating tokens into Zustand or arbitrary localStorage entries.
 */
export function AuthProvider({
  config,
  children,
  clientOverride,
  onIdentityChange,
}: AuthProviderProps) {
  const isConfigured =
    clientOverride !== undefined ? clientOverride !== null : isWebSupabaseConfigured(config);
  const client = useMemo(
    () => (clientOverride !== undefined ? clientOverride : getSupabaseBrowserClient(config)),
    [clientOverride, config],
  );

  const [status, setStatus] = useState<AuthStatus>(() =>
    client ? 'initializing' : 'unauthenticated',
  );
  const [identity, setIdentity] = useState<AuthenticatedIdentity | null>(null);
  const [guestActive, setGuestActive] = useState<boolean>(() => readGuestFlag());
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const prevUserIdRef = useRef<string | null>(null);
  const onIdentityChangeRef = useRef(onIdentityChange);
  onIdentityChangeRef.current = onIdentityChange;
  const signingInRef = useRef(false);
  const signingOutRef = useRef(false);

  const isolateOnIdentityChange = useCallback((nextUserId: string | null) => {
    if (prevUserIdRef.current !== nextUserId) {
      if (prevUserIdRef.current) {
        // Clear non-sensitive UI recents / inspector state on account switch or sign-out.
        usePreferencesStore.getState().resetAllPreferences();
      }
      onIdentityChangeRef.current?.(nextUserId);
    }
    prevUserIdRef.current = nextUserId;
  }, []);

  useEffect(() => {
    if (!client) {
      setStatus('unauthenticated');
      setIdentity(null);
      return undefined;
    }

    let cancelled = false;

    let sessionChanged = false;
    const init = async () => {
      try {
        // A remounted Strict Mode effect must not start a second session read.
        await Promise.resolve();
        if (cancelled || sessionChanged) return;
        const { data, error } = await client.auth.getSession();
        if (cancelled || sessionChanged) return;
        if (error) {
          setStatus('error');
          setErrorMessage('Unable to restore your session. Please sign in again.');
          setIdentity(null);
          return;
        }
        if (data.session) {
          // For a restored login, verify the stored identity with the same Supabase client.
          // Live SIGNED_IN events already follow the SDK's PKCE exchange.
          if (window.location.pathname.startsWith('/auth/')) {
            const verified = await client.auth.getUser();
            if (cancelled || sessionChanged) return;
            if (verified.error || verified.data.user?.id !== data.session.user.id) {
              setStatus('error');
              setIdentity(null);
              setErrorMessage('Unable to verify your session. Please sign in again.');
              return;
            }
          }
          const next = extractIdentity(data.session);
          isolateOnIdentityChange(next.userId);
          setIdentity(next);
          setGuestActive(false);
          writeGuestFlag(false);
          setStatus('authenticated');
        } else {
          isolateOnIdentityChange(null);
          setIdentity(null);
          setStatus('unauthenticated');
        }
      } catch {
        if (!cancelled && !sessionChanged) {
          setStatus('error');
          setErrorMessage('Authentication service could not be reached.');
        }
      }
    };

    void init();

    const { data: subscriptionData } = client.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;

      if (
        event === 'SIGNED_OUT' ||
        ((event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') && session)
      )
        sessionChanged = true;
      if (event === 'TOKEN_REFRESHED' && session) {
        setGuestActive(false);
        writeGuestFlag(false);
        setErrorMessage(null);
        const next = extractIdentity(session);
        isolateOnIdentityChange(next.userId);
        setIdentity(next);
        setStatus('authenticated');
        return;
      }

      if (event === 'SIGNED_IN' && session) {
        const next = extractIdentity(session);
        isolateOnIdentityChange(next.userId);
        setIdentity(next);
        setGuestActive(false);
        writeGuestFlag(false);
        setErrorMessage(null);
        setStatus('authenticated');
        return;
      }

      if (event === 'SIGNED_OUT') {
        const hadUser = Boolean(prevUserIdRef.current);
        isolateOnIdentityChange(null);
        setIdentity(null);
        setStatus(hadUser && !signingOutRef.current ? 'session-expired' : 'unauthenticated');
      }
    });

    return () => {
      cancelled = true;
      subscriptionData.subscription.unsubscribe();
    };
  }, [client, isolateOnIdentityChange]);

  const restoreSession = useCallback(async () => {
    if (!client || !identity) return false;
    const expected = identity.userId;
    try {
      const { data, error } = await client.auth.refreshSession();
      if (prevUserIdRef.current !== expected) return false;
      if (!error && data.session?.user.id === expected) return true;
    } catch {
      // Only invalidate the session that initiated this refresh.
      if (prevUserIdRef.current !== expected) return false;
    }
    isolateOnIdentityChange(null);
    setIdentity(null);
    setStatus('session-expired');
    return false;
  }, [client, identity, isolateOnIdentityChange]);

  const getAccessToken = useCallback(async (): Promise<string | null> => {
    if (!client) return null;
    try {
      const { data } = await client.auth.getSession();
      return data.session?.access_token ?? null;
    } catch {
      return null;
    }
  }, [client]);

  const signInWithGoogle = useCallback(
    async (returnTo = '/') => {
      if (signingInRef.current) return;
      if (!client) {
        setErrorMessage(
          'Supabase authentication is not configured in this environment. Explore in local guest mode instead.',
        );
        return;
      }

      signingInRef.current = true;
      setErrorMessage(null);
      setStatus('authenticating');
      storePendingReturnPath(returnTo);

      try {
        const configured = new URL(config.VITE_APP_URL);
        const origin = window.location.origin;
        const localAlias =
          import.meta.env.DEV &&
          configured.protocol === window.location.protocol &&
          configured.port === window.location.port &&
          [configured.hostname, window.location.hostname].every(
            (host) => host === 'localhost' || host === '127.0.0.1',
          );
        if (configured.origin !== origin && !localAlias) {
          setStatus('error');
          setErrorMessage(
            'Sign-in is unavailable on this site address. Open the configured SyncLab site and try again.',
          );
          return;
        }
        const redirectTo = origin + '/auth/callback';
        const { error } = await client.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo,
            scopes: 'openid email profile',
          },
        });
        if (error) {
          setStatus('error');
          setErrorMessage('Google sign-in could not be started. Please try again.');
        }
      } catch {
        setStatus('error');
        setErrorMessage('Unable to start Google sign-in. Check your connection and try again.');
      } finally {
        signingInRef.current = false;
      }
    },
    [client, config.VITE_APP_URL],
  );

  useEffect(() => {
    if (status !== 'authenticating') return;
    const returned = (event: PageTransitionEvent) => {
      if (event.persisted) {
        signingInRef.current = false;
        setStatus('unauthenticated');
        setErrorMessage('Sign-in was interrupted. You can try again.');
      }
    };
    window.addEventListener('pageshow', returned);
    return () => window.removeEventListener('pageshow', returned);
  }, [status]);

  const enterGuestMode = useCallback(() => {
    if (signingInRef.current || prevUserIdRef.current) return;
    consumePendingReturnPath();
    setStatus('unauthenticated');
    setGuestActive(true);
    writeGuestFlag(true);
    setErrorMessage(null);
  }, []);

  const exitGuestMode = useCallback(() => {
    setGuestActive(false);
    writeGuestFlag(false);
  }, []);

  const signOut = useCallback(async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setStatus('signing-out');

    try {
      if (client) {
        await client.auth.signOut();
      }
    } catch {
      // Proceed with local state cleanup even if network sign-out fails.
    } finally {
      const signedOutUserId = prevUserIdRef.current;
      if (signedOutUserId) {
        crossTabBus.publish({
          eventType: 'auth.session.changed',
          scope: 'user',
          entityType: 'session',
          accountId: signedOutUserId,
          userId: signedOutUserId,
          executionScope: 'live',
        });
      }
      isolateOnIdentityChange(null);
      setIdentity(null);
      setGuestActive(false);
      writeGuestFlag(false);
      setErrorMessage(null);
      setStatus('unauthenticated');
      signingOutRef.current = false;
    }
  }, [client, isolateOnIdentityChange]);

  const clearError = useCallback(() => {
    setErrorMessage(null);
    if (status === 'error') {
      setStatus(identity ? 'authenticated' : 'unauthenticated');
    }
  }, [identity, status]);

  const accessMode: AppAccessMode =
    status === 'authenticated' && identity ? 'authenticated' : guestActive ? 'guest' : 'anonymous';

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      accessMode,
      isConfigured,
      identity,
      errorMessage,
      restoreSession,
      getAccessToken,
      signInWithGoogle,
      enterGuestMode,
      exitGuestMode,
      signOut,
      clearError,
    }),
    [
      accessMode,
      clearError,
      enterGuestMode,
      errorMessage,
      exitGuestMode,
      restoreSession,
      getAccessToken,
      identity,
      isConfigured,
      signInWithGoogle,
      signOut,
      status,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
