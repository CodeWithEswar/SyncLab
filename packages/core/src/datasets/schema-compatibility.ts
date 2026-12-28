import type {
  CollectionSchemaV1,
  DatasetRecord,
  MigrationTransform,
  SchemaCompatibilityClass,
  SchemaCompatibilityFinding,
  SchemaCompatibilityReport,
  SchemaMigrationPlan,
} from './contracts.js';
import { validateRecordAgainstSchema } from './schema-registry.js';

const COMPATIBILITY_RANK: Readonly<Record<SchemaCompatibilityClass, number>> = {
  compatible: 0,
  compatible_with_defaults: 1,
  requires_migration: 2,
  requires_manual_review: 3,
  breaking: 4,
  unsupported: 5,
};

function escalate(
  current: SchemaCompatibilityClass,
  next: SchemaCompatibilityClass,
): SchemaCompatibilityClass {
  return COMPATIBILITY_RANK[next] > COMPATIBILITY_RANK[current] ? next : current;
}

/**
 * Classifies compatibility between two declarative schema versions (`DATA-006`, `DATA-007`).
 * Prevents silent reinterpretation of CRDT state or incompatible monetary/numeric changes.
 */
export function analyzeSchemaCompatibility(
  fromSchema: CollectionSchemaV1,
  toSchema: CollectionSchemaV1,
): SchemaCompatibilityReport {
  const findings: SchemaCompatibilityFinding[] = [];
  let overall: SchemaCompatibilityClass = 'compatible';

  const fromFields = new Map(fromSchema.fields.map((f) => [f.name, f]));
  const toFields = new Map(toSchema.fields.map((f) => [f.name, f]));

  for (const [name, next] of toFields) {
    const prev = fromFields.get(name);
    if (!prev) {
      if (next.required && next.defaultValue === undefined) {
        overall = escalate(overall, 'breaking');
        findings.push({
          fieldName: name,
          classification: 'breaking',
          reason: 'Added required field without a validated default value.',
          recommendedAction:
            'Make optional, supply a validated default, or plan explicit migration.',
        });
      } else if (next.required && next.defaultValue !== undefined) {
        overall = escalate(overall, 'compatible_with_defaults');
        findings.push({
          fieldName: name,
          classification: 'compatible_with_defaults',
          reason: 'Added required field with a declared default value.',
          recommendedAction: 'Backfill missing values via linked migration operations.',
        });
      } else {
        findings.push({
          fieldName: name,
          classification: 'compatible',
          reason: 'Added optional field.',
          recommendedAction: 'No destructive migration required.',
        });
      }
      continue;
    }

    if (prev.type !== next.type) {
      const isCrdtChange = prev.type.startsWith('crdt_') || next.type.startsWith('crdt_');
      const isMonetaryChange = prev.type === 'monetary' || next.type === 'monetary';
      if (isCrdtChange) {
        overall = escalate(overall, 'unsupported');
        findings.push({
          fieldName: name,
          classification: 'unsupported',
          reason: `Cannot reinterpret CRDT field type from ${prev.type} to ${next.type}.`,
          recommendedAction: 'Create a new field name with explicit state conversion.',
        });
      } else if (isMonetaryChange) {
        overall = escalate(overall, 'requires_manual_review');
        findings.push({
          fieldName: name,
          classification: 'requires_manual_review',
          reason: `Changing ${prev.type} to ${next.type} alters monetary precision/currency semantics.`,
          recommendedAction: 'Require manual review and explicit currency-scale conversion.',
        });
      } else if (prev.type === 'string' && next.type === 'long_text') {
        findings.push({
          fieldName: name,
          classification: 'compatible',
          reason: 'Widened string field to long_text.',
          recommendedAction: 'Safe widening change.',
        });
      } else {
        overall = escalate(overall, 'requires_migration');
        findings.push({
          fieldName: name,
          classification: 'requires_migration',
          reason: `Field type changed from ${prev.type} to ${next.type}.`,
          recommendedAction: 'Provide declarative type conversion transform before publish.',
        });
      }
    }

    if (!prev.required && next.required) {
      overall = escalate(overall, 'requires_migration');
      findings.push({
        fieldName: name,
        classification: 'requires_migration',
        reason: 'Optional field tightened to required.',
        recommendedAction: 'Backfill null/missing records before enforcing.',
      });
    }
  }

  for (const [name, prev] of fromFields) {
    if (!toFields.has(name)) {
      const cls: SchemaCompatibilityClass = prev.required ? 'breaking' : 'requires_migration';
      overall = escalate(overall, cls);
      findings.push({
        fieldName: name,
        classification: cls,
        reason: prev.required
          ? 'Removed previously required field.'
          : 'Removed optional field; historical records still carry values.',
        recommendedAction:
          'Prefer deprecating field first so offline v-old operations remain valid.',
      });
    }
  }

  return {
    collectionId: fromSchema.collectionId,
    fromVersion: fromSchema.schemaVersion,
    toVersion: toSchema.schemaVersion,
    overall,
    findings,
  };
}

/**
 * Generates a declarative, non-destructive migration plan preview (`DATA-006`, `DATA-029`).
 * Never executes arbitrary user code or rewrites queued operation fingerprints.
 */
export function planSchemaMigration(input: {
  readonly planId: string;
  readonly fromSchema: CollectionSchemaV1;
  readonly toSchema: CollectionSchemaV1;
  readonly transforms: readonly MigrationTransform[];
  readonly existingRecords: readonly DatasetRecord[];
  readonly pendingOperationCount: number;
}): SchemaMigrationPlan {
  const compatibility = analyzeSchemaCompatibility(input.fromSchema, input.toSchema);
  let invalidRecordCount = 0;

  for (const rec of input.existingRecords) {
    if (rec.deletedAt !== null) continue;
    const check = validateRecordAgainstSchema(input.toSchema, rec.payload, {
      allowUnknownFields: false,
    });
    if (!check.valid) invalidRecordCount += 1;
  }

  const recoveryActions: string[] = [
    'Keep prior published schema version readable for offline devices.',
    'Validate pending old-version operations against original schemaVersion without rewriting fingerprints.',
  ];
  if (invalidRecordCount > 0) {
    recoveryActions.push(
      `Transform or backfill ${invalidRecordCount} incompatible active records via linked migration operations.`,
    );
  }
  if (input.pendingOperationCount > 0) {
    recoveryActions.push(
      `Preserve ${input.pendingOperationCount} pending outbox operations verbatim for explicit reconciliation.`,
    );
  }

  return {
    planId: input.planId,
    collectionId: input.fromSchema.collectionId,
    fromVersion: input.fromSchema.schemaVersion,
    toVersion: input.toSchema.schemaVersion,
    transforms: input.transforms,
    compatibility,
    affectedRecordCount: input.existingRecords.filter((r) => r.deletedAt === null).length,
    invalidRecordCount,
    pendingOperationCount: input.pendingOperationCount,
    preservesPendingOperations: true,
    preservesOperationFingerprints: true,
    recoveryActions,
    estimatedDurationMs: Math.max(1, Math.ceil(input.existingRecords.length * 0.05)),
  };
}
