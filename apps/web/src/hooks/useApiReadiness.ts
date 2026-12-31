import { useCallback, useEffect, useRef, useState } from 'react';
import { z } from 'zod';

export type DependencyReadinessStatus = 'ready' | 'not_configured' | 'unavailable';

const dependencyCheckSchema = z.object({
  status: z.enum(['ready', 'not_configured', 'unavailable']),
  required: z.boolean(),
  detail: z.string(),
});

const readyResponseSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  service: z.string(),
  version: z.string(),
  timestamp: z.string(),
  checks: z.record(z.string(), dependencyCheckSchema),
});

export type ApiDependencyCheck = z.infer<typeof dependencyCheckSchema>;

export type ApiReadinessState =
  'idle' | 'checking' | 'ready' | 'not_ready' | 'unreachable' | 'unknown';

export interface ApiReadinessOutcome {
  readonly state: Exclude<ApiReadinessState, 'idle' | 'checking'>;
  readonly checks: Readonly<Record<string, ApiDependencyCheck>> | null;
}

export interface ApiReadinessResult {
  readonly state: ApiReadinessState;
  readonly checks: Readonly<Record<string, ApiDependencyCheck>> | null;
  readonly checkedAt: string | null;
  readonly check: () => Promise<ApiReadinessOutcome | null>;
}

const REQUEST_TIMEOUT_MS = 4000;

/**
 * Lightweight, cancellable readiness probe targeting `GET /ready`.
 * Distinguishes API liveness from backend dependency configuration/readiness.
 */
export function useApiReadiness(apiBaseUrl: string): ApiReadinessResult {
  const [state, setState] = useState<ApiReadinessState>('idle');
  const [checks, setChecks] = useState<Readonly<Record<string, ApiDependencyCheck>> | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const runCheck = useCallback(async (): Promise<ApiReadinessOutcome | null> => {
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
      const response = await fetch(`${apiBaseUrl}/ready`, {
        method: 'GET',
        cache: 'no-store',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (controllerRef.current !== controller) return null;

      if (response.status !== 200 && response.status !== 503) {
        setState('unreachable');
        setChecks(null);
        setCheckedAt(new Date().toISOString());
        return { state: 'unreachable', checks: null };
      }

      const raw: unknown = await response.json().catch(() => null);
      if (controllerRef.current !== controller) return null;

      const parsed = readyResponseSchema.safeParse(raw);
      if (!parsed.success) {
        setState('unknown');
        setChecks(null);
        setCheckedAt(new Date().toISOString());
        return { state: 'unknown', checks: null };
      }

      const nextState = parsed.data.status;
      setState(nextState);
      setChecks(parsed.data.checks);
      setCheckedAt(new Date().toISOString());
      return { state: nextState, checks: parsed.data.checks };
    } catch {
      if (controllerRef.current === controller && (!controller.signal.aborted || timedOut)) {
        setState('unreachable');
        setChecks(null);
        setCheckedAt(new Date().toISOString());
        return { state: 'unreachable', checks: null };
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

  return { state, checks, checkedAt, check };
}
