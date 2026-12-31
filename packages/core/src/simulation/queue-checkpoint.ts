import type {
  InboxEntryRecord,
  QueueEventRecord,
  QueueLeaseRecord,
  QueueOperationRecord,
} from '../queues/contracts.js';
import type { MemoryQueueStore } from '../queues/memory-queue-store.js';
import {
  SIMULATION_EXPORT_FORMAT_VERSION,
  SIMULATION_MAX_EXPORT_BYTES,
  computeStateChecksum,
  type SimulationExportEnvelope,
} from './contracts.js';

export const QUEUE_SIM_STUDIO_ID = 'queue-studio';
export const QUEUE_SIM_ENGINE_VERSION = '1.0.0';
export const QUEUE_SIM_STATE_SCHEMA_VERSION = 1;

export interface QueueSimulationStatePayload {
  readonly operations: readonly QueueOperationRecord[];
  readonly leases: readonly QueueLeaseRecord[];
  readonly events: readonly QueueEventRecord[];
  readonly inbox: readonly InboxEntryRecord[];
  readonly fencingCounter: number;
  readonly clockIso: string;
  readonly scenarioId: string | null;
  readonly scenarioStepIdx: number;
  readonly lastRecordId: string | null;
  readonly lastRecordRev: number;
  readonly seqCounter: number;
}

export interface SerializedQueueCheckpoint {
  readonly payload: QueueSimulationStatePayload;
  readonly checksum: string;
  readonly engineVersion: string;
  readonly stateSchemaVersion: number;
}

export async function serializeQueueSimulationState(input: {
  readonly qStore: MemoryQueueStore;
  readonly clockIso: string;
  readonly scenarioId: string | null;
  readonly scenarioStepIdx: number;
  readonly lastRecordId: string | null;
  readonly lastRecordRev: number;
  readonly seqCounter: number;
}): Promise<SerializedQueueCheckpoint> {
  const snap = input.qStore.exportSnapshot();
  const payload: QueueSimulationStatePayload = {
    operations: snap.operations,
    leases: snap.leases,
    events: snap.events,
    inbox: snap.inbox,
    fencingCounter: snap.fencingCounter,
    clockIso: input.clockIso,
    scenarioId: input.scenarioId,
    scenarioStepIdx: input.scenarioStepIdx,
    lastRecordId: input.lastRecordId,
    lastRecordRev: input.lastRecordRev,
    seqCounter: input.seqCounter,
  };
  const checksum = await computeStateChecksum(payload);
  return {
    payload,
    checksum,
    engineVersion: QUEUE_SIM_ENGINE_VERSION,
    stateSchemaVersion: QUEUE_SIM_STATE_SCHEMA_VERSION,
  };
}

export type QueueRestoreValidationResult =
  | { readonly ok: true; readonly payload: QueueSimulationStatePayload }
  | { readonly ok: false; readonly code: string; readonly message: string };

export async function validateQueueSimulationCheckpoint(input: {
  readonly stateSchemaVersion: number;
  readonly checksum: string;
  readonly statePayload: unknown;
}): Promise<QueueRestoreValidationResult> {
  if (input.stateSchemaVersion !== QUEUE_SIM_STATE_SCHEMA_VERSION) {
    return {
      ok: false,
      code: 'INCOMPATIBLE_SCHEMA_VERSION',
      message: `Checkpoint schema v${input.stateSchemaVersion} is not compatible with v${QUEUE_SIM_STATE_SCHEMA_VERSION}.`,
    };
  }

  if (
    typeof input.statePayload !== 'object' ||
    input.statePayload === null ||
    Array.isArray(input.statePayload)
  ) {
    return {
      ok: false,
      code: 'INVALID_CHECKPOINT_PAYLOAD',
      message: 'Checkpoint state payload must be an object.',
    };
  }

  const candidate = input.statePayload as Partial<QueueSimulationStatePayload>;
  if (
    !Array.isArray(candidate.operations) ||
    !Array.isArray(candidate.leases) ||
    !Array.isArray(candidate.events) ||
    !Array.isArray(candidate.inbox) ||
    typeof candidate.fencingCounter !== 'number' ||
    typeof candidate.clockIso !== 'string' ||
    Number.isNaN(Date.parse(candidate.clockIso))
  ) {
    return {
      ok: false,
      code: 'INVALID_CHECKPOINT_SHAPE',
      message: 'Checkpoint is missing required queue collections or simulation clock.',
    };
  }

  const computed = await computeStateChecksum(input.statePayload);
  if (computed !== input.checksum) {
    return {
      ok: false,
      code: 'CHECKSUM_MISMATCH',
      message: 'Checkpoint integrity check failed (SHA-256 checksum mismatch).',
    };
  }

  return { ok: true, payload: input.statePayload as QueueSimulationStatePayload };
}

