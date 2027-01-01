import { useRef, useState } from 'react';
import type { DeviceConfigurationV1 } from '@synclab/core';
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  FieldLabel,
  FormField,
  Input,
  Select,
} from '@synclab/ui';
import { DeviceArtwork } from './DeviceArtwork';
import { profiles } from './profiles';

export function DeviceForm({
  initial,
  id,
  remaining,
  save,
  close,
}: {
  initial: DeviceConfigurationV1;
  id?: string | undefined;
  remaining: number;
  save: (input: DeviceConfigurationV1, key: string, id?: string) => Promise<void>;
  close: () => void;
}) {
  const [draft, set] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [key] = useState(() => crypto.randomUUID());
  const lock = useRef(false);
  const title = id ? 'Edit device' : 'Register device';

  async function submit() {
    if (lock.current || !draft.displayName.trim()) return;
    lock.current = true;
    setBusy(true);
    fail('');
    try {
      await save(draft, key, id);
      close();
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not save device.');
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !lock.current) close();
      }}
    >
      <DialogContent
        title={title}
        description={
          id
            ? 'Replica identity and local database scope remain preserved.'
            : `${remaining} registration${remaining === 1 ? '' : 's'} remaining in project quota.`
        }
        className="max-h-[90dvh] w-[calc(100vw-1.5rem)] max-w-md"
        footer={
          <div className="flex w-full flex-nowrap justify-end gap-2">
            <Button variant="ghost" size="sm" disabled={busy} onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              form="device-form"
              size="sm"
              loading={busy}
              disabled={busy || !draft.displayName.trim() || (!id && !remaining)}
              className="whitespace-nowrap"
            >
              {busy ? 'Saving…' : title}
            </Button>
          </div>
        }
      >
        <form
          id="device-form"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          className="grid min-w-0 gap-3.5"
        >
          <div className="flex flex-col items-center justify-center rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/45 px-4 py-3">
            <DeviceArtwork profile={draft.profile} className="h-28 w-full max-w-[13rem]" />
            <span className="mt-1 text-[0.6875rem] font-medium capitalize text-[var(--foreground-muted)]">
              {draft.profile} replica profile
            </span>
          </div>

          <FormField>
            <FieldLabel htmlFor="device-name">Device name</FieldLabel>
            <Input
              id="device-name"
              required
              maxLength={80}
              placeholder="e.g. Field Tablet 01"
              value={draft.displayName}
              onChange={(e) => set({ ...draft, displayName: e.target.value })}
            />
          </FormField>

          <div className={`grid gap-3 ${!id ? 'sm:grid-cols-2' : ''}`}>
            <FormField>
              <FieldLabel htmlFor="device-profile">Device profile</FieldLabel>
              <Select
                id="device-profile"
                value={draft.profile}
                options={profiles.map((value) => ({
                  value,
                  label: value[0]?.toUpperCase() + value.slice(1),
                }))}
                onValueChange={(v) => {
                  const profile = profiles.find((p) => p === v);
                  if (profile) set({ ...draft, profile });
                }}
              />
            </FormField>

            {!id ? (
              <FormField>
                <FieldLabel htmlFor="device-transport">Initial transport</FieldLabel>
                <Select
                  id="device-transport"
                  value={draft.initialTransportMode}
                  options={[
                    { label: 'Enabled', value: 'enabled' },
                    { label: 'Isolated', value: 'isolated' },
                  ]}
                  onValueChange={(v) =>
                    set({
                      ...draft,
                      initialTransportMode: v === 'enabled' ? 'enabled' : 'isolated',
                    })
                  }
                />
              </FormField>
            ) : null}
          </div>

          {!id ? (
            <p className="text-[0.6875rem] leading-relaxed text-[var(--foreground-muted)]">
              Devices start stopped. OPFS SQLite initializes when started if supported by the
              browser. Queue limit: {draft.maxQueuedOperations} operations.
            </p>
          ) : null}

          {error ? <Alert title="Couldn’t save device" tone="danger" description={error} /> : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
