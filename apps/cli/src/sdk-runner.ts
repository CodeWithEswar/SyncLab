import { isAbsolute } from 'node:path';
import { z } from 'zod';
import { defineCollection, isSdkError } from '@synclab/sdk';
import { EXIT_CODES, type ExitCodeValue } from './contracts.js';

interface RunnerResult {
  exitCode: ExitCodeValue;
  data: Record<string, unknown>;
}
const failure = (exitCode: ExitCodeValue, code: string): RunnerResult => ({
  exitCode,
  data: { code },
});
const id = z.string().uuid();
const scope = z.object({
  workspaceId: id,
  projectId: id,
  replicaId: id,
  collectionId: id,
  rootDir: z.string().refine(isAbsolute),
});
const tasks = defineCollection({
  name: 'tasks',
  schema: z.strictObject({ id, title: z.string().min(1), completed: z.boolean() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

// A checkout's config cannot redirect a session token. Require an explicit trusted
// origin and scoped database location supplied by the invoking process.
export async function runSdkCommand(
  command: 'auth status' | 'sync status' | 'sync run',
  env: Readonly<Record<string, string | undefined>>,
): Promise<RunnerResult> {
  const token = env['SYNCLAB_ACCESS_TOKEN'];
  if (!token || /\s/.test(token))
    return failure(EXIT_CODES.authRequired, 'AUTHENTICATION_REQUIRED');
  const url = env['SYNCLAB_API_URL'];
  if (!url || !URL.canParse(url))
    return failure(EXIT_CODES.invalidArgsOrConfig, 'CONFIGURATION_INVALID');
  const endpoint = new URL(url);
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    endpoint.pathname !== '/' ||
    (endpoint.protocol !== 'https:' &&
      !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(endpoint.hostname)))
  )
    return failure(EXIT_CODES.invalidArgsOrConfig, 'CONFIGURATION_INVALID');
  const settings = scope.safeParse({
    workspaceId: env['SYNCLAB_WORKSPACE_ID'],
    projectId: env['SYNCLAB_PROJECT_ID'],
    replicaId: env['SYNCLAB_DEVICE_ID'],
    collectionId: env['SYNCLAB_TASKS_ID'],
    rootDir: env['SYNCLAB_REPLICA_DIR'],
  });
  if (command !== 'auth status' && !settings.success)
    return failure(EXIT_CODES.invalidArgsOrConfig, 'CONFIGURATION_INVALID');
  let accountId: string;
  try {
    const response = await fetch(endpoint.origin + '/v1/me', {
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { authorization: 'Bearer ' + token },
    });
    if (response.status === 401) return failure(EXIT_CODES.authRequired, 'AUTHENTICATION_REQUIRED');
    if (response.status === 403) return failure(EXIT_CODES.authzDenied, 'AUTHORIZATION_DENIED');
    if (!response.ok) return failure(EXIT_CODES.networkFailure, 'NETWORK_UNAVAILABLE');
    accountId = z.object({ userId: id }).parse(await response.json()).userId;
  } catch {
    return failure(EXIT_CODES.networkFailure, 'SESSION_VERIFICATION_FAILED');
  }
  if (command === 'auth status')
    return { exitCode: EXIT_CODES.ok, data: { authenticated: true, tokenStored: false } };
  if (!settings.success) return failure(EXIT_CODES.invalidArgsOrConfig, 'CONFIGURATION_INVALID');
  try {
    const { createNodeSyncClient } = await import('@synclab/sdk/node');
    const { collectionId, ...config } = settings.data;
    const client = createNodeSyncClient({
      ...config,
      accountId,
      collections: [tasks],
      collectionIds: { tasks: collectionId },
      connection: { baseUrl: endpoint.origin, auth: { getAccessToken: async () => token } },
      policy: () => ({ role: null, authState: 'expired' }),
    });
    try {
      await client.initialize();
      const result = command === 'sync run' ? await client.sync() : undefined;
      const { checkpoint, pendingCount, openConflictsCount, durablePersistence } =
        await client.getStatus();
      const data = { checkpoint, pendingCount, openConflictsCount, durablePersistence, ...result };
      return {
        data,
        exitCode: result?.unknownCount
          ? EXIT_CODES.inconclusive
          : result?.rejectedCount
            ? EXIT_CODES.assertionFailure
            : result?.conflictedCount
              ? EXIT_CODES.conflict
              : EXIT_CODES.ok,
      };
    } finally {
      await client.dispose();
    }
  } catch (error) {
    const code = isSdkError(error) ? error.code : 'STORAGE_UNAVAILABLE';
    return failure(
      code === 'AUTHORIZATION_DENIED'
        ? EXIT_CODES.authzDenied
        : code === 'AUTHENTICATION_REQUIRED'
          ? EXIT_CODES.authRequired
          : code === 'NETWORK_UNAVAILABLE' || code === 'REQUEST_TIMEOUT'
            ? EXIT_CODES.networkFailure
            : code === 'PROTOCOL_INCOMPATIBLE' || code === 'SCHEMA_INCOMPATIBLE'
              ? EXIT_CODES.incompatible
              : code === 'RESOURCE_LIMIT_EXCEEDED'
                ? EXIT_CODES.resourceLimit
                : EXIT_CODES.storageUnavailable,
      code,
    );
  }
}
