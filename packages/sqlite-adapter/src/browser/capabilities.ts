import type { BrowserStorageCapabilities, StorageQuotaInfo } from '@synclab/storage-contracts';

/**
 * Runtime feature detection without browser user-agent sniffing (OFF-009).
 */
export async function detectBrowserStorageCapabilities(): Promise<BrowserStorageCapabilities> {
  const hasGlobal = typeof globalThis !== 'undefined';
  const nav = hasGlobal && 'navigator' in globalThis ? globalThis.navigator : undefined;

  const wasm =
    hasGlobal && typeof WebAssembly === 'object' && typeof WebAssembly.compile === 'function';
  const workers = hasGlobal && typeof Worker === 'function';
  const indexedDb = hasGlobal && typeof indexedDB !== 'undefined';
  const webLocks = Boolean(nav && 'locks' in nav && typeof nav.locks?.request === 'function');
  const broadcastChannel = hasGlobal && typeof BroadcastChannel === 'function';
  const crossOriginIsolated = Boolean(hasGlobal && globalThis.crossOriginIsolated === true);

  let opfs = false;
  if (nav && 'storage' in nav && typeof nav.storage?.getDirectory === 'function') {
    opfs = true;
  }

  let persistentStorage: boolean | 'unknown' = 'unknown';
  if (nav && 'storage' in nav && typeof nav.storage?.persisted === 'function') {
    try {
      persistentStorage = await nav.storage.persisted();
    } catch {
      persistentStorage = 'unknown';
    }
  }

  return {
    wasm,
    workers,
    opfs,
    indexedDb,
    webLocks,
    broadcastChannel,
    crossOriginIsolated,
    persistentStorage,
  };
}

/**
 * Reports actual origin-wide storage estimate when supported (OFF-021).
 * Never fabricates per-database sizes or quota values.
 */
export async function queryStorageQuota(): Promise<StorageQuotaInfo> {
  const checkedAt = new Date().toISOString();
  const nav =
    typeof globalThis !== 'undefined' && 'navigator' in globalThis
      ? globalThis.navigator
      : undefined;

  if (!nav || !('storage' in nav) || typeof nav.storage?.estimate !== 'function') {
    return {
      usageBytes: null,
      quotaBytes: null,
      persisted: 'unknown',
      scope: 'unavailable',
      checkedAt,
    };
  }

  try {
    const estimate = await nav.storage.estimate();
    let persisted: boolean | 'unknown' = 'unknown';
    if (typeof nav.storage.persisted === 'function') {
      try {
        persisted = await nav.storage.persisted();
      } catch {
        persisted = 'unknown';
      }
    }
    return {
      usageBytes: typeof estimate.usage === 'number' ? estimate.usage : null,
      quotaBytes: typeof estimate.quota === 'number' ? estimate.quota : null,
      persisted,
      scope: 'origin',
      checkedAt,
    };
  } catch {
    return {
      usageBytes: null,
      quotaBytes: null,
      persisted: 'unknown',
      scope: 'unavailable',
      checkedAt,
    };
  }
}
