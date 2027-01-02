import { createNodeSyncClient } from '@synclab/sdk/node';
import { defineCollection, type SdkAuthProvider } from '@synclab/sdk';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';

export function connect(
  scope: {
    accountId: string;
    workspaceId: string;
    projectId: string;
    replicaId: string;
    collectionIds: { tasks: string };
    rootDir: string;
  },
  baseUrl: string,
  auth: SdkAuthProvider,
  canEditOffline: () => boolean,
  subscribeWakeups?: (notify: () => void) => () => void,
) {
  return createNodeSyncClient({
    ...scope,
    connection: { baseUrl, auth },
    // Keep sequential commits within the cycle deadline on a high-latency database link.
    batchSize: 8,
    timeoutMs: 60000,
    ...(subscribeWakeups ? { subscribeWakeups } : {}),
    policy: () =>
      canEditOffline()
        ? { role: 'editor', authState: 'cached' }
        : { role: null, authState: 'expired' },
    collections: [
      defineCollection({
        name: 'tasks',
        schema: z.object({ id: z.string().uuid(), title: z.string() }),
        schemaVersion: 1,
        conflictPolicy: 'manual',
      }),
    ],
  });
}

// Pass a user-scoped client with a publishable key. The host owns the session.
export async function connectSupabase(
  scope: Parameters<typeof connect>[0],
  baseUrl: string,
  supabase: SupabaseClient,
  canEditOffline: () => boolean,
  report: (message: string) => void,
) {
  const { data, error } = await supabase.auth.getUser();
  if (error || data.user?.id !== scope.accountId) throw new Error('Verify the active account.');
  const auth: SdkAuthProvider = {
    async getAccessToken() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      return session?.user.id === scope.accountId ? session.access_token : null;
    },
    async refreshAccessToken() {
      const {
        data: { session },
      } = await supabase.auth.refreshSession();
      return session?.user.id === scope.accountId ? session.access_token : null;
    },
    subscribe(listener) {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        listener({
          accountId: session?.user.id ?? null,
          accessToken: session?.access_token ?? null,
        });
      });
      return () => subscription.unsubscribe();
    },
  };
  const client = connect(scope, baseUrl, auth, canEditOffline, (notify) => {
    const channel = supabase
      .channel('sdk-' + crypto.randomUUID())
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'change_log',
          filter: 'project_id=eq.' + scope.projectId,
        },
        ({ new: row }) => {
          if (row['workspace_id'] === scope.workspaceId && row['project_id'] === scope.projectId)
            notify();
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') notify();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')
          report('Realtime unavailable. Pull to catch up.');
      });
    return () => {
      void supabase.removeChannel(channel).then(
        (status) => {
          if (status !== 'ok') report('Realtime cleanup incomplete.');
        },
        () => report('Realtime cleanup failed.'),
      );
    };
  });
  try {
    await client.initialize();
    await client.start();
    return client;
  } catch (error) {
    await client.dispose();
    throw error;
  }
}
