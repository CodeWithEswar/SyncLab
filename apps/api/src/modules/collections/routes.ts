import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Permission } from '@synclab/permissions';
import {
  StorageError,
  createCollectionSchema,
  pageLimitSchema,
  updateCollectionSchema,
  type CollectionRepository,
} from '@synclab/storage-contracts';
import { AppError } from '../../errors.js';
import {
  getAuthContext,
  getVerifiedBearerToken,
  type createAuthenticateHook,
} from '../auth/middleware/authenticate.js';
import type { AuthorizationService } from '../authorization/authorization-service.js';
import type { GovernanceRepository } from '../workspaces/types.js';

export interface CollectionRouteDependencies {
  readonly authenticate: ReturnType<typeof createAuthenticateHook>;
  readonly authorization: AuthorizationService;
  readonly governanceRepository: GovernanceRepository | null;
  readonly collectionRepository: CollectionRepository | null;
  /** Optional per-request factory for user-JWT RLS adapters (e.g. Supabase PostgREST). */
  readonly collectionRepositoryFactory?: ((accessToken: string) => CollectionRepository) | null;
}

function mapStorageErrorToAppError(err: unknown): AppError {
  if (err instanceof AppError) return err;
  if (err instanceof StorageError) {
    switch (err.code) {
      case 'UNIQUE_CONFLICT':
        return new AppError(409, 'UNIQUE_CONFLICT', err.message);
      case 'RESOURCE_NOT_FOUND':
        return new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
      case 'FOREIGN_KEY_VIOLATION':
      case 'CONSTRAINT_VIOLATION':
        return new AppError(400, 'CONSTRAINT_VIOLATION', err.message);
      case 'AUTHORIZATION_DENIED':
        return new AppError(403, 'ACCESS_DENIED', 'Access denied.');
      case 'CONNECTION_UNAVAILABLE':
      case 'SCHEMA_INCOMPATIBLE':
        return new AppError(503, 'DATABASE_UNAVAILABLE', 'Database storage is unavailable.');
      default:
        return new AppError(500, 'DATABASE_ERROR', 'A storage error occurred.');
    }
  }
  return new AppError(500, 'DATABASE_ERROR', 'A storage error occurred.');
}

function requireAuth(request: FastifyRequest) {
  const auth = getAuthContext(request);
  const token = getVerifiedBearerToken(request);
  if (!auth || !token) throw new AppError(401, 'AUTH_REQUIRED', 'Sign in to continue.');
  return { auth, token };
}

