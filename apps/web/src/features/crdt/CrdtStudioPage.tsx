import { useCallback, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import { CRDT_TYPE_CATALOG, verifySemilatticeProperties, type CrdtTypeId } from '@synclab/core';
import { algorithm, initialLab, verifyGenerated, type Lab } from './replica-lab';
import { ReplicaLab } from './ReplicaLab';
import { ProjectEvidence } from './ProjectEvidence';
import './crdt.css';
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  Icon,
  Input,
  SegmentedControl,
  Skeleton,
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
} from '@synclab/ui';
import { ContextualHelpButton } from '../../components/help/ContextualHelpButton';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useAuth } from '../auth/providers/AuthProvider';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import { formatRelativeTime } from '../operation-studio/operations-api';
import { useProjectsQuery, useWorkspacesListQuery } from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { fetchProjectCrdt } from './crdt-api';

type CrdtMode = 'project' | 'lab';
type CrdtTab = 'overview' | 'counters' | 'sets' | 'registers' | 'maps' | 'verify' | 'library';
type CounterKind = 'g-counter' | 'pn-counter';
type SetKind = 'or-set' | 'g-set';
const VALID_TABS: readonly CrdtTab[] = [
  'overview',
  'counters',
  'sets',
  'registers',
  'maps',
  'verify',
  'library',
];

const LAST_CRDT_PROJECT_KEY = 'synclab.crdt.lastProject.v1';
function readLastProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_CRDT_PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (
      parsed &&
      typeof parsed === 'object' &&
      typeof (parsed as { workspaceSlug?: unknown }).workspaceSlug === 'string' &&
      typeof (parsed as { projectSlug?: unknown }).projectSlug === 'string'
    ) {
      return {
        workspaceSlug: (parsed as { workspaceSlug: string }).workspaceSlug,
        projectSlug: (parsed as { projectSlug: string }).projectSlug,
      };
    }
  } catch {
    // Ignore storage access errors.
  }
  return null;
}

function writeLastProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_CRDT_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore storage errors.
  }
}