export async function buildQueueSimulationExport(input: {
  readonly name: string;
  readonly description: string | null;
  readonly checkpoint: SerializedQueueCheckpoint;
}): Promise<SimulationExportEnvelope<QueueSimulationStatePayload>> {
  return {
    formatVersion: SIMULATION_EXPORT_FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    studioId: QUEUE_SIM_STUDIO_ID,
    name: input.name.trim() || 'Queue simulation',
    description: input.description?.trim() || null,
    scenarioId: input.checkpoint.payload.scenarioId,
    engineVersion: input.checkpoint.engineVersion,
    stateSchemaVersion: input.checkpoint.stateSchemaVersion,
    simulationClockIso: input.checkpoint.payload.clockIso,
    checksum: input.checkpoint.checksum,
    config: {},
    statePayload: input.checkpoint.payload,
  };
}

export async function parseQueueSimulationImport(rawJson: string): Promise<
  | {
      readonly ok: true;
      readonly envelope: SimulationExportEnvelope<QueueSimulationStatePayload>;
    }
  | { readonly ok: false; readonly code: string; readonly message: string }
> {
  if (new TextEncoder().encode(rawJson).byteLength > SIMULATION_MAX_EXPORT_BYTES) {
    return {
      ok: false,
      code: 'IMPORT_TOO_LARGE',
      message: 'Import file exceeds the 512 KiB maximum size limit.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      code: 'INVALID_JSON',
      message: 'Import file is not valid JSON.',
    };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      code: 'INVALID_ENVELOPE',
      message: 'Import file must contain a simulation export object.',
    };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj['formatVersion'] !== SIMULATION_EXPORT_FORMAT_VERSION) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT_VERSION',
      message: `Unsupported export format version: ${String(obj['formatVersion'])}.`,
    };
  }
  if (obj['studioId'] !== QUEUE_SIM_STUDIO_ID) {
    return {
      ok: false,
      code: 'STUDIO_MISMATCH',
      message: `Export belongs to studio "${String(obj['studioId'])}", not "${QUEUE_SIM_STUDIO_ID}".`,
    };
  }
  if (typeof obj['checksum'] !== 'string' || typeof obj['stateSchemaVersion'] !== 'number') {
    return {
      ok: false,
      code: 'INVALID_ENVELOPE',
      message: 'Import file is missing checksum or stateSchemaVersion metadata.',
    };
  }

  const validated = await validateQueueSimulationCheckpoint({
    stateSchemaVersion: obj['stateSchemaVersion'],
    checksum: obj['checksum'],
    statePayload: obj['statePayload'],
  });
  if (!validated.ok) return validated;

  // Deliberately strip any foreign workspace/project/account identifiers from imported files.
  return {
    ok: true,
    envelope: {
      formatVersion: SIMULATION_EXPORT_FORMAT_VERSION,
      exportedAt:
        typeof obj['exportedAt'] === 'string' ? obj['exportedAt'] : new Date().toISOString(),
      studioId: QUEUE_SIM_STUDIO_ID,
      name:
        typeof obj['name'] === 'string' && obj['name'].trim()
          ? obj['name'].trim().slice(0, 80)
          : 'Imported queue simulation',
      description: typeof obj['description'] === 'string' ? obj['description'].slice(0, 300) : null,
      scenarioId: typeof obj['scenarioId'] === 'string' ? obj['scenarioId'] : null,
      engineVersion:
        typeof obj['engineVersion'] === 'string' ? obj['engineVersion'] : QUEUE_SIM_ENGINE_VERSION,
      stateSchemaVersion: obj['stateSchemaVersion'],
      simulationClockIso: validated.payload.clockIso,
      checksum: obj['checksum'],
      config: {},
      statePayload: validated.payload,
    },
  };
}
