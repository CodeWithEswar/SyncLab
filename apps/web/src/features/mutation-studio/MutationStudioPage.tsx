import { useMemo, useState } from 'react';
import {
  Alert,
  AlertDialog,
  AlertDialogContent,
  AlertDialogTrigger,
  Badge,
  Button,
  Dialog,
  DialogContent,
  FieldError,
  FieldLabel,
  FormField,
  Input,
  JsonPreview,
  KeyValueList,
  PanelBody,
  PanelHeader,
  Select,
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
  Timestamp,
  useToast,
} from '@synclab/ui';
import {
  LocalMutationEngine,
  MemoryMutationStore,
  type FaultInjectionPoint,
  type MutationContext,
  type MutationResult,
  type OutboxEntry,
} from '@synclab/core';
import { generateOperationId } from '@synclab/protocol';
import type { LocalRecord } from '@synclab/storage-contracts';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

const SANDBOX_CONTEXT: MutationContext = {
  accountId: '00000000-0000-4000-8000-0000000000a0',
  workspaceId: '00000000-0000-4000-8000-0000000000a1',
  projectId: '00000000-0000-4000-8000-0000000000b1',
  deviceId: '00000000-0000-4000-8000-0000000000c1',
  isGuest: true,
};

const COLLECTION_ID = '00000000-0000-4000-8000-0000000000d1';

const FAULT_OPTIONS = [
  { value: 'none', label: 'No fault injection' },
  { value: 'before-outbox', label: 'Fault: before-outbox (verify rollback)' },
  { value: 'after-version', label: 'Fault: after-version (verify rollback)' },
  { value: 'before-commit', label: 'Fault: before-commit (verify rollback)' },
  {
    value: 'after-commit-lost-response',
    label: 'Fault: after-commit-lost-response (unknown outcome)',
  },
] as const;

