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

export const webEnvSchema = z.object({
  VITE_APP_NAME: z.string().trim().min(1).default('SyncLab'),
  VITE_API_BASE_URL: z
    .string()
    .trim()
    .default('http://localhost:4000')
    .refine(isHttpUrl, { message: 'Must be a valid http(s) URL.' })
    .transform((url) => url.replace(/\/+$/, '')),
});

export type WebConfig = z.infer<typeof webEnvSchema>;

/**
 * Validates public frontend environment variables. Only VITE_-prefixed keys
 * are expected here; server secrets must never be exposed to browser bundles.
 */
export function loadWebConfig(
  raw: Record<string, unknown> = import.meta.env as Record<string, unknown>,
): WebConfig {
  return loadEnv('web', webEnvSchema, raw);
}
