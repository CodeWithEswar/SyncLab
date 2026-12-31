import {
  STORAGE_LIMITS,
  StorageError,
  type CollectionRecord,
  type CollectionRepository,
  type ConflictStrategy,
  type CreateCollectionInput,
  type UpdateCollectionInput,
} from '@synclab/storage-contracts';
import type { ApiConfig } from '../../env.js';
import { createUserSupabaseClient } from '../../infrastructure/supabase/client.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mapCollectionRow(row: Record<string, unknown>): CollectionRecord {
  const rawSchema = row['schema_definition'];
  return {
    id: String(row['id']),
    workspaceId: String(row['workspace_id']),
    projectId: String(row['project_id']),
    name: String(row['name']),
    slug: String(row['slug']),
    description: typeof row['description'] === 'string' ? row['description'] : null,
    schemaDefinition:
      typeof rawSchema === 'object' && rawSchema !== null && !Array.isArray(rawSchema)
        ? (rawSchema as Record<string, unknown>)
        : {},
    schemaVersion: Number(row['schema_version'] ?? 1),
    conflictStrategy: String(row['conflict_strategy']) as ConflictStrategy,
    createdBy: String(row['created_by']),
    createdAt: String(row['created_at']),
    updatedAt: String(row['updated_at']),
    archivedAt: typeof row['archived_at'] === 'string' ? row['archived_at'] : null,
  };
}

function mapPostgrestError(error: { code?: string; message?: string }): StorageError {
  switch (error.code) {
    case '23505':
      return new StorageError('UNIQUE_CONFLICT', 'A collection with this slug already exists.');
    case '23503':
      return new StorageError(
        'FOREIGN_KEY_VIOLATION',
        'Collection references an invalid workspace or project.',
      );
    case '23514':
      return new StorageError(
        'CONSTRAINT_VIOLATION',
        'Collection values violate schema constraints.',
      );
    case '42501':
      return new StorageError(
        'AUTHORIZATION_DENIED',
        'You do not have permission to modify this collection.',
      );
    case 'PGRST116':
      return new StorageError('RESOURCE_NOT_FOUND', 'Collection not found.');
    default:
      return new StorageError(
        'UNKNOWN_DATABASE_ERROR',
        error.message ?? 'Collection storage query failed.',
      );
  }
}

/**
 * User-JWT Supabase PostgREST implementation of `CollectionRepository`.
 * Forwards the caller's verified bearer token on every query so PostgreSQL RLS
 * and column-level grants independently enforce workspace/project isolation
 * without requiring `DATABASE_URL` or `SUPABASE_SECRET_KEY`.
 */
export class SupabaseCollectionRepository implements CollectionRepository {
  private readonly config: ApiConfig;
  private readonly accessToken: string;

  constructor(config: ApiConfig, accessToken: string) {
    this.config = config;
    this.accessToken = accessToken;
  }

  private client() {
    return createUserSupabaseClient(this.config, this.accessToken);
  }

  public async listByProject(
    workspaceId: string,
    projectId: string,
    options?: { readonly includeArchived?: boolean; readonly limit?: number },
  ): Promise<CollectionRecord[]> {
    const includeArchived = options?.includeArchived ?? true;
    const limit = Math.max(
      1,
      Math.min(STORAGE_LIMITS.maxPageSize, options?.limit ?? STORAGE_LIMITS.defaultPageSize),
    );
    let query = this.client()
      .from('collections')
      .select(
        'id, workspace_id, project_id, name, slug, description, schema_definition, schema_version, conflict_strategy, created_by, created_at, updated_at, archived_at',
      )
      .eq('workspace_id', workspaceId)
      .eq('project_id', projectId)
      .order('updated_at', { ascending: false })
      .limit(limit);

    if (!includeArchived) {
      query = query.is('archived_at', null);
    }

    const { data, error } = await query;
    if (error) throw mapPostgrestError(error);
    return (data ?? []).map((row) => mapCollectionRow(row as Record<string, unknown>));
  }

  public async getByIdOrSlug(
    workspaceId: string,
    projectId: string,
    idOrSlug: string,
  ): Promise<CollectionRecord | null> {
    const col = UUID_REGEX.test(idOrSlug) ? 'id' : 'slug';
    const { data, error } = await this.client()
      .from('collections')
      .select(
        'id, workspace_id, project_id, name, slug, description, schema_definition, schema_version, conflict_strategy, created_by, created_at, updated_at, archived_at',
      )
      .eq('workspace_id', workspaceId)
      .eq('project_id', projectId)
      .eq(col, idOrSlug)
      .maybeSingle();

    if (error) throw mapPostgrestError(error);
    return data ? mapCollectionRow(data as Record<string, unknown>) : null;
  }

  public async create(input: CreateCollectionInput): Promise<CollectionRecord> {
    const { data, error } = await this.client()
      .from('collections')
      .insert({
        workspace_id: input.workspaceId,
        project_id: input.projectId,
        name: input.name,
        slug: input.slug,
        description: input.description,
        schema_definition: input.schemaDefinition,
        schema_version: input.schemaVersion,
        conflict_strategy: input.conflictStrategy,
        created_by: input.createdBy,
      })
      .select(
        'id, workspace_id, project_id, name, slug, description, schema_definition, schema_version, conflict_strategy, created_by, created_at, updated_at, archived_at',
      )
      .single();

    if (error) throw mapPostgrestError(error);
    return mapCollectionRow(data as Record<string, unknown>);
  }

  public async update(
    workspaceId: string,
    projectId: string,
    collectionId: string,
    patch: UpdateCollectionInput,
  ): Promise<CollectionRecord> {
    const body: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.name !== undefined) body['name'] = patch.name;
    if (patch.description !== undefined) body['description'] = patch.description;
    if (patch.schemaDefinition !== undefined) body['schema_definition'] = patch.schemaDefinition;
    if (patch.schemaVersion !== undefined) body['schema_version'] = patch.schemaVersion;
    if (patch.conflictStrategy !== undefined) body['conflict_strategy'] = patch.conflictStrategy;

    const { data, error } = await this.client()
      .from('collections')
      .update(body)
      .eq('workspace_id', workspaceId)
      .eq('project_id', projectId)
      .eq('id', collectionId)
      .select(
        'id, workspace_id, project_id, name, slug, description, schema_definition, schema_version, conflict_strategy, created_by, created_at, updated_at, archived_at',
      )
      .single();

    if (error) throw mapPostgrestError(error);
    return mapCollectionRow(data as Record<string, unknown>);
  }

  public async setArchived(
    workspaceId: string,
    projectId: string,
    collectionId: string,
    archived: boolean,
  ): Promise<CollectionRecord> {
    const now = new Date().toISOString();
    const { data, error } = await this.client()
      .from('collections')
      .update({
        archived_at: archived ? now : null,
        updated_at: now,
      })
      .eq('workspace_id', workspaceId)
      .eq('project_id', projectId)
      .eq('id', collectionId)
      .select(
        'id, workspace_id, project_id, name, slug, description, schema_definition, schema_version, conflict_strategy, created_by, created_at, updated_at, archived_at',
      )
      .single();

    if (error) throw mapPostgrestError(error);
    return mapCollectionRow(data as Record<string, unknown>);
  }

  public async delete(workspaceId: string, projectId: string, collectionId: string): Promise<void> {
    const { error } = await this.client()
      .from('collections')
      .delete()
      .eq('workspace_id', workspaceId)
      .eq('project_id', projectId)
      .eq('id', collectionId);

    if (error) throw mapPostgrestError(error);
  }
}
