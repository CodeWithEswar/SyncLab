import { useMemo, useRef, useState } from 'react';
import {
  formatMinorUnits,
  runInventoryComparisonScenario,
  runLedgerLostAckScenario,
  runNoteConflictScenario,
  runTaskCollaborationScenario,
  type InventorySyncStrategy,
} from '@synclab/core';
import {
  SyncProvider,
  useCollection,
  useMutation,
  useSyncActions,
  useSyncStatus,
} from '@synclab/react';
import { createSyncClient, defineCollection } from '@synclab/sdk';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';
import {
  Alert,
  Badge,
  Button,
  FieldLabel,
  FormField,
  Input,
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

const appTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  priority: z.enum(['low', 'medium', 'high']),
  completed: z.boolean(),
});

const appTasks = defineCollection({
  name: 'tasks',
  schema: appTaskSchema,
  schemaVersion: 1,
  conflictPolicy: 'three-way-merge',
});

function TasksLiveApp() {
  const { records } = useCollection('tasks');
  const pendingCount = useSyncStatus((s) => s.pendingCount);
  const mutation = useMutation('tasks');
  const actions = useSyncActions();
  const [titleInput, setTitleInput] = useState('Review inventory reconciliation');
  const seqRef = useRef(0);

  const handleCreate = async () => {
    const trimmed = titleInput.trim();
    if (!trimmed) return;
    seqRef.current += 1;
    await mutation.create({
      id: `app-task-${seqRef.current}`,
      title: trimmed,
      priority: 'high',
      completed: false,
    });
    setTitleInput('');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <FormField className="min-w-0 flex-1">
          <FieldLabel htmlFor="app-task-title">New task title</FieldLabel>
          <Input
            id="app-task-title"
            value={titleInput}
            onChange={(e) => setTitleInput(e.target.value)}
            placeholder="Describe task…"
          />
        </FormField>
        <Button
          variant="primary"
          size="sm"
          disabled={mutation.isPending}
          onClick={() => void handleCreate()}
        >
          Add task
        </Button>
        <Button variant="secondary" size="sm" onClick={() => void actions.sync()}>
          Sync ({pendingCount} pending)
        </Button>
      </div>
      {records.length === 0 ? (
        <p className="text-xs text-[var(--foreground-muted)]">
          No tasks in local store yet. Uses real @synclab/react hooks over @synclab/sdk.
        </p>
      ) : (
        <ul className="space-y-1.5 text-xs">
          {records.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            >
              <span className="font-medium text-[var(--foreground)]">
                {String(r.data['title'] ?? '')}
              </span>
              <div className="flex items-center gap-2">
                <Badge tone="neutral">{String(r.data['priority'] ?? 'medium')}</Badge>
                <span className="font-mono text-[var(--foreground-subtle)]">rev {r.revision}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ExamplesGalleryPage() {
  // Inventory state
  const [strategy, setStrategy] = useState<InventorySyncStrategy>('validated_movements');
  const [deviceASaleText, setDeviceASaleText] = useState('10');
  const [deviceBSaleText, setDeviceBSaleText] = useState('20');
  const [invRunCount, setInvRunCount] = useState(0);

  // Tasks merge state
  const [taskMode, setTaskMode] = useState<'non_overlapping' | 'overlapping_title'>(
    'non_overlapping',
  );

  // Ledger state
  const [applyReversal, setApplyReversal] = useState(false);

  // Notes state
  const [noteOverlapping, setNoteOverlapping] = useState(true);
  const [noteDraft, setNoteDraft] = useState('Offline architecture notes draft.');

  const tasksClient = useMemo(
    () =>
      createSyncClient({
        workspaceId: 'ws-examples-tasks',
        projectId: 'proj-examples-tasks',
        replicaId: 'rep-examples-tasks',
        storage: createInMemoryStorageAdapter(),
        transport: createMockTransportAdapter(),
        collections: [appTasks],
      }),
    [],
  );

  const inventoryResult = useMemo(
    () =>
      runInventoryComparisonScenario({
        initialStock: 100,
        deviceASale: Number(deviceASaleText) || 0,
        deviceBSale: Number(deviceBSaleText) || 0,
        strategy,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deviceASaleText, deviceBSaleText, strategy, invRunCount],
  );

  const taskScenario = useMemo(() => runTaskCollaborationScenario(taskMode), [taskMode]);
  const ledgerResult = useMemo(() => runLedgerLostAckScenario({ applyReversal }), [applyReversal]);
  const noteConflict = useMemo(() => runNoteConflictScenario(noteOverlapping), [noteOverlapping]);

  const resetInventory = () => {
    setDeviceASaleText('10');
    setDeviceBSaleText('20');
    setStrategy('validated_movements');
    setInvRunCount((c) => c + 1);
  };

  return (
    <PageLayout>
      <PageHeader
        title="Real-World Applications"
        description="Production integration patterns consuming @synclab/sdk, @synclab/react, and @synclab/core domain engines across Inventory, Tasks, Financial Ledger, and Notes."
        status={
          <div className="flex flex-wrap gap-2">
            <Badge tone="neutral">Synthetic demo data</Badge>
            <Badge tone="info">Non-durable browser sandbox</Badge>
          </div>
        }
      />

      <Alert
        tone="info"
        title="Educational laboratory applications"
        description="These interactive examples execute real @synclab/core domain engines and @synclab/react hooks locally using synthetic data. They are not connected to live banking, ERP, or production PostgreSQL infrastructure."
      />

      <Tabs defaultValue="inventory" className="space-y-4">
        <TabsList aria-label="Real-world SyncLab applications">
          <TabsTrigger value="inventory">Inventory</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="ledger">Financial Ledger</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
        </TabsList>

        <TabsContent value="inventory" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    SyncLab Inventory — Movement Validation vs Balance Overwrite
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Initial warehouse stock: 100 units. Compare naive LWW overwrite against
                    validated stock movements (try 80 and 40 for overselling prevention).
                  </p>
                </div>
                <Button variant="ghost" size="compact" onClick={resetInventory}>
                  Reset demonstration
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <FormField>
                  <FieldLabel htmlFor="inv-a">Device A offline sale</FieldLabel>
                  <Input
                    id="inv-a"
                    type="number"
                    min={0}
                    max={500}
                    value={deviceASaleText}
                    onChange={(e) => setDeviceASaleText(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="inv-b">Device B offline sale</FieldLabel>
                  <Input
                    id="inv-b"
                    type="number"
                    min={0}
                    max={500}
                    value={deviceBSaleText}
                    onChange={(e) => setDeviceBSaleText(e.target.value)}
                  />
                </FormField>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="text-xs text-[var(--foreground-muted)]">Device A provisional</div>
                  <div className="font-mono text-xl font-semibold text-[var(--foreground)]">
                    {inventoryResult.deviceAProvisional}
                  </div>
                  <Badge
                    tone={
                      inventoryResult.deviceAStatus === 'accepted'
                        ? 'success'
                        : inventoryResult.deviceAStatus === 'rejected'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {inventoryResult.deviceAStatus}
                  </Badge>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="text-xs text-[var(--foreground-muted)]">
                    Authoritative final stock
                  </div>
                  <div className="font-mono text-xl font-semibold text-[var(--foreground)]">
                    {inventoryResult.finalStock}
                  </div>
                  <Badge tone={inventoryResult.oversold ? 'danger' : 'success'}>
                    {inventoryResult.oversold ? 'Oversold' : 'Non-negative'}
                  </Badge>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  variant={strategy === 'naive_overwrite' ? 'destructive' : 'secondary'}
                  size="compact"
                  onClick={() => setStrategy('naive_overwrite')}
                >
                  Naive balance overwrite — B writes last
                </Button>
                <Button
                  variant={strategy === 'validated_movements' ? 'primary' : 'secondary'}
                  size="compact"
                  onClick={() => setStrategy('validated_movements')}
                >
                  SyncLab — validated stock movements
                </Button>
                <Button
                  variant="secondary"
                  size="compact"
                  onClick={() => {
                    setDeviceASaleText('80');
                    setDeviceBSaleText('40');
                    setStrategy('validated_movements');
                  }}
                >
                  Load overselling (80 + 40)
                </Button>
              </div>

              <Alert
                tone={
                  inventoryResult.lostSaleCount > 0 || inventoryResult.oversold
                    ? 'danger'
                    : inventoryResult.deviceBStatus === 'rejected'
                      ? 'warning'
                      : 'success'
                }
                title={
                  strategy === 'naive_overwrite' ? 'Lost update risk' : 'Validated movement outcome'
                }
                description={inventoryResult.summary}
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="tasks" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                SyncLab Tasks — Live @synclab/react Collection
              </h2>
            </PanelHeader>
            <PanelBody>
              <SyncProvider client={tasksClient} ownership="external" autoInitialize autoStart>
                <TasksLiveApp />
              </SyncProvider>
            </PanelBody>
          </ContentPanel>

          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Concurrent Editing &amp; Three-Way Merge
                </h2>
                <div className="flex gap-2">
                  <Button
                    variant={taskMode === 'non_overlapping' ? 'primary' : 'secondary'}
                    size="compact"
                    onClick={() => setTaskMode('non_overlapping')}
                  >
                    Disjoint fields
                  </Button>
                  <Button
                    variant={taskMode === 'overlapping_title' ? 'destructive' : 'secondary'}
                    size="compact"
                    onClick={() => setTaskMode('overlapping_title')}
                  >
                    Overlapping title
                  </Button>
                </div>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-3">
              <Alert
                tone={taskScenario.outcome === 'merged' ? 'success' : 'warning'}
                title={`Outcome: ${taskScenario.outcome}`}
                description={taskScenario.detail}
              />
              {taskScenario.mergedTask ? (
                <pre className="overflow-x-auto rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 font-mono text-xs text-[var(--foreground)]">
                  {JSON.stringify(taskScenario.mergedTask, null, 2)}
                </pre>
              ) : null}
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="ledger" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    SyncLab Ledger — ₹5,000 Lost-Ack Idempotency &amp; Reversal
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Exact BigInt minor-unit arithmetic (paise). Educational double-entry simulation
                    only — no real money or banking integration.
                  </p>
                </div>
                <Button
                  variant={applyReversal ? 'secondary' : 'primary'}
                  size="compact"
                  onClick={() => setApplyReversal((v) => !v)}
                >
                  {applyReversal ? 'Remove reversal preview' : 'Apply compensating reversal'}
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="text-xs text-[var(--foreground-muted)]">Cash balance</div>
                  <div className="font-mono text-lg font-semibold text-[var(--foreground)]">
                    {formatMinorUnits(ledgerResult.cashBalanceMinor, 'INR')}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="text-xs text-[var(--foreground-muted)]">Expense balance</div>
                  <div className="font-mono text-lg font-semibold text-[var(--foreground)]">
                    {formatMinorUnits(ledgerResult.expenseBalanceMinor, 'INR')}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="text-xs text-[var(--foreground-muted)]">Posted transactions</div>
                  <div className="font-mono text-lg font-semibold text-[var(--foreground)]">
                    {ledgerResult.postedTransactionCount}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3">
                  <div className="text-xs text-[var(--foreground-muted)]">Retry receipt</div>
                  <Badge tone="success">{ledgerResult.retryStatus}</Badge>
                </div>
              </div>

              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Transaction</TableHead>
                      <TableHead>Operation ID</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Description</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ledgerResult.transactions.map((tx) => (
                      <TableRow key={tx.transactionId}>
                        <TableCell className="font-mono text-xs">{tx.transactionId}</TableCell>
                        <TableCell className="font-mono text-xs">{tx.operationId}</TableCell>
                        <TableCell>
                          <Badge tone={tx.status === 'reversed' ? 'warning' : 'success'}>
                            {tx.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs">{tx.description}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="notes" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    SyncLab Notes — Conservative Document Conflict Handling
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Plain text only (no executable HTML, no claims of real-time character CRDTs).
                  </p>
                </div>
                <Button
                  variant={noteOverlapping ? 'destructive' : 'secondary'}
                  size="compact"
                  onClick={() => setNoteOverlapping((v) => !v)}
                >
                  {noteOverlapping ? 'Overlapping body edits' : 'Disjoint title vs body'}
                </Button>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <FormField>
                <FieldLabel htmlFor="note-draft">Local draft (plain text)</FieldLabel>
                <textarea
                  id="note-draft"
                  rows={3}
                  className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--foreground)]"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                />
              </FormField>
              <Alert
                tone={noteConflict.hasBodyConflict ? 'warning' : 'success'}
                title={noteConflict.hasBodyConflict ? 'Body conflict detected' : 'Clean merge path'}
                description={`${noteConflict.note} Overlapping paths: ${
                  noteConflict.overlappingPaths.length > 0
                    ? noteConflict.overlappingPaths.join(', ')
                    : 'none'
                }.`}
              />
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
