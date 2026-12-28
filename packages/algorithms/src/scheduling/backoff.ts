export type JitterStrategy = 'none' | 'full' | 'equal' | 'decorrelated';

export interface RetryPolicyConfig {
  readonly version: string;
  readonly baseDelayMs: number;
  readonly multiplier: number;
  readonly maxDelayMs: number;
  readonly maxAttempts: number;
  readonly maxElapsedMs: number;
  readonly jitter: JitterStrategy;
}

export const DEFAULT_RETRY_POLICY: RetryPolicyConfig = {
  version: 'retry-v1',
  baseDelayMs: 1_000,
  multiplier: 2,
  maxDelayMs: 60_000,
  maxAttempts: 8,
  maxElapsedMs: 900_000, // 15 minutes
  jitter: 'full',
};

export interface ValidatedRetryConfigResult {
  readonly ok: boolean;
  readonly error?: string;
}

export function validateRetryPolicy(policy: RetryPolicyConfig): ValidatedRetryConfigResult {
  if (!Number.isFinite(policy.baseDelayMs) || policy.baseDelayMs < 1) {
    return { ok: false, error: 'baseDelayMs must be a finite number >= 1.' };
  }
  if (!Number.isFinite(policy.multiplier) || policy.multiplier < 1 || policy.multiplier > 10) {
    return { ok: false, error: 'multiplier must be between 1 and 10.' };
  }
  if (!Number.isFinite(policy.maxDelayMs) || policy.maxDelayMs < policy.baseDelayMs) {
    return { ok: false, error: 'maxDelayMs must be >= baseDelayMs.' };
  }
  if (!Number.isInteger(policy.maxAttempts) || policy.maxAttempts < 1 || policy.maxAttempts > 50) {
    return { ok: false, error: 'maxAttempts must be an integer between 1 and 50.' };
  }
  if (!Number.isFinite(policy.maxElapsedMs) || policy.maxElapsedMs < policy.baseDelayMs) {
    return { ok: false, error: 'maxElapsedMs must be >= baseDelayMs.' };
  }
  return { ok: true };
}

/**
 * Deterministic Mulberry32 PRNG strictly for tests, previews, and simulations.
 * NEVER use for security tokens, UUIDs, or cryptographic nonces.
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Computes capped exponential backoff delay with overflow protection (`RET-009`).
 * Attempt indexing is **0-based** (`attempt = 0` -> `baseDelayMs`).
 */
export function calculateExponentialBackoff(
  attempt: number,
  policy: Pick<RetryPolicyConfig, 'baseDelayMs' | 'multiplier' | 'maxDelayMs'>,
): number {
  const safeAttempt = Math.max(0, Math.min(100, Math.trunc(attempt)));
  const raw = policy.baseDelayMs * policy.multiplier ** safeAttempt;
  if (!Number.isFinite(raw) || raw >= policy.maxDelayMs) {
    return policy.maxDelayMs;
  }
  return Math.max(0, Math.round(raw));
}

export interface JitteredDelayResult {
  readonly cappedDelayMs: number;
  readonly delayMs: number;
}

/**
 * Computes jittered retry delay (`none`, `full`, `equal`, `decorrelated`) using
 * an injectable RNG (`RET-010`).
 */
export function computeJitteredDelay(
  attempt: number,
  policy: RetryPolicyConfig,
  options?: {
    readonly rng?: () => number;
    readonly previousDelayMs?: number;
  },
): JitteredDelayResult {
  const rng = options?.rng ?? Math.random;
  const r = Math.max(0, Math.min(0.999999999, rng()));
  const cappedDelayMs = calculateExponentialBackoff(attempt, policy);

  let delayMs: number;
  switch (policy.jitter) {
    case 'none':
      delayMs = cappedDelayMs;
      break;
    case 'full':
      delayMs = Math.round(r * cappedDelayMs);
      break;
    case 'equal': {
      const half = cappedDelayMs / 2;
      delayMs = Math.round(half + r * half);
      break;
    }
    case 'decorrelated': {
      const prev = Math.max(policy.baseDelayMs, options?.previousDelayMs ?? policy.baseDelayMs);
      const upper = Math.min(policy.maxDelayMs, Math.max(policy.baseDelayMs, prev * 3));
      delayMs = Math.round(policy.baseDelayMs + r * (upper - policy.baseDelayMs));
      break;
    }
  }

  if (!Number.isFinite(delayMs) || delayMs < 0) {
    delayMs = 0;
  }
  return { cappedDelayMs, delayMs: Math.min(policy.maxDelayMs, delayMs) };
}

/**
 * Safely parses HTTP `Retry-After` headers (delay-seconds or HTTP-date) (`RET-019`).
 * Rejects invalid/negative values and clamps absurd delays cleanly.
 */
export function parseRetryAfterHeader(
  rawHeader: string | null | undefined,
  nowMs: number,
  maxAllowedDelayMs = 3_600_000,
): { readonly delayMs: number; readonly clamped: boolean } | null {
  if (!rawHeader) return null;
  const trimmed = rawHeader.trim();
  if (trimmed.length === 0 || trimmed.length > 64) return null;

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number(trimmed);
    if (!Number.isFinite(seconds) || seconds < 0) return null;
    const rawMs = seconds * 1000;
    return {
      delayMs: Math.min(maxAllowedDelayMs, rawMs),
      clamped: rawMs > maxAllowedDelayMs,
    };
  }

  // V8 parses strings like "-5" as dates (May 2005); reject signed/decimal numeric strings explicitly.
  if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) return null;

  const parsedDate = Date.parse(trimmed);
  if (!Number.isFinite(parsedDate)) return null;
  const delta = Math.max(0, parsedDate - nowMs);
  return {
    delayMs: Math.min(maxAllowedDelayMs, delta),
    clamped: delta > maxAllowedDelayMs,
  };
}

/**
 * Preview series helper used by the Recovery Studio Backoff Laboratory.
 */
export function previewBackoffSeries(
  policy: RetryPolicyConfig,
  seed: number,
): readonly {
  readonly attempt: number;
  readonly cappedDelayMs: number;
  readonly sampledDelayMs: number;
}[] {
  const rng = createSeededRng(seed);
  const out: { attempt: number; cappedDelayMs: number; sampledDelayMs: number }[] = [];
  let prev = policy.baseDelayMs;
  for (let i = 0; i < policy.maxAttempts; i += 1) {
    const res = computeJitteredDelay(i, policy, { rng, previousDelayMs: prev });
    prev = res.delayMs;
    out.push({
      attempt: i + 1,
      cappedDelayMs: res.cappedDelayMs,
      sampledDelayMs: res.delayMs,
    });
  }
  return out;
}
