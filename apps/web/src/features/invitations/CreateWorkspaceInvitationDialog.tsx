import { useEffect, useId, useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Select,
  cn,
} from '@synclab/ui';
import { getAssignableRoles, type AssignableRole, type WorkspaceRole } from '@synclab/permissions';
import { SyncedWorkspaceAvatar } from '../workspaces/SyncedWorkspaceAvatar';
import type { WorkspaceSummaryDto } from '../workspaces/workspace-api';

const ROLE_LABELS: Readonly<Record<AssignableRole, string>> = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

const EXPIRATION_OPTIONS = [
  { value: 1, label: '1h' },
  { value: 24, label: '24h' },
  { value: 72, label: '3d' },
  { value: 168, label: '7d' },
] as const;

export interface CreateWorkspaceInvitationDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly workspace: WorkspaceSummaryDto;
  readonly actorRole: WorkspaceRole;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onSubmit: (input: {
    readonly email: string;
    readonly role: AssignableRole;
    readonly expiresInHours: number;
  }) => Promise<void>;
}

/**
 * Compact responsive dialog for creating an email-bound, single-use workspace invitation.
 * Exposes only roles the current authenticated member is authorized to assign.
 */
export function CreateWorkspaceInvitationDialog({
  open,
  onOpenChange,
  workspace,
  actorRole,
  busy,
  error,
  onSubmit,
}: CreateWorkspaceInvitationDialogProps) {
  const idPrefix = useId();
  const formId = `create-invite-form-${idPrefix}`;
  const emailId = `invite-email-${idPrefix}`;
  const roleId = `invite-role-${idPrefix}`;

  const assignableRoles = getAssignableRoles(actorRole);
  const defaultRole: AssignableRole = assignableRoles.includes('editor')
    ? 'editor'
    : (assignableRoles[0] ?? 'viewer');

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AssignableRole>(defaultRole);
  const [expiresInHours, setExpiresInHours] = useState<number>(72);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setEmail('');
      setRole(defaultRole);
      setExpiresInHours(72);
      setLocalError(null);
    }
  }, [defaultRole, open]);

  const handleOpenChange = (nextOpen: boolean) => {
    if (busy && !nextOpen) return;
    onOpenChange(nextOpen);
  };

  const handleFormSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const trimmed = email.trim();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setLocalError('Enter a valid recipient email address.');
      return;
    }
    setLocalError(null);
    void onSubmit({ email: trimmed, role, expiresInHours });
  };

  const displayError = localError ?? error;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        title="New invitation"
        hideScrollbar
        className="max-h-[90dvh] w-[min(28rem,calc(100%-1.5rem))] p-4 sm:p-5"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form={formId}
              size="sm"
              loading={busy}
              disabled={assignableRoles.length === 0 || busy}
              leadingIcon={<Icon name="add" size={14} />}
            >
              Generate invitation
            </Button>
          </>
        }
      >
        <form id={formId} className="flex flex-col gap-4" onSubmit={handleFormSubmit}>
          {/* Compact workspace identity */}
          <div className="flex min-w-0 items-center gap-3 rounded-[14px] border border-[var(--border)] bg-[var(--sidebar)] p-3">
            <SyncedWorkspaceAvatar
              workspaceId={workspace.id}
              name={workspace.name}
              avatarConfig={workspace.avatarConfig}
              size="default"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                {workspace.name}
              </p>
              <p className="truncate font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                /{workspace.slug}
              </p>
            </div>
          </div>

          <FormField>
            <FieldLabel htmlFor={emailId} required>
              Recipient email
            </FieldLabel>
            <Input
              id={emailId}
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (localError) setLocalError(null);
              }}
              maxLength={254}
              placeholder="engineer@company.com"
              disabled={busy}
              autoFocus
            />
          </FormField>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <FormField>
              <FieldLabel htmlFor={roleId}>Role</FieldLabel>
              <Select
                id={roleId}
                value={role}
                disabled={busy}
                onValueChange={(v) => setRole(v as AssignableRole)}
                options={assignableRoles.map((r) => ({
                  value: r,
                  label: ROLE_LABELS[r],
                }))}
                className="h-9"
              />
            </FormField>

            <FormField>
              <span className="block text-xs font-medium text-[var(--foreground-secondary)]">
                Expires in
              </span>
              <div
                role="radiogroup"
                aria-label="Invitation expiration"
                className="inline-flex h-9 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0.5"
              >
                {EXPIRATION_OPTIONS.map((opt) => {
                  const selected = expiresInHours === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={busy}
                      onClick={() => setExpiresInHours(opt.value)}
                      className={cn(
                        'inline-flex h-7 cursor-pointer items-center justify-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap transition-colors duration-[var(--duration-fast)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] disabled:opacity-50',
                        selected
                          ? 'bg-[var(--foreground)] text-[var(--background)]'
                          : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </FormField>
          </div>

          {displayError ? <FieldError>{displayError}</FieldError> : null}

          <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
            Share the generated link or QR code directly with the recipient. Email delivery is not
            configured.
          </p>
        </form>
      </DialogContent>
    </Dialog>
  );
}
