import { NodeSqliteAdapter } from '@synclab/sqlite-adapter/node';
import { openReplicaStores } from '@synclab/sqlite-adapter';
import type { CollectionDefinition } from './contracts.js';
import { createSqliteClient, type ReplicaConfig } from './sqlite.js';
import { toSdkError } from './errors.js';

export function createNodeSyncClient<const T extends readonly CollectionDefinition[]>(
  options: ReplicaConfig<T> & { rootDir: string },
) {
  if (!options.rootDir?.trim()) throw toSdkError(null, 'CONFIGURATION_INVALID');
  return createSqliteClient(options, async (scope) => {
    const adapter = new NodeSqliteAdapter({ scope, mode: 'node-file', rootDir: options.rootDir });
    adapter.open();
    try {
      if (!adapter.verifyIntegrity().ok) throw toSdkError(null, 'STORAGE_INTEGRITY_FAILURE');
      return {
        stores: openReplicaStores(scope, adapter.createMutationStore()),
        close: () => adapter.close(),
      };
    } catch (e) {
      adapter.close();
      throw e;
    }
  });
}
