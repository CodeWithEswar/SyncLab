import { useMemo, useRef, useState } from 'react';
import {
  REACT_HOOK_REGISTRY,
  REACT_SDK_VERSION,
  SyncProvider,
  applySubscriptionModelEvent,
  createInitialSubscriptionModel,
  useCollection,
  useMutation,
  useSyncActions,
  useSyncLifecycle,
  useSyncStatus,
  type SubscriptionStrategy,
} from '@synclab/react';
import { createSyncClient, defineCollection } from '@synclab/sdk';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';
import {
  Alert,
  Badge,
  Button,
  PanelBody,
  PanelHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@synclab/ui';
import { z } from 'zod';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

const demoTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  completed: z.boolean(),
});

const demoTasks = defineCollection({
  name: 'tasks',
  schema: demoTaskSchema,
  schemaVersion: 1,
  conflictPolicy: 'three-way-merge',
});

const QUICK_START_CODE = `import { SyncProvider, useCollection, useMutation, useSyncStatus } from '@synclab/react';

export function App({ client }) {
  return (
    <SyncProvider client={client} ownership="external">
      <PendingBadge />
      <TaskList />
    </SyncProvider>
  );
}

function PendingBadge() {
  const pendingCount = useSyncStatus((s) => s.pendingCount);
  return <span>{pendingCount} pending</span>;
}`;

