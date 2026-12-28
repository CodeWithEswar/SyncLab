import { type ZodType } from 'zod';

/**
 * Structured validation issue summary that excludes raw secret values.
 */
export interface EnvValidationIssue {
  readonly path: string;
  readonly message: string;
}

/**
 * Discriminated result returned by environment parsing helpers.
 */
export type EnvParseResult<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly issues: readonly EnvValidationIssue[] };

/**
 * Error thrown when environment configuration fails validation.
 * Contains field names and rules only — never raw secret values.
 */
export class EnvValidationError extends Error {
  readonly issues: readonly EnvValidationIssue[];

  constructor(scope: string, issues: readonly EnvValidationIssue[]) {
    const details = issues
      .map((issue) => `  - ${issue.path || '<root>'}: ${issue.message}`)
      .join('\n');
    super(`Invalid ${scope} environment configuration:\n${details}`);
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

/**
 * Validates raw environment key-value records against a Zod schema without
 * exposing raw input values in error diagnostics.
 */
export function parseEnv<Output, Input = unknown>(
  schema: ZodType<Output, Input>,
  raw: Record<string, unknown>,
): EnvParseResult<Output> {
  const result = schema.safeParse(raw);
  if (result.success) {
    return { ok: true, data: result.data };
  }

  const issues: EnvValidationIssue[] = result.error.issues.map((issue) => ({
    path: issue.path.map(String).join('.'),
    message: issue.message,
  }));

  return { ok: false, issues };
}

/**
 * Validates raw environment variables and throws a sanitized EnvValidationError
 * if validation fails.
 */
export function loadEnv<Output, Input = unknown>(
  scope: string,
  schema: ZodType<Output, Input>,
  raw: Record<string, unknown>,
): Output {
  const result = parseEnv(schema, raw);
  if (!result.ok) {
    throw new EnvValidationError(scope, result.issues);
  }
  return result.data;
}

/**
 * Normalizes a comma-separated list from an environment variable while
 * trimming whitespace and omitting empty segments.
 */
export function splitCsvEnv(value: string): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}
