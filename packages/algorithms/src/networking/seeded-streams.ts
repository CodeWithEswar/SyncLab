import { createSeededRng } from '../scheduling/backoff.js';

/**
 * Derives a deterministic 32-bit unsigned seed from hierarchical stream labels
 * using FNV-1a hashing so each `(seed, deviceId, direction, category)` gets an
 * independent Mulberry32 PRNG stream (`NET-013`).
 *
 * SECURITY: NEVER use simulation PRNG streams for tokens, IDs, or credentials (`NET-014`).
 */
export function deriveStreamSeed(baseSeed: string, ...parts: readonly string[]): number {
  const input = [baseSeed, ...parts].join('\u0000');
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createIsolatedRandomStream(
  baseSeed: string,
  deviceId: string,
  direction: 'outbound' | 'inbound',
  faultCategory: string,
): () => number {
  const derived = deriveStreamSeed(baseSeed, deviceId, direction, faultCategory);
  return createSeededRng(derived);
}

/**
 * Evaluates a bounded Bernoulli trial (`0 <= probability <= 1`).
 * `0` never fires; `1` always fires.
 */
export function sampleBernoulli(probability: number, rng: () => number): boolean {
  if (!Number.isFinite(probability) || probability < 0 || probability > 1) {
    throw new Error(`Invalid probability (${probability}); expected value in [0, 1].`);
  }
  if (probability === 0) return false;
  if (probability === 1) return true;
  return rng() < probability;
}

/**
 * Computes nonnegative uniform jittered delay: `max(0, baseLatencyMs + uniform(-jitterMs, +jitterMs))`.
 */
export function sampleUniformJitteredDelayMs(
  baseLatencyMs: number,
  jitterMs: number,
  rng: () => number,
): number {
  if (!Number.isFinite(baseLatencyMs) || baseLatencyMs < 0) {
    throw new Error(`Invalid baseLatencyMs (${baseLatencyMs}); must be >= 0.`);
  }
  if (!Number.isFinite(jitterMs) || jitterMs < 0) {
    throw new Error(`Invalid jitterMs (${jitterMs}); must be >= 0.`);
  }
  if (jitterMs === 0) return Math.round(baseLatencyMs);
  const offset = (rng() * 2 - 1) * jitterMs;
  return Math.max(0, Math.round(baseLatencyMs + offset));
}
