import {
  G_COUNTER_V1,
  PN_COUNTER_V1,
  canonicalizeStateValue,
  createSeededRng,
  sha256HexUtf8,
} from '@synclab/algorithms';
import { DATASET_LIMITS, type DomainType } from './contracts.js';

export const SYNTHETIC_GENERATOR_ID = 'synclab-seeded-generator' as const;
export const SYNTHETIC_GENERATOR_VERSION = 1 as const;

export interface SyntheticGenerationConfig {
  readonly domainType: DomainType;
  readonly seed: string;
  readonly count: number;
  readonly schemaVersion: number;
  /** Generate a typed counter field instead of the legacy numeric display example. */
  readonly counterType?: 'g-counter' | 'pn-counter';
  readonly includeEdgeCases?: boolean;
  readonly nullFrequency?: number; // 0..0.5
}

export interface SyntheticGenerationResult<T = Record<string, unknown>> {
  readonly generatorId: typeof SYNTHETIC_GENERATOR_ID;
  readonly generatorVersion: typeof SYNTHETIC_GENERATOR_VERSION;
  readonly seed: string;
  readonly schemaVersion: number;
  readonly configFingerprint: string;
  readonly requestedCount: number;
  readonly actualCount: number;
  readonly executionMode: 'deterministic_synthetic';
  readonly records: readonly T[];
}

const CATEGORIES = ['hardware', 'storage', 'networking', 'sensors', 'optics'] as const;
const PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done'] as const;
const ORGANIZATIONS = [
  'Northwind Lab',
  'Contoso Systems',
  'Fabrikam Telemetry',
  'Tailspin Cloud',
] as const;
const FIRST_NAMES = ['Aarav', 'Maya', 'Kenji', 'Sofia', 'Liam', 'Nadia'] as const;
const LAST_NAMES = ['Patel', 'Chen', 'Sato', 'Ramos', 'Okafor', 'Lind'] as const;

