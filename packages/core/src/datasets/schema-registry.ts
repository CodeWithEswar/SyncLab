import { G_COUNTER_V1, PN_COUNTER_V1 } from '@synclab/algorithms';
import {
  DATASET_LIMITS,
  FORBIDDEN_PROTOTYPE_KEYS,
  type CollectionSchemaV1,
  type FieldDefinition,
  type ValidationIssue,
  type ValidationOutcome,
} from './contracts.js';

const FIELD_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const ISO_DATETIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const EXACT_DECIMAL_PATTERN = /^-?\d+(?:\.\d{1,12})?$/;
const MINOR_UNIT_PATTERN = /^-?\d{1,30}$/;
const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;
const SKU_PATTERN = /^[A-Z0-9][A-Z0-9_-]{1,39}$/;
const SYNTHETIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function hasForbiddenKeysDeep(
  value: unknown,
  depth: number,
  issues: ValidationIssue[],
  path: string,
): void {
  if (depth > DATASET_LIMITS.maxNestingDepth + 2) {
    issues.push({
      path,
      code: 'MAX_DEPTH_EXCEEDED',
      message: `Object nesting exceeds maximum depth of ${DATASET_LIMITS.maxNestingDepth}.`,
    });
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > DATASET_LIMITS.maxArrayLength) {
      issues.push({
        path,
        code: 'MAX_ARRAY_LENGTH_EXCEEDED',
        message: `Array length exceeds limit of ${DATASET_LIMITS.maxArrayLength}.`,
      });
      return;
    }
    for (let i = 0; i < value.length; i += 1) {
      hasForbiddenKeysDeep(value[i], depth + 1, issues, `${path}[${i}]`);
    }
    return;
  }
  if (value !== null && typeof value === 'object') {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (FORBIDDEN_PROTOTYPE_KEYS.has(key)) {
        issues.push({
          path: path ? `${path}.${key}` : key,
          code: 'PROTOTYPE_KEY_FORBIDDEN',
          message: `Forbidden object key "${key}" rejected.`,
        });
        continue;
      }
      hasForbiddenKeysDeep(
        (value as Record<string, unknown>)[key],
        depth + 1,
        issues,
        path ? `${path}.${key}` : key,
      );
    }
  }
}

function validateFieldDefinition(
  field: FieldDefinition,
  depth: number,
  issues: ValidationIssue[],
  path: string,
): void {
  if (!FIELD_NAME_PATTERN.test(field.name) || FORBIDDEN_PROTOTYPE_KEYS.has(field.name)) {
    issues.push({
      path: `${path}.name`,
      code: 'INVALID_FIELD_NAME',
      message: `Field name "${field.name}" must match ${FIELD_NAME_PATTERN.source} and avoid reserved keys.`,
    });
  }
  if (field.type === 'enum' && (!field.enumValues || field.enumValues.length === 0)) {
    issues.push({
      path: `${path}.enumValues`,
      code: 'ENUM_VALUES_REQUIRED',
      message: 'Enum field must declare at least one allowed value.',
    });
  }
  if (field.type === 'record_ref' && !field.refCollectionId) {
    issues.push({
      path: `${path}.refCollectionId`,
      code: 'REF_COLLECTION_REQUIRED',
      message: 'Record reference field must declare refCollectionId.',
    });
  }
  if (
    field.type === 'monetary' &&
    field.currencyCode &&
    !CURRENCY_CODE_PATTERN.test(field.currencyCode)
  ) {
    issues.push({
      path: `${path}.currencyCode`,
      code: 'INVALID_CURRENCY_CODE',
      message: 'Currency code must be a 3-letter uppercase ISO code.',
    });
  }
  if (field.type === 'object') {
    if (depth >= DATASET_LIMITS.maxNestingDepth) {
      issues.push({
        path,
        code: 'MAX_DEPTH_EXCEEDED',
        message: `Nested object depth exceeds ${DATASET_LIMITS.maxNestingDepth}.`,
      });
    } else if (field.nestedFields) {
      for (const nested of field.nestedFields) {
        validateFieldDefinition(nested, depth + 1, issues, `${path}.${nested.name}`);
      }
    }
  }
}

/**
 * Validates a declarative collection schema definition (`DATA-003`, `DATA-004`).
 * Rejects excessive field counts, nesting depth, duplicate names, and prototype keys.
 */
