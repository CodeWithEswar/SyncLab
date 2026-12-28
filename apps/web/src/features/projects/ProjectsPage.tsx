import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams } from 'react-router';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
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
  LoadingState,
  SearchInput,
  SegmentedControl,
  Textarea,
  useToast,
} from '@synclab/ui';
import { isValidSlug, normalizeSlug, roleHasPermission } from '@synclab/permissions';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import {
  ContentGrid,
  PageHeader,
  PageLayout,
  PageToolbar,
} from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { PermissionGate, RoleBadge } from '../permissions/PermissionGate';
import {
  WorkspaceAuthRequiredView,
  WorkspaceSubnav,
  useProjectsQuery,
  useWorkspaceQuery,
} from '../workspaces/useWorkspaceQueries';
import { ApiClientError, apiRequest, type ProjectDto } from '../workspaces/workspace-api';

export default function ProjectsPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { notify } = useToast();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();

  const workspaceQuery = useWorkspaceQuery(workspaceSlug);
  const workspace = workspaceQuery.data;
  const projectsQuery = useProjectsQuery(workspace?.id);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (accessMode !== 'authenticated') {
    return <WorkspaceAuthRequiredView title="Projects" />;
  }

  if (workspaceQuery.isLoading) {
    return (
      <PageLayout variant="wide">
        <LoadingState label="Loading workspace…" />
      </PageLayout>
    );
  }

  if (workspaceQuery.isError || !workspace) {
    return (
      <PageLayout variant="wide">
        <ErrorState
          titleAs="h1"
          title="Workspace unavailable"
          description="This workspace does not exist or you do not have access."
          onRetry={() => void workspaceQuery.refetch()}
        />
      </PageLayout>
    );
  }

  const normalized = search.trim().toLowerCase();
  const projects = (projectsQuery.data ?? []).filter((project) => {
    if (statusFilter !== 'all' && project.status !== statusFilter) return false;
    if (!normalized) return true;
    return (
      project.name.toLowerCase().includes(normalized) ||
      project.slug.toLowerCase().includes(normalized)
    );
  });

  const canCreate =
    workspace.status === 'active' && roleHasPermission(workspace.role, 'project:create');

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    if (creating || !canCreate) return;
    if (name.trim().length === 0) {
      setFormError('Project name is required.');
      return;
    }
    if (!isValidSlug(slug)) {
      setFormError('Slug must use lowercase letters, numbers, and internal hyphens only.');
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      const token = await getAccessToken();
      if (!token) return;
      const res = await apiRequest<{ project: ProjectDto }>(
        config.VITE_API_BASE_URL,
        `/v1/workspaces/${workspace.id}/projects`,
        token,
        {
          method: 'POST',
          body: JSON.stringify({
            name: name.trim(),
            slug,
            description: description.trim() || null,
          }),
        },
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['projects', identity?.userId, workspace.id] }),
        queryClient.invalidateQueries({
          queryKey: ['workspace', identity?.userId, workspace.slug],
        }),
      ]);
      setDialogOpen(false);
      setName('');
      setSlug('');
      setSlugTouched(false);
      setDescription('');
      notify({ title: 'Project created', variant: 'success' });
      void navigate(
        `/w/${encodeURIComponent(workspace.slug)}/p/${encodeURIComponent(res.project.slug)}`,
      );
    } catch (err) {
      setFormError(err instanceof ApiClientError ? err.message : 'Unable to create project.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Projects"
        description="Isolated engineering projects inside this workspace."
        status={<RoleBadge role={workspace.role} />}
        actions={
          <PermissionGate role={workspace.role} permission="project:create">
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button
                  size="sm"
                  disabled={workspace.status !== 'active'}
                  leadingIcon={<Icon name="add" size={14} />}
                >
                  New project
                </Button>
              </DialogTrigger>
              <DialogContent
                title="Create project"
                description="Projects scope future virtual devices, datasets, sync logs, and benchmarks."
              >
                <form className="space-y-4" onSubmit={(e) => void handleCreate(e)}>
                  <FormField>
                    <FieldLabel htmlFor="proj-name" required>
                      Project name
                    </FieldLabel>
                    <Input
                      id="proj-name"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (!slugTouched) setSlug(normalizeSlug(e.target.value));
                      }}
                      maxLength={80}
                      placeholder="Offline Replica Lab"
                    />
                  </FormField>
                  <FormField>
                    <FieldLabel htmlFor="proj-slug" required>
                      Slug
                    </FieldLabel>
                    <Input
                      id="proj-slug"
                      value={slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(normalizeSlug(e.target.value));
                      }}
                      maxLength={64}
                      className="font-mono"
                      placeholder="offline-replica-lab"
                    />
                    <FieldDescription>
                      URL: /w/{workspace.slug}/p/{slug || 'your-project'}
                    </FieldDescription>
                  </FormField>
                  <FormField>
                    <FieldLabel htmlFor="proj-desc">Description</FieldLabel>
                    <Textarea
                      id="proj-desc"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      maxLength={400}
                      placeholder="Optional engineering context…"
                    />
                  </FormField>
                  {formError ? <FieldError>{formError}</FieldError> : null}
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setDialogOpen(false)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" size="sm" loading={creating}>
                      Create project
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </PermissionGate>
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

      <PageToolbar>
        <SearchInput
          placeholder="Filter projects…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onClear={() => setSearch('')}
          className="w-full max-w-sm"
        />
        <SegmentedControl
          aria-label="Filter projects by status"
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v as 'all' | 'active' | 'archived')}
          options={[
            { value: 'all', label: 'All' },
            { value: 'active', label: 'Active' },
            { value: 'archived', label: 'Archived' },
          ]}
        />
      </PageToolbar>

      {projectsQuery.isLoading ? (
        <LoadingState label="Loading projects…" />
      ) : projectsQuery.isError ? (
        <ErrorState
          titleAs="h2"
          title="Unable to load projects"
          description="Check API connectivity and try again."
          onRetry={() => void projectsQuery.refetch()}
        />
      ) : projects.length === 0 ? (
        <EmptyState
          titleAs="h2"
          icon="database"
          title="No projects found"
          description={
            normalized || statusFilter !== 'all'
              ? 'No projects match your current filter.'
              : 'Create your first project to organize future simulation resources.'
          }
          primaryAction={
            canCreate && !normalized && statusFilter === 'all' ? (
              <Button size="sm" onClick={() => setDialogOpen(true)}>
                Create project
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ContentGrid minItemWidth="18rem">
          {projects.map((project) => (
            <Card key={project.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="truncate">{project.name}</CardTitle>
                  <Badge tone={project.status === 'active' ? 'success' : 'warning'}>
                    {project.status}
                  </Badge>
                </div>
                <CardDescription className="line-clamp-2">
                  {project.description ?? 'No description provided.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-0">
                <span className="font-mono text-xs text-[var(--foreground-subtle)]">
                  /{project.slug}
                </span>
              </CardContent>
              <CardFooter className="mt-auto justify-end gap-2">
                <Button
                  size="compact"
                  variant="outline"
                  onClick={() =>
                    void navigate(
                      `/w/${encodeURIComponent(workspace.slug)}/p/${encodeURIComponent(project.slug)}`,
                    )
                  }
                >
                  Open
                </Button>
              </CardFooter>
            </Card>
          ))}
        </ContentGrid>
      )}
    </PageLayout>
  );
}
