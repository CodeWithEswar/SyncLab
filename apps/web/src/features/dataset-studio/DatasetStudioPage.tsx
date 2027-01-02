import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  DOMAIN_CHAOS_ACTIONS,
  DOMAIN_CHAOS_ASSERTIONS,
  DOMAIN_TEMPLATES_V1,
  type DomainTemplateV1,
  type DomainType,
} from '@synclab/core';
import {
  Accordion,
  Badge,
  Button,
  EmptyState,
  Icon,
  SearchInput,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Tooltip,
  cn,
} from '@synclab/ui';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useProjectRealtimeScope } from '../../lib/realtime/useRealtimeSync';
import { useAuth } from '../auth/providers/AuthProvider';
import type { DeviceRegistryScopeOverride } from '../devices/registry';
import { useSimulationReplicas } from '../devices/SimulationReplicas';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import { useProjectsQuery, useWorkspacesListQuery } from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { FinancialLedgerPanel, type LedgerLabState } from './FinancialLedgerPanel';
import { InventoryLabPanel, type InventoryLabState } from './InventoryLabPanel';
import { SavedHistoryPanel } from './SavedHistoryPanel';
import { SyntheticImportPanel } from './SyntheticImportPanel';
import { TemplateInspector } from './TemplateInspector';
import {
  formatConflictStrategy,
  getTemplateIcon,
  getTemplateSummaryLabel,
  getTemplateTargetStudio,
} from './template-meta';

const LAST_DATASETS_PROJECT_KEY = 'synclab.datasets.lastProject.v1';
const TEMPLATE_VIEW_MODE_KEY = 'synclab.datasets.templatesView.v1';

type TemplateViewMode = 'grid' | 'list';

