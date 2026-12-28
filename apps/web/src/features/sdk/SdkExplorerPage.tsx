import { useRef, useState } from 'react';
import {
  SDK_ERROR_CODES,
  SDK_ERROR_METADATA,
  SDK_METHOD_REGISTRY,
  SDK_RUNTIME_COMPATIBILITY_MATRIX,
  SDK_VERSION,
  createSyncClient,
  defineCollection,
  type SdkLifecycleState,
  type SyncClient,
} from '@synclab/sdk';
import {
  NON_DURABLE_CAPABILITIES,
  createInMemoryStorageAdapter,
  createMockTransportAdapter,
} from '@synclab/sdk/testing';
import {
  Alert,
  Badge,
  Button,
  CodeBlock,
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

const sandboxTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  completed: z.boolean(),
});

const sandboxTasks = defineCollection({
  name: 'tasks',
  schema: sandboxTaskSchema,
  schemaVersion: 1,
  conflictPolicy: 'three-way-merge',
});

const QUICK_START_SNIPPET = `import { z } from 'zod';
import { createSyncClient, defineCollection } from '@synclab/sdk';

const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string(), completed: z.boolean() }),
  schemaVersion: 1,
  conflictPolicy: 'three-way-merge',
});

const client = createSyncClient({
  workspaceId: 'my-workspace',
  projectId: 'my-project',
  replicaId: 'replica-01',
  storage,
  transport,
  collections: [tasks],
});

await client.initialize();
await client.start();
const result = await client.collection('tasks').create({
  id: crypto.randomUUID(),
  title: 'Learn Python DSA',
  completed: false,
});
await client.sync();
await client.dispose();`;

type SandboxClient = SyncClient<readonly [typeof sandboxTasks]>;

