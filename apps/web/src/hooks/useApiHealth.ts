import { useCallback, useEffect, useRef, useState } from 'react';

export type ApiHealthState = 'idle' | 'checking' | 'reachable' | 'unreachable' | 'unknown';

export interface ApiHealthOutcome {
  readonly state: Exclude<ApiHealthState, 'idle' | 'checking'>;
  readonly version: string | null;
}

export interface ApiHealthResult {
  readonly state: ApiHealthState;
  readonly version: string | null;
  readonly checkedAt: string | null;
  readonly check: () => Promise<ApiHealthOutcome | null>;
}

const REQUEST_TIMEOUT_MS = 4000;

/**
 * Lightweight, cancellable API liveness probe targeting `GET /health`.
 * Runs once on mount and on explicit refresh — never polls aggressively.
 */
export function useApiHealth(apiBaseUrl: string): ApiHealthResult {
  const [state, setState] = useState<ApiHealthState>('idle');
  const [version, setVersion] = useState<string | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const runCheck = useCallback(async (): Promise<ApiHealthOutcome | null> => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setState('checking');
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(`${apiBaseUrl}/health`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (controllerRef.current !== controller) return null;

      if (!response.ok) {
        setState('unreachable');
        setVersion(null);
        setCheckedAt(new Date().toISOString());
        return { state: 'unreachable', version: null };
      }

      const data: unknown = await response.json();
      if (controllerRef.current !== controller) return null;

      if (
        typeof data === 'object' &&
        data !== null &&
        'status' in data &&
        (data as Record<string, unknown>)['status'] === 'ok'
      ) {
        const rawVersion = (data as Record<string, unknown>)['version'];
        const parsedVersion = typeof rawVersion === 'string' ? rawVersion : null;
        setState('reachable');
        setVersion(parsedVersion);
        setCheckedAt(new Date().toISOString());
        return { state: 'reachable', version: parsedVersion };
      }

      setState('unknown');
      setVersion(null);
      setCheckedAt(new Date().toISOString());
      return { state: 'unknown', version: null };
    } catch {
      if (controllerRef.current === controller && (!controller.signal.aborted || timedOut)) {
        setState('unreachable');
        setVersion(null);
        setCheckedAt(new Date().toISOString());
        return { state: 'unreachable', version: null };
      }
      return null;
    } finally {
      clearTimeout(timeoutId);
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    const restored = () => void runCheck();
    window.addEventListener('online', restored);
    void runCheck();
    return () => {
      window.removeEventListener('online', restored);
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, [runCheck]);

  const check = useCallback(() => runCheck(), [runCheck]);

  return { state, version, checkedAt, check };
}
