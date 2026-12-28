import { z } from 'zod';
import { loadEnv, splitCsvEnv } from '@synclab/config';

const nodeEnvSchema = z.enum(['development', 'test', 'production']).default('development');
const logLevelSchema = z
  .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  .default('info');

function isValidHttpOrigin(origin: string): boolean {
  if (origin === '*') return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.origin === origin;
  } catch {
    return false;
  }
}

export const apiEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: logLevelSchema,
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((value) => splitCsvEnv(value))
    .refine((origins) => origins.length > 0, {
      message: 'At least one explicit CORS origin is required.',
    })
    .refine((origins) => origins.every(isValidHttpOrigin), {
      message: 'Origins must be explicit http(s) origins (no wildcards or paths).',
    }),
});

export type ApiConfig = z.infer<typeof apiEnvSchema>;

/**
 * Loads and validates API environment configuration from the supplied source.
 */
export function loadApiConfig(raw: Record<string, unknown> = process.env): ApiConfig {
  return loadEnv('API', apiEnvSchema, raw);
}
