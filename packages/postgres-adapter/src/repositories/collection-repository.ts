import type { CollectionRow } from '@synclab/database-types';
import {
  STORAGE_LIMITS,
  StorageError,
  type CollectionRecord,
  type CollectionRepository,
  type CreateCollectionInput,
  type JsonObject,
  type UpdateCollectionInput,
} from '@synclab/storage-contracts';
import type { DbExecutor } from '../transactions.js';

const COLLECTION_COLUMNS = `
  id, workspace_id, project_id, name, slug, description,
  schema_definition, schema_version, conflict_strategy,
  created_by, created_at, updated_at, archived_at
`;

function mapCollectionRow(row: CollectionRow): CollectionRecord {
  const schemaDef =
    typeof row.schema_definition === 'object' &&
    row.schema_definition !== null &&
    !Array.isArray(row.schema_definition)
      ? (row.schema_definition as JsonObject)
      : {};

  return {
    id: row.id,
    workspaceId: row.workspace_id,
    projectId: row.project_id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    schemaDefinition: schemaDef,
    schemaVersion: row.schema_version,
    conflictStrategy: row.conflict_strategy,
    createdBy: row.created_by,
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
    archivedAt: row.archived_at ? new Date(row.archived_at).toISOString() : null,
  };
}

/**
 * Parameterized PostgreSQL repository for project-scoped dataset collections.
 * Accepts either a pool or a transaction-scoped `DbExecutor`.
 */
export class PostgresCollectionRepository implements CollectionRepository {
  constructor(private readonly db: DbExecutor) {}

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
    const sql = includeArchived
      ? `SELECT ${COLLECTION_COLUMNS}
         FROM public.collections
         WHERE workspace_id = $1::uuid AND project_id = $2::uuid
         ORDER BY updated_at DESC, id ASC
         LIMIT $3::int`
      : `SELECT ${COLLECTION_COLUMNS}
         FROM public.collections
         WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND archived_at IS NULL
         ORDER BY updated_at DESC, id ASC
         LIMIT $3::int`;

    const res = await this.db.query<CollectionRow>(sql, [workspaceId, projectId, limit]);
    return res.rows.map(mapCollectionRow);
  }

  public async getByIdOrSlug(
    workspaceId: string,
    projectId: string,
    idOrSlug: string,
  ): Promise<CollectionRecord | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
    const sql = isUuid
      ? `SELECT ${COLLECTION_COLUMNS}
         FROM public.collections
         WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND id = $3::uuid
         LIMIT 1`
      : `SELECT ${COLLECTION_COLUMNS}
         FROM public.collections
         WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND slug = $3::text
         LIMIT 1`;
    const res = await this.db.query<CollectionRow>(sql, [workspaceId, projectId, idOrSlug]);
    const row = res.rows[0];
    return row ? mapCollectionRow(row) : null;
  }

  public async create(input: CreateCollectionInput): Promise<CollectionRecord> {
    const res = await this.db.query<CollectionRow>(
      `INSERT INTO public.collections (
         workspace_id, project_id, name, slug, description,
         schema_definition, schema_version, conflict_strategy, created_by
       ) VALUES (
         $1::uuid, $2::uuid, $3::text, $4::text, $5::text,
         $6::jsonb, $7::int, $8::public.conflict_strategy, $9::uuid
       )
       RETURNING ${COLLECTION_COLUMNS}`,
      [
        input.workspaceId,
        input.projectId,
        input.name,
        input.slug,
        input.description,
        JSON.stringify(input.schemaDefinition),
        input.schemaVersion,
        input.conflictStrategy,
        input.createdBy,
      ],
    );
    const row = res.rows[0];
    if (!row) throw new StorageError('TRANSACTION_FAILED', 'Collection insert returned no row.');
    return mapCollectionRow(row);
  }

  public async update(
    workspaceId: string,
    projectId: string,
    collectionId: string,
    patch: UpdateCollectionInput,
  ): Promise<CollectionRecord> {
    const setClauses: string[] = [];
    const params: unknown[] = [workspaceId, projectId, collectionId];

    if (patch.name !== undefined) {
      params.push(patch.name);
      setClauses.push(`name = $${params.length}::text`);
    }
    if (patch.description !== undefined) {
      params.push(patch.description);
      setClauses.push(`description = $${params.length}::text`);
    }
    if (patch.schemaDefinition !== undefined) {
      params.push(JSON.stringify(patch.schemaDefinition));
      setClauses.push(`schema_definition = $${params.length}::jsonb`);
    }
    if (patch.schemaVersion !== undefined) {
      params.push(patch.schemaVersion);
      setClauses.push(`schema_version = $${params.length}::int`);
    }
    if (patch.conflictStrategy !== undefined) {
      params.push(patch.conflictStrategy);
      setClauses.push(`conflict_strategy = $${params.length}::public.conflict_strategy`);
    }

    if (setClauses.length === 0) {
      throw new StorageError('CONSTRAINT_VIOLATION', 'No collection fields supplied for update.');
    }

    const res = await this.db.query<CollectionRow>(
      `UPDATE public.collections
       SET ${setClauses.join(', ')}
       WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND id = $3::uuid
       RETURNING ${COLLECTION_COLUMNS}`,
      params,
    );
    const row = res.rows[0];
    if (!row) throw new StorageError('RESOURCE_NOT_FOUND', 'Collection not found.');
    return mapCollectionRow(row);
  }

  public async setArchived(
    workspaceId: string,
    projectId: string,
    collectionId: string,
    archived: boolean,
  ): Promise<CollectionRecord> {
    const res = await this.db.query<CollectionRow>(
      `UPDATE public.collections
       SET archived_at = CASE WHEN $4::boolean THEN now() ELSE NULL END
       WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND id = $3::uuid
       RETURNING ${COLLECTION_COLUMNS}`,
      [workspaceId, projectId, collectionId, archived],
    );
    const row = res.rows[0];
    if (!row) throw new StorageError('RESOURCE_NOT_FOUND', 'Collection not found.');
    return mapCollectionRow(row);
  }

  public async delete(workspaceId: string, projectId: string, collectionId: string): Promise<void> {
    const res = await this.db.query(
      `DELETE FROM public.collections
       WHERE workspace_id = $1::uuid AND project_id = $2::uuid AND id = $3::uuid`,
      [workspaceId, projectId, collectionId],
    );
    if (!res.rowCount) {
      throw new StorageError('RESOURCE_NOT_FOUND', 'Collection not found.');
    }
  }
}