export function validateCollectionSchema(schema: CollectionSchemaV1): ValidationOutcome {
  const issues: ValidationIssue[] = [];
  if (!Number.isInteger(schema.schemaVersion) || schema.schemaVersion < 1) {
    issues.push({
      path: 'schemaVersion',
      code: 'INVALID_SCHEMA_VERSION',
      message: 'Schema version must be an integer >= 1.',
    });
  }
  if (schema.fields.length === 0) {
    issues.push({
      path: 'fields',
      code: 'EMPTY_SCHEMA',
      message: 'Schema must contain at least one field.',
    });
  }
  if (schema.fields.length > DATASET_LIMITS.maxFieldsPerSchema) {
    issues.push({
      path: 'fields',
      code: 'MAX_FIELDS_EXCEEDED',
      message: `Schema exceeds maximum of ${DATASET_LIMITS.maxFieldsPerSchema} fields.`,
    });
  }
  if (schema.constraints.length > DATASET_LIMITS.maxConstraintsPerSchema) {
    issues.push({
      path: 'constraints',
      code: 'MAX_CONSTRAINTS_EXCEEDED',
      message: `Schema exceeds maximum of ${DATASET_LIMITS.maxConstraintsPerSchema} constraints.`,
    });
  }
  if (schema.indexes.length > DATASET_LIMITS.maxIndexesPerSchema) {
    issues.push({
      path: 'indexes',
      code: 'MAX_INDEXES_EXCEEDED',
      message: `Schema exceeds maximum of ${DATASET_LIMITS.maxIndexesPerSchema} indexes.`,
    });
  }

  const seenNames = new Set<string>();
  for (const field of schema.fields) {
    if (seenNames.has(field.name)) {
      issues.push({
        path: `fields.${field.name}`,
        code: 'DUPLICATE_FIELD_NAME',
        message: `Duplicate field name "${field.name}".`,
      });
    }
    seenNames.add(field.name);
    validateFieldDefinition(field, 1, issues, `fields.${field.name}`);
  }

  return { valid: issues.length === 0, issues };
}

