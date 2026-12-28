/**
 * Wire protocol version constants and negotiation helpers (PRO-001, PRO-007, PRO-021).
 * Independent of SDK version, app version, DB migration version, and record revisions.
 */
export const PROTOCOL_VERSION = 1 as const;
export const MIN_SUPPORTED_PROTOCOL_VERSION = 1 as const;
export const SUPPORTED_PROTOCOL_VERSIONS = [1] as const;

export type SupportedProtocolVersion = (typeof SUPPORTED_PROTOCOL_VERSIONS)[number];

export interface ProtocolVersionMetadata {
  readonly version: number;
  readonly status: 'active' | 'deprecated' | 'unsupported';
  readonly updateSemantics: 'full-replacement';
  readonly notes: string;
}

export const PROTOCOL_COMPATIBILITY_MATRIX: readonly ProtocolVersionMetadata[] = [
  {
    version: 1,
    status: 'active',
    updateSemantics: 'full-replacement',
    notes:
      'Initial operation-based protocol: versioned envelopes, RFC 8785 canonical JSON, SHA-256 fingerprints, decimal-string revisions.',
  },
];

export function isSupportedProtocolVersion(version: number): version is SupportedProtocolVersion {
  return (SUPPORTED_PROTOCOL_VERSIONS as readonly number[]).includes(version);
}

/**
 * Selects the highest mutually supported protocol version.
 * Returns null if no compatible version exists.
 */
export function negotiateProtocolVersion(
  clientSupported: readonly number[],
): SupportedProtocolVersion | null {
  const compatible = clientSupported
    .filter(
      (v): v is SupportedProtocolVersion => Number.isInteger(v) && isSupportedProtocolVersion(v),
    )
    .sort((a, b) => b - a);
  return compatible[0] ?? null;
}
