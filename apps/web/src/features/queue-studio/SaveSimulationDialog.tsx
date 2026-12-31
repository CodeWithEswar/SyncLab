import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  FieldLabel,
  FormField,
  Input,
  Select,
  Textarea,
} from '@synclab/ui';
import type { SimulationPersistenceMode } from '@synclab/core';

export interface SaveSimulationDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly defaultName: string;
  readonly cloudAvailable: boolean;
  readonly saving: boolean;
  readonly onSave: (input: {
    readonly name: string;
    readonly description: string | null;
    readonly mode: Exclude<SimulationPersistenceMode, 'temporary'>;
  }) => Promise<void>;
}

export function SaveSimulationDialog({
  open,
  onOpenChange,
  defaultName,
  cloudAvailable,
  saving,
  onSave,
}: SaveSimulationDialogProps) {
  const [name, setName] = useState(defaultName);
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<'local' | 'cloud'>(cloudAvailable ? 'cloud' : 'local');
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Enter a name for this simulation.');
      return;
    }
    setError(null);
    await onSave({
      name: trimmed,
      description: description.trim() || null,
      mode: mode === 'cloud' && cloudAvailable ? 'cloud' : 'local',
    });
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setName(defaultName);
          setDescription('');
          setMode(cloudAvailable ? 'cloud' : 'local');
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent
        title="Save simulation"
        description="Save a verified checkpoint of the current queue state without touching real project records."
        className="w-[calc(100vw-1.5rem)] max-w-md"
      >
        <div className="space-y-3.5">
          <FormField>
            <FieldLabel htmlFor="save-sim-name">Simulation name</FieldLabel>
            <Input
              id="save-sim-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              placeholder="e.g. Lease expiration test"
            />
          </FormField>

          <FormField>
            <FieldLabel htmlFor="save-sim-desc">Description (optional)</FieldLabel>
            <Textarea
              id="save-sim-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={400}
              rows={2}
              placeholder="Notes about this experiment…"
            />
          </FormField>

          <FormField>
            <FieldLabel htmlFor="save-sim-dest">Storage destination</FieldLabel>
            <Select
              id="save-sim-dest"
              aria-label="Storage destination"
              value={mode}
              onValueChange={(v) => setMode(v as 'local' | 'cloud')}
              options={[
                { value: 'local', label: 'Local browser storage (IndexedDB — isolated)' },
                {
                  value: 'cloud',
                  label: cloudAvailable
                    ? 'Cloud project storage (PostgreSQL)'
                    : 'Cloud project storage (sign in & configure API)',
                  disabled: !cloudAvailable,
                },
              ]}
            />
          </FormField>

          {error ? <p className="text-xs text-[var(--danger)]">{error}</p> : null}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" loading={saving} onClick={() => void handleConfirm()}>
              Save checkpoint
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
