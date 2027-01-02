import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as fc from 'fast-check';
import { StrictMode } from 'react';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createSyncClient, defineCollection } from '@synclab/sdk';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';
import {
  SyncErrorBoundary,
  SyncProvider,
  SyncStatus,
  applySubscriptionModelEvent,
  createInitialSubscriptionModel,
  createSyncExternalStore,
  useCollection,
  useMutation,
  useRecord,
  useSyncActions,
  useSyncLifecycle,
  useSyncStatus,
} from '../src/index.js';

const taskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  completed: z.boolean(),
});

const tasks = defineCollection({
  name: 'tasks',
  schema: taskSchema,
  schemaVersion: 1,
  conflictPolicy: 'three-way-merge',
});

function TaskHarness() {
  const lifecycle = useSyncLifecycle();
  const pendingCount = useSyncStatus((s) => s.pendingCount);
  const { records } = useCollection('tasks');
  const { status: recStatus } = useRecord('tasks', 't-1');
  const mutation = useMutation('tasks');
  const actions = useSyncActions();

  return (
    <div>
      <span data-testid="lifecycle">{lifecycle}</span>
      <span data-testid="pending">{pendingCount}</span>
      <span data-testid="count">{records.length}</span>
      <span data-testid="rec-status">{recStatus}</span>
      <button
        type="button"
        onClick={() => void mutation.create({ id: 't-1', title: 'Study CRDTs', completed: false })}
      >
        Add task
      </button>
      <button type="button" onClick={() => void actions.sync()}>
        Sync now
      </button>
      <SyncStatus>
        {(s) => <span data-testid="headless-cp">{s.checkpoint ?? 'none'}</span>}
      </SyncStatus>
    </div>
  );
}