function LiveHooksDemo() {
  const lifecycle = useSyncLifecycle();
  const pendingCount = useSyncStatus((s) => s.pendingCount);
  const checkpoint = useSyncStatus((s) => s.checkpoint);
  const { records } = useCollection('tasks');
  const mutation = useMutation('tasks');
  const actions = useSyncActions();
  const seqRef = useRef(0);

  const handleAdd = async () => {
    seqRef.current += 1;
    await mutation.create({
      id: `react-task-${seqRef.current}`,
      title: `Reactive task ${seqRef.current}`,
      completed: false,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="info">lifecycle: {lifecycle}</Badge>
        <Badge tone={pendingCount > 0 ? 'warning' : 'success'}>pending: {pendingCount}</Badge>
        <Badge tone="neutral">checkpoint: {checkpoint ?? 'none'}</Badge>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          size="compact"
          disabled={mutation.isPending}
          onClick={() => void handleAdd()}
        >
          Create reactive task
        </Button>
        <Button variant="secondary" size="compact" onClick={() => void actions.sync()}>
          Sync now
        </Button>
      </div>
      {records.length === 0 ? (
        <p className="text-xs text-[var(--foreground-muted)]">
          No tasks yet. Create one to observe useCollection() + useSyncStatus() update live.
        </p>
      ) : (
        <ul className="space-y-1 text-xs">
          {records.map((r) => (
            <li
              key={r.id}
              className="rounded border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 font-mono"
            >
              {r.id}: {String(r.data['title'] ?? '')} (rev {r.revision})
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ReactStudioPage() {
  const [strategy, setStrategy] = useState<SubscriptionStrategy>('global_context');
  const [model, setModel] = useState(() => createInitialSubscriptionModel('global_context'));

  const demoClient = useMemo(
    () =>
      createSyncClient({
        workspaceId: 'ws-react-studio',
        projectId: 'proj-react-studio',
        replicaId: 'rep-react-studio',
        storage: createInMemoryStorageAdapter(),
        transport: createMockTransportAdapter(),
        collections: [demoTasks],
      }),
    [],
  );

  const switchStrategy = (next: SubscriptionStrategy) => {
    setStrategy(next);
    setModel(createInitialSubscriptionModel(next));
  };

  const totalRenders =
    model.taskListRenders +
    model.pendingBadgeRenders +
    model.networkIndicatorRenders +
    model.settingsPanelRenders;

  return (
    <PageLayout>
      <PageHeader
        title="React Integration Studio"
        description="Reactive interfaces. Reliable synchronization. Explore @synclab/react providers, selective external stores, StrictMode safety, and typed hooks."
        status={
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">@synclab/react {REACT_SDK_VERSION}</Badge>
            <Badge tone="warning">Unpublished (private)</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Headless React 19 integration layer"
        description="The Selective Subscriptions panel is an educational model (not a React Profiler benchmark). The Live Hooks tab runs the real @synclab/react <SyncProvider> over @synclab/sdk's non-durable in-memory test adapter."
      />

      <Tabs defaultValue="selective" className="space-y-4">
        <TabsList aria-label="React Integration Studio sections">
          <TabsTrigger value="selective">Selective Subscriptions</TabsTrigger>
          <TabsTrigger value="live">Live Hooks Sandbox</TabsTrigger>
          <TabsTrigger value="hooks">Hook Explorer</TabsTrigger>
          <TabsTrigger value="quickstart">Quick Start</TabsTrigger>
        </TabsList>

        <TabsContent value="selective" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Selective Subscription Demonstration (Modelled)
                </h2>
                <div className="flex gap-2">
                  <Button
                    variant={strategy === 'global_context' ? 'primary' : 'secondary'}
                    size="compact"
                    onClick={() => switchStrategy('global_context')}
                  >
                    Global context
                  </Button>
                  <Button
                    variant={strategy === 'selective' ? 'primary' : 'secondary'}
                    size="compact"
                    onClick={() => switchStrategy('selective')}
                  >
                    Selective subscriptions
                  </Button>
                </div>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs font-medium text-[var(--foreground)]">TaskList</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {model.taskListRenders}
                  </div>
                  <div className="text-xs text-[var(--foreground-muted)]">modelled re-renders</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs font-medium text-[var(--foreground)]">PendingBadge</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {model.pendingBadgeRenders}
                  </div>
                  <div className="text-xs text-[var(--foreground-muted)]">modelled re-renders</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs font-medium text-[var(--foreground)]">
                    NetworkIndicator
                  </div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {model.networkIndicatorRenders}
                  </div>
                  <div className="text-xs text-[var(--foreground-muted)]">modelled re-renders</div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs font-medium text-[var(--foreground)]">SettingsPanel</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {model.settingsPanelRenders}
                  </div>
                  <div className="text-xs text-[var(--foreground-muted)]">modelled re-renders</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => setModel((m) => applySubscriptionModelEvent(m, 'create_task'))}
                >
                  Create task
                </Button>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => setModel((m) => applySubscriptionModelEvent(m, 'go_offline'))}
                >
                  Go offline
                </Button>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => setModel((m) => applySubscriptionModelEvent(m, 'ack_tasks'))}
                >
                  Acknowledge tasks
                </Button>
                <Button
                  variant="ghost"
                  size="compact"
                  onClick={() => setModel(createInitialSubscriptionModel(strategy))}
                >
                  Reset
                </Button>
              </div>

              <div className="flex flex-wrap gap-4 font-mono text-xs text-[var(--foreground-muted)]">
                <span>State change events: {model.eventCount}</span>
                <span>Total modelled re-renders: {totalRenders}</span>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="live" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Live &lt;SyncProvider&gt; Sandbox (Non-Durable)
              </h2>
            </PanelHeader>
            <PanelBody>
              <SyncProvider client={demoClient} ownership="external" autoInitialize autoStart>
                <LiveHooksDemo />
              </SyncProvider>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="hooks" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Public Hook Registry
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Hook</TableHead>
                    <TableHead>Signature</TableHead>
                    <TableHead>Description</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {REACT_HOOK_REGISTRY.map((h) => (
                    <TableRow key={h.name}>
                      <TableCell className="font-mono text-xs font-medium">{h.name}</TableCell>
                      <TableCell className="font-mono text-xs">{h.signature}</TableCell>
                      <TableCell className="text-xs">{h.description}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="quickstart" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Minimal Integration Example
              </h2>
            </PanelHeader>
            <PanelBody>
              <pre className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-4 font-mono text-xs text-[var(--foreground)]">
                {QUICK_START_CODE}
              </pre>
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
