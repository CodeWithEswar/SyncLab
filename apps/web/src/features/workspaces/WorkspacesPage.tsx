import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate, useOutletContext } from 'react-router';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Icon,
  LoadingState,
  SearchInput,
} from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { ContentGrid, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { RoleBadge } from '../permissions/PermissionGate';
import { apiRequest, type WorkspaceSummaryDto } from './workspace-api';

export default function WorkspacesPage() {
  const navigate = useNavigate();
  const { config } = useOutletContext<ShellOutletContext>();
  const { identity, accessMode, getAccessToken } = useAuth();
  const [search, setSearch] = useState('');

  const query = useQuery({
    queryKey: ['workspaces', identity?.userId ?? 'anon'],
    enabled: accessMode === 'authenticated' && Boolean(identity?.userId),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Authentication required.');
      const res = await apiRequest<{ workspaces: WorkspaceSummaryDto[] }>(
        config.VITE_API_BASE_URL,
        '/v1/workspaces',
        token,
        { signal },
      );
      return res.workspaces;
    },
  });

  const normalized = search.trim().toLowerCase();
  const filtered = (query.data ?? []).filter(
    (ws) =>
      !normalized ||
      ws.name.toLowerCase().includes(normalized) ||
      ws.slug.toLowerCase().includes(normalized),
  );

  if (accessMode !== 'authenticated') {
    return (
      <PageLayout variant="wide">
        <PageHeader
          title="Workspaces"
          description="Sign in to create or manage multi-tenant SyncLab workspaces."
        />
        <EmptyState
          titleAs="h2"
          icon="shield"
          title="Authentication required"
          description="Guest sessions are isolated locally and cannot access cloud workspaces."
          primaryAction={
            <Button size="sm" onClick={() => void navigate('/auth/sign-in')}>
              Sign in with Google
            </Button>
          }
        />
      </PageLayout>
    );
  }

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Workspaces"
        description="Each workspace is an independent security and tenant boundary."
        actions={
          <Button
            size="sm"
            onClick={() => void navigate('/workspaces/new')}
            leadingIcon={<Icon name="add" size={14} />}
          >
            New workspace
          </Button>
        }
      />

      <SearchInput
        placeholder="Filter workspaces…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        onClear={() => setSearch('')}
        className="max-w-sm"
      />

      {query.isLoading ? (
        <LoadingState label="Loading workspaces…" />
      ) : query.isError ? (
        <ErrorState
          title="Unable to load workspaces"
          description="Check that the API and Supabase environment are running."
          onRetry={() => void query.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          titleAs="h2"
          icon="database"
          title="No workspaces found"
          description="Create your first personal or team workspace to organize SyncLab projects."
          primaryAction={
            <Button size="sm" onClick={() => void navigate('/workspaces/new')}>
              Create workspace
            </Button>
          }
        />
      ) : (
        <ContentGrid minItemWidth="18rem">
          {filtered.map((ws) => (
            <Card key={ws.id} className="flex flex-col">
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="truncate">{ws.name}</CardTitle>
                  <RoleBadge role={ws.role} />
                </div>
                <CardDescription className="line-clamp-2">
                  {ws.description ?? 'No description provided.'}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2 pt-0">
                <Badge tone="outline" className="capitalize">
                  {ws.type}
                </Badge>
                {ws.status !== 'active' ? <Badge tone="warning">{ws.status}</Badge> : null}
              </CardContent>
              <CardFooter className="mt-auto justify-between">
                <span className="font-mono text-xs text-[var(--foreground-subtle)]">
                  /{ws.slug}
                </span>
                <Button
                  size="compact"
                  variant="outline"
                  onClick={() => void navigate(`/w/${ws.slug}`)}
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