describe('@synclab/react Phase 33 — Provider, External Store, StrictMode & Hooks', () => {
  it('maintains referentially stable external store snapshots and reference-counts subscriptions (RCT-005, 006)', async () => {
    const client = createSyncClient({
      workspaceId: 'ws-r',
      projectId: 'proj-r',
      replicaId: 'rep-r',
      storage: createInMemoryStorageAdapter(),
      transport: createMockTransportAdapter(),
      collections: [tasks],
    });
    const store = createSyncExternalStore(client);
    const s1 = store.getSnapshot();
    const s2 = store.getSnapshot();
    expect(s1).toBe(s2);
    expect(store.getServerSnapshot().lifecycle).toBe('created');

    const unsub1 = store.subscribe(() => undefined);
    const unsub2 = store.subscribe(() => undefined);
    expect(store.getSubscriberCount()).toBe(2);
    unsub1();
    expect(store.getSubscriberCount()).toBe(1);
    unsub2();
    expect(store.getSubscriberCount()).toBe(0);
    await client.dispose();
  });

  it('works cleanly under React.StrictMode with external ownership and reactive CRUD/sync', async () => {
    const client = createSyncClient({
      workspaceId: 'ws-strict',
      projectId: 'proj-strict',
      replicaId: 'rep-strict',
      storage: createInMemoryStorageAdapter(),
      transport: createMockTransportAdapter(),
      collections: [tasks],
    });
    await client.initialize();
    await client.start();

    const { unmount } = render(
      <StrictMode>
        <SyncProvider client={client} ownership="external">
          <TaskHarness />
        </SyncProvider>
      </StrictMode>,
    );

    await waitFor(() => expect(screen.getByTestId('lifecycle')).toHaveTextContent('running'));
    expect(screen.getByTestId('rec-status')).toHaveTextContent('missing');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Add task' }));
    });
    await waitFor(() => expect(screen.getByTestId('count')).toHaveTextContent('1'));
    expect(screen.getByTestId('rec-status')).toHaveTextContent('available');
    expect(screen.getByTestId('pending')).toHaveTextContent('1');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Sync now' }));
    });
    await waitFor(() => expect(screen.getByTestId('pending')).toHaveTextContent('0'));
    expect(screen.getByTestId('headless-cp')).toHaveTextContent('cur_1');

    // External ownership must NOT dispose client on unmount (RCT-019).
    unmount();
    expect((await client.getStatus()).lifecycle).toBe('running');
    await client.dispose();
  });

  it('isolates render errors in SyncErrorBoundary and isolates independent multi-client providers', async () => {
    const Boom = () => {
      throw new Error('render boom');
    };
    render(
      <SyncErrorBoundary fallback={(err) => <span data-testid="fb">{err.message}</span>}>
        <Boom />
      </SyncErrorBoundary>,
    );
    expect(screen.getByTestId('fb')).toHaveTextContent('render boom');

    const cA = createSyncClient({
      workspaceId: 'ws-a',
      projectId: 'proj-a',
      replicaId: 'rep-a',
      storage: createInMemoryStorageAdapter(),
      transport: createMockTransportAdapter(),
      collections: [tasks],
    });
    const cB = createSyncClient({
      workspaceId: 'ws-b',
      projectId: 'proj-b',
      replicaId: 'rep-b',
      storage: createInMemoryStorageAdapter(),
      transport: createMockTransportAdapter(),
      collections: [tasks],
    });
    await cA.initialize();
    await cB.initialize();
    await cA.collection('tasks').create({ id: 'a1', title: 'Only A', completed: false });

    const Count = ({ label }: { label: string }) => {
      const { records } = useCollection('tasks');
      return <span data-testid={label}>{records.length}</span>;
    };
    render(
      <div>
        <SyncProvider client={cA}>
          <Count label="a" />
        </SyncProvider>
        <SyncProvider client={cB}>
          <Count label="b" />
        </SyncProvider>
      </div>,
    );
    await waitFor(() => expect(screen.getByTestId('a')).toHaveTextContent('1'));
    expect(screen.getByTestId('b')).toHaveTextContent('0');
    await cA.dispose();
    await cB.dispose();
  });

  it('property-based: selective subscriptions never produce more modelled renders than global context', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom('create_task', 'go_offline', 'ack_tasks'), {
          minLength: 1,
          maxLength: 20,
        }),
        (events) => {
          let g = createInitialSubscriptionModel('global_context');
          let s = createInitialSubscriptionModel('selective');
          for (const e of events) {
            g = applySubscriptionModelEvent(g, e);
            s = applySubscriptionModelEvent(s, e);
          }
          const gTotal =
            g.taskListRenders +
            g.pendingBadgeRenders +
            g.networkIndicatorRenders +
            g.settingsPanelRenders;
          const sTotal =
            s.taskListRenders +
            s.pendingBadgeRenders +
            s.networkIndicatorRenders +
            s.settingsPanelRenders;
          expect(sTotal).toBeLessThanOrEqual(gTotal);
          expect(s.settingsPanelRenders).toBe(0);
        },
      ),
      { numRuns: 40 },
    );
  });
});

it('keeps a provider-owned client alive across StrictMode replay and refreshes on pull', async () => {
  const client = createSyncClient({
    workspaceId: 'lab',
    projectId: 'demo',
    replicaId: 'browser',
    collections: [tasks],
    storage: createInMemoryStorageAdapter(),
    transport: {
      ...createMockTransportAdapter(),
      async pull() {
        return {
          nextCursor: 'one',
          changes: [
            {
              collection: 'tasks',
              id: 't-1',
              revision: 1,
              deleted: false,
              updatedAt: new Date().toISOString(),
              data: { id: 't-1', title: 'Remote', completed: false },
            },
          ],
        };
      },
    },
  });
  const tree = render(
    <StrictMode>
      <SyncProvider client={client} ownership="provider" autoInitialize autoStart>
        <TaskHarness />
      </SyncProvider>
    </StrictMode>,
  );
  await waitFor(() => expect(screen.getByTestId('lifecycle')).toHaveTextContent('running'));
  await act(async () => {
    await client.pull();
  });
  await waitFor(() => expect(screen.getByTestId('rec-status')).toHaveTextContent('available'));
  tree.unmount();
  await waitFor(async () => expect((await client.getStatus()).lifecycle).toBe('disposed'));
});
