import { randomUUID } from 'node:crypto';
import {
  STORAGE_LIMITS,
  StorageError,
  type CollectionRecord,
  type CollectionRepository,
  type CreateCollectionInput,
  type UpdateCollectionInput,
} from '@synclab/storage-contracts';

/**
 * Deterministic in-memory CollectionRepository strictly for unit/integration tests.
 * Never used in production or claimed as evidence of live PostgreSQL constraints.
 */
export class InMemoryCollectionRepository implements CollectionRepository {
  private readonly items = new Map<string, CollectionRecord>();

  public async listByProject(
    workspaceId: string,
    projectId: string,
    options?: { readonly includeArchived?: boolean; readonly limit?: number },
  ): Promise<CollectionRecord[]> {
    const includeArchived = options?.includeArchived ?? true;
    const limit = options?.limit ?? STORAGE_LIMITS.defaultPageSize;
    return [...this.items.values()]
      .filter(
        (c) =>
          c.workspaceId === workspaceId &&
          c.projectId === projectId &&
          (includeArchived || c.archivedAt === null),
      )
      .slice(0, limit);
  }

  public async getByIdOrSlug(
    workspaceId: string,
    projectId: string,
    idOrSlug: string,
  ): Promise<CollectionRecord | null> {
    return (
      [...this.items.values()].find(
        (c) =>
          c.workspaceId === workspaceId &&
          c.projectId === projectId &&
          (c.id === idOrSlug || c.slug === idOrSlug),
      ) ?? null
    );
  }

  public async create(input: CreateCollectionInput): Promise<CollectionRecord> {
    const duplicate = [...this.items.values()].find(
      (c) =>
        c.workspaceId === input.workspaceId &&
        c.projectId === input.projectId &&
        c.slug === input.slug,
    );
    if (duplicate) {
      throw new StorageError('UNIQUE_CONFLICT', 'A collection with this slug already exists.');
    }
    const now = new Date().toISOString();
    const created: CollectionRecord = {
      id: randomUUID(),
      workspaceId: input.workspaceId,
      projectId: input.projectId,
      name: input.name,
      slug: input.slug,
      description: input.description,
      schemaDefinition: input.schemaDefinition,
      schemaVersion: input.schemaVersion,
      conflictStrategy: input.conflictStrategy,
      createdBy: input.createdBy,
      createdAt: now,
      updatedAt: now,
      archivedAt: null,
    };
    this.items.set(created.id, created);
    return created;
  }

  public async update(
    workspaceId: string,
    projectId: string,
    collectionId: string,
    patch: UpdateCollectionInput,
  ): Promise<CollectionRecord> {
    const existing = this.items.get(collectionId);
    if (!existing || existing.workspaceId !== workspaceId || existing.projectId !== projectId) {
      throw new StorageError('RESOURCE_NOT_FOUND', 'Collection not found.');
    }
    const updated: CollectionRecord = {
      ...existing,
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.schemaDefinition !== undefined ? { schemaDefinition: patch.schemaDefinition } : {}),
      ...(patch.schemaVersion !== undefined ? { schemaVersion: patch.schemaVersion } : {}),
      ...(patch.conflictStrategy !== undefined ? { conflictStrategy: patch.conflictStrategy } : {}),
      updatedAt: new Date().toISOString(),
    };
    this.items.set(collectionId, updated);
    return updated;
  }

  public async setArchived(
    workspaceId: string,
    projectId: string,
    collectionId: string,
    archived: boolean,
  ): Promise<CollectionRecord> {
    const existing = this.items.get(collectionId);
    if (!existing || existing.workspaceId !== workspaceId || existing.projectId !== projectId) {
      throw new StorageError('RESOURCE_NOT_FOUND', 'Collection not found.');
    }
    const updated: CollectionRecord = {
      ...existing,
      archivedAt: archived ? new Date().toISOString() : null,
      updatedAt: new Date().toISOString(),
    };
    this.items.set(collectionId, updated);
    return updated;
  }

  public async delete(workspaceId: string, projectId: string, collectionId: string): Promise<void> {
    const existing = this.items.get(collectionId);
    if (!existing || existing.workspaceId !== workspaceId || existing.projectId !== projectId) {
      throw new StorageError('RESOURCE_NOT_FOUND', 'Collection not found.');
    }
    this.items.delete(collectionId);
  }
}