export default function MutationStudioPage() {
  const { notify } = useToast();
  const { store, engine } = useMemo(() => {
    const s = new MemoryMutationStore(SANDBOX_CONTEXT, [
      {
        id: COLLECTION_ID,
        name: 'Inventory',
        slug: 'inventory',
        schemaDefinition: {
          required: ['product', 'quantity'],
          properties: {
            product: { type: 'string', minLength: 1, maxLength: 60 },
            quantity: { type: 'integer', minimum: 0 },
          },
        },
        schemaVersion: 1,
        conflictStrategy: 'manual',
        createdAt: '2026-12-28T00:00:00.000Z',
        updatedAt: '2026-12-28T00:00:00.000Z',
        archivedAt: null,
      },
    ]);
    return { store: s, engine: new LocalMutationEngine(s) };
  }, []);

  const [tick, setTick] = useState(0);
  const [product, setProduct] = useState('Rice');
  const [quantity, setQuantity] = useState('100');
  const [fault, setFault] = useState<'none' | FaultInjectionPoint>('none');
  const [showDeleted, setShowDeleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastResult, setLastResult] = useState<MutationResult | null>(null);
  const [editing, setEditing] = useState<LocalRecord | null>(null);
  const [editQty, setEditQty] = useState('');
  const [inspectOutbox, setInspectOutbox] = useState<OutboxEntry | null>(null);
  const [error, setError] = useState<string | null>(null);

  const records = useMemo(() => {
    void tick;
    return store.listRecords(COLLECTION_ID, { includeDeleted: showDeleted });
  }, [showDeleted, store, tick]);

  const outbox = useMemo(() => {
    void tick;
    return store.listOutbox();
  }, [store, tick]);

  const bump = () => setTick((t) => t + 1);

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const parsedQty = Number(quantity);
      const res = await engine.execute(
        SANDBOX_CONTEXT,
        {
          type: 'create',
          operationId: generateOperationId(),
          collectionId: COLLECTION_ID,
          recordId: generateOperationId(),
          payload: { product: product.trim(), quantity: parsedQty },
          schemaVersion: 1,
        },
        {
          policy: { role: 'editor', authState: 'guest-local' },
          ...(fault !== 'none' ? { faultInjection: fault } : {}),
        },
      );
      setLastResult(res);
      bump();
      if (res.status === 'committed') {
        notify({
          title: 'Committed locally. Pending sync.',
          description: `Local revision v${res.localRevision}`,
          variant: 'success',
        });
      } else if (res.status === 'unknown-outcome') {
        setError(res.error.message);
        notify({
          title: 'Outcome unknown',
          description: 'Use Verify Outcome in Diagnostics before retrying.',
          variant: 'warning',
        });
      } else {
        setError(res.error.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleUpdate = async (record: LocalRecord) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await engine.execute(
        SANDBOX_CONTEXT,
        {
          type: 'update',
          operationId: generateOperationId(),
          collectionId: COLLECTION_ID,
          recordId: record.id,
          expectedLocalRevision: record.localRevision,
          payload: { ...record.payload, quantity: Number(editQty) },
          schemaVersion: record.schemaVersion,
        },
        {
          policy: { role: 'editor', authState: 'guest-local' },
          ...(fault !== 'none' ? { faultInjection: fault } : {}),
        },
      );
      setLastResult(res);
      bump();
      if (res.status === 'committed') {
        setEditing(null);
        notify({ title: 'Updated locally. Pending sync.', variant: 'success' });
      } else {
        setError(res.error.message);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (record: LocalRecord) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await engine.execute(
        SANDBOX_CONTEXT,
        {
          type: 'delete',
          operationId: generateOperationId(),
          collectionId: COLLECTION_ID,
          recordId: record.id,
          expectedLocalRevision: record.localRevision,
          schemaVersion: record.schemaVersion,
        },
        { policy: { role: 'editor', authState: 'guest-local' } },
      );
      setLastResult(res);
      bump();
      if (res.status === 'committed') {
        notify({ title: 'Deleted locally. Pending synchronization.', variant: 'info' });
      } else {
        setError(res.error.message);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Mutation Studio"
        description="Execute atomic create, update, and tombstone delete mutations with linked outbox operations and fault-injection testing."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="warning">In-memory sandbox</Badge>
            <Badge tone="outline">Pending sync: {outbox.length}</Badge>
          </div>
        }
      />

      <Alert
        tone="warning"
        title="Isolated temporary browser sandbox"
        description="This studio runs the real @synclab/core LocalMutationEngine against an isolated in-memory atomic store. Records do not persist across browser reloads and are never sent to Supabase cloud (MUT-027)."
      />

      <Tabs defaultValue="records">
        <TabsList>
          <TabsTrigger value="records">Records ({records.length})</TabsTrigger>
          <TabsTrigger value="outbox">Pending Outbox ({outbox.length})</TabsTrigger>
          <TabsTrigger value="diagnostics">Diagnostics</TabsTrigger>
        </TabsList>

        <TabsContent value="records" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Create inventory record (atomic record + version + outbox)
              </span>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <form
                className="grid gap-3 sm:grid-cols-[1fr_8rem_16rem_auto] sm:items-end"
                onSubmit={(e) => void handleCreate(e)}
              >
                <FormField>
                  <FieldLabel htmlFor="mut-product" required>
                    Product
                  </FieldLabel>
                  <Input
                    id="mut-product"
                    value={product}
                    onChange={(e) => setProduct(e.target.value)}
                    maxLength={60}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="mut-qty" required>
                    Quantity
                  </FieldLabel>
                  <Input
                    id="mut-qty"
                    type="number"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                  />
                </FormField>
                <FormField>
                  <FieldLabel htmlFor="mut-fault">Fault injection (sandbox only)</FieldLabel>
                  <Select
                    id="mut-fault"
                    value={fault}
                    onValueChange={(v) => setFault(v as 'none' | FaultInjectionPoint)}
                    options={FAULT_OPTIONS}
                  />
                </FormField>
                <Button type="submit" size="sm" loading={busy}>
                  Create record
                </Button>
              </form>
              {error ? <FieldError>{error}</FieldError> : null}
            </PanelBody>
          </ContentPanel>

          <div className="flex items-center justify-end">
            <Button variant="outline" size="compact" onClick={() => setShowDeleted((s) => !s)}>
              {showDeleted ? 'Hide tombstones' : 'Show tombstones'}
            </Button>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Record ID</TableHead>
                <TableHead>Payload</TableHead>
                <TableHead>Local Rev</TableHead>
                <TableHead>Server Rev</TableHead>
                <TableHead>State</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                  >
                    No records yet. Create a record above to generate an atomic mutation and pending
                    outbox entry.
                  </TableCell>
                </TableRow>
              ) : (
                records.map((rec) => (
                  <TableRow key={rec.id}>
                    <TableCell className="font-mono text-xs">{rec.id.slice(0, 8)}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {JSON.stringify(rec.payload)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">v{rec.localRevision}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {rec.serverRevision === 0 ? 'unsynced' : `v${rec.serverRevision}`}
                    </TableCell>
                    <TableCell>
                      <Badge tone={rec.deletedAt ? 'warning' : 'info'}>
                        {rec.deletedAt ? 'tombstone' : 'pending-sync'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      {!rec.deletedAt ? (
                        <div className="flex justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="compact"
                            onClick={() => {
                              setEditing(rec);
                              setEditQty(String(rec.payload['quantity'] ?? 0));
                            }}
                          >
                            Edit
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="ghost" size="compact">
                                Delete
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent
                              title="Delete record locally?"
                              description="Creates a durable tombstone and pending delete operation. Cloud deletion does not occur until synchronization runs."
                              confirmLabel="Delete locally"
                              destructive
                              onConfirm={() => void handleDelete(rec)}
                            />
                          </AlertDialog>
                        </div>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="outbox">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Seq</TableHead>
                <TableHead>Operation ID</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Predecessor</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Inspect</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {outbox.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="py-6 text-center text-xs text-[var(--foreground-muted)]"
                  >
                    Outbox is empty.
                  </TableCell>
                </TableRow>
              ) : (
                outbox.map((op) => (
                  <TableRow key={op.operationId}>
                    <TableCell className="font-mono text-xs">{op.localSequence}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {op.operationId.slice(0, 8)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{op.operationType}</TableCell>
                    <TableCell className="font-mono text-xs text-[var(--foreground-subtle)]">
                      {op.predecessorOperationId ? op.predecessorOperationId.slice(0, 8) : '—'}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      <Timestamp value={op.createdAt} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="compact" onClick={() => setInspectOutbox(op)}>
                        Envelope
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TabsContent>

        <TabsContent value="diagnostics">
          <ContentPanel>
            <PanelHeader>
              <span className="text-xs font-medium text-[var(--foreground)]">
                Last transaction outcome
              </span>
            </PanelHeader>
            <PanelBody className="space-y-3">
              {!lastResult ? (
                <p className="text-xs text-[var(--foreground-muted)]">
                  Execute a local mutation to inspect its transaction outcome.
                </p>
              ) : (
                <>
                  <Badge
                    tone={
                      lastResult.status === 'committed'
                        ? 'success'
                        : lastResult.status === 'unknown-outcome'
                          ? 'warning'
                          : 'danger'
                    }
                  >
                    {lastResult.status}
                  </Badge>
                  <KeyValueList
                    items={[
                      { label: 'Operation ID', value: lastResult.operationId, mono: true },
                      ...(lastResult.status === 'committed'
                        ? [
                            {
                              label: 'Local revision',
                              value: `v${lastResult.localRevision}`,
                              mono: true,
                            },
                            {
                              label: 'Local sequence',
                              value: String(lastResult.localSequence),
                              mono: true,
                            },
                            {
                              label: 'SHA-256 fingerprint',
                              value: lastResult.fingerprint,
                              mono: true,
                            },
                          ]
                        : [
                            { label: 'Error code', value: lastResult.error.code, mono: true },
                            { label: 'Detail', value: lastResult.error.message },
                          ]),
                    ]}
                  />
                  {lastResult.status === 'unknown-outcome' ? (
                    <Button
                      size="compact"
                      variant="outline"
                      onClick={() => {
                        const verified = engine.verifyOperationOutcome(lastResult.operationId);
                        notify({
                          title:
                            verified.state === 'committed'
                              ? 'Verified: operation committed!'
                              : `Verification result: ${verified.state}`,
                          variant: verified.state === 'committed' ? 'success' : 'warning',
                        });
                      }}
                    >
                      Verify outcome by operationId
                    </Button>
                  ) : null}
                </>
              )}
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent
          title="Update record locally"
          description="Creates a new local revision and linked update operation atomically."
        >
          {editing ? (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                void handleUpdate(editing);
              }}
            >
              <FormField>
                <FieldLabel htmlFor="edit-qty" required>
                  New quantity
                </FieldLabel>
                <Input
                  id="edit-qty"
                  type="number"
                  value={editQty}
                  onChange={(e) => setEditQty(e.target.value)}
                />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" loading={busy}>
                  Save update
                </Button>
              </div>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={inspectOutbox !== null}
        onOpenChange={(open) => !open && setInspectOutbox(null)}
      >
        <DialogContent
          title="Immutable Outbox Envelope"
          description="Canonical JSON payload persisted atomically with the local record mutation."
        >
          {inspectOutbox ? (
            <div className="space-y-3">
              <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)] break-all">
                SHA-256: {inspectOutbox.fingerprint}
              </p>
              <JsonPreview
                value={JSON.parse(inspectOutbox.canonicalEnvelope) as Record<string, unknown>}
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
