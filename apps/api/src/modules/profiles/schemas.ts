import { z } from 'zod';

function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Strict profile update schema preventing mass assignment of immutable fields
 * (`id`, `created_at`, `role`, `workspace_id`, etc.).
 */
export const updateProfileBodySchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(1, 'Display name cannot be empty.')
      .max(80, 'Display name must be 80 characters or fewer.')
      .optional(),
    avatarUrl: z
      .string()
      .trim()
      .max(512, 'Avatar URL must be 512 characters or fewer.')
      .refine(isSafeHttpsUrl, { message: 'Avatar URL must use https://.' })
      .nullable()
      .optional(),
  })
  .strict()
  .refine((payload) => payload.displayName !== undefined || payload.avatarUrl !== undefined, {
    message: 'Provide at least one field to update.',
  });

export type UpdateProfileInput = z.infer<typeof updateProfileBodySchema>;
