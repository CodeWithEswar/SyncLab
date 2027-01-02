import {
  computeJitteredDelay,
  DEFAULT_RETRY_POLICY,
  parseRetryAfterHeader,
} from '@synclab/algorithms';
import { CircuitBreaker } from '@synclab/core';
import { abortable, checkSignal } from './cycle.js';
import { toSdkError } from './errors.js';

async function pause(ms: number, signal: AbortSignal) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await abortable(
      signal,
      new Promise<void>((done) => {
        timer = setTimeout(done, ms);
      }),
    );
  } finally {
    clearTimeout(timer);
  }
}

// One circuit per scoped client. Push bodies are immutable strings carrying stable operation IDs.
export function createDispatcher(send: typeof fetch, retries: number) {
  const breaker = new CircuitBreaker('sync');
  let resumeAt = 0;
  return async (url: Parameters<typeof fetch>[0], init: RequestInit, signal: AbortSignal) => {
    const active = init.signal ?? signal;
    for (let attempt = 0; ; attempt++) {
      checkSignal(signal);
      checkSignal(active);
      if (resumeAt > Date.now()) throw toSdkError(null, 'NETWORK_UNAVAILABLE');
      const probe = breaker.canExecute();
      if (!probe.allowed) throw toSdkError(null, 'NETWORK_UNAVAILABLE');
      let response: Response;
      try {
        response = await abortable(signal, abortable(active, send(url, init)));
      } catch (error) {
        if (!signal.aborted && !active.aborted) breaker.recordFailure(probe.isProbe);
        else if (probe.isProbe) breaker.recordFailure(true, 'Probe interrupted');
        // Lost push responses must reach durable outcome recovery before replay.
        if (attempt >= retries || !String(url).endsWith('/pull')) throw error;
        checkSignal(signal);
        checkSignal(active);
        await pause(computeJitteredDelay(attempt, DEFAULT_RETRY_POLICY).delayMs, signal);
        continue;
      }
      if (![408, 429, 500, 502, 503, 504].includes(response.status)) {
        breaker.recordSuccess(probe.isProbe);
        return response;
      }
      breaker.recordFailure(probe.isProbe);
      const now = Date.now();
      const requested = parseRetryAfterHeader(response.headers.get('retry-after'), now);
      resumeAt = now + (requested?.delayMs ?? 0);
      if (
        attempt >= retries ||
        requested?.clamped ||
        resumeAt - now > 5000 ||
        typeof init.body !== 'string'
      )
        return response;
      await response.body?.cancel();
      const delay = Math.max(
        resumeAt - now,
        computeJitteredDelay(attempt, DEFAULT_RETRY_POLICY).delayMs,
      );
      await pause(delay, active);
    }
  };
}