export default function SdkExplorerPage() {
  const clientRef = useRef<SandboxClient | null>(null);
  const onlineRef = useRef(true);
  const counterRef = useRef(0);

  const [lifecycle, setLifecycle] = useState<SdkLifecycleState>('created');
  const [online, setOnline] = useState(true);
  const [localCount, setLocalCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncedCount, setSyncedCount] = useState(0);
  const [statusMessage, setStatusMessage] = useState('Client created (awaiting initialize).');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const ensureClient = (): SandboxClient => {
    if (clientRef.current) return clientRef.current;
    const baseTransport = createMockTransportAdapter();
    const client = createSyncClient({
      workspaceId: 'ws-sdk-sandbox',
      projectId: 'proj-sdk-sandbox',
      replicaId: 'replica-browser-sandbox',
      storage: createInMemoryStorageAdapter(),
      transport: {
        adapterId: baseTransport.adapterId,
        protocolVersion: baseTransport.protocolVersion,
        push: async (ops, ctx) => {
          if (!onlineRef.current) throw new Error('Simulated offline mode.');
          return baseTransport.push(ops, ctx);
        },
        pull: async (cursor, ctx) => {
          if (!onlineRef.current) throw new Error('Simulated offline mode.');
          return baseTransport.pull(cursor, ctx);
        },
      },
      collections: [sandboxTasks],
    });
    clientRef.current = client;
    return client;
  };

  const refreshCounts = async (client: SandboxClient) => {
    const status = await client.getStatus();
    setLifecycle(status.lifecycle);
    setPendingCount(status.pendingCount);
    if (status.lifecycle !== 'disposed' && status.lifecycle !== 'created') {
      const list = await client.collection('tasks').list();
      setLocalCount(list.length);
      const ops = await client.getPendingOperations();
      setSyncedCount(ops.filter((o) => o.status === 'acknowledged').length);
    }
  };

  const runAction = async (label: string, fn: (client: SandboxClient) => Promise<void>) => {
    setErrorMessage(null);
    try {
      const client = ensureClient();
      await fn(client);
      await refreshCounts(client);
      setStatusMessage(label);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Action failed.');
    }
  };

  const handleToggleOnline = () => {
    setOnline((prev) => {
      onlineRef.current = !prev;
      setStatusMessage(!prev ? 'Transport switched online.' : 'Transport switched offline.');
      return !prev;
    });
  };

  const handleReset = async () => {
    if (clientRef.current) {
      try {
        await clientRef.current.dispose();
      } catch {
        // Ignore cleanup errors on reset
      }
      clientRef.current = null;
    }
    counterRef.current = 0;
    onlineRef.current = true;
    setOnline(true);
    setLifecycle('created');
    setLocalCount(0);
    setPendingCount(0);
    setSyncedCount(0);
    setErrorMessage(null);
    setStatusMessage('Client created (awaiting initialize).');
  };

  const runtimeTone = (status: string): 'success' | 'warning' | 'neutral' => {
    if (status === 'verified_local') return 'success';
    if (status === 'planned') return 'warning';
    return 'neutral';
  };

  return (
    <PageLayout>
      <PageHeader
        title="SDK Explorer"
        description="Offline by design. Consistent by engineering. Inspect @synclab/sdk contracts, adapter capabilities, runtime compatibility, and structured error codes."
        status={
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">@synclab/sdk {SDK_VERSION}</Badge>
            <Badge tone="warning">Unpublished (private)</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Honest package & sandbox boundary"
        description="@synclab/sdk is a prerelease workspace package (not yet published to npm). The Lifecycle Sandbox below executes the real @synclab/sdk engine against an explicitly NON-DURABLE in-memory adapter — it does not write to SQLite or Supabase."
      />

      <Tabs defaultValue="sandbox" className="space-y-4">
        <TabsList aria-label="SDK Explorer sections">
          <TabsTrigger value="sandbox">Lifecycle Sandbox</TabsTrigger>
          <TabsTrigger value="api">API Explorer</TabsTrigger>
          <TabsTrigger value="adapters">Adapters &amp; Runtime</TabsTrigger>
          <TabsTrigger value="errors">Error Reference</TabsTrigger>
        </TabsList>

        <TabsContent value="sandbox" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    SyncLab SDK Sandbox (Non-Durable In-Memory)
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Try initializing the client, going offline, creating records, reconnecting, and
                    synchronizing.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={online ? 'success' : 'warning'}>
                    {online ? 'Online' : 'Offline'}
                  </Badge>
                  <Badge tone={lifecycle === 'disposed' ? 'danger' : 'info'}>{lifecycle}</Badge>
                </div>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Local records</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {localCount}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Pending</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {pendingCount}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Synced</div>
                  <div className="mt-1 font-mono text-2xl font-semibold text-[var(--foreground)]">
                    {syncedCount}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" size="compact" onClick={handleToggleOnline}>
                  {online ? 'Go offline' : 'Go online'}
                </Button>
                <Button
                  variant="primary"
                  size="compact"
                  onClick={() => void runAction('Client initialized.', (c) => c.initialize())}
                >
                  Initialize
                </Button>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => void runAction('Client running.', (c) => c.start())}
                >
                  Start / Resume
                </Button>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() =>
                    void runAction('Created local record + outbox entry.', async (c) => {
                      counterRef.current += 1;
                      await c.collection('tasks').create({
                        id: `task-${counterRef.current}`,
                        title: `Sandbox task ${counterRef.current}`,
                        completed: false,
                      });
                    })
                  }
                >
                  Create record
                </Button>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() =>
                    void runAction('Sync cycle completed.', async (c) => {
                      await c.sync();
                    })
                  }
                >
                  Sync records
                </Button>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() =>
                    void runAction('Client paused.', async (c) => {
                      c.pause();
                    })
                  }
                >
                  Pause
                </Button>
                <Button
                  variant="destructive"
                  size="compact"
                  onClick={() => void runAction('Client disposed.', (c) => c.dispose())}
                >
                  Dispose
                </Button>
                <Button variant="ghost" size="compact" onClick={() => void handleReset()}>
                  Reset demonstration
                </Button>
              </div>

              <p className="font-mono text-xs text-[var(--foreground-muted)]">{statusMessage}</p>
              {errorMessage ? (
                <Alert tone="danger" title="SDK Error" description={errorMessage} />
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="api" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Public Method Registry
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Method</TableHead>
                    <TableHead>Signature</TableHead>
                    <TableHead>Stability</TableHead>
                    <TableHead>Description</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {SDK_METHOD_REGISTRY.map((m) => (
                    <TableRow key={m.name}>
                      <TableCell className="font-mono text-xs">{m.name}</TableCell>
                      <TableCell className="font-mono text-xs">{m.signature}</TableCell>
                      <TableCell>
                        <Badge tone="warning">{m.stability}</Badge>
                      </TableCell>
                      <TableCell className="text-xs">{m.description}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Quick Start Example
              </h2>
            </PanelHeader>
            <PanelBody>
              <CodeBlock
                code={QUICK_START_SNIPPET}
                language="typescript"
                filename="quick-start.ts"
                showLineNumbers
                highlightLines={[11, 12, 13, 14, 15, 16, 17, 18]}
                allowExpand
                allowWrapToggle
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="adapters" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Runtime Compatibility Matrix
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Runtime</TableHead>
                    <TableHead>Adapter / Scope</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Notes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {SDK_RUNTIME_COMPATIBILITY_MATRIX.map((row) => (
                    <TableRow key={row.runtime}>
                      <TableCell className="text-xs font-medium">{row.runtime}</TableCell>
                      <TableCell className="font-mono text-xs">{row.adapter}</TableCell>
                      <TableCell>
                        <Badge tone={runtimeTone(row.status)}>{row.status}</Badge>
                      </TableCell>
                      <TableCell className="text-xs">{row.notes}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Testing Adapter Capabilities (@synclab/sdk/testing)
              </h2>
            </PanelHeader>
            <PanelBody className="flex flex-wrap gap-2">
              {Object.entries(NON_DURABLE_CAPABILITIES).map(([cap, supported]) => (
                <Badge key={cap} tone={supported ? 'success' : 'neutral'}>
                  {cap}: {supported ? 'true' : 'false'}
                </Badge>
              ))}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="errors" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Structured Error Reference (v1)
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Retryable</TableHead>
                    <TableHead>Recommended Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {SDK_ERROR_CODES.map((code) => {
                    const meta = SDK_ERROR_METADATA[code];
                    return (
                      <TableRow key={code}>
                        <TableCell className="font-mono text-xs">{code}</TableCell>
                        <TableCell>
                          <Badge tone={meta.retryable ? 'warning' : 'neutral'}>
                            {meta.retryable ? 'retryable' : 'non-retryable'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">{meta.recommendedAction}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
