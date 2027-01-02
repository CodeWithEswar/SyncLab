import { useEffect, useState, type FormEvent } from 'react';
import { ENCRYPTION_MIN_PASSPHRASE_LENGTH } from '@synclab/sqlite-adapter';
import {
  Alert,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  Icon,
  Input,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@synclab/ui';

export type EncryptionDialogMode = 'enable' | 'unlock' | 'rotate' | 'disable';

export interface EncryptionDialogProps {
  readonly mode: EncryptionDialogMode | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onEnable: (passphrase: string) => Promise<void>;
  readonly onUnlock: (passphrase: string) => Promise<void>;
  readonly onRotate: (currentPassphrase: string, newPassphrase: string) => Promise<void>;
  readonly onDisable: (passphrase: string) => Promise<void>;
}

const MODE_COPY: Readonly<
  Record<
    EncryptionDialogMode,
    {
      readonly title: string;
      readonly description: string;
      readonly submitLabel: string;
      readonly loadingText: string;
      readonly infoTitle: string;
      readonly infoBody: string;
      readonly destructive?: boolean;
    }
  >
> = {
  enable: {
    title: 'Enable payload encryption',
    description: 'Wrap local record and outbox payloads with AES-256-GCM.',
    submitLabel: 'Enable encryption',
    loadingText: 'Encrypting…',
    infoTitle: 'Scope & recovery',
    infoBody:
      'Encrypts local_records, local_record_versions, and local_outbox payloads with AES-256-GCM (PBKDF2-SHA-256, 600k iterations). Table names, row counts, and timestamps remain unencrypted. SyncLab never stores your passphrase — forgotten passphrases cannot be recovered.',
  },
  unlock: {
    title: 'Unlock local database',
    description: 'Unwrap the AES-256-GCM key in Worker memory.',
    submitLabel: 'Unlock',
    loadingText: 'Unlocking…',
    infoTitle: 'Session key custody',
    infoBody:
      'Your passphrase derives the wrapping key locally inside the Web Worker. The unwrapped AES-256-GCM key is non-extractable and cleared immediately when you lock or close the database.',
  },
  rotate: {
    title: 'Rotate passphrase',
    description: 'Re-wrap the database encryption key under a new passphrase.',
    submitLabel: 'Update passphrase',
    loadingText: 'Rotating key…',
    infoTitle: 'Key rotation behavior',
    infoBody:
      'Generates a new PBKDF2 salt and wrap IV without re-encrypting every row. Previous passphrases stop working immediately after commit.',
  },
  disable: {
    title: 'Disable payload encryption',
    description: 'Decrypt stored payloads and remove the encryption configuration.',
    submitLabel: 'Disable encryption',
    loadingText: 'Decrypting…',
    infoTitle: 'Plaintext warning',
    infoBody:
      'Disabling encryption rewrites encrypted payloads back to plaintext SQLite columns on this browser origin.',
    destructive: true,
  },
};

export function EncryptionDialog({
  mode,
  onOpenChange,
  onEnable,
  onUnlock,
  onRotate,
  onDisable,
}: EncryptionDialogProps) {
  const [currentPassphrase, setCurrentPassphrase] = useState('');
  const [newPassphrase, setNewPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setCurrentPassphrase('');
    setNewPassphrase('');
    setConfirmPassphrase('');
    setError(null);
    setSubmitting(false);
  }, [mode]);

  if (!mode) return null;
  const copy = MODE_COPY[mode];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mode || submitting) return;
    setError(null);

    if (mode === 'enable' || mode === 'rotate') {
      if (newPassphrase.length < ENCRYPTION_MIN_PASSPHRASE_LENGTH) {
        setError(`Passphrase must be at least ${ENCRYPTION_MIN_PASSPHRASE_LENGTH} characters.`);
        return;
      }
      if (newPassphrase !== confirmPassphrase) {
        setError('Passphrases do not match.');
        return;
      }
    }
    if ((mode === 'unlock' || mode === 'rotate' || mode === 'disable') && !currentPassphrase) {
      setError('Enter your current passphrase.');
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'enable') {
        await onEnable(newPassphrase);
      } else if (mode === 'unlock') {
        await onUnlock(currentPassphrase);
      } else if (mode === 'rotate') {
        await onRotate(currentPassphrase, newPassphrase);
      } else {
        await onDisable(currentPassphrase);
      }
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Encryption operation failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog
      open={Boolean(mode)}
      onOpenChange={(open) => {
        if (!submitting) onOpenChange(open);
      }}
    >
      <DialogContent
        hideCloseButton
        title={
          <div className="flex w-full min-w-0 items-center justify-between gap-2">
            <span className="min-w-0 truncate">{copy.title}</span>
            <div className="flex shrink-0 items-center gap-1.5">
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    aria-label={copy.infoTitle}
                    className="grid size-8 shrink-0 place-items-center rounded-full border border-[var(--border)] text-[var(--foreground-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
                  >
                    <Icon name="info" size={15} />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-[min(19rem,calc(100vw-2rem))] space-y-1.5 p-3.5 text-xs">
                  <p className="font-semibold text-[var(--foreground)]">{copy.infoTitle}</p>
                  <p className="leading-relaxed text-[var(--foreground-muted)]">{copy.infoBody}</p>
                </PopoverContent>
              </Popover>
              <DialogClose
                aria-label="Close dialog"
                disabled={submitting}
                className="grid size-8 shrink-0 place-items-center rounded-full border border-[var(--border)] text-[var(--foreground-muted)] transition-colors duration-[var(--duration-fast)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50"
              >
                <Icon name="close" size={15} />
              </DialogClose>
            </div>
          </div>
        }
        description={copy.description}
        className="w-[min(26rem,calc(100%-1.5rem))] p-4 sm:p-5"
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              className="w-full sm:w-auto"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="local-encryption-form"
              variant={copy.destructive ? 'destructive' : 'primary'}
              size="sm"
              loading={submitting}
              loadingText={copy.loadingText}
              className="w-full sm:w-auto"
            >
              {copy.submitLabel}
            </Button>
          </div>
        }
      >
        <form
          id="local-encryption-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-3"
        >
          {mode === 'unlock' || mode === 'rotate' || mode === 'disable' ? (
            <div className="space-y-1.5">
              <label
                htmlFor="enc-current-passphrase"
                className="text-xs font-medium text-[var(--foreground)]"
              >
                {mode === 'unlock' ? 'Passphrase' : 'Current passphrase'}
              </label>
              <Input
                id="enc-current-passphrase"
                type="password"
                autoComplete="current-password"
                value={currentPassphrase}
                onChange={(e) => setCurrentPassphrase(e.target.value)}
                disabled={submitting}
                required
              />
            </div>
          ) : null}

          {mode === 'enable' || mode === 'rotate' ? (
            <>
              <div className="space-y-1.5">
                <label
                  htmlFor="enc-new-passphrase"
                  className="text-xs font-medium text-[var(--foreground)]"
                >
                  New passphrase
                </label>
                <Input
                  id="enc-new-passphrase"
                  type="password"
                  autoComplete="new-password"
                  placeholder={`At least ${ENCRYPTION_MIN_PASSPHRASE_LENGTH} characters`}
                  value={newPassphrase}
                  onChange={(e) => setNewPassphrase(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="enc-confirm-passphrase"
                  className="text-xs font-medium text-[var(--foreground)]"
                >
                  Confirm passphrase
                </label>
                <Input
                  id="enc-confirm-passphrase"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassphrase}
                  onChange={(e) => setConfirmPassphrase(e.target.value)}
                  disabled={submitting}
                  required
                />
              </div>
            </>
          ) : null}

          {error ? <Alert tone="danger" title="Unable to continue" description={error} /> : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
