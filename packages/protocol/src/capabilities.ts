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
];

export const PLANNED_SERVER_CAPABILITIES: readonly ProtocolCapability[] = [
  'push-batch',
  'incremental-pull',
  'checkpoint-acknowledgement',
  'tombstones',
  'conflict-reporting',
  'manual-conflict-resolution',
  'crdt-operations',
  'compression',
];

export interface CapabilityDescriptor {
  readonly capability: ProtocolCapability;
  readonly status: 'implemented' | 'planned';
  readonly phase: string;
}

export const CAPABILITY_REGISTRY: readonly CapabilityDescriptor[] = [
  { capability: 'protocol-validation', status: 'implemented', phase: 'Phase 08' },
  { capability: 'operation-fingerprints', status: 'implemented', phase: 'Phase 08' },
  { capability: 'push-batch', status: 'planned', phase: 'Phase 11' },
  { capability: 'incremental-pull', status: 'planned', phase: 'Phase 12' },
  { capability: 'checkpoint-acknowledgement', status: 'planned', phase: 'Phase 12' },
  { capability: 'tombstones', status: 'planned', phase: 'Phase 09–12' },
  { capability: 'conflict-reporting', status: 'planned', phase: 'Phase 17' },
  { capability: 'manual-conflict-resolution', status: 'planned', phase: 'Phase 18' },
  { capability: 'crdt-operations', status: 'planned', phase: 'Phase 19' },
  { capability: 'compression', status: 'planned', phase: 'Future phase' },
];
