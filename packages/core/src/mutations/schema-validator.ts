import type { JsonObject } from '@synclab/storage-contracts';
import type { MutationError } from './types.js';

/**
 * Safe, non-executable collection JSON schema subset validator (MUT-008).
 * Supports: `required`, `properties` (`type`, `nullable`, `minLength`, `maxLength`,
 * `minimum`, `maximum`, `enum`). Never evaluates arbitrary JavaScript.
 */
export function validatePayloadAgainstSchema(
  payload: JsonObject,
  schemaDefinition: JsonObject,
): MutationError | null {
  const errors: string[] = [];

  const required = Array.isArray(schemaDefinition['required'])
    ? schemaDefinition['required'].filter((x): x is string => typeof x === 'string')
    : [];
  for (const field of required) {
    if (!(field in payload) || payload[field] === undefined) {
      errors.push(`Missing required field "${field}".`);
    }
  }

  const properties =
    typeof schemaDefinition['properties'] === 'object' &&
    schemaDefinition['properties'] !== null &&
    !Array.isArray(schemaDefinition['properties'])
      ? (schemaDefinition['properties'] as Record<string, unknown>)
      : null;

  if (properties) {
    for (const [key, ruleRaw] of Object.entries(properties)) {
      if (!(key in payload)) continue;
      const val = payload[key];
      if (typeof ruleRaw !== 'object' || ruleRaw === null || Array.isArray(ruleRaw)) continue;
      const rule = ruleRaw as Record<string, unknown>;

      if (val === null) {
        if (rule['nullable'] === true || rule['type'] === 'null') continue;
        errors.push(`Field "${key}" cannot be null.`);
        continue;
      }

      const expectedType = typeof rule['type'] === 'string' ? rule['type'] : null;
      if (expectedType) {
        const matches =
          expectedType === 'array'
            ? Array.isArray(val)
            : expectedType === 'integer'
              ? typeof val === 'number' && Number.isInteger(val)
              : expectedType === 'object'
                ? typeof val === 'object' && val !== null && !Array.isArray(val)
                : typeof val === expectedType;
        if (!matches) {
          errors.push(`Field "${key}" must be of type ${expectedType}.`);
          continue;
        }
      }

      if (typeof val === 'string') {
        if (typeof rule['minLength'] === 'number' && val.length < rule['minLength']) {
          errors.push(`Field "${key}" length must be >= ${rule['minLength']}.`);
        }
        if (typeof rule['maxLength'] === 'number' && val.length > rule['maxLength']) {
          errors.push(`Field "${key}" length must be <= ${rule['maxLength']}.`);
        }
      }

      if (typeof val === 'number') {
        if (typeof rule['minimum'] === 'number' && val < rule['minimum']) {
          errors.push(`Field "${key}" must be >= ${rule['minimum']}.`);
        }
        if (typeof rule['maximum'] === 'number' && val > rule['maximum']) {
          errors.push(`Field "${key}" must be <= ${rule['maximum']}.`);
        }
      }

      if (Array.isArray(rule['enum']) && !rule['enum'].includes(val)) {
        errors.push(`Field "${key}" must be one of the allowed enum values.`);
      }
    }
  }

  if (errors.length > 0) {
    return {
      code: 'SCHEMA_VALIDATION_FAILED',
      message: 'Record payload failed collection schema validation.',
      details: errors,
    };
  }
  return null;
}
