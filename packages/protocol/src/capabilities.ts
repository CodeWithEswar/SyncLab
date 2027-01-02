import { z } from 'zod';

export const PROTOCOL_CAPABILITIES = [
  'protocol-validation',
  'operation-fingerprints',
  'push-batch',
  'incremental-pull',
  'checkpoint-acknowledgement',
  'tombstones',
  'conflict-reporting',
  'manual-conflict-resolution',
  'crdt-operations',
  'compression',
] as const;

export type ProtocolCapability = (typeof PROTOCOL_CAPABILITIES)[number];

export const protocolCapabilitySchema = z.enum(PROTOCOL_CAPABILITIES);

/**
 * Only advertise capabilities that are genuinely implemented and verified (PRO-026).
 */
export const IMPLEMENTED_SERVER_CAPABILITIES: readonly ProtocolCapability[] = [
  'protocol-validation',
  'operation-fingerprints',
  'push-batch',
  'incremental-pull',
  'checkpoint-acknowledgement',
  'tombstones',
  'conflict-reporting',
  'manual-conflict-resolution',
  'crdt-operations',
  'compression',
];

export const PLANNED_SERVER_CAPABILITIES: readonly ProtocolCapability[] = [];

export type CapabilityAvailability =
  | 'available'
  | 'experimental'
  | 'disabled'
  | 'unsupported'
  | 'unavailable'
  | 'unknown';

export interface CapabilityDescriptor {
  readonly capability: ProtocolCapability;
  readonly displayName: string;
  readonly description: string;
  /** Backwards-compatible status field consumed by existing API/clients. */
  readonly status: 'implemented' | 'planned';
  /** Runtime/product availability state independent of development roadmap phases. */
  readonly availability: CapabilityAvailability;
  readonly clientSupport: boolean;
  readonly serverSupport: boolean;
  readonly moduleLabel: string;
  readonly moduleRoute: string;
  readonly availabilityNote: string;
  /** @deprecated Internal historical metadata only; never display to end users. */
  readonly phase: string;
}

export const CAPABILITY_REGISTRY: readonly CapabilityDescriptor[] = [
  {
    capability: 'protocol-validation',
    displayName: 'Protocol validation',
    description: 'Runtime schema, byte-limit, and scope validation.',
    status: 'implemented',
    availability: 'available',
    clientSupport: true,
    serverSupport: true,
    moduleLabel: 'Protocol',
    moduleRoute: '/protocol',
    availabilityNote: 'Shared Zod validators run in both browser and Fastify API.',
    phase: 'Phase 08',
  },
  {
    capability: 'operation-fingerprints',
    displayName: 'Operation fingerprints',
    description: 'Canonicalization and deterministic SHA-256 hashing.',
    status: 'implemented',
    availability: 'available',
    clientSupport: true,
    serverSupport: true,
    moduleLabel: 'Protocol',
    moduleRoute: '/protocol',
    availabilityNote: 'RFC 8785 canonical JSON and Web Crypto SHA-256 match across runtimes.',
    phase: 'Phase 08',
  },
  {
    capability: 'push-batch',
    displayName: 'Batch push',
    description: 'Durable operation dispatch and authoritative receipts.',
    status: 'implemented',
    availability: 'available',
    clientSupport: true,
    serverSupport: true,
    moduleLabel: 'Synchronization',
    moduleRoute: '/sync',
    availabilityNote: 'Backed by POST /v1/sync/push with idempotent receipt persistence.',
    phase: 'Phase 11',
  },
  {
    capability: 'incremental-pull',
    displayName: 'Incremental pull',
    description: 'Cursor-based change-log synchronization.',
    status: 'implemented',
    availability: 'available',
    clientSupport: true,
    serverSupport: true,
    moduleLabel: 'Synchronization',
    moduleRoute: '/sync',
    availabilityNote: 'Backed by POST /v1/sync/pull using scoped commit-ordered cursors.',
    phase: 'Phase 12',
  },
  {
    capability: 'checkpoint-acknowledgement',
    displayName: 'Checkpoint acknowledgement',
    description: 'Durable monotonic replica progress tracking.',
    status: 'implemented',
    availability: 'available',
    clientSupport: true,
    serverSupport: true,
    moduleLabel: 'Local Storage',
    moduleRoute: '/storage',
    availabilityNote: 'Backed by POST /v1/sync/checkpoint after durable local commit.',
    phase: 'Phase 12',
  },
  {
    capability: 'tombstones',
    displayName: 'Tombstones',
    description: 'Distributed deletion propagation and resurrection protection.',
    status: 'implemented',
    availability: 'available',
    clientSupport: true,
    serverSupport: true,
    moduleLabel: 'Data Foundation',
    moduleRoute: '/datasets',
    availabilityNote: 'Soft-delete tombstones propagate via change log and conflict checks.',
    phase: 'Phase 09–12',
  },
  {
    capability: 'conflict-reporting',
    displayName: 'Conflict reporting',
    description: 'Concurrent modification and stale-base detection.',
    status: 'implemented',
    availability: 'available',
    clientSupport: true,
    serverSupport: true,
    moduleLabel: 'Conflicts',
    moduleRoute: '/conflicts',
    availabilityNote: 'Backed by GET /v1/projects/:projectId/conflicts and realtime events.',
    phase: 'Phase 17',
  },
  {
    capability: 'manual-conflict-resolution',
    displayName: 'Manual conflict resolution',
    description: 'Validated atomic resolution workflows with stale guards.',
    status: 'implemented',
    availability: 'available',
    clientSupport: true,
    serverSupport: true,
    moduleLabel: 'Conflicts',
    moduleRoute: '/conflicts',
    availabilityNote: 'Backed by POST /v1/projects/:projectId/conflicts/:conflictId/resolve.',
    phase: 'Phase 18',
  },
  {
    capability: 'crdt-operations',
    displayName: 'CRDT state merge',
    description: 'Compute a deterministic join of two compatible states without committing a project mutation.',
    status: 'implemented',
    availability: 'available',
    clientSupport: true,
    serverSupport: true,
    moduleLabel: 'CRDT Studio',
    moduleRoute: '/crdt',
    availabilityNote:
      'POST /v1/protocol/crdt/merge computes a state-based preview. Durable CRDT push and pull are unavailable.',
    phase: 'Phase 19',
  },
  {
    capability: 'compression',
    displayName: 'Compression',
    description: 'Negotiated gzip payload compression with bounded decompression.',
    status: 'implemented',
    availability: 'available',
    clientSupport: true,
    serverSupport: true,
    moduleLabel: 'Protocol',
    moduleRoute: '/protocol',
    availabilityNote:
      'Web CompressionStream gzip codec with streaming 1 MiB zip-bomb guard and POST /v1/protocol/decompress.',
    phase: 'Implemented',
  },
];
