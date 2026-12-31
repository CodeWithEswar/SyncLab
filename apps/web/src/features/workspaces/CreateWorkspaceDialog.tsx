import { useEffect, useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import {
  Button,
  Dialog,
  DialogContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  Select,
  Textarea,
  Tooltip,
  WorkspaceAvatar,
  cn,
  useToast,
} from '@synclab/ui';
import { isValidSlug, normalizeSlug, type WorkspaceType } from '@synclab/permissions';
import type { WebConfig } from '../../env';
import { useAuth } from '../auth/providers/AuthProvider';
import {
  DEFAULT_WORKSPACE_AVATAR_PREFS,
  avatarConfigToPreferences,
  saveWorkspaceAvatarPreferences,
} from './useWorkspaceAvatarPreferences';
import { ApiClientError, apiRequest, type WorkspaceSummaryDto } from './workspace-api';

const TYPE_OPTIONS = [
  { value: 'team', label: 'Team workspace (members, invites & transfer)' },
  { value: 'personal', label: 'Personal workspace (single owner)' },
] as const;

const WORKSPACE_NAME_MAX = 80;
const WORKSPACE_SLUG_MAX = 64;
const WORKSPACE_DESC_MAX = 400;

function CharCounter({
  current,
  max,
  id,
}: {
  readonly current: number;
  readonly max: number;
  readonly id?: string;
}) {
  const isAtMax = current >= max;
  const isNearMax = !isAtMax && current >= Math.floor(max * 0.9);
  return (
    <span
      id={id}
      aria-live="off"
      className={cn(
        'font-mono text-[0.6875rem] tabular-nums transition-colors duration-[var(--duration-fast)]',
        isAtMax
          ? 'font-medium text-[var(--danger-foreground)]'
          : isNearMax
            ? 'text-[var(--warning-foreground)]'
            : 'text-[var(--foreground-subtle)]',
      )}
    >
      {current}/{max}
    </span>
  );
}

export interface CreateWorkspaceDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly config: WebConfig;
  readonly replaceOnSuccess?: boolean;
}

/**
 * Reusable modal dialog for provisioning an isolated cloud workspace
 * without navigating away from the current shell view.
 */
