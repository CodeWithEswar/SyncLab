import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  FieldLabel,
  FormField,
  Input,
  JsonPreview,
  Select,
} from '@synclab/ui';

export interface AddOperationDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly hasRootRecord: boolean;
  readonly lastRecordId: string | null;
  readonly busy: boolean;
  readonly onSubmit: (input: {
    readonly type: 'create' | 'update' | 'delete';
    readonly item: string;
    readonly qty: number;
    readonly priority: number;
    readonly chainOnLast: boolean;
  }) => Promise<void>;
}

const OP_TYPE_OPTIONS = [
  { value: 'create', label: 'Create record' },
  { value: 'update', label: 'Update record (chained)' },
  { value: 'delete', label: 'Delete record (chained)' },
] as const;

export function AddOperationDialog({
  open,
  onOpenChange,
  hasRootRecord,
  lastRecordId,
  busy,
  onSubmit,
}: AddOperationDialogProps) {
  const [type, setType] = useState<'create' | 'update' | 'delete'>('create');
  const [item, setItem] = useState('Stock batch');
  const [qtyRaw, setQtyRaw] = useState('10');
  const [priorityRaw, setPriorityRaw] = useState('10');
  const [error, setError] = useState<string | null>(null);

  const qty = Number.parseInt(qtyRaw, 10);
  const priority = Number.parseInt(priorityRaw, 10);
  const previewPayload = {
    item: item.trim() || 'Stock batch',
    qty: Number.isFinite(qty) && qty >= 0 ? qty : 0,
  };

  const handleConfirm = async () => {
    setError(null);
    if ((type === 'update' || type === 'delete') && !hasRootRecord) {
      setError('Create a root record first before chaining an update or delete.');
      return;
    }
    if (type !== 'delete' && (!item.trim() || item.trim().length > 60)) {
      setError('Item name must be 1–60 characters.');
      return;
    }
    if (type !== 'delete' && (!Number.isFinite(qty) || qty < 0)) {
      setError('Quantity must be a non-negative integer.');
      return;
    }
    const safePriority = Number.isFinite(priority) ? Math.min(100, Math.max(1, priority)) : 10;
    await onSubmit({
      type,
      item: item.trim(),
      qty: Number.isFinite(qty) && qty >= 0 ? qty : 0,
      priority: safePriority,
      chainOnLast: type !== 'create',
    });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Add simulated operation"
        description="Enqueue a validated operation into the isolated sandbox outbox. Cloud project data is never modified."
        className="w-[calc(100vw-2rem)] max-w-md"
      >
        <div className="space-y-3.5">
          <FormField>
            <FieldLabel htmlFor="sim-op-type">Operation type</FieldLabel>
            <Select
              id="sim-op-type"
              aria-label="Operation type"
              value={type}
              onValueChange={(v) => {
                setType(v as 'create' | 'update' | 'delete');
                setError(null);
              }}
              options={OP_TYPE_OPTIONS.map((opt) => ({
                ...opt,
                disabled: opt.value !== 'create' && !hasRootRecord,
              }))}
            />
          </FormField>

          {type !== 'create' && lastRecordId ? (
            <p className="rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 px-3 py-2 font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
              Chained to record: {lastRecordId.slice(0, 8)}…
            </p>
          ) : null}

          {type !== 'delete' ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <FormField>
                <FieldLabel htmlFor="sim-op-item">Item label</FieldLabel>
                <Input
                  id="sim-op-item"
                  value={item}
                  onChange={(e) => setItem(e.target.value)}
                  maxLength={60}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="sim-op-qty">Quantity</FieldLabel>
                <Input
                  id="sim-op-qty"
                  type="number"
                  min={0}
                  value={qtyRaw}
                  onChange={(e) => setQtyRaw(e.target.value)}
                />
              </FormField>
            </div>
          ) : null}

          <FormField>
            <FieldLabel htmlFor="sim-op-priority">Priority (1–100, lower runs sooner)</FieldLabel>
            <Input
              id="sim-op-priority"
              type="number"
              min={1}
              max={100}
              value={priorityRaw}
              onChange={(e) => setPriorityRaw(e.target.value)}
            />
          </FormField>

          {type !== 'delete' ? (
            <div className="space-y-1">
              <p className="text-[0.6875rem] font-medium text-[var(--foreground-muted)]">
                Validated JSON payload (inventory v1)
              </p>
              <JsonPreview value={previewPayload} className="max-h-28 overflow-auto" />
            </div>
          ) : null}

          {error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null}

          <div className="flex items-center justify-end gap-2 pt-1">
            <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" loading={busy} onClick={() => void handleConfirm()}>
              Add to outbox
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
