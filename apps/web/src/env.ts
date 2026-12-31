import { z } from 'zod';
import { loadEnv } from '@synclab/config';

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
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
  .transform((value) => (value.length === 0 ? undefined : value.replace(/\/+$/, '')))
  .refine((value) => value === undefined || isHttpUrl(value), {
    message: 'Must be a valid http(s) URL.',
  })
  .optional();

export const webEnvSchema = z.object({
  VITE_APP_NAME: z.string().trim().min(1).default('SyncLab'),
  VITE_APP_URL: z
    .string()
    .trim()
    .default('http://127.0.0.1:5173')
    .refine(isHttpUrl, { message: 'Must be a valid http(s) URL.' })
    .transform((url) => url.replace(/\/+$/, '')),
  VITE_API_BASE_URL: z
    .string()
    .trim()
    .default('http://localhost:4000')
    .refine(isHttpUrl, { message: 'Must be a valid http(s) URL.' })
    .transform((url) => url.replace(/\/+$/, '')),
  VITE_SUPABASE_URL: optionalHttpUrl,
  VITE_SUPABASE_PUBLISHABLE_KEY: optionalNonEmpty,
});

export type WebConfig = z.infer<typeof webEnvSchema>;

export function isWebSupabaseConfigured(config: WebConfig): boolean {
  return Boolean(config.VITE_SUPABASE_URL && config.VITE_SUPABASE_PUBLISHABLE_KEY);
}

/**
 * Validates public frontend environment variables. Only VITE_-prefixed keys
 * are expected here; server secrets must never be exposed to browser bundles.
 */
export function loadWebConfig(
  raw: Record<string, unknown> = import.meta.env as Record<string, unknown>,
): WebConfig {
  return loadEnv('web', webEnvSchema, raw);
}