function validateValueAgainstField(
  field: FieldDefinition,
  value: unknown,
  path: string,
  depth: number,
  issues: ValidationIssue[],
): void {
  if (value === undefined) {
    if (field.required) {
      issues.push({
        path,
        code: 'REQUIRED_FIELD_MISSING',
        message: `Required field "${field.name}" is missing.`,
      });
    }
    return;
  }

  if (value === null) {
    if (!field.nullable) {
      issues.push({
        path,
        code: 'NULL_NOT_ALLOWED',
        message: `Field "${field.name}" cannot be null.`,
      });
    }
    return;
  }

  switch (field.type) {
    case 'string':
    case 'long_text': {
      if (typeof value !== 'string') {
        issues.push({
          path,
          code: 'TYPE_MISMATCH',
          message: `Expected string for "${field.name}".`,
        });
        return;
      }
      const maxLen = field.maxLength ?? DATASET_LIMITS.maxStringLength;
      if (field.minLength !== undefined && value.length < field.minLength) {
        issues.push({
          path,
          code: 'MIN_LENGTH',
          message: `Length must be >= ${field.minLength}.`,
        });
      }
      if (value.length > maxLen) {
        issues.push({
          path,
          code: 'MAX_LENGTH',
          message: `Length must be <= ${maxLen}.`,
        });
      }
      if (field.format === 'sku' && !SKU_PATTERN.test(value)) {
        issues.push({ path, code: 'INVALID_FORMAT', message: 'Expected valid SKU format.' });
      } else if (field.format === 'email_synthetic' && !SYNTHETIC_EMAIL_PATTERN.test(value)) {
        issues.push({ path, code: 'INVALID_FORMAT', message: 'Expected valid email format.' });
      } else if (field.format === 'currency_code' && !CURRENCY_CODE_PATTERN.test(value)) {
        issues.push({
          path,
          code: 'INVALID_FORMAT',
          message: 'Expected 3-letter ISO currency code.',
        });
      }
      return;
    }
    case 'boolean':
      if (typeof value !== 'boolean') {
        issues.push({
          path,
          code: 'TYPE_MISMATCH',
          message: `Expected boolean for "${field.name}".`,
        });
      }
      return;
    case 'integer':
      if (typeof value !== 'number' || !Number.isInteger(value) || !Number.isSafeInteger(value)) {
        issues.push({
          path,
          code: 'TYPE_MISMATCH',
          message: `Expected safe integer for "${field.name}".`,
        });
        return;
      }
      if (field.minValue !== undefined && value < field.minValue) {
        issues.push({ path, code: 'MIN_VALUE', message: `Value must be >= ${field.minValue}.` });
      }
      if (field.maxValue !== undefined && value > field.maxValue) {
        issues.push({ path, code: 'MAX_VALUE', message: `Value must be <= ${field.maxValue}.` });
      }
      return;
    case 'exact_decimal':
      if (typeof value !== 'string' || !EXACT_DECIMAL_PATTERN.test(value)) {
        issues.push({
          path,
          code: 'INVALID_DECIMAL',
          message: `Expected exact decimal string for "${field.name}" (no floating-point coercion).`,
        });
      }
      return;
    case 'monetary':
      if (
        typeof value !== 'object' ||
        value === null ||
        Array.isArray(value) ||
        typeof (value as Record<string, unknown>)['amountMinor'] !== 'string' ||
        !MINOR_UNIT_PATTERN.test((value as Record<string, unknown>)['amountMinor'] as string) ||
        typeof (value as Record<string, unknown>)['currency'] !== 'string' ||
        !CURRENCY_CODE_PATTERN.test((value as Record<string, unknown>)['currency'] as string)
      ) {
        issues.push({
          path,
          code: 'INVALID_MONETARY',
          message: 'Expected { amountMinor: integer string, currency: ISO-4217 code }.',
        });
      }
      return;
    case 'date':
      if (typeof value !== 'string' || !ISO_DATE_PATTERN.test(value)) {
        issues.push({ path, code: 'INVALID_DATE', message: 'Expected YYYY-MM-DD date string.' });
      }
      return;
    case 'datetime':
      if (typeof value !== 'string' || !ISO_DATETIME_PATTERN.test(value)) {
        issues.push({
          path,
          code: 'INVALID_DATETIME',
          message: 'Expected ISO-8601 datetime string.',
        });
      }
      return;
    case 'enum':
      if (typeof value !== 'string' || !(field.enumValues ?? []).includes(value)) {
        issues.push({
          path,
          code: 'INVALID_ENUM',
          message: `Value must be one of: ${(field.enumValues ?? []).join(', ')}.`,
        });
      }
      return;
    case 'uuid':
    case 'record_ref':
      if (typeof value !== 'string' || !UUID_PATTERN.test(value)) {
        issues.push({ path, code: 'INVALID_UUID', message: 'Expected canonical UUID string.' });
      }
      return;
    case 'array': {
      if (!Array.isArray(value)) {
        issues.push({
          path,
          code: 'TYPE_MISMATCH',
          message: `Expected array for "${field.name}".`,
        });
        return;
      }
      const limit = field.maxArrayLength ?? DATASET_LIMITS.maxArrayLength;
      if (value.length > limit) {
        issues.push({
          path,
          code: 'MAX_ARRAY_LENGTH_EXCEEDED',
          message: `Array exceeds ${limit} items.`,
        });
      }
      if (field.itemType) {
        for (let i = 0; i < value.length; i += 1) {
          validateValueAgainstField(
            {
              name: `${field.name}[${i}]`,
              label: field.label,
              type: field.itemType,
              required: true,
            },
            value[i],
            `${path}[${i}]`,
            depth + 1,
            issues,
          );
        }
      }
      return;
    }
    case 'object': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        issues.push({
          path,
          code: 'TYPE_MISMATCH',
          message: `Expected plain object for "${field.name}".`,
        });
        return;
      }
      if (depth >= DATASET_LIMITS.maxNestingDepth) {
        issues.push({
          path,
          code: 'MAX_DEPTH_EXCEEDED',
          message: 'Object nesting depth exceeded.',
        });
        return;
      }
      for (const nested of field.nestedFields ?? []) {
        validateValueAgainstField(
          nested,
          (value as Record<string, unknown>)[nested.name],
          `${path}.${nested.name}`,
          depth + 1,
          issues,
        );
      }
      return;
    }
    case 'json':
      hasForbiddenKeysDeep(value, depth, issues, path);
      return;
    case 'crdt_g_counter':
    case 'crdt_pn_counter':
      try {
        const type = field.type === 'crdt_g_counter' ? G_COUNTER_V1 : PN_COUNTER_V1;
        if (
          !value ||
          typeof value !== 'object' ||
          !('crdtType' in value) ||
          value.crdtType !== type.typeId ||
          !('crdtVersion' in value) ||
          value.crdtVersion !== type.version ||
          !('stateFormatVersion' in value) ||
          value.stateFormatVersion !== 1 ||
          !('state' in value)
        )
          throw new Error('Incompatible envelope.');
        type.validate(value.state);
      } catch {
        issues.push({
          path,
          code: 'INVALID_CRDT_STATE',
          message: 'Expected a compatible v1 counter envelope with validated actor components.',
        });
      }
      return;
  }
}

/**
 * Validates a record payload strictly against a declarative collection schema (`DATA-002`, `DATA-007`).
 * Distinguishes missing (`undefined`) from `null`. Never coerces invalid types.
 */
