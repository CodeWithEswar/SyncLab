import type { ApiConfig } from '../../env.js';
import { createUserSupabaseClient } from '../../infrastructure/supabase/client.js';
import type { UpdateProfileInput } from './schemas.js';

export interface ProfileRecord {
  readonly id: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProfileProvisionSeed {
  readonly userId: string;
  readonly displayNameHint: string | null;
  readonly avatarUrlHint: string | null;
}

/**
 * Repository contract separating profile persistence from Fastify handlers.
 */
export interface ProfileRepository {
  ensureProfile: (accessToken: string, seed: ProfileProvisionSeed) => Promise<ProfileRecord>;
  updateProfile: (
    accessToken: string,
    userId: string,
    input: UpdateProfileInput,
  ) => Promise<ProfileRecord>;
}

interface ProfileRow {
  readonly id: string;
  readonly display_name: string;
  readonly avatar_url: string | null;
  readonly created_at: string;
  readonly updated_at: string;
}

function mapRow(row: ProfileRow): ProfileRecord {
  return {
    id: row.id,
    displayName: row.display_name,
    avatarUrl: row.avatar_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * User-scoped Supabase profile repository. Every query passes the verified
 * user bearer token so PostgreSQL RLS policies enforce ownership independently.
 */
export class SupabaseProfileRepository implements ProfileRepository {
  private readonly config: ApiConfig;

  constructor(config: ApiConfig) {
    this.config = config;
  }

  public async ensureProfile(
    accessToken: string,
    seed: ProfileProvisionSeed,
  ): Promise<ProfileRecord> {
    const client = createUserSupabaseClient(this.config, accessToken);

    const existing = await client
      .from('profiles')
      .select('id, display_name, avatar_url, created_at, updated_at')
      .eq('id', seed.userId)
      .maybeSingle<ProfileRow>();

    if (existing.error) {
      throw new Error('Failed to load profile.', { cause: existing.error });
    }
    if (existing.data) {
      return mapRow(existing.data);
    }

    const fallbackName = seed.displayNameHint?.trim().slice(0, 80) || 'SyncLab User';
    const inserted = await client
      .from('profiles')
      .upsert(
        {
          id: seed.userId,
          display_name: fallbackName,
          avatar_url: seed.avatarUrlHint,
        },
        { onConflict: 'id', ignoreDuplicates: true },
      )
      .select('id, display_name, avatar_url, created_at, updated_at')
      .maybeSingle<ProfileRow>();

    if (inserted.error) {
      throw new Error('Failed to provision profile.', { cause: inserted.error });
    }
    if (inserted.data) {
      return mapRow(inserted.data);
    }

    // Re-read after concurrent upsert collision.
    const reread = await client
      .from('profiles')
      .select('id, display_name, avatar_url, created_at, updated_at')
      .eq('id', seed.userId)
      .single<ProfileRow>();

    if (reread.error) {
      throw new Error('Failed to load provisioned profile.', { cause: reread.error });
    }
    return mapRow(reread.data);
  }

  public async updateProfile(
    accessToken: string,
    userId: string,
    input: UpdateProfileInput,
  ): Promise<ProfileRecord> {
    const client = createUserSupabaseClient(this.config, accessToken);
    const patch: Record<string, unknown> = {};
    if (input.displayName !== undefined) {
      patch['display_name'] = input.displayName;
    }
    if (input.avatarUrl !== undefined) {
      patch['avatar_url'] = input.avatarUrl;
    }

    const updated = await client
      .from('profiles')
      .update(patch)
      .eq('id', userId)
      .select('id, display_name, avatar_url, created_at, updated_at')
      .single<ProfileRow>();

    if (updated.error) {
      throw new Error('Failed to update profile.', { cause: updated.error });
    }
    return mapRow(updated.data);
  }
}