export function registerCollectionRoutes(
  app: FastifyInstance,
  deps: CollectionRouteDependencies,
): void {
  const guard = { preHandler: [deps.authenticate] };

  async function resolveContext(
    request: FastifyRequest,
    workspaceIdParam: string,
    projectIdParam: string,
    action: Permission,
  ) {
    const { auth, token } = requireAuth(request);
    const repo =
      deps.collectionRepository ??
      (deps.collectionRepositoryFactory ? deps.collectionRepositoryFactory(token) : null);
    if (!deps.governanceRepository || !repo) {
      throw new AppError(
        503,
        'DATABASE_UNAVAILABLE',
        'Collection storage is not configured on the API server.',
      );
    }

    const workspace = await deps.governanceRepository.getWorkspaceByIdOrSlug(
      token,
      workspaceIdParam,
    );
    if (!workspace) {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }
    const membership = await deps.governanceRepository.getMembership(
      token,
      workspace.id,
      auth.userId,
    );
    if (!membership || membership.status !== 'active') {
      throw new AppError(404, 'WORKSPACE_NOT_FOUND', 'Workspace not found.');
    }

    const project = await deps.governanceRepository.getProjectByIdOrSlug(
      token,
      workspace.id,
      projectIdParam,
    );
    if (!project) {
      throw new AppError(404, 'PROJECT_NOT_FOUND', 'Project not found.');
    }

    deps.authorization.assertAllowed(request.id, {
      actorId: auth.userId,
      accessMode: 'authenticated',
      action,
      resourceType: 'dataset',
      resourceId: project.id,
      workspaceId: workspace.id,
      workspaceType: workspace.type,
      workspaceStatus: workspace.status,
      workspaceRole: membership.role,
      membershipStatus: membership.status,
      projectStatus: project.status,
    });

    return {
      auth,
      workspace,
      project,
      repo,
    };
  }

  app.get<{
    Params: { workspaceId: string; projectId: string };
    Querystring: { limit?: string; includeArchived?: string };
  }>('/v1/workspaces/:workspaceId/projects/:projectId/collections', guard, async (request) => {
    const { workspace, project, repo } = await resolveContext(
      request,
      request.params.workspaceId,
      request.params.projectId,
      'dataset:read',
    );
    const limitParsed = pageLimitSchema.safeParse(request.query.limit);
    const limit = limitParsed.success ? limitParsed.data : undefined;
    const includeArchived = request.query.includeArchived !== 'false';
    try {
      const collections = await repo.listByProject(workspace.id, project.id, {
        includeArchived,
        ...(limit !== undefined ? { limit } : {}),
      });
      return { collections };
    } catch (err) {
      throw mapStorageErrorToAppError(err);
    }
  });

  app.post<{ Params: { workspaceId: string; projectId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId/collections',
    guard,
    async (request, reply) => {
      const { auth, workspace, project, repo } = await resolveContext(
        request,
        request.params.workspaceId,
        request.params.projectId,
        'dataset:write',
      );
      const parsed = createCollectionSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid collection payload.');
      }
      try {
        const collection = await repo.create({
          workspaceId: workspace.id,
          projectId: project.id,
          name: parsed.data.name,
          slug: parsed.data.slug,
          description: parsed.data.description ?? null,
          schemaDefinition: parsed.data.schemaDefinition,
          schemaVersion: parsed.data.schemaVersion,
          conflictStrategy: parsed.data.conflictStrategy,
          createdBy: auth.userId,
        });
        return reply.status(201).send({ collection });
      } catch (err) {
        throw mapStorageErrorToAppError(err);
      }
    },
  );

  app.patch<{ Params: { workspaceId: string; projectId: string; collectionId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId/collections/:collectionId',
    guard,
    async (request) => {
      const { workspace, project, repo } = await resolveContext(
        request,
        request.params.workspaceId,
        request.params.projectId,
        'dataset:write',
      );
      const parsed = updateCollectionSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid collection update.');
      }
      const existing = await repo.getByIdOrSlug(
        workspace.id,
        project.id,
        request.params.collectionId,
      );
      if (!existing) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
      try {
        const collection = await repo.update(workspace.id, project.id, existing.id, {
          ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
          ...(parsed.data.description !== undefined
            ? { description: parsed.data.description }
            : {}),
          ...(parsed.data.schemaDefinition !== undefined
            ? { schemaDefinition: parsed.data.schemaDefinition }
            : {}),
          ...(parsed.data.schemaVersion !== undefined
            ? { schemaVersion: parsed.data.schemaVersion }
            : {}),
          ...(parsed.data.conflictStrategy !== undefined
            ? { conflictStrategy: parsed.data.conflictStrategy }
            : {}),
        });
        return { collection };
      } catch (err) {
        throw mapStorageErrorToAppError(err);
      }
    },
  );

  app.post<{ Params: { workspaceId: string; projectId: string; collectionId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId/collections/:collectionId/archive',
    guard,
    async (request) => {
      const { workspace, project, repo } = await resolveContext(
        request,
        request.params.workspaceId,
        request.params.projectId,
        'project:archive',
      );
      const existing = await repo.getByIdOrSlug(
        workspace.id,
        project.id,
        request.params.collectionId,
      );
      if (!existing) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
      try {
        const collection = await repo.setArchived(workspace.id, project.id, existing.id, true);
        return { collection };
      } catch (err) {
        throw mapStorageErrorToAppError(err);
      }
    },
  );

  app.post<{ Params: { workspaceId: string; projectId: string; collectionId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId/collections/:collectionId/restore',
    guard,
    async (request) => {
      const { workspace, project, repo } = await resolveContext(
        request,
        request.params.workspaceId,
        request.params.projectId,
        'project:restore',
      );
      const existing = await repo.getByIdOrSlug(
        workspace.id,
        project.id,
        request.params.collectionId,
      );
      if (!existing) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
      try {
        const collection = await repo.setArchived(workspace.id, project.id, existing.id, false);
        return { collection };
      } catch (err) {
        throw mapStorageErrorToAppError(err);
      }
    },
  );

  app.delete<{ Params: { workspaceId: string; projectId: string; collectionId: string } }>(
    '/v1/workspaces/:workspaceId/projects/:projectId/collections/:collectionId',
    guard,
    async (request, reply) => {
      const { workspace, project, repo } = await resolveContext(
        request,
        request.params.workspaceId,
        request.params.projectId,
        'project:delete',
      );
      const existing = await repo.getByIdOrSlug(
        workspace.id,
        project.id,
        request.params.collectionId,
      );
      if (!existing) throw new AppError(404, 'COLLECTION_NOT_FOUND', 'Collection not found.');
      try {
        await repo.delete(workspace.id, project.id, existing.id);
        return reply.status(204).send();
      } catch (err) {
        throw mapStorageErrorToAppError(err);
      }
    },
  );
}
