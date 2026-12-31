import type { MutationContext } from '../mutations/types.js';

export const SIMULATION_PERSISTENCE_MODES = ['temporary', 'local', 'cloud'] as const;
export type SimulationPersistenceMode = (typeof SIMULATION_PERSISTENCE_MODES)[number];

export const SIMULATION_SESSION_STATUSES = [
  'idle',
  'running',
  'paused',
  'completed',
  'failed',
  'archived',
] as const;
export type SimulationSessionStatus = (typeof SIMULATION_SESSION_STATUSES)[number];

export type SimulationSaveStatus =
  | 'temporary'
  | 'saving_local'
  | 'saved_local'
  | 'sync_pending'
  | 'syncing'
  | 'saved_cloud'
  | 'offline'
  | 'save_failed'
  | 'conflict';

export const SIMULATION_EXPORT_FORMAT_VERSION = 1;
export const SIMULATION_MAX_EXPORT_BYTES = 512 * 1024; // 512 KiB

export interface SimulationScopeKey {
  readonly accountId: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly studioId: string;
}

export interface SimulationSessionRecord {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly studioId: string;
  readonly name: string;
  readonly description: string | null;
  readonly scenarioId: string | null;
  readonly persistenceMode: SimulationPersistenceMode;
  readonly status: SimulationSessionStatus;
  readonly engineVersion: string;
  readonly stateSchemaVersion: number;
  readonly revision: number;
  readonly config: Readonly<Record<string, unknown>>;
  readonly latestCheckpointSeq: number;
  readonly createdBy: string;
  readonly updatedBy: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
}

export interface SimulationCheckpointRecord<TState = unknown> {
  readonly id: string;
  readonly sessionId: string;
  readonly sequenceNumber: number;
  readonly simulationClockIso: string;
  readonly engineVersion: string;
  readonly stateSchemaVersion: number;
  readonly checksum: string;
  readonly statePayload: TState;
  readonly createdAt: string;
}

export interface SimulationExportEnvelope<TState = unknown> {
  readonly formatVersion: number;
  readonly exportedAt: string;
  readonly studioId: string;
  readonly name: string;
  readonly description: string | null;
  readonly scenarioId: string | null;
  readonly engineVersion: string;
  readonly stateSchemaVersion: number;
  readonly simulationClockIso: string;
  readonly checksum: string;
  readonly config: Readonly<Record<string, unknown>>;
  readonly statePayload: TState;
}

export interface SimulationPersistenceResult<T> {
  readonly ok: boolean;
  readonly value?: T;
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

/**
 * Computes a lowercase 64-hex SHA-256 digest of a canonical JSON value.
 * Uses Web Crypto in browsers/Node 20+.
 */
export async function computeStateChecksum(payload: unknown): Promise<string> {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function buildSimulationNamespace(scope: SimulationScopeKey): string {
  return [
    'sim',
    scope.accountId || 'guest',
    scope.workspaceId || 'local',
    scope.projectId || 'default',
    scope.studioId,
  ].join(':');
}

export function contextToSimulationScope(
  ctx: MutationContext,
  studioId: string,
): SimulationScopeKey {
  return {
    accountId: ctx.isGuest ? 'guest-local' : ctx.accountId,
    workspaceId: ctx.workspaceId,
    projectId: ctx.projectId,
    studioId,
  };
}
