import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import {
  Alert,
  Badge,
  Button,
  KeyValueList,
  LoadingState,
  RecoveryState,
  PanelBody,
  PanelHeader,
  StatCard,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Timestamp,
} from '@synclab/ui';
import {
  LOCAL_MIGRATIONS,
  LOCAL_SCHEMA_VERSION,
  detectBrowserStorageCapabilities,
  queryStorageQuota,
} from '@synclab/sqlite-adapter';
import {
  deriveDatabaseId,
  type BrowserStorageCapabilities,
  type StorageQuotaInfo,
} from '@synclab/storage-contracts';
import {
  ContentGrid,
  ContentPanel,
  PageHeader,
  PageLayout,
} from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { ProjectDetailsShell } from '../projects/ProjectDetailsShell';
import { useProjectQuery, useWorkspaceQuery } from '../workspaces/useWorkspaceQueries';

function formatBytes(bytes: number | null): string {
  if (bytes === null) return 'Unavailable';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

/**
 * Local Storage Studio — displays real browser capabilities, origin storage
 * estimate, derived scope isolation identifier, and shared SQLite migration schema.
 * Never fabricates CPU usage, memory usage, active sync stats, or DB sizes.
 */
export default function LocalStorageStudioPage() {
  const { workspaceSlug, projectSlug } = useParams<{
    workspaceSlug?: string;
    projectSlug?: string;
  }>();
  const navigate = useNavigate();
  const { accessMode, identity } = useAuth();
  const isProjectScoped = Boolean(workspaceSlug && projectSlug);
  const workspaceQuery = useWorkspaceQuery(isProjectScoped ? workspaceSlug : undefined);
  const projectQuery = useProjectQuery(
    isProjectScoped ? workspaceQuery.data?.id : undefined,
    isProjectScoped ? projectSlug : undefined,
  );
  const workspace = workspaceQuery.data;
  const project = projectQuery.data;

  const [capabilities, setCapabilities] = useState<BrowserStorageCapabilities | null>(null);
  const [quota, setQuota] = useState<StorageQuotaInfo | null>(null);
  const [probeError, setProbeError] = useState(false);
  const [checking, setChecking] = useState(true);

  const runProbe = useCallback(async () => {
    setChecking(true);
    try {
      const [caps, q] = await Promise.all([
        detectBrowserStorageCapabilities(),
        queryStorageQuota(),
      ]);
      setCapabilities(caps);
      setQuota(q);
      setProbeError(false);
    } catch {
      setProbeError(true);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void runProbe();
  }, [runProbe]);

  const scope = useMemo(() => {
    const isGuest = accessMode !== 'authenticated' || !identity?.userId;
    return {
      accountId: isGuest ? 'guest-local' : identity.userId,
      workspaceId: workspaceSlug ? `ws-${workspaceSlug}` : 'local-sandbox',
      projectId: projectSlug ? `proj-${projectSlug}` : 'default',
      deviceId: 'browser-primary',
      isGuest,
    };
  }, [accessMode, identity?.userId, projectSlug, workspaceSlug]);

  const derivedId = useMemo(() => {
    try {
      return deriveDatabaseId(scope);
    } catch {
      return 'invalid-scope';
    }
  }, [scope]);

  const recommendedMode =
    capabilities?.wasm && capabilities?.workers && capabilities?.opfs ? 'opfs' : 'memory';

  const capabilityRows: readonly { label: string; supported: boolean | 'unknown'; note: string }[] =
    capabilities
      ? [
          {
            label: 'WebAssembly',
            supported: capabilities.wasm,
            note: 'Required for SQLite WASM execution.',
          },
          {
            label: 'Web Workers',
            supported: capabilities.workers,
            note: 'Keeps SQLite off the main UI thread (OFF-011).',
          },
          {
            label: 'OPFS (Origin Private File System)',
            supported: capabilities.opfs,
            note: 'Primary durable browser persistence via opfs-sahpool VFS.',
          },
          {
            label: 'Web Locks API',
            supported: capabilities.webLocks,
            note: 'Coordinates single-writer ownership across tabs (OFF-014).',
          },
          {
            label: 'IndexedDB',
            supported: capabilities.indexedDb,
            note: 'Available in browser (not yet wired as a SQLite fallback VFS).',
          },
          {
            label: 'BroadcastChannel',
            supported: capabilities.broadcastChannel,
            note: 'Notification channel only — never used as a durable lock.',
          },
          {
            label: 'Cross-Origin Isolated',
            supported: capabilities.crossOriginIsolated,
            note: 'Not required by opfs-sahpool; preserves Google OAuth compatibility.',
          },
          {
            label: 'Persistent Storage Granted',
            supported: capabilities.persistentStorage,
            note: 'Does not guarantee immunity from user data clears or extreme OS pressure.',
          },
        ]
      : [];

  const studioBody = (
    <>
      {!checking &&
      (probeError ||
        recommendedMode === 'memory' ||
        (quota?.quotaBytes != null &&
          quota.quotaBytes > 0 &&
          quota.usageBytes !== null &&
          quota.usageBytes >= quota.quotaBytes)) ? (
        <RecoveryState
          {...(!probeError && recommendedMode === 'memory'
            ? { title: 'Durable OPFS persistence unavailable' }
            : {})}
          scope="panel"
          variant={
            probeError
              ? 'storage-init'
              : recommendedMode === 'memory'
                ? 'unsupported-storage'
                : 'quota-exceeded'
          }
          primaryLabel="Check storage again"
          onPrimary={() => void runProbe()}
          secondaryAction={
            <Button variant="outline" onClick={() => void navigate('/recovery')}>
              Open Recovery Studio
            </Button>
          }
        />
      ) : null}

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="schema">Local Schema</TabsTrigger>
          <TabsTrigger value="diagnostics">Diagnostics & Limits</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          {checking ? (
            <LoadingState label="Detecting browser storage capabilities…" />
          ) : (
            <>
              <ContentGrid minItemWidth="13rem">
                <StatCard
                  label="Persistence mode"
                  value={recommendedMode.toUpperCase()}
                  hint="Detected at runtime (OFF-009)"
                />
                <StatCard
                  label="Local schema"
                  value={`v${LOCAL_SCHEMA_VERSION}`}
                  hint={`${LOCAL_MIGRATIONS.length} ordered migrations`}
                />
                <StatCard
                  label="Origin usage"
                  value={formatBytes(quota?.usageBytes ?? null)}
                  hint="Origin-wide estimate (not per-DB)"
                />
                <StatCard
                  label="Origin quota"
                  value={formatBytes(quota?.quotaBytes ?? null)}
                  hint={quota?.scope === 'origin' ? 'Reported by browser' : 'API unavailable'}
                />
              </ContentGrid>

              <ContentPanel>
                <PanelHeader>
                  <span className="text-xs font-medium text-[var(--foreground)]">
                    Active isolated database scope
                  </span>
                </PanelHeader>
                <PanelBody>
                  <KeyValueList
                    items={[
                      { label: 'Derived database ID', value: derivedId, mono: true },
                      {
                        label: 'Namespace',
                        value: scope.isGuest ? 'guest (isolated locally)' : 'authenticated account',
                      },
                      { label: 'Workspace scope', value: scope.workspaceId, mono: true },
                      { label: 'Project scope', value: scope.projectId, mono: true },
                      { label: 'Device scope', value: scope.deviceId, mono: true },
                      {
                        label: 'Encryption at rest',
                        value: 'Not implemented (browser-origin isolation only)',
                      },
                      {
                        label: 'Quota checked at',
                        value: quota ? <Timestamp value={quota.checkedAt} /> : 'Unavailable',
                      },
                    ]}
                  />
                </PanelBody>
              </ContentPanel>

              <Alert
                tone="info"
                title="Offline authorization boundary"
                description="Local data is never proof of current server authorization (OFF-019). Authenticated cloud mutations are always revalidated server-side during synchronization."
              />
            </>
          )}
        </TabsContent>

        <TabsContent value="schema" className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Version</TableHead>
                <TableHead>Migration ID</TableHead>
                <TableHead>Description</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {LOCAL_MIGRATIONS.map((mig) => (
                <TableRow key={mig.id}>
                  <TableCell className="font-mono text-xs">v{mig.version}</TableCell>
                  <TableCell className="font-mono text-xs text-[var(--foreground)]">
                    {mig.id}
                  </TableCell>
                  <TableCell>{mig.name}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <Alert
            tone="info"
            title="No unrestricted SQL console"
            description="Local schema introspection uses safe predefined metadata queries. Raw SQL execution is intentionally disabled in the UI."
          />
        </TabsContent>

        <TabsContent value="diagnostics" className="space-y-4">
          {checking ? (
            <LoadingState label="Probing runtime APIs…" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Browser Capability</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Architectural Role</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {capabilityRows.map((row) => (
                  <TableRow key={row.label}>
                    <TableCell className="font-medium text-[var(--foreground)]">
                      {row.label}
                    </TableCell>
                    <TableCell>
                      <Badge
                        tone={
                          row.supported === true
                            ? 'success'
                            : row.supported === false
                              ? 'warning'
                              : 'neutral'
                        }
                      >
                        {row.supported === true
                          ? 'Supported'
                          : row.supported === false
                            ? 'Unavailable'
                            : 'Unknown'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-[var(--foreground-muted)]">
                      {row.note}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}

          <Alert
            tone="warning"
            title="Corruption recovery & durability policy"
            description="If database corruption or an unknown newer schema version is detected, SyncLab halts writes and preserves the existing database file without auto-deleting user data (OFF-017, OFF-018)."
          />
        </TabsContent>
      </Tabs>
    </>
  );

  if (isProjectScoped && workspace && project) {
    return (
      <ProjectDetailsShell
        workspace={workspace}
        project={project}
        active="storage"
        actions={
          <Button size="sm" variant="outline" loading={checking} onClick={() => void runProbe()}>
            Re-check capabilities
          </Button>
        }
      >
        {studioBody}
      </ProjectDetailsShell>
    );
  }

  return (
    <PageLayout variant="wide">
      <PageHeader
        title="Local Storage Studio"
        description="Real browser persistence capabilities, isolated SQLite database scope, and schema migration inventory."
        status={
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={recommendedMode === 'opfs' ? 'success' : 'warning'}>
              {recommendedMode === 'opfs' ? 'OPFS capable' : 'Temporary memory only'}
            </Badge>
            <Badge tone="outline">{scope.isGuest ? 'Guest namespace' : 'Account namespace'}</Badge>
          </div>
        }
        actions={
          <Button size="sm" variant="outline" loading={checking} onClick={() => void runProbe()}>
            Re-check capabilities
          </Button>
        }
      />
      {studioBody}
    </PageLayout>
  );
}
