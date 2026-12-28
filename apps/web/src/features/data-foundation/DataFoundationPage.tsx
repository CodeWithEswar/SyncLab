import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogTrigger,
  EmptyState,
  ErrorState,
  FieldDescription,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  Input,
  JsonPreview,
  LoadingState,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  Timestamp,
  useToast,
} from '@synclab/ui';
import { isValidSlug, normalizeSlug, roleHasPermission } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RoleBadge } from '../permissions/PermissionGate';
import {
  WorkspaceAuthRequiredView,
  WorkspaceSubnav,
  useProjectQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ApiClientError, apiRequest } from '../workspaces/workspace-api';

interface CollectionDto {
  readonly id: string;
  readonly workspaceId: string;
  readonly projectId: string;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly schemaDefinition: Record<string, unknown>;
  readonly schemaVersion: number;
  readonly conflictStrategy: 'last_write_wins' | 'manual' | 'server_wins' | 'reject';
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly archivedAt: string | null;
}

const STRATEGY_OPTIONS = [
  { value: 'last_write_wins', label: 'Last Write Wins (contract)' },
  { value: 'manual', label: 'Manual resolution (contract)' },
  { value: 'server_wins', label: 'Server Wins (contract)' },
  { value: 'reject', label: 'Reject conflict (contract)' },
] as const;

