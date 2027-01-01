import { useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Select,
  Textarea,
} from '@synclab/ui';
import { generateOperationId } from '@synclab/protocol';

export interface LiveCollectionOption {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly schemaVersion: number;
  readonly schemaDefinition: Readonly<Record<string, unknown>>;
  readonly archivedAt: string | null;
}

export type PushMutationType = 'create' | 'update' | 'delete';

export interface CreateAndPushInput {
  readonly collectionId: string;
  readonly schemaVersion: number;
  readonly type: PushMutationType;
  readonly recordId: string;
  readonly baseRevision: string | null;
  readonly payload: Readonly<Record<string, unknown>> | null;
}

export interface CreateAndPushDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly collections: readonly LiveCollectionOption[];
  readonly loadingCollections: boolean;
  readonly submitting: boolean;
  readonly onOpenDataFoundation: () => void;
  readonly onSubmit: (input: CreateAndPushInput) => Promise<void>;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function buildSamplePayload(collection: LiveCollectionOption | undefined): string {
  const props = collection?.schemaDefinition?.['properties'];
  if (props && typeof props === 'object' && !Array.isArray(props)) {
    const sample: Record<string, unknown> = {};
    for (const [key, rawDef] of Object.entries(props as Record<string, unknown>)) {
      const def =
        rawDef && typeof rawDef === 'object' && !Array.isArray(rawDef)
          ? (rawDef as Record<string, unknown>)
          : {};
      const type = def['type'];
      if (type === 'integer' || type === 'number') sample[key] = 1;
      else if (type === 'boolean') sample[key] = true;
      else sample[key] = `Sample ${key}`;
    }
    if (Object.keys(sample).length > 0) {
      return JSON.stringify(sample, null, 2);
    }
  }
  return JSON.stringify({ title: 'Live sync record', qty: 1 }, null, 2);
}

const OP_TYPE_OPTIONS = [
  { value: 'create', label: 'Create record' },
  { value: 'update', label: 'Update record' },
  { value: 'delete', label: 'Delete record' },
] as const;

/**
 * Direct live push dialog (`POST /v1/sync/push`).
 * Explicitly writes to live PostgreSQL (`records`, `sync_operations`, `operation_receipts`,
 * `change_log`) in a single server transaction. Never mixes with Simulation mode.
 */