export function CreateWorkspaceDialog({
  open,
  onOpenChange,
  config,
  replaceOnSuccess = false,
}: CreateWorkspaceDialogProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { identity, getAccessToken } = useAuth();
  const idPrefix = useId();

  const formId = `create-ws-form-${idPrefix}`;
  const nameId = `ws-name-${idPrefix}`;
  const slugId = `ws-slug-${idPrefix}`;
  const typeId = `ws-type-${idPrefix}`;
  const descId = `ws-desc-${idPrefix}`;

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [type, setType] = useState<WorkspaceType>('team');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewVariation, setPreviewVariation] = useState(0);

  useEffect(() => {
    if (!open) {
      setName('');
      setSlug('');
      setSlugTouched(false);
      setDescription('');
      setType('team');
      setSubmitting(false);
      setError(null);
      setPreviewVariation(0);
    }
  }, [open]);

  const previewSeed = `preview-${idPrefix}-${slug || 'workspace'}-v${previewVariation}`;

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugTouched) setSlug(normalizeSlug(value).slice(0, WORKSPACE_SLUG_MAX));
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (submitting && !nextOpen) return;
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    if (trimmedName.length === 0) {
      setError('Workspace name is required.');
      return;
    }
    if (trimmedName.length > WORKSPACE_NAME_MAX) {
      setError(`Workspace name must be ${WORKSPACE_NAME_MAX} characters or fewer.`);
      return;
    }
    if (slug.length === 0 || slug.length > WORKSPACE_SLUG_MAX || !isValidSlug(slug)) {
      setError(
        `Slug must be 1–${WORKSPACE_SLUG_MAX} characters using lowercase letters, numbers, and internal hyphens only.`,
      );
      return;
    }
    if (trimmedDesc.length > WORKSPACE_DESC_MAX) {
      setError(`Description must be ${WORKSPACE_DESC_MAX} characters or fewer.`);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) {
        setError('Sign in to create a workspace.');
        return;
      }
      const res = await apiRequest<{ workspace: WorkspaceSummaryDto }>(
        config.VITE_API_BASE_URL,
        '/v1/workspaces',
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            name: trimmedName,
            slug,
            description: trimmedDesc || null,
            type,
            avatarConfig:
              previewVariation > 0
                ? { palette: null, geometry: null, variation: previewVariation }
                : null,
          }),
        },
      );
      if (res.workspace.avatarConfig) {
        saveWorkspaceAvatarPreferences(
          res.workspace.id,
          avatarConfigToPreferences(res.workspace.avatarConfig),
        );
      } else if (previewVariation > 0) {
        saveWorkspaceAvatarPreferences(res.workspace.id, {
          ...DEFAULT_WORKSPACE_AVATAR_PREFS,
          variation: previewVariation,
        });
      }
      await queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] });
      notify({ title: 'Workspace created', variant: 'success' });
      onOpenChange(false);
      void navigate(`/w/${encodeURIComponent(res.workspace.slug)}`, {
        replace: replaceOnSuccess,
      });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        title="Create workspace"
        description="Provision an isolated workspace. You will automatically become its authoritative owner."
        className="max-h-[calc(100dvh-2rem)]"
        footer={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form={formId} size="sm" loading={submitting}>
              Create workspace
            </Button>
          </>
        }
      >
        <form id={formId} className="space-y-4" onSubmit={(e) => void handleSubmit(e)}>
          <div className="flex items-center gap-3.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)] p-3">
            <WorkspaceAvatar
              name={name.trim() || 'New workspace'}
              seed={previewSeed}
              size="xl"
              variant="generated"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                {name.trim() || 'New workspace'}
              </p>
              <p className="truncate text-xs text-[var(--foreground-muted)]">
                Provisional preview — final identity is generated from the workspace ID.
              </p>
            </div>
            <Tooltip content="Preview another variation">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Preview another workspace avatar variation"
                className="size-9 min-h-0 shrink-0 p-0"
                onClick={() => setPreviewVariation((v) => v + 1)}
              >
                <Icon name="refresh" size={14} />
              </Button>
            </Tooltip>
          </div>

          <FormField>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor={nameId} required>
                Name
              </FieldLabel>
              <CharCounter current={name.length} max={WORKSPACE_NAME_MAX} />
            </div>
            <Input
              id={nameId}
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              maxLength={WORKSPACE_NAME_MAX}
              placeholder="Core Sync Platform"
              autoFocus
            />
          </FormField>

          <FormField>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor={slugId} required>
                Slug
              </FieldLabel>
              <CharCounter current={slug.length} max={WORKSPACE_SLUG_MAX} />
            </div>
            <Input
              id={slugId}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(normalizeSlug(e.target.value).slice(0, WORKSPACE_SLUG_MAX));
              }}
              maxLength={WORKSPACE_SLUG_MAX}
              className="font-mono"
              placeholder="core-sync-platform"
            />
            <FieldDescription>
              Used in workspace URLs (/w/{slug || 'your-slug'}). Lowercase letters, numbers, and
              hyphens.
            </FieldDescription>
          </FormField>

          <FormField>
            <FieldLabel htmlFor={typeId}>Workspace type</FieldLabel>
            <Select
              id={typeId}
              value={type}
              onValueChange={(v) => setType(v as WorkspaceType)}
              options={TYPE_OPTIONS}
            />
          </FormField>

          <FormField>
            <div className="flex items-center justify-between gap-2">
              <FieldLabel htmlFor={descId}>Description</FieldLabel>
              <CharCounter current={description.length} max={WORKSPACE_DESC_MAX} />
            </div>
            <Textarea
              id={descId}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={WORKSPACE_DESC_MAX}
              placeholder="Optional engineering context…"
            />
          </FormField>

          {error ? <FieldError>{error}</FieldError> : null}
        </form>
      </DialogContent>
    </Dialog>
  );
}
