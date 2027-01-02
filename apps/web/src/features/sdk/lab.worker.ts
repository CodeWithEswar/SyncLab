import { createSqliteClient } from '@synclab/sdk/sqlite';
import { toSdkError } from '@synclab/sdk';
import { BrowserSqliteSession } from '@synclab/sqlite-adapter/browser';
import { deriveDatabaseId } from '@synclab/storage-contracts';
import { action, localLab, tasks, line, initial } from './lab';
const laboratory = 'ab1ab000-0000-4000-8000-00000000000';
const client = createSqliteClient(
  {
    accountId: laboratory + '1',
    workspaceId: laboratory + '2',
    projectId: laboratory + '3',
    replicaId: laboratory + '4',
    collections: [tasks],
    collectionIds: { tasks: laboratory + '5' },
    policy: () => ({ role: null, authState: 'guest-local' }),
  },
  async (scope) => {
    const databaseId = deriveDatabaseId(scope);
    if (!navigator.locks) throw toSdkError(null, 'STORAGE_CAPABILITY_MISSING');
    return new Promise((resolve, reject) => {
      void navigator.locks
        .request('synclab-db-write:' + databaseId, { ifAvailable: true }, async (lock) => {
          if (!lock) throw toSdkError(null, 'STORAGE_UNAVAILABLE');
          const session = await BrowserSqliteSession.open({
            scope,
            databaseId,
            allowMemoryFallback: false,
          });
          try {
            if (session.persistenceMode !== 'opfs' || !session.verifyIntegrity().ok)
              throw toSdkError(null, 'STORAGE_INTEGRITY_FAILURE');
            const stores = session.openReplica(scope);
            await new Promise<void>((close) => resolve({ stores, close }));
          } finally {
            session.close();
          }
        })
        .catch(reject);
    });
  },
);
const lab = localLab(client);
self.onmessage = async ({ data }: MessageEvent<unknown>) => {
  try {
    self.postMessage(await lab.run(action.parse(data)));
  } catch {
    self.postMessage({
      ...initial(),
      online: false,
      lifecycle: 'failed',
      error: 'Could not access the SQLite laboratory.',
      events: [line('storage', 'Database unavailable.', 'error')],
    });
  }
};
