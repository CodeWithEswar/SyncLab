import { useCallback, useEffect, useRef, useState } from 'react';

export type ApiHealthState = 'idle' | 'checking' | 'reachable' | 'unreachable' | 'unknown';

export interface ApiHealthResult {
  readonly state: ApiHealthState;
  readonly version: string | null;
  readonly checkedAt: string | null;
  readonly check: () => void;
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

  const runCheck = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setState('checking');
    const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(`${apiBaseUrl}/health`, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        if (!controller.signal.aborted) {
          setState('unreachable');
          setVersion(null);
          setCheckedAt(new Date().toISOString());
        }
        return;
      }

      const data: unknown = await response.json();
      if (
        typeof data === 'object' &&
        data !== null &&
        'status' in data &&
        (data as Record<string, unknown>)['status'] === 'ok'
      ) {
        const rawVersion = (data as Record<string, unknown>)['version'];
        setState('reachable');
        setVersion(typeof rawVersion === 'string' ? rawVersion : null);
      } else {
        setState('unknown');
        setVersion(null);
      }
      setCheckedAt(new Date().toISOString());
    } catch {
      if (!controller.signal.aborted) {
        setState('unreachable');
        setVersion(null);
        setCheckedAt(new Date().toISOString());
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    void runCheck();
    return () => {
      controllerRef.current?.abort();
    };
  }, [runCheck]);

  const check = useCallback(() => {
    void runCheck();
  }, [runCheck]);

  return { state, version, checkedAt, check };
}