export function validateRecordAgainstSchema(
  schema: CollectionSchemaV1,
  payload: unknown,
  options: {
    readonly allowUnknownFields?: boolean;
    readonly existingRecord?: Readonly<Record<string, unknown>>;
  } = {},
): ValidationOutcome {
  const issues: ValidationIssue[] = [];
  if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) {
    return {
      valid: false,
      issues: [
        { path: '', code: 'INVALID_PAYLOAD', message: 'Record payload must be a plain object.' },
      ],
    };
  }

  let serializedBytes = 0;
  try {
    serializedBytes = new TextEncoder().encode(JSON.stringify(payload)).byteLength;
  } catch {
    return {
      valid: false,
      issues: [
        { path: '', code: 'UNSERIALIZABLE_PAYLOAD', message: 'Payload cannot be JSON-serialized.' },
      ],
    };
  }
  if (serializedBytes > DATASET_LIMITS.maxPayloadBytes) {
    return {
      valid: false,
      issues: [
        {
          path: '',
          code: 'MAX_PAYLOAD_BYTES_EXCEEDED',
          message: `Payload size (${serializedBytes} B) exceeds limit (${DATASET_LIMITS.maxPayloadBytes} B).`,
        },
      ],
    };
  }

  hasForbiddenKeysDeep(payload, 0, issues, '');
  const record = payload as Record<string, unknown>;
  const fieldMap = new Map<string, FieldDefinition>();
  for (const field of schema.fields) {
    fieldMap.set(field.name, field);
    validateValueAgainstField(field, record[field.name], field.name, 0, issues);
    if (
      field.immutable &&
      options.existingRecord &&
      Object.prototype.hasOwnProperty.call(options.existingRecord, field.name) &&
      Object.prototype.hasOwnProperty.call(record, field.name) &&
      JSON.stringify(record[field.name]) !== JSON.stringify(options.existingRecord[field.name])
    ) {
      issues.push({
        path: field.name,
        code: 'IMMUTABLE_FIELD_CHANGED',
        message: `Immutable field "${field.name}" cannot be modified after creation.`,
      });
    }
  }

  if (!options.allowUnknownFields) {
    for (const key of Object.keys(record)) {
      if (!fieldMap.has(key) && !FORBIDDEN_PROTOTYPE_KEYS.has(key)) {
        issues.push({
          path: key,
          code: 'UNKNOWN_FIELD',
          message: `Field "${key}" is not declared in schema v${schema.schemaVersion}.`,
        });
      }
    }
  }

  return { valid: issues.length === 0, issues };
}

/**
 * In-memory versioned registry enforcing immutable published schemas (`DATA-005`, `DATA-007`).
 */
export class CollectionSchemaRegistry {
  private readonly versions = new Map<string, CollectionSchemaV1>();

  private key(collectionId: string, schemaVersion: number): string {
    return `${collectionId}@v${schemaVersion}`;
  }

  public register(schema: CollectionSchemaV1): void {
    const validation = validateCollectionSchema(schema);
    if (!validation.valid) {
      throw new Error(
        `Invalid schema ${schema.collectionId}@v${schema.schemaVersion}: ${validation.issues[0]?.message ?? 'unknown'}`,
      );
    }
    const k = this.key(schema.collectionId, schema.schemaVersion);
    const existing = this.versions.get(k);
    if (existing && (existing.lifecycle === 'published' || existing.lifecycle === 'deprecated')) {
      throw new Error(`Published schema ${k} is immutable (DATA-005).`);
    }
    this.versions.set(k, schema);
  }

  public publish(
    collectionId: string,
    schemaVersion: number,
    publishedAt: string,
  ): CollectionSchemaV1 {
    const k = this.key(collectionId, schemaVersion);
    const existing = this.versions.get(k);
    if (!existing) {
      throw new Error(`Unknown schema version ${k} (DATA-007).`);
    }
    if (existing.lifecycle === 'published') return existing;
    const published: CollectionSchemaV1 = { ...existing, lifecycle: 'published', publishedAt };
    this.versions.set(k, published);
    return published;
  }

  public get(collectionId: string, schemaVersion: number): CollectionSchemaV1 {
    const k = this.key(collectionId, schemaVersion);
    const schema = this.versions.get(k);
    if (!schema) {
      throw new Error(`Unknown schema version ${k} (DATA-007).`);
    }
    return schema;
  }

  public listVersions(collectionId: string): readonly CollectionSchemaV1[] {
    return [...this.versions.values()]
      .filter((s) => s.collectionId === collectionId)
      .sort((a, b) => a.schemaVersion - b.schemaVersion);
  }
}
