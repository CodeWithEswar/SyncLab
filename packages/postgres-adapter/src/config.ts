import { z } from 'zod';

export const postgresAdapterConfigSchema = z.object({
  connectionString: z
    .string()
    .trim()
    .min(1)
    .refine((value) => value.startsWith('postgres://') || value.startsWith('postgresql://'), {
      message: 'Database connection URL must use postgres:// or postgresql://.',
    }),
  maxPoolSize: z.number().int().min(1).max(50).default(10),
  idleTimeoutMs: z.number().int().min(1000).max(300_000).default(30_000),
  connectionTimeoutMs: z.number().int().min(500).max(30_000).default(5_000),
  statementTimeoutMs: z.number().int().min(500).max(60_000).default(10_000),
  /**
   * TLS enforcement: defaults to verified certificates in production.
   * Never disable `rejectUnauthorized` merely to silence cert errors.
   */
  ssl: z.boolean().default(true),
  /** Optional PEM-encoded CA certificate bundle (e.g., Supabase Root 2021 CA `prod-ca-2021.crt`). */
  sslCa: z.string().trim().min(1).optional(),
  allowSelfSignedForLocalTest: z.boolean().default(false),
});

export type PostgresAdapterConfig = z.infer<typeof postgresAdapterConfigSchema>;

export function validatePostgresConfig(
  input: z.input<typeof postgresAdapterConfigSchema>,
): PostgresAdapterConfig {
  return postgresAdapterConfigSchema.parse(input);
}