function hashSeedToUint32(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function deterministicUuid(rng: () => number): string {
  const hex = (len: number): string => {
    let out = '';
    for (let i = 0; i < len; i += 1) {
      out += Math.floor(rng() * 16).toString(16);
    }
    return out;
  };
  return `${hex(8)}-${hex(4)}-4${hex(3)}-a${hex(3)}-${hex(12)}`;
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  const idx = Math.floor(rng() * items.length);
  return items[idx] ?? (items[0] as T);
}

/**
 * Deterministic seeded synthetic data generator reusing `@synclab/algorithms`'s `createSeededRng`.
 * Strictly uses synthetic reserved `@example.invalid` email domains (`DATA-020`, `DATA-021`).
 * Never generates authentication credentials or real personal data.
 */
export async function generateSyntheticDataset(
  config: SyntheticGenerationConfig,
): Promise<SyntheticGenerationResult<Record<string, unknown>>> {
  if (
    config.counterType !== undefined &&
    (config.domainType !== 'distributed-counter' ||
      !['g-counter', 'pn-counter'].includes(config.counterType))
  ) {
    throw new Error('Invalid distributed counter configuration.');
  }
  const safeCount = Math.max(
    0,
    Math.min(Math.floor(config.count), DATASET_LIMITS.maxSyntheticRecordsPerRun),
  );
  const nullFreq = Math.max(0, Math.min(config.nullFrequency ?? 0, 0.5));
  const rng = createSeededRng(hashSeedToUint32(`${config.domainType}:${config.seed}`));
  const records: Record<string, unknown>[] = [];

  for (let i = 0; i < safeCount; i += 1) {
    const id = deterministicUuid(rng);
    const isEdge = Boolean(config.includeEdgeCases && i === safeCount - 1);

    switch (config.domainType) {
      case 'inventory':
        records.push({
          id,
          sku: `SKU-${String(i + 1).padStart(5, '0')}`,
          name: isEdge ? 'Edge Sensor — Unicode Ωαβ' : `${pick(rng, CATEGORIES)} Unit ${i + 1}`,
          category: pick(rng, CATEGORIES),
          unit: 'unit',
          active: true,
          openingQty: isEdge ? 0 : Math.floor(rng() * 500) + 10,
          origin: 'synthetic',
        });
        break;
      case 'financial-ledger': {
        const amountMinor = String((Math.floor(rng() * 500) + 1) * 100);
        records.push({
          id,
          accountCode: `ACC-${1000 + i}`,
          name: isEdge ? 'Clearing Account (₹/€/¥)' : `Synthetic Account ${i + 1}`,
          currency: i % 3 === 0 ? 'INR' : i % 3 === 1 ? 'USD' : 'JPY',
          balanceMinor: i % 3 === 2 ? String(Math.floor(rng() * 50_000)) : amountMinor,
          accountKind: i % 2 === 0 ? 'asset' : 'liability',
          origin: 'synthetic',
        });
        break;
      }
      case 'task-management':
        records.push({
          id,
          title: isEdge ? 'Boundary Task — vérify UTF-8 🚀' : `Verify replica task #${i + 1}`,
          description:
            rng() < nullFreq ? null : `Synthetic task generated from seed ${config.seed}.`,
          status: pick(rng, TASK_STATUSES),
          priority: pick(rng, PRIORITIES),
          assignee: rng() < nullFreq ? null : `${pick(rng, FIRST_NAMES)} ${pick(rng, LAST_NAMES)}`,
          tags: [pick(rng, CATEGORIES)],
          completed: rng() > 0.75,
          origin: 'synthetic',
        });
        break;
      case 'notes':
        records.push({
          id,
          title: isEdge ? 'Long Unicode Note — ΔΣΦ' : `Engineering Note ${i + 1}`,
          body: `Offline replication note #${i + 1} (seed ${config.seed}).`,
          tags: ['lab', pick(rng, CATEGORIES)],
          origin: 'synthetic',
        });
        break;
      case 'contacts': {
        const first = pick(rng, FIRST_NAMES);
        const last = pick(rng, LAST_NAMES);
        const handle = `${first.toLowerCase()}.${last.toLowerCase()}.${i + 1}`;
        records.push({
          id,
          displayName: `${first} ${last}`,
          // Strictly reserved RFC 2606/6761 synthetic domain (`DATA-021`).
          email: `${handle}@example.invalid`,
          phone: `+000-555-${String(1000 + (i % 9000))}`,
          organization: pick(rng, ORGANIZATIONS),
          labels: ['synthetic'],
          notes: rng() < nullFreq ? null : 'Synthetic directory record.',
          origin: 'synthetic',
        });
        break;
      }
      case 'distributed-counter':
        if (config.counterType) {
          const counts = {
            alpha: String(1 + Math.floor(rng() * 99)),
            beta: String(1 + Math.floor(rng() * 99)),
          };
          const state =
            config.counterType === 'g-counter'
              ? G_COUNTER_V1.validate({ counts })
              : PN_COUNTER_V1.validate({
                  positive: { counts },
                  negative: { counts: { beta: String(1 + Math.floor(rng() * 99)) } },
                });
          records.push({
            id,
            counter: { crdtType: config.counterType, crdtVersion: 1, stateFormatVersion: 1, state },
          });
          break;
        }
        records.push({
          id,
          counterName: `metric_${i + 1}`,
          crdtType: i % 2 === 0 ? 'g_counter_v1' : 'pn_counter_v1',
          replicaAlpha: Math.floor(rng() * 100),
          replicaBeta: Math.floor(rng() * 100),
          origin: 'synthetic',
        });
        break;
      case 'generic':
        records.push({
          id,
          label: isEdge ? 'Edge Label — Ω' : `Record ${i + 1}`,
          value: Math.floor(rng() * 1000),
          origin: 'synthetic',
        });
        break;
    }
  }

  const configFingerprint = await sha256HexUtf8(
    canonicalizeStateValue({
      generatorId: SYNTHETIC_GENERATOR_ID,
      generatorVersion: SYNTHETIC_GENERATOR_VERSION,
      domainType: config.domainType,
      seed: config.seed,
      count: safeCount,
      schemaVersion: config.schemaVersion,
      includeEdgeCases: Boolean(config.includeEdgeCases),
      nullFrequency: nullFreq,
      ...(config.counterType ? { counterType: config.counterType } : {}),
    }),
  );

  return {
    generatorId: SYNTHETIC_GENERATOR_ID,
    generatorVersion: SYNTHETIC_GENERATOR_VERSION,
    seed: config.seed,
    schemaVersion: config.schemaVersion,
    configFingerprint,
    requestedCount: config.count,
    actualCount: records.length,
    executionMode: 'deterministic_synthetic',
    records,
  };
}