export function CreateAndPushDialog({
  open,
  onOpenChange,
  collections,
  loadingCollections,
  submitting,
  onOpenDataFoundation,
  onSubmit,
}: CreateAndPushDialogProps) {
  const activeCollections = useMemo(
    () => collections.filter((c) => c.archivedAt === null),
    [collections],
  );

  const [collectionId, setCollectionId] = useState<string>('');
  const [opType, setOpType] = useState<PushMutationType>('create');
  const [recordId, setRecordId] = useState<string>(() => generateOperationId());
  const [baseRevision, setBaseRevision] = useState<string>('1');
  const [payloadText, setPayloadText] = useState<string>(
    JSON.stringify({ title: 'Live sync record', qty: 1 }, null, 2),
  );
  const [error, setError] = useState<string | null>(null);

  const resolvedCollection =
    activeCollections.find((c) => c.id === collectionId) ?? activeCollections[0];

  const handleOpenChange = (next: boolean) => {
    if (next) {
      const first = activeCollections[0];
      setCollectionId(first?.id ?? '');
      setOpType('create');
      setRecordId(generateOperationId());
      setBaseRevision('1');
      setPayloadText(buildSamplePayload(first));
      setError(null);
    }
    onOpenChange(next);
  };

  const handleCollectionChange = (nextId: string) => {
    setCollectionId(nextId);
    const chosen = activeCollections.find((c) => c.id === nextId);
    if (opType === 'create') {
      setPayloadText(buildSamplePayload(chosen));
    }
  };

  const handleConfirm = async () => {
    if (!resolvedCollection) {
      setError('Select an active collection first.');
      return;
    }
    const trimmedRecordId = recordId.trim();
    if (!UUID_PATTERN.test(trimmedRecordId)) {
      setError('Record ID must be a valid UUID.');
      return;
    }

    let parsedBaseRev: string | null = null;
    if (opType !== 'create') {
      const trimmedRev = baseRevision.trim();
      if (!/^[1-9][0-9]*$/.test(trimmedRev)) {
        setError('Base revision must be a positive integer (e.g. 1).');
        return;
      }
      parsedBaseRev = trimmedRev;
    }

    let parsedPayload: Readonly<Record<string, unknown>> | null = null;
    if (opType !== 'delete') {
      try {
        const raw = JSON.parse(payloadText) as unknown;
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
          setError('Payload must be a valid JSON object.');
          return;
        }
        parsedPayload = raw as Record<string, unknown>;
      } catch {
        setError('Payload is not valid JSON.');
        return;
      }
    }

    setError(null);
    await onSubmit({
      collectionId: resolvedCollection.id,
      schemaVersion: resolvedCollection.schemaVersion,
      type: opType,
      recordId: trimmedRecordId,
      baseRevision: parsedBaseRev,
      payload: parsedPayload,
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        title="Create & push record"
        description="Sends directly to POST /v1/sync/push in PostgreSQL (record, receipt, and change log commit atomically). Does not queue offline in OPFS SQLite first."
        className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-lg"
      >
        {loadingCollections ? (
          <p className="py-4 text-center text-xs text-[var(--foreground-muted)]">
            Loading project collections…
          </p>
        ) : activeCollections.length === 0 ? (
          <div className="space-y-3">
            <Alert
              tone="info"
              title="No active collections in this project"
              description="Create a collection in Data foundation before pushing live records."
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenDataFoundation();
                  }}
                >
                  Open Data foundation
                </Button>
              }
            />
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField>
                <FieldLabel htmlFor="push-live-collection">Collection</FieldLabel>
                <Select
                  id="push-live-collection"
                  aria-label="Collection"
                  value={resolvedCollection?.id ?? ''}
                  onValueChange={handleCollectionChange}
                  options={activeCollections.map((c) => ({
                    value: c.id,
                    label: `${c.name} (v${c.schemaVersion})`,
                  }))}
                />
              </FormField>

              <FormField>
                <FieldLabel htmlFor="push-live-op-type">Operation</FieldLabel>
                <Select
                  id="push-live-op-type"
                  aria-label="Operation type"
                  value={opType}
                  onValueChange={(v) => setOpType(v as PushMutationType)}
                  options={OP_TYPE_OPTIONS}
                />
              </FormField>
            </div>

            <FormField>
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="push-live-record-id">Record ID (UUID)</FieldLabel>
                {opType === 'create' ? (
                  <button
                    type="button"
                    onClick={() => setRecordId(generateOperationId())}
                    className="inline-flex items-center gap-1 text-[0.6875rem] font-medium text-[var(--interactive-foreground)] hover:underline"
                  >
                    <Icon name="refresh" size={11} />
                    New UUID
                  </button>
                ) : null}
              </div>
              <Input
                id="push-live-record-id"
                value={recordId}
                onChange={(e) => setRecordId(e.target.value)}
                className="font-mono text-xs"
                placeholder="UUID v4"
              />
            </FormField>

            {opType !== 'create' ? (
              <FormField>
                <FieldLabel htmlFor="push-live-base-rev">Base revision</FieldLabel>
                <Input
                  id="push-live-base-rev"
                  value={baseRevision}
                  onChange={(e) => setBaseRevision(e.target.value)}
                  inputMode="numeric"
                  className="font-mono text-xs"
                  placeholder="1"
                />
              </FormField>
            ) : null}

            {opType !== 'delete' ? (
              <FormField>
                <FieldLabel htmlFor="push-live-payload">Payload (JSON object)</FieldLabel>
                <Textarea
                  id="push-live-payload"
                  value={payloadText}
                  onChange={(e) => setPayloadText(e.target.value)}
                  rows={5}
                  className="font-mono text-xs"
                  spellCheck={false}
                />
              </FormField>
            ) : null}

            {error ? (
              <p className="rounded-[var(--radius-panel)] border border-[var(--danger-border)] bg-[var(--danger-bg)] px-3 py-2 text-xs text-[var(--danger-foreground)]">
                {error}
              </p>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={submitting}
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                loading={submitting}
                onClick={() => void handleConfirm()}
              >
                Push to PostgreSQL
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