function readTemplateViewMode(): TemplateViewMode {
  try {
    const raw = window.localStorage.getItem(TEMPLATE_VIEW_MODE_KEY);
    return raw === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
}

function writeTemplateViewMode(mode: TemplateViewMode): void {
  try {
    window.localStorage.setItem(TEMPLATE_VIEW_MODE_KEY, mode);
  } catch {
    // Ignore storage quota errors.
  }
}

interface SavedProjectRef {
  readonly workspaceSlug: string;
  readonly projectSlug: string;
}

function readLastDatasetsProject(): SavedProjectRef | null {
  try {
    const raw = window.localStorage.getItem(LAST_DATASETS_PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedProjectRef>;
    if (
      typeof parsed.workspaceSlug === 'string' &&
      parsed.workspaceSlug.length > 0 &&
      typeof parsed.projectSlug === 'string' &&
      parsed.projectSlug.length > 0
    ) {
      return { workspaceSlug: parsed.workspaceSlug, projectSlug: parsed.projectSlug };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastDatasetsProject(ref: SavedProjectRef): void {
  try {
    window.localStorage.setItem(LAST_DATASETS_PROJECT_KEY, JSON.stringify(ref));
  } catch {
    // Ignore storage quota errors.
  }
}

function DatasetStudioWorkspace({ override }: { readonly override?: DeviceRegistryScopeOverride }) {
  const { config } = useOutletContext<ShellOutletContext>();
  const navigate = useNavigate();
  const params = useParams();
  const [, setSearchParams] = useSearchParams();
  const isInsideProjectShell = Boolean(params.workspaceSlug && params.projectSlug);

  const { registry, picker, a, b, workspaceId, projectId } = useSimulationReplicas(override);
  const { cloud } = registry;

  // Keep authorized project devices synchronized across tabs/sessions via centralized realtime.
  useProjectRealtimeScope(
    config,
    cloud ? workspaceId : undefined,
    cloud ? projectId : undefined,
  );

  // Persist last active cloud project so standalone `/datasets` restores it automatically.
  useEffect(() => {
    if (cloud && registry.workspaceSlug && registry.projectSlug) {
      writeLastDatasetsProject({
        workspaceSlug: registry.workspaceSlug,
        projectSlug: registry.projectSlug,
      });
    }
  }, [cloud, registry.projectSlug, registry.workspaceSlug]);

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [wsOverrideSlug, setWsOverrideSlug] = useState<string | null>(null);
  const selectorWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (wsOverrideSlug) {
      const m = workspaces.find((w) => w.slug === wsOverrideSlug);
      if (m) return m;
    }
    if (registry.workspaceSlug) {
      const m = workspaces.find((w) => w.slug === registry.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [registry.workspaceSlug, workspaces, wsOverrideSlug]);

  const selectorProjectsQuery = useProjectsQuery(selectorWorkspace?.id);
  const selectorProjects = useMemo(
    () => selectorProjectsQuery.data ?? [],
    [selectorProjectsQuery.data],
  );
  const selectorProject: ProjectDto | null = useMemo(
    () => selectorProjects.find((p) => p.id === projectId) ?? null,
    [projectId, selectorProjects],
  );

  const handleSelectWorkspace = useCallback((ws: WorkspaceSummaryDto) => {
    setWsOverrideSlug(ws.slug);
  }, []);

  const handleSelectProject = useCallback(
    (ws: WorkspaceSummaryDto, proj: ProjectDto) => {
      writeLastDatasetsProject({ workspaceSlug: ws.slug, projectSlug: proj.slug });
      setWsOverrideSlug(ws.slug);
      if (isInsideProjectShell) {
        void navigate(
          `/w/${encodeURIComponent(ws.slug)}/p/${encodeURIComponent(proj.slug)}/datasets`,
        );
      } else {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.set('ws', ws.slug);
            next.set('project', proj.slug);
            next.delete('source');
            next.delete('peer');
            return next;
          },
          { replace: true },
        );
      }
    },
    [isInsideProjectShell, navigate, setSearchParams],
  );

  const [tab, setTab] = useState('inventory');
  const [templateSearch, setTemplateSearch] = useState('');
  const [templateView, setTemplateView] = useState<TemplateViewMode>(() => readTemplateViewMode());
  const [selectedTemplate, setSelectedTemplate] = useState<DomainTemplateV1 | null>(null);
  const [invResult, setInvResult] = useState<InventoryLabState | null>(null);
  const [ledgerResult, setLedgerResult] = useState<LedgerLabState | null>(null);
  const [syntheticDomain, setSyntheticDomain] = useState<DomainType>('inventory');

  const handleTemplateViewChange = useCallback((mode: TemplateViewMode) => {
    setTemplateView(mode);
    writeTemplateViewMode(mode);
  }, []);

  const filteredTemplates = useMemo(() => {
    const q = templateSearch.trim().toLowerCase();
    if (!q) return DOMAIN_TEMPLATES_V1;
    return DOMAIN_TEMPLATES_V1.filter((t) =>
      `${t.name} ${t.description} ${t.conflictStrategy} ${formatConflictStrategy(t.conflictStrategy)} ${t.templateId} ${t.requiredCollections.join(' ')} ${t.supportedCommands.join(' ')}`
        .toLowerCase()
        .includes(q),
    );
  }, [templateSearch]);

  const handleUseTemplate = (tpl: DomainTemplateV1) => {
    setSelectedTemplate(null);
    if (tpl.templateId === 'inventory') {
      setTab('inventory');
    } else if (tpl.templateId === 'financial-ledger') {
      setTab('ledger');
    } else {
      setSyntheticDomain(tpl.templateId);
      setTab('synthetic');
    }
  };

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      {!isInsideProjectShell ? (
        <PageHeader
          title="Dataset & Transaction Studio"
          {...(cloud
            ? {
                actionsClassName: 'w-full sm:w-auto',
                actions: (
                  <ProjectScopeSelector
                    workspaces={workspaces}
                    selectedWorkspace={selectorWorkspace}
                    projects={selectorProjects}
                    selectedProject={selectorProject}
                    loading={workspacesQuery.isLoading || selectorProjectsQuery.isLoading}
                    onSelectWorkspace={handleSelectWorkspace}
                    onSelectProject={handleSelectProject}
                    className="w-full sm:w-auto sm:min-w-[15rem] sm:max-w-[22rem]"
                  />
                ),
              }
            : {})}
        />
      ) : null}

      {picker}

      <Tabs value={tab} onValueChange={setTab} className="w-full min-w-0">
        <div className="scrollbar-none -mx-3.5 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:px-0">
          <TabsList aria-label="Dataset Studio sections" className="inline-flex flex-nowrap">
            <TabsTrigger value="overview" className="whitespace-nowrap">
              Templates
            </TabsTrigger>
            <TabsTrigger value="inventory" className="whitespace-nowrap">
              Inventory Lab
            </TabsTrigger>
            <TabsTrigger value="ledger" className="whitespace-nowrap">
              Financial Ledger
            </TabsTrigger>
            <TabsTrigger value="synthetic" className="whitespace-nowrap">
              Synthetic &amp; Import
            </TabsTrigger>
            <TabsTrigger value="history" className="whitespace-nowrap">
              History
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className="min-w-0 space-y-5 pt-2">
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1 sm:max-w-sm">
              <SearchInput
                aria-label="Search templates"
                placeholder="Search templates, collections, or policies…"
                value={templateSearch}
                onChange={(e) => setTemplateSearch(e.target.value)}
                onClear={() => setTemplateSearch('')}
              />
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
              <span className="shrink-0 whitespace-nowrap text-xs text-[var(--foreground-muted)] tabular-nums">
                {filteredTemplates.length} template{filteredTemplates.length === 1 ? '' : 's'}
              </span>

              <div
                role="group"
                aria-label="Template view layout"
                className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0.5"
              >
                <Tooltip content="Grid view">
                  <button
                    type="button"
                    aria-label="Grid view"
                    aria-pressed={templateView === 'grid'}
                    onClick={() => handleTemplateViewChange('grid')}
                    className={cn(
                      'inline-flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                      templateView === 'grid'
                        ? 'bg-[var(--selected)] text-[var(--foreground)]'
                        : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
                    )}
                  >
                    <Icon name="apps" size={14} />
                  </button>
                </Tooltip>
                <Tooltip content="List view">
                  <button
                    type="button"
                    aria-label="List view"
                    aria-pressed={templateView === 'list'}
                    onClick={() => handleTemplateViewChange('list')}
                    className={cn(
                      'inline-flex size-7 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]',
                      templateView === 'list'
                        ? 'bg-[var(--selected)] text-[var(--foreground)]'
                        : 'text-[var(--foreground-muted)] hover:text-[var(--foreground)]',
                    )}
                  >
                    <Icon name="list" size={14} />
                  </button>
                </Tooltip>
              </div>
            </div>
          </div>

          {filteredTemplates.length === 0 ? (
            <EmptyState
              titleAs="h2"
              icon="search"
              title="No matching templates"
              description={`No domain templates match "${templateSearch.trim()}".`}
              primaryAction={
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setTemplateSearch('')}
                >
                  Clear search
                </Button>
              }
            />
          ) : templateView === 'grid' ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
              {filteredTemplates.map((tpl) => {
                const target = getTemplateTargetStudio(tpl.templateId);
                return (
                  <article
                    key={tpl.templateId}
                    className="group flex h-full min-w-0 flex-col rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 transition-colors duration-[var(--duration-fast)] hover:border-[var(--border-strong)]"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedTemplate(tpl)}
                      aria-label={`Inspect ${tpl.name} template`}
                      className="flex min-w-0 flex-1 cursor-pointer flex-col gap-3 rounded-[var(--radius-navigation)] text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)]"
                    >
                      <div className="flex w-full min-w-0 items-start justify-between gap-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 text-[var(--foreground)]">
                            <Icon name={getTemplateIcon(tpl.templateId)} size={16} />
                          </div>
                          <div className="min-w-0">
                            <h2 className="truncate text-sm font-bold text-[var(--foreground)] group-hover:underline group-hover:underline-offset-4">
                              {tpl.name}
                            </h2>
                            <p className="truncate text-[0.6875rem] text-[var(--foreground-muted)]">
                              {formatConflictStrategy(tpl.conflictStrategy)}
                            </p>
                          </div>
                        </div>
                        <Badge tone="neutral" size="compact" className="shrink-0 font-mono">
                          v{tpl.version}
                        </Badge>
                      </div>

                      <p className="line-clamp-2 text-xs leading-relaxed text-[var(--foreground-muted)]">
                        {tpl.description}
                      </p>

                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-1 text-[0.6875rem] text-[var(--foreground-muted)]">
                        <span className="tabular-nums">{getTemplateSummaryLabel(tpl)}</span>
                        <span className="shrink-0 text-[var(--foreground-subtle)]">
                          {target.label}
                        </span>
                      </div>
                    </button>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-3">
                      <Button
                        type="button"
                        size="compact"
                        variant="ghost"
                        onClick={() => setSelectedTemplate(tpl)}
                        aria-label={`View ${tpl.name}`}
                      >
                        View details
                      </Button>
                      <Button
                        type="button"
                        size="compact"
                        variant="secondary"
                        trailingIcon={<Icon name="arrowRight" size={13} />}
                        onClick={() => handleUseTemplate(tpl)}
                        aria-label={`Use ${tpl.name} template`}
                      >
                        Use template
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border)] overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)]">
              {filteredTemplates.map((tpl) => {
                const target = getTemplateTargetStudio(tpl.templateId);
                return (
                  <div
                    key={tpl.templateId}
                    className="flex min-w-0 flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--surface-hover)]/45 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedTemplate(tpl)}
                      aria-label={`Inspect ${tpl.name} template`}
                      className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 rounded-[var(--radius-navigation)] text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--focus-ring)] sm:items-center"
                    >
                      <div className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/60 text-[var(--foreground)]">
                        <Icon name={getTemplateIcon(tpl.templateId)} size={16} />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="truncate text-sm font-bold text-[var(--foreground)]">
                            {tpl.name}
                          </h2>
                          <Badge tone="neutral" size="compact" className="shrink-0 font-mono">
                            v{tpl.version}
                          </Badge>
                        </div>
                        <p className="line-clamp-1 text-xs text-[var(--foreground-muted)]">
                          {tpl.description}
                        </p>
                        <p className="text-[0.6875rem] text-[var(--foreground-muted)] tabular-nums">
                          {formatConflictStrategy(tpl.conflictStrategy)} ·{' '}
                          {getTemplateSummaryLabel(tpl)} · {target.label}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-2 sm:pl-2">
                      <Button
                        type="button"
                        size="compact"
                        variant="ghost"
                        onClick={() => setSelectedTemplate(tpl)}
                        aria-label={`View ${tpl.name}`}
                      >
                        View details
                      </Button>
                      <Button
                        type="button"
                        size="compact"
                        variant="secondary"
                        trailingIcon={<Icon name="arrowRight" size={13} />}
                        onClick={() => handleUseTemplate(tpl)}
                        aria-label={`Use ${tpl.name} template`}
                      >
                        Use template
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] px-4">
            <Accordion
              title={`Chaos Studio & Playground assertions (${DOMAIN_CHAOS_ACTIONS.length} actions · ${DOMAIN_CHAOS_ASSERTIONS.length} assertions)`}
            >
              <div className="flex flex-wrap gap-1.5 pt-1">
                {DOMAIN_CHAOS_ASSERTIONS.map((assertion) => (
                  <Badge key={assertion} tone="neutral" size="compact" className="font-mono">
                    {assertion}
                  </Badge>
                ))}
              </div>
            </Accordion>
          </div>
        </TabsContent>

        <TabsContent value="inventory" className="min-w-0 pt-2">
          <InventoryLabPanel
            apiBaseUrl={config.VITE_API_BASE_URL}
            isCloudProject={cloud}
            workspaceId={workspaceId}
            projectId={projectId}
            sourceDevice={a}
            peerDevice={b}
            result={invResult}
            onResultChange={setInvResult}
          />
        </TabsContent>

        <TabsContent value="ledger" className="min-w-0 pt-2">
          <FinancialLedgerPanel
            apiBaseUrl={config.VITE_API_BASE_URL}
            isCloudProject={cloud}
            workspaceId={workspaceId}
            projectId={projectId}
            sourceDevice={a}
            result={ledgerResult}
            onResultChange={setLedgerResult}
          />
        </TabsContent>

        <TabsContent value="synthetic" className="min-w-0 pt-2">
          <SyntheticImportPanel
            domain={syntheticDomain}
            onDomainChange={setSyntheticDomain}
            apiBaseUrl={config.VITE_API_BASE_URL}
            workspaceId={workspaceId}
            projectId={projectId}
            sourceDeviceId={a?.identity.deviceId}
            isCloudProject={cloud}
          />
        </TabsContent>

        <TabsContent value="history" className="min-w-0 pt-2">
          <SavedHistoryPanel
            apiBaseUrl={config.VITE_API_BASE_URL}
            workspaceId={workspaceId}
            projectId={projectId}
            isCloudProject={cloud}
          />
        </TabsContent>
      </Tabs>

      <TemplateInspector
        template={selectedTemplate}
        open={selectedTemplate !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedTemplate(null);
        }}
        onUseTemplate={handleUseTemplate}
      />
    </PageLayout>
  );
}

function StandaloneAuthenticatedDatasets() {
  const [searchParams, setSearchParams] = useSearchParams();
  const wsParam = searchParams.get('ws') ?? undefined;
  const projectParam = searchParams.get('project') ?? undefined;

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectedWsSlug, setSelectedWsSlug] = useState<string | null>(null);

  const activeWorkspace = useMemo(() => {
    if (wsParam) {
      const m = workspaces.find((ws) => ws.slug === wsParam);
      if (m) return m;
    }
    if (selectedWsSlug) {
      const m = workspaces.find((ws) => ws.slug === selectedWsSlug);
      if (m) return m;
    }
    const last = readLastDatasetsProject();
    if (last) {
      const m = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [selectedWsSlug, workspaces, wsParam]);

  const projectsQuery = useProjectsQuery(activeWorkspace?.id);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const targetProject = useMemo(() => {
    if (projectParam) {
      const m = projects.find((p) => p.slug === projectParam);
      if (m) return m;
    }
    const last = readLastDatasetsProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const m = projects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return projects.find((p) => p.status === 'active') ?? projects[0] ?? null;
  }, [activeWorkspace, projectParam, projects]);

  // Keep `/datasets?ws=<ws>&project=<proj>` synchronized without leaving the sidebar route
  // or rendering ProjectStudioHost's double workspace/project hero chrome.
  useEffect(() => {
    if (!activeWorkspace || !targetProject) return;
    writeLastDatasetsProject({
      workspaceSlug: activeWorkspace.slug,
      projectSlug: targetProject.slug,
    });
    if (wsParam !== activeWorkspace.slug || projectParam !== targetProject.slug) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('ws', activeWorkspace.slug);
          next.set('project', targetProject.slug);
          return next;
        },
        { replace: true },
      );
    }
  }, [activeWorkspace, projectParam, setSearchParams, targetProject, wsParam]);

  if (workspacesQuery.isLoading || (activeWorkspace && projectsQuery.isLoading)) {
    return (
      <PageLayout variant="wide" className="gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
        <Skeleton className="h-[4.5rem] w-full" />
        <Skeleton className="h-12 w-full rounded-[var(--radius-panel)]" />
        <Skeleton className="h-64 w-full rounded-[var(--radius-card)]" />
      </PageLayout>
    );
  }

  if (!activeWorkspace || !targetProject) {
    return (
      <PageLayout variant="wide" className="gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
        <PageHeader
          title="Dataset & Transaction Studio"
          actionsClassName="w-full sm:w-auto"
          actions={
            <ProjectScopeSelector
              workspaces={workspaces}
              selectedWorkspace={activeWorkspace}
              projects={projects}
              selectedProject={targetProject}
              loading={false}
              onSelectWorkspace={(ws) => setSelectedWsSlug(ws.slug)}
              onSelectProject={(ws, proj) => {
                writeLastDatasetsProject({ workspaceSlug: ws.slug, projectSlug: proj.slug });
                setSearchParams(
                  (prev) => {
                    const next = new URLSearchParams(prev);
                    next.set('ws', ws.slug);
                    next.set('project', proj.slug);
                    return next;
                  },
                  { replace: true },
                );
              }}
              className="w-full sm:w-auto sm:min-w-[15rem] sm:max-w-[22rem]"
            />
          }
        />
        <EmptyState
          titleAs="h2"
          icon="layers"
          title="Select a project to explore datasets"
          description="Bind project replicas or run isolated inventory, ledger, and synthetic scenarios inside a real project scope."
          primaryAction={
            activeWorkspace ? (
              <Button asChild size="sm" variant="primary">
                <Link to={`/w/${encodeURIComponent(activeWorkspace.slug)}/projects`}>
                  Create or select project
                </Link>
              </Button>
            ) : (
              <Button asChild size="sm" variant="primary">
                <Link to="/workspaces">Open workspaces</Link>
              </Button>
            )
          }
        />
      </PageLayout>
    );
  }

  return (
    <DatasetStudioWorkspace
      key={`${activeWorkspace.slug}:${targetProject.slug}`}
      override={{
        workspaceSlug: activeWorkspace.slug,
        projectSlug: targetProject.slug,
        cloud: true,
      }}
    />
  );
}

export default function DatasetStudioPage() {
  const { projectSlug } = useParams();
  const { accessMode } = useAuth();
  if (accessMode === 'authenticated' && !projectSlug) {
    return <StandaloneAuthenticatedDatasets />;
  }
  return <DatasetStudioWorkspace />;
}
