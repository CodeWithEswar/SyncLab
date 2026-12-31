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

const optionalNonEmpty = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? undefined : value))
  .optional();

const optionalHttpUrl = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? undefined : value))
  .refine((value) => value === undefined || isValidHttpOrigin(value), {
    message: 'Must be an explicit http(s) URL origin without paths.',
  })
  .optional();

export const apiEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  HOST: z.string().trim().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: logLevelSchema,
  TRUST_PROXY: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(10_000).default(100),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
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
  SUPABASE_URL: optionalHttpUrl,
  SUPABASE_PUBLISHABLE_KEY: optionalNonEmpty,
  // Privileged server-only credentials — strictly optional and never exposed to browser builds.
  SUPABASE_SECRET_KEY: optionalNonEmpty,
  DATABASE_URL: optionalNonEmpty.refine(
    (value) =>
      value === undefined || value.startsWith('postgres://') || value.startsWith('postgresql://'),
    { message: 'DATABASE_URL must use postgres:// or postgresql://.' },
  ),
  DATABASE_SSL: z
    .enum(['true', 'false'])
    .default('true')
    .transform((value) => value === 'true'),
  /** Optional path to a PEM CA certificate bundle (e.g. Supabase `prod-ca-2021.crt`). */
  DATABASE_SSL_CA_PATH: optionalNonEmpty,
  /**
   * Optional inline PEM CA certificate bundle (supports literal `\n` escapes for
   * PaaS dashboards like Render/Railway/Fly.io without mounted cert files).
   */
  DATABASE_SSL_CA: optionalNonEmpty.transform((value) =>
    value ? value.replace(/\\n/g, '\n') : undefined,
  ),
  /** Optional shared bearer secret used by Cloudflare Cron to call POST /internal/keepalive. */
  KEEPALIVE_SECRET: optionalNonEmpty.refine((value) => value === undefined || value.length >= 16, {
    message: 'KEEPALIVE_SECRET must be at least 16 characters when configured.',
  }),
});

export type ApiConfig = z.infer<typeof apiEnvSchema>;

export function isSupabaseAuthConfigured(config: ApiConfig): boolean {
  return Boolean(config.SUPABASE_URL && config.SUPABASE_PUBLISHABLE_KEY);
}

/**
 * Loads and validates API environment configuration from the supplied source.
 */
export function loadApiConfig(raw: Record<string, unknown> = process.env): ApiConfig {
  return loadEnv('API', apiEnvSchema, raw);
}
