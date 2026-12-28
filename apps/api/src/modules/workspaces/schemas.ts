import { z } from 'zod';
import { isValidSlug } from '@synclab/permissions';

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, 'Slug is required.')
  .max(64, 'Slug must be 64 characters or fewer.')
  .refine(isValidSlug, {
    message: 'Use lowercase letters, numbers, and internal hyphens only.',
  });

export const createWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    slug: slugSchema,
    description: z.string().trim().max(400).nullable().optional(),
    type: z.enum(['personal', 'team']).default('team'),
  })
  .strict();

export const updateWorkspaceSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(400).nullable().optional(),
  })
  .strict()
  .refine((v) => v.name !== undefined || v.description !== undefined, {
    message: 'Provide at least one field to update.',
  });

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    slug: slugSchema,
    description: z.string().trim().max(400).nullable().optional(),
  })
  .strict();

export const updateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(400).nullable().optional(),
  })
  .strict()
  .refine((v) => v.name !== undefined || v.description !== undefined, {
    message: 'Provide at least one field to update.',
  });

export const updateMemberRoleSchema = z
  .object({
    role: z.enum(['admin', 'editor', 'viewer']),
  })
  .strict();

export const createInvitationSchema = z
  .object({
    email: z.string().trim().email().max(254),
    role: z.enum(['admin', 'editor', 'viewer']),
    expiresInHours: z.coerce.number().int().min(1).max(168).default(72),
  })
  .strict();

export const acceptInvitationSchema = z
  .object({
    token: z.string().trim().min(20).max(256),
  })
  .strict();

export const transferOwnershipSchema = z
  .object({
    targetUserId: z.string().uuid(),
  })
  .strict();
