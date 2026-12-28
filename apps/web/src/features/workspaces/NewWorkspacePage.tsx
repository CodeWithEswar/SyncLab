import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext } from 'react-router';
import {
  Button,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  Input,
  PanelBody,
  PanelHeader,
  Select,
  Textarea,
  useToast,
} from '@synclab/ui';
import { isValidSlug, normalizeSlug, type WorkspaceType } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { ApiClientError, apiRequest, type WorkspaceSummaryDto } from './workspace-api';

const TYPE_OPTIONS = [
  { value: 'team', label: 'Team workspace (members, invites & transfer)' },
  { value: 'personal', label: 'Personal workspace (single owner)' },
] as const;

export default function NewWorkspacePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, getAccessToken } = useAuth();

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [type, setType] = useState<WorkspaceType>('team');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugTouched) setSlug(normalizeSlug(value));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting) return;
    if (name.trim().length === 0) {
      setError('Workspace name is required.');
      return;
    }
    if (!isValidSlug(slug)) {
      setError('Slug must use lowercase letters, numbers, and internal hyphens only.');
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
            name: name.trim(),
            slug,
            description: description.trim() || null,
            type,
          }),
        },
      );
      await queryClient.invalidateQueries({ queryKey: ['workspaces', identity?.userId] });
      notify({ title: 'Workspace created', variant: 'success' });
      void navigate(`/w/${res.workspace.slug}`, { replace: true });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create workspace.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <PageLayout variant="settings">
      <PageHeader
        title="Create workspace"
        description="Provision an isolated workspace. You will automatically become its authoritative owner."
      />
      <ContentPanel>
        <PanelHeader>
          <span className="text-xs font-medium text-[var(--foreground)]">Workspace Details</span>
        </PanelHeader>
        <PanelBody>
          <form className="space-y-5" onSubmit={(e) => void handleSubmit(e)}>
            <FormField>
              <FieldLabel htmlFor="ws-name" required>
                Name
              </FieldLabel>
              <Input
                id="ws-name"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                maxLength={80}
                placeholder="Core Sync Platform"
              />
            </FormField>

            <FormField>
              <FieldLabel htmlFor="ws-slug" required>
                Slug
              </FieldLabel>
              <Input
                id="ws-slug"
                value={slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(normalizeSlug(e.target.value));
                }}
                maxLength={64}
                className="font-mono"
                placeholder="core-sync-platform"
              />
              <FieldDescription>
                Used in workspace URLs (/w/{slug || 'your-slug'}).
              </FieldDescription>
            </FormField>

            <FormField>
              <FieldLabel htmlFor="ws-type">Workspace type</FieldLabel>
              <Select
                id="ws-type"
                value={type}
                onValueChange={(v) => setType(v as WorkspaceType)}
                options={TYPE_OPTIONS}
              />
            </FormField>

            <FormField>
              <FieldLabel htmlFor="ws-desc">Description</FieldLabel>
              <Textarea
                id="ws-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={400}
                placeholder="Optional engineering context…"
              />
            </FormField>

            {error ? <FieldError>{error}</FieldError> : null}

            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" loading={submitting}>
                Create workspace
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void navigate('/workspaces')}
              >
                Cancel
              </Button>
            </div>
          </form>
        </PanelBody>
      </ContentPanel>
    </PageLayout>
  );
}