export default function DataFoundationPage() {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug: string;
    projectSlug: string;
  }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectQuery = useProjectQuery(workspace?.id, projectSlug);
  const project = projectQuery.data;

  const collectionsQuery = useQuery({
    queryKey: ['collections', identity?.userId ?? 'anon', workspace?.id ?? '', project?.id ?? ''],
    enabled:
      accessMode === 'authenticated' &&
      Boolean(identity?.userId) &&
      Boolean(workspace?.id) &&
      Boolean(project?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ collections: CollectionDto[] }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${encodeURIComponent(workspace?.id ?? '')}/projects/${encodeURIComponent(project?.id ?? '')}/collections`,
        token,
        { signal },
      );
      return res.collections;
    },
  });

  const [createOpen, setCreateOpen] = useState(false);
  const [inspecting, setInspecting] = useState<CollectionDto | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [strategy, setStrategy] = useState<CollectionDto['conflictStrategy']>('last_write_wins');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Data Foundation" />;
  }

  if (workspaceQuery.isLoading || projectQuery.isLoading) {
    return (
      <PageLayout variant="wide">
        <LoadingState label="Loading project…" />
      </PageLayout>
    );
  }

  if (workspaceQuery.isError || !workspace || projectQuery.isError || !project) {
    return (
      <PageLayout variant="wide">
        <ErrorState
          titleAs="h1"
          title="Project unavailable"
          description="This project does not exist or you do not have access."
        />
      </PageLayout>
    );
  }

  const base = `/w/${encodeURIComponent(workspace.slug)}/p/${encodeURIComponent(project.slug)}`;
  const canCreate =
    workspace.status === 'active' &&
    project.status === 'active' &&
    roleHasPermission(workspace.role, 'dataset:write');

  const collections = collectionsQuery.data ?? [];

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canCreate || busy) return;
    if (!name.trim()) {
      setError('Collection name is required.');
      return;
    }
    if (!isValidSlug(slug)) {
      setError('Slug must use lowercase letters, numbers, and internal hyphens only.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      await apiRequest(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects/${project.id}/collections`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            slug,
            description: description.trim() || null,
            schemaVersion: 1,
            schemaDefinition: {},
            conflictStrategy: strategy,
          }),
        },
      );
      await queryClient.invalidateQueries({
        queryKey: ['collections', identity?.userId, workspace.id, project.id],
      });
      setCreateOpen(false);
      setName('');
      setSlug('');
      setSlugTouched(false);
      setDescription('');
      notify({ title: 'Collection created', variant: 'success' });
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Unable to create collection.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Data foundation"
        description={`Dataset collection contracts for ${project.name}. Records, change logs, and sync engines activate in Phases 07–12.`}
        status={<RoleBadge role={workspace.role} />}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void navigate(base)}>
              Back to project
            </Button>
            {canCreate ? (
              <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                <DialogTrigger asChild>
                  <Button size="sm" leadingIcon={<Icon name="add" size={14} />}>
                    New collection
                  </Button>
                </DialogTrigger>
                <DialogContent
                  title="Create collection"
                  description="Define a logical dataset boundary enforced by composite tenant-safe foreign keys."
                >
                  <form className="space-y-4" onSubmit={(e) => void handleCreate(e)}>
                    <FormField>
                      <FieldLabel htmlFor="col-name" required>
                        Name
                      </FieldLabel>
                      <Input
                        id="col-name"
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (!slugTouched) setSlug(normalizeSlug(e.target.value));
                        }}
                        maxLength={80}
                        placeholder="Orders"
                      />
                    </FormField>
                    <FormField>
                      <FieldLabel htmlFor="col-slug" required>
                        Slug
                      </FieldLabel>
                      <Input
                        id="col-slug"
                        value={slug}
                        onChange={(e) => {
                          setSlugTouched(true);
                          setSlug(normalizeSlug(e.target.value));
                        }}
                        maxLength={64}
                        className="font-mono"
                        placeholder="orders"
                      />
                      <FieldDescription>Unique within this project.</FieldDescription>
                    </FormField>
                    <FormField>
                      <FieldLabel htmlFor="col-strategy">Conflict strategy contract</FieldLabel>
                      <Select
                        id="col-strategy"
                        value={strategy}
                        onValueChange={(v) => setStrategy(v as CollectionDto['conflictStrategy'])}
                        options={STRATEGY_OPTIONS}
                      />
                    </FormField>
                    <FormField>
                      <FieldLabel htmlFor="col-desc">Description</FieldLabel>
                      <Textarea
                        id="col-desc"
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={400}
                      />
                    </FormField>
                    {error ? <FieldError>{error}</FieldError> : null}
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setCreateOpen(false)}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" size="sm" loading={busy}>
                        Create collection
                      </Button>
                    </div>
                  </form>
                </DialogContent>
              </Dialog>
            ) : null}
          </div>
        }
        tabs={
          <WorkspaceSubnav
            workspaceSlug={workspace.slug}
            role={workspace.role}
            workspaceType={workspace.type}
            active="projects"
          />
        }
      />

      <Alert
        tone="info"
        title="Storage contract layer only"
        description="Conflict strategies and record schemas are stored as versioned metadata contracts. Synchronization mutation execution, local SQLite storage, and conflict resolution engines arrive in Phases 07–13."
      />

      {collectionsQuery.isLoading ? (
        <LoadingState label="Loading collections…" />
      ) : collectionsQuery.isError ? (
        <ErrorState
          titleAs="h2"
          title="Collections unavailable"
          description={
            collectionsQuery.error instanceof ApiClientError &&
            collectionsQuery.error.status === 503
              ? 'Direct PostgreSQL storage is not configured on the API server.'
              : 'Unable to load collections for this project.'
          }
          onRetry={() => void collectionsQuery.refetch()}
        />
      ) : collections.length === 0 ? (
        <EmptyState
          titleAs="h2"
          icon="database"
          title="No collections yet"
          description="Create a collection to define a versioned dataset boundary within this project."
          primaryAction={
            canCreate ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                Create collection
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Collection</TableHead>
              <TableHead>Schema</TableHead>
              <TableHead>Conflict Strategy</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Updated</TableHead>
              <TableHead className="text-right">Inspect</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {collections.map((col) => (
              <TableRow key={col.id}>
                <TableCell>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[var(--foreground)]">{col.name}</p>
                    <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                      {col.slug}
                    </p>
                  </div>
                </TableCell>
                <TableCell className="font-mono text-xs">v{col.schemaVersion}</TableCell>
                <TableCell className="font-mono text-xs">{col.conflictStrategy}</TableCell>
                <TableCell>
                  <Badge tone={col.archivedAt ? 'warning' : 'success'}>
                    {col.archivedAt ? 'archived' : 'active'}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <Timestamp value={col.updatedAt} />
                </TableCell>
                <TableCell className="text-right">
                  <Button variant="outline" size="compact" onClick={() => setInspecting(col)}>
                    Schema
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={inspecting !== null} onOpenChange={(open) => !open && setInspecting(null)}>
        <DialogContent
          title={inspecting ? `${inspecting.name} schema` : 'Schema'}
          description="Read-only JSON metadata definition (rendered safely as plain text)."
        >
          {inspecting ? <JsonPreview value={inspecting.schemaDefinition} /> : null}
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