export default function CrdtStudioPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const routeParams = useParams<{ workspaceSlug?: string; projectSlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const outlet = useOutletContext<ShellOutletContext | undefined>();
  const { status: authStatus, identity, getAccessToken } = useAuth();
  const isAuth = authStatus === 'authenticated';
  const isProjectRoute = Boolean(routeParams.workspaceSlug && routeParams.projectSlug);

  const apiBaseUrl = (
    outlet?.config.VITE_API_BASE_URL ??
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
    'http://127.0.0.1:4000'
  ).replace(/\/$/, '');

  // Shared workspace & project scope
  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const lastSaved = useMemo(() => readLastProject(), []);

  const urlWsSlug = routeParams.workspaceSlug ?? searchParams.get('ws') ?? lastSaved?.workspaceSlug;
  const selectedWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (!isAuth || workspaces.length === 0) return null;
    if (urlWsSlug) {
      const found = workspaces.find((w) => w.slug === urlWsSlug || w.id === urlWsSlug);
      if (found) return found;
      if (routeParams.workspaceSlug) return null;
    }
    return workspaces[0] ?? null;
  }, [isAuth, workspaces, urlWsSlug, routeParams.workspaceSlug]);

  const projectsQuery = useProjectsQuery(selectedWorkspace?.id);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const urlProjSlug =
    routeParams.projectSlug ?? searchParams.get('project') ?? lastSaved?.projectSlug;
  const selectedProject: ProjectDto | null = useMemo(() => {
    if (!selectedWorkspace || projects.length === 0) return null;
    if (urlProjSlug) {
      const found = projects.find((p) => p.slug === urlProjSlug || p.id === urlProjSlug);
      if (found) return found;
      if (routeParams.projectSlug) return null;
    }
    return projects[0] ?? null;
  }, [selectedWorkspace, projects, urlProjSlug, routeParams.projectSlug]);

  const [overviewMode, setOverviewMode] = useState<CrdtMode>(
    isProjectRoute || isAuth ? 'project' : 'lab',
  );

  const tabParam = searchParams.get('tab') as CrdtTab | null;
  const [activeTab, setActiveTab] = useState<CrdtTab>(() =>
    tabParam && VALID_TABS.includes(tabParam) ? tabParam : isProjectRoute ? 'overview' : 'counters',
  );

  const studioMode = activeTab === 'overview' ? overviewMode : 'lab';
  const setStudioMode = (mode: CrdtMode) => {
    if (studioMode === mode) return;
    setOverviewMode(mode);
    handleTabChange(mode === 'project' ? 'overview' : 'counters');
  };
  const handleTabChange = (next: string) => {
    if (!VALID_TABS.includes(next as CrdtTab)) return;
    const t = next as CrdtTab;
    setActiveTab(t);
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set('tab', t);
        return params;
      },
      { replace: true },
    );
  };

  // Sync resolved workspace & project into URL on initial load
  useEffect(() => {
    if (!isAuth || isProjectRoute || !selectedWorkspace || !selectedProject) return;
    const currentWs = searchParams.get('ws');
    const currentProj = searchParams.get('project');
    if (currentWs === selectedWorkspace.slug && currentProj === selectedProject.slug) return;
    writeLastProject(selectedWorkspace.slug, selectedProject.slug);
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('ws', selectedWorkspace.slug);
        next.set('project', selectedProject.slug);
        return next;
      },
      { replace: true },
    );
  }, [isAuth, isProjectRoute, selectedWorkspace, selectedProject, searchParams, setSearchParams]);

  const [safetyOpen, setSafetyOpen] = useState(false);

  // Project-scoped CRDT inspection query
  const crdtQuery = useQuery({
    queryKey: queryKeys.crdt.snapshot(identity?.userId, selectedWorkspace?.id, selectedProject?.id),
    enabled: studioMode === 'project' && isAuth && Boolean(selectedWorkspace && selectedProject),
    staleTime: 15_000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !selectedWorkspace || !selectedProject) return null;
      return fetchProjectCrdt(
        apiBaseUrl,
        token,
        selectedWorkspace.id,
        selectedProject.id,
        50,
        signal,
      );
    },
  });

  const handleSelectWorkspace = (ws: WorkspaceSummaryDto) => {
    if (isProjectRoute) {
      navigate(`/w/${ws.slug}`);
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('ws', ws.slug);
        next.delete('project');
        next.delete('replica');
        return next;
      },
      { replace: true },
    );
  };

  const handleSelectProject = (ws: WorkspaceSummaryDto, proj: ProjectDto) => {
    writeLastProject(ws.slug, proj.slug);
    setOverviewMode('project');
    setActiveTab('overview');
    if (isProjectRoute) {
      navigate(`/w/${ws.slug}/p/${proj.slug}/crdt`);
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('ws', ws.slug);
        next.set('project', proj.slug);
        next.delete('replica');
        next.set('tab', 'overview');
        return next;
      },
      { replace: true },
    );
  };

  const handleNavigateTarget = useCallback(
    (target: 'causality' | 'conflicts' | 'convergence' | 'storage') => {
      const base =
        selectedWorkspace && selectedProject
          ? `/w/${selectedWorkspace.slug}/p/${selectedProject.slug}`
          : '';
      navigate(`${base}/${target}`);
    },
    [navigate, selectedWorkspace, selectedProject],
  );

  const [counterKind, setCounterKind] = useState<CounterKind>('g-counter');
  const [setKind, changeSetKind] = useState<SetKind>('or-set');
  const [verifyType, setVerifyType] = useState<CrdtTypeId>('g-counter');
  const [labs, setLabs] = useState<Partial<Record<CrdtTypeId, Lab>>>({});
  const [latest, setLatest] = useState<CrdtTypeId>('g-counter');
  function update(next: Lab) {
    setLabs((prev) => ({ ...prev, [next.type]: next }));
    setLatest(next.type);
  }
  const [seed, setSeed] = useState('synclab-19');
  const [report, setReport] = useState<ReturnType<typeof verifyGenerated> | null>(null);
  const laws = useMemo(() => {
    const crdt = algorithm(verifyType);
    const values = Object.values((labs[verifyType] ?? initialLab(verifyType)).states);
    return verifySemilatticeProperties(crdt, values[0], values[1], values[2] ?? crdt.initial());
  }, [labs, verifyType]);

  const projectUnavailable = isAuth && crdtQuery.data?.storageStatus === 'not_enabled_live';
  const lastUpdatedAt = crdtQuery.data?.states[0]?.updatedAt ?? null;

  return (
    <PageLayout variant="full" className="gap-3">
      <PageHeader
        title="CRDT Studio"
        className="crdt-title"
        actionsClassName={isAuth ? 'w-full sm:w-auto' : 'w-auto'}
        actions={
          <div className="flex min-w-0 flex-nowrap items-center justify-end gap-2">
            {isAuth ? (
              <ProjectScopeSelector
                workspaces={workspaces}
                selectedWorkspace={selectedWorkspace}
                projects={projects}
                selectedProject={selectedProject}
                loading={workspacesQuery.isLoading || projectsQuery.isLoading}
                onSelectWorkspace={handleSelectWorkspace}
                onSelectProject={handleSelectProject}
                className="min-w-0 flex-1 sm:w-auto sm:min-w-[14rem] sm:max-w-[20rem]"
              />
            ) : null}

            <ContextualHelpButton
              articleId="algo-crdt"
              troubleshootingArticleId="workflow-verify-convergence"
            />

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button type="button" size="sm" variant="secondary" aria-label="CRDT actions">
                  <Icon name="more" size={16} />
                  <span className="hidden sm:inline">Actions</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={() => setSafetyOpen(true)}>
                  <Icon name="shield" size={14} />
                  Domain safety &amp; registry
                </DropdownMenuItem>
                {studioMode === 'project' && isAuth && selectedProject ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      void queryClient.invalidateQueries({
                        queryKey: queryKeys.crdt.snapshot(
                          identity?.userId,
                          selectedWorkspace?.id,
                          selectedProject.id,
                        ),
                      });
                    }}
                  >
                    <Icon name="refresh" size={14} />
                    Refresh project CRDTs
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => handleNavigateTarget('causality')}>
                  <Icon name="clock" size={14} />
                  Open Causality Studio
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleNavigateTarget('convergence')}>
                  <Icon name="convergence" size={14} />
                  Open Convergence Studio
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleNavigateTarget('storage')}>
                  <Icon name="storage" size={14} />
                  Open Local Storage
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      <Tabs className="min-w-0" value={activeTab} onValueChange={handleTabChange}>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          <SegmentedControl<CrdtMode>
            aria-label="CRDT operating mode"
            value={studioMode}
            onValueChange={setStudioMode}
            options={[
              { value: 'project', label: 'Project' },
              { value: 'lab', label: 'Lab' },
            ]}
          />
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto xl:order-last"
            onClick={() => setSafetyOpen(true)}
          >
            <Icon name="shield" size={14} />
            {studioMode === 'project' ? 'Read only' : 'Lab safety'}
          </Button>
          <TabsList aria-label="CRDT tools" variant="underline" className="xl:w-auto xl:border-0">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="counters">Counters</TabsTrigger>
            <TabsTrigger value="sets">Sets</TabsTrigger>
            <TabsTrigger value="registers">Registers</TabsTrigger>
            <TabsTrigger value="maps">Maps</TabsTrigger>
            <TabsTrigger value="verify">Verification</TabsTrigger>
            <TabsTrigger value="library">Algorithm Library</TabsTrigger>
          </TabsList>
        </div>

        {/* OVERVIEW */}
        <TabsContent value="overview" className="space-y-4">
          {studioMode === 'project' ? (
            !isAuth ? (
              <EmptyState
                icon="lock"
                title="Sign in to inspect project CRDT states"
                description="Sign in to inspect persisted CRDT states, actor metadata, and command receipts, or experiment in isolated Lab mode."
                primaryAction={
                  <Button size="sm" onClick={() => setStudioMode('lab')}>
                    Open isolated Lab
                  </Button>
                }
              />
            ) : !selectedWorkspace || !selectedProject ? (
              <EmptyState
                icon="folder"
                title="Select a workspace and project"
                description="Choose an authorized project from the header selector to inspect real persisted CRDT states."
              />
            ) : crdtQuery.isError ? (
              <Alert
                tone="warning"
                title="Couldn’t load CRDT observations"
                description="Check project access and refresh from Actions."
              />
            ) : crdtQuery.isLoading ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} className="h-24 rounded-[var(--radius-card)]" />
                ))}
              </div>
            ) : (
              <>
                {projectUnavailable ? (
                  <Alert
                    tone="warning"
                    title="Live CRDT storage unavailable"
                    description="Authoritative PostgreSQL CRDT storage is not enabled in this runtime. Use Lab mode to run state-based merge experiments."
                    action={
                      <Button size="sm" variant="secondary" onClick={() => setStudioMode('lab')}>
                        Open Lab
                      </Button>
                    }
                  />
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <Card className="p-4">
                    <p className="text-xs text-[var(--foreground-muted)]">Persisted CRDT states</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                      {projectUnavailable ? '—' : String(crdtQuery.data?.states.length ?? 0)}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                      public.crdt_states
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[var(--foreground-muted)]">Registered replicas</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                      {projectUnavailable ? '—' : String(crdtQuery.data?.replicas.length ?? 0)}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                      Stable actor metadata
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[var(--foreground-muted)]">Command receipts</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-[var(--foreground)] tabular-nums">
                      {projectUnavailable ? '—' : String(crdtQuery.data?.receipts.length ?? 0)}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                      Idempotent apply log
                    </p>
                  </Card>
                  <Card className="p-4">
                    <p className="text-xs text-[var(--foreground-muted)]">Last state update</p>
                    <p className="mt-1 truncate text-base font-bold text-[var(--foreground)]">
                      {lastUpdatedAt ? formatRelativeTime(lastUpdatedAt) : '—'}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--foreground-muted)]">
                      Latest observed revision
                    </p>
                  </Card>
                </div>
                {crdtQuery.data && identity ? (
                  <ProjectEvidence
                    key={identity.userId + selectedProject.id}
                    accountId={identity.userId}
                    data={crdtQuery.data}
                    workspaceSlug={selectedWorkspace.slug}
                    projectSlug={selectedProject.slug}
                    apiBaseUrl={apiBaseUrl}
                  />
                ) : null}
              </>
            )
          ) : (
            <ReplicaLab
              key={latest}
              lab={labs[latest] ?? initialLab(latest)}
              update={update}
              overview
            />
          )}
        </TabsContent>
        <TabsContent value="counters" className="space-y-3">
          <SegmentedControl<CounterKind>
            aria-label="Counter CRDT variant"
            value={counterKind}
            onValueChange={(v) => {
              setCounterKind(v);
              setLatest(v);
            }}
            options={[
              { value: 'g-counter', label: 'G-Counter' },
              { value: 'pn-counter', label: 'PN-Counter' },
            ]}
          />
          <ReplicaLab
            key={counterKind}
            lab={labs[counterKind] ?? initialLab(counterKind)}
            update={update}
          />
        </TabsContent>
        <TabsContent value="sets" className="space-y-3">
          <SegmentedControl<SetKind>
            aria-label="Set CRDT variant"
            value={setKind}
            onValueChange={(v) => {
              changeSetKind(v);
              setLatest(v);
            }}
            options={[
              { value: 'or-set', label: 'OR-Set' },
              { value: 'g-set', label: 'G-Set' },
            ]}
          />
          <ReplicaLab key={setKind} lab={labs[setKind] ?? initialLab(setKind)} update={update} />
        </TabsContent>
        <TabsContent value="registers">
          <ReplicaLab lab={labs['lww-register'] ?? initialLab('lww-register')} update={update} />
        </TabsContent>
        <TabsContent value="maps">
          <ReplicaLab lab={labs['crdt-map'] ?? initialLab('crdt-map')} update={update} />
        </TabsContent>
        <TabsContent value="verify" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SegmentedControl<CrdtTypeId>
              aria-label="CRDT type to verify"
              value={verifyType}
              onValueChange={(v) => {
                setVerifyType(v);
                setReport(null);
              }}
              options={CRDT_TYPE_CATALOG.map((item) => ({ label: item.label, value: item.typeId }))}
            />
            <span className="text-xs text-[var(--foreground-muted)]">
              Current replica states · finite checks do not prove correctness.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label htmlFor="crdt-seed">Seed</label>
            <Input
              id="crdt-seed"
              className="max-w-48"
              maxLength={64}
              value={seed}
              onChange={(e) => {
                setSeed(e.target.value);
                setReport(null);
              }}
            />
            <Button
              size="sm"
              disabled={!seed.trim()}
              onClick={() => setReport(verifyGenerated(verifyType, seed))}
            >
              Run 64 cases
            </Button>
            {report && (
              <output>
                {report.count - report.failures.length} passed · {report.failures.length} failed ·{' '}
                {report.ms.toFixed(1)} ms
              </output>
            )}
          </div>
          {report?.failures[0] && <CodeBlock language="text" code={report.failures[0]} />}
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Property</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Observed Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {laws.map((ch) => (
                  <TableRow key={ch.property}>
                    <TableCell className="font-mono text-xs">{ch.property}</TableCell>
                    <TableCell>
                      <Badge tone={ch.passed ? 'success' : 'danger'}>
                        {ch.passed ? 'passed' : 'failed'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs">{ch.detail}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="grid gap-2 md:hidden">
            {laws.map((ch) => (
              <Card key={ch.property} className="space-y-1 p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[var(--foreground)]">
                    {ch.property}
                  </span>
                  <Badge tone={ch.passed ? 'success' : 'danger'} size="sm">
                    {ch.passed ? 'passed' : 'failed'}
                  </Badge>
                </div>
                <p className="text-[var(--foreground-muted)]">{ch.detail}</p>
              </Card>
            ))}
          </div>
        </TabsContent>

        {/* ALGORITHM LIBRARY */}
        <TabsContent value="library">
          <p className="mb-3 text-sm">
            Registered state-based algorithms use versioned JSON. The server supports merge
            previews. Project push and pull do not persist CRDT merges.
          </p>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Type</TableHead>
                  <TableHead>Safe Use Cases</TableHead>
                  <TableHead>Limitations</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {CRDT_TYPE_CATALOG.map((item) => (
                  <TableRow key={item.typeId}>
                    <TableCell className="font-mono text-xs">
                      {item.typeId}@{item.version}
                      <p className="font-sans">{item.description}</p>
                    </TableCell>
                    <TableCell className="text-xs">{item.safeUseCases}</TableCell>
                    <TableCell className="text-xs">{item.limitation}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <div className="grid gap-2 md:hidden">
            {CRDT_TYPE_CATALOG.map((item) => (
              <Card key={item.typeId} className="space-y-1.5 p-3 text-xs">
                <Badge tone="info" size="sm">
                  {item.typeId}@{item.version}
                </Badge>
                <p className="text-[var(--foreground)]">{item.safeUseCases}</p>
                <p className="text-[var(--foreground-muted)]">{item.limitation}</p>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Domain Safety & Registry Dialog */}
      <Dialog open={safetyOpen} onOpenChange={setSafetyOpen}>
        <DialogContent title="Domain safety & finite-check disclaimer">
          <div className="space-y-3 text-xs leading-relaxed text-[var(--foreground-secondary)]">
            <p className="font-medium text-[var(--foreground)]">CRDT-032, CRDT-034, CRDT-036</p>
            <p>
              Laboratory states run isolated in-memory replicas powered directly by{' '}
              <code className="font-mono">@synclab/algorithms</code> and never mutate production
              records. Passing finite semilattice checks is testing evidence, not a formal
              mathematical proof.
            </p>
            <p>
              Generic PN-Counters allow negative totals and must never replace transactional
              financial ledgers or non-negative inventory constraints.
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
