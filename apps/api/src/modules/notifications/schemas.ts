import { z } from 'zod';
import {
  NOTIFICATION_BULK_ACTIONS,
  NOTIFICATION_CATEGORIES,
  NOTIFICATION_SORTS,
  NOTIFICATION_VIEWS,
} from '@synclab/permissions';

const uuidSchema = z.string().uuid();

export const notificationListQuerySchema = z.object({
  view: z.enum(NOTIFICATION_VIEWS).default('inbox'),
  category: z.enum(NOTIFICATION_CATEGORIES).optional(),
  workspaceId: uuidSchema.optional(),
  projectId: uuidSchema.optional(),
  q: z
    .string()
    .trim()
    .max(120)
    .transform((v) => (v.length === 0 ? undefined : v))
    .optional(),
  sort: z.enum(NOTIFICATION_SORTS).default('newest'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().min(1).max(200).optional(),
});

export const notificationIdParamsSchema = z.object({
  id: uuidSchema,
});

export const notificationBulkSchema = z.object({
  ids: z.array(uuidSchema).min(1).max(100),
  action: z.enum(NOTIFICATION_BULK_ACTIONS),
});

export const notificationMarkAllReadSchema = z
  .object({
    workspaceId: uuidSchema.optional(),
    category: z.enum(NOTIFICATION_CATEGORIES).optional(),
  })
  .default({});

export const notificationPreferencesSchema = z.object({
  workspace: z.boolean(),
  project: z.boolean(),
  membership: z.boolean(),
  invitation: z.boolean(),
  permissions: z.boolean().optional(),
});

export function encodeCursor(createdAt: string, id: string): string {
  return Buffer.from(`${createdAt}|${id}`, 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): { createdAt: string; id: string } | null {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const sep = raw.indexOf('|');
    if (sep <= 0) return null;
    const createdAt = raw.slice(0, sep);
    const id = raw.slice(sep + 1);
    if (Number.isNaN(Date.parse(createdAt)) || !uuidSchema.safeParse(id).success) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}
