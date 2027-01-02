import { BoundedMetricCollector } from '@synclab/core';

/**
 * Shared browser-session bounded metric collector (`OBS-001`, `OBS-010`–`OBS-012`).
 * Strictly client-local; never conflated with PostgreSQL or Fastify server telemetry.
 */
export const clientMetricCollector = new BoundedMetricCollector({ maxSeries: 256 });

export interface BrowserStorageObservation {
  readonly status: 'healthy' | 'degraded' | 'unknown' | 'not-configured';
  readonly usedBytes: number | null;
  readonly quotaBytes: number | null;
  readonly usageRatio: number | null;
  readonly persisted: boolean | null;
  readonly opfsSupported: boolean;
  readonly sqliteWorkerSupported: boolean;
  readonly observedAt: string;
  readonly reason: string;
}

/**
 * Safely probes browser origin storage metadata and OPFS/Worker capabilities.
 * Never opens, creates, or mutates any SQLite/OPFS database files.
 */
export async function probeBrowserStorage(): Promise<BrowserStorageObservation> {
  const observedAt = new Date().toISOString();
  const hasWorker = typeof Worker === 'function';
  const hasWasm = typeof WebAssembly === 'object';
  const hasStorageApi = typeof navigator !== 'undefined' && typeof navigator.storage === 'object';
  const opfsSupported =
    hasStorageApi && typeof navigator.storage?.getDirectory === 'function';

  if (!hasStorageApi || typeof navigator.storage?.estimate !== 'function') {
    return {
      status: 'unknown',
      usedBytes: null,
      quotaBytes: null,
      usageRatio: null,
      persisted: null,
      opfsSupported,
      sqliteWorkerSupported: hasWorker && hasWasm && opfsSupported,
      observedAt,
      reason: 'Browser StorageManager API is unavailable in this environment.',
    };
  }

  try {
    const [estimate, persisted] = await Promise.all([
      navigator.storage.estimate(),
      typeof navigator.storage.persisted === 'function'
        ? navigator.storage.persisted().catch(() => null)
        : Promise.resolve(null),
    ]);
    const usedBytes = typeof estimate.usage === 'number' ? estimate.usage : null;
    const quotaBytes = typeof estimate.quota === 'number' && estimate.quota > 0 ? estimate.quota : null;
    const usageRatio =
      usedBytes !== null && quotaBytes !== null ? Math.min(1, usedBytes / quotaBytes) : null;

    const status =
      usageRatio !== null && usageRatio >= 0.9
        ? 'degraded'
        : usedBytes !== null
          ? 'healthy'
          : 'unknown';

    return {
      status,
      usedBytes,
      quotaBytes,
      usageRatio,
      persisted,
      opfsSupported,
      sqliteWorkerSupported: hasWorker && hasWasm && opfsSupported,
      observedAt,
      reason:
        usageRatio !== null && usageRatio >= 0.9
          ? 'Origin storage usage exceeds 90% of browser quota.'
          : usedBytes !== null
            ? opfsSupported
              ? 'Browser origin storage estimate available (OPFS supported).'
              : 'Browser origin storage estimate available (OPFS unsupported).'
            : 'Browser did not report storage usage bytes.',
    };
  } catch {
    return {
      status: 'unknown',
      usedBytes: null,
      quotaBytes: null,
      usageRatio: null,
      persisted: null,
      opfsSupported,
      sqliteWorkerSupported: hasWorker && hasWasm && opfsSupported,
      observedAt,
      reason: 'Failed to read browser StorageManager estimate.',
    };
  }
}

/**
 * Safely records a client-side metric observation without throwing (`OBS-012`).
 */
export function recordClientMetric(
  kind: 'counter' | 'gauge' | 'histogram',
  name: string,
  value: number,
  attributes?: Readonly<Record<string, string>>,
): void {
  try {
    if (kind === 'counter') clientMetricCollector.increment(name, value, attributes);
    else if (kind === 'gauge') clientMetricCollector.setGauge(name, value, attributes);
    else clientMetricCollector.observe(name, value, attributes);
  } catch {
    // Telemetry errors must never disrupt application flows.
  }
}
