import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  Accordion,
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  CopyableValue,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  FieldError,
  FieldLabel,
  FormField,
  Icon,
  KeyValueList,
  LoadingState,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchInput,
  SegmentedControl,
  Select,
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
  Textarea,
  Tooltip,
  useToast,
} from '@synclab/ui';
import {
  CAPABILITY_REGISTRY,
  DEFAULT_PROTOCOL_LIMITS,
  FINGERPRINT_EXCLUDED_FIELDS,
  FINGERPRINT_INCLUDED_FIELDS,
  PROTOCOL_COMPATIBILITY_MATRIX,
  PROTOCOL_ERROR_CATALOG,
  PROTOCOL_VERSION,
  computeJsonSha256,
  validateProtocolMessage,
  type CapabilityDescriptor,
  type ProtocolErrorCatalogEntry,
} from '@synclab/protocol';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { useAuth } from '../auth/providers/AuthProvider';
import { reportRuntimeEvent } from '../notifications/runtime-events';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import {
  fetchProjectDeviceOptions,
  fetchProjectOperationDetail,
  fetchProjectOperations,
  formatOperationStatusLabel,
  formatOperationTypeLabel,
  formatRelativeTime,
  operationStatusTone,
} from '../operation-studio/operations-api';
import {
  useProjectsQuery,
  useWorkspacesListQuery,
} from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { CapabilityDetailsSheet } from './CapabilityDetailsSheet';
import { ProtocolErrorInspector } from './ProtocolErrorInspector';
import { ProtocolFieldsEditor } from './ProtocolFieldsEditor';
import {
  EXAMPLE_OPTIONS,
  buildSanitizedOperationEnvelope,
  buildSyntheticExample,
  fetchServerProtocolCapabilities,
  formatByteCount,
  formatRetryLabel,
  retryDispositionTone,
  truncateId,
  utf8ByteSize,
  validateMessageOnServer,
  type EditorViewMode,
  type ExampleKind,
  type MessageSourceMode,
  type ValidationOutcomeState,
} from './protocol-studio-helpers';

const LAST_PROTOCOL_PROJECT_KEY = 'synclab.protocol.lastProject.v1';

function readLastProtocolProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_PROTOCOL_PROJECT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { workspaceSlug?: unknown; projectSlug?: unknown };
    if (
      typeof parsed.workspaceSlug === 'string' &&
      parsed.workspaceSlug &&
      typeof parsed.projectSlug === 'string' &&
      parsed.projectSlug
    ) {
      return { workspaceSlug: parsed.workspaceSlug, projectSlug: parsed.projectSlug };
    }
    return null;
  } catch {
    return null;
  }
}

function writeLastProtocolProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_PROTOCOL_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore storage quota errors.
  }
}

/**
 * Protocol — safe validation, canonicalization, fingerprinting, compatibility,
 * and read-only project operation inspection workspace powered directly by
 * `@synclab/protocol`.
 *
 * Security invariants (PRO-004, PRO-024, PRO-026):
 * - Schema validity never proves authorization, database commit, or sync success.
 * - Sandbox mode remains strictly isolated with synthetic identifiers.
 * - Project operation inspection is read-only and sanitized — never dispatches mutations.
 */
export default function ProtocolStudioPage() {
  const { config } = useOutletContext<ShellOutletContext>();
  const navigate = useNavigate();
  const { notify } = useToast();
  const { accessMode, getAccessToken } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isAuth = accessMode === 'authenticated';
  const apiBaseUrl = config.VITE_API_BASE_URL;

  const wsParam = searchParams.get('ws') ?? undefined;
  const projectParam = searchParams.get('project') ?? undefined;

  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const [selectedWsSlug, setSelectedWsSlug] = useState<string | null>(null);

  const activeWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (wsParam) {
      const m = workspaces.find((ws) => ws.slug === wsParam);
      if (m) return m;
    }
    const last = readLastProtocolProject();
    if (last) {
      const m = workspaces.find((ws) => ws.slug === last.workspaceSlug);
      if (m) return m;
    }
    return workspaces[0] ?? null;
  }, [isAuth, workspaces, wsParam]);

  const projectsQuery = useProjectsQuery(isAuth ? activeWorkspace?.id : undefined);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const activeProject: ProjectDto | null = useMemo(() => {
    if (!isAuth) return null;
    if (projectParam) {
      const m = projects.find((p) => p.slug === projectParam);
      if (m) return m;
    }
    const last = readLastProtocolProject();
    if (last && activeWorkspace && last.workspaceSlug === activeWorkspace.slug) {
      const m = projects.find((p) => p.slug === last.projectSlug);
      if (m) return m;
    }
    return projects.find((p) => p.status === 'active') ?? projects[0] ?? null;
  }, [activeWorkspace, isAuth, projectParam, projects]);

  const selectorWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (selectedWsSlug) {
      const m = workspaces.find((ws) => ws.slug === selectedWsSlug);
      if (m) return m;
    }
    return activeWorkspace;
  }, [activeWorkspace, selectedWsSlug, workspaces]);

  const selectorProjectsQuery = useProjectsQuery(isAuth ? selectorWorkspace?.id : undefined);
  const selectorProjects = useMemo(
    () => selectorProjectsQuery.data ?? [],
    [selectorProjectsQuery.data],
  );

  useEffect(() => {
    if (!isAuth || !activeWorkspace || !activeProject) return;
    writeLastProtocolProject(activeWorkspace.slug, activeProject.slug);
    if (wsParam !== activeWorkspace.slug || projectParam !== activeProject.slug) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set('ws', activeWorkspace.slug);
          next.set('project', activeProject.slug);
          return next;
        },
        { replace: true },
      );
    }
  }, [activeProject, activeWorkspace, isAuth, projectParam, setSearchParams, wsParam]);

  // Workspace mode & editor state (single draft source of truth)
  const [sourceMode, setSourceMode] = useState<MessageSourceMode>('sandbox');
  const [editorView, setEditorView] = useState<EditorViewMode>('json');
  const [editingJson, setEditingJson] = useState(false);
  const [exampleKind, setExampleKind] = useState<ExampleKind>('update');
  const [selectedOperationId, setSelectedOperationId] = useState<string>('');
  const [jsonText, setJsonText] = useState<string>(() => buildSyntheticExample('update'));
  const [draftRevision, setDraftRevision] = useState(1);
  const [syntaxError, setSyntaxError] = useState<string | null>(null);
  const [validationState, setValidationState] = useState<ValidationOutcomeState | null>(null);
  const [serverValidating, setServerValidating] = useState(false);

  // Canonical & Fingerprint Lab state
  const [leftJson, setLeftJson] = useState('{\n  "product": "Laptop",\n  "quantity": 90\n}');
  const [rightJson, setRightJson] = useState('{\n  "quantity": 90,\n  "product": "Laptop"\n}');
  const [fpState, setFpState] = useState<{
    leftOriginalBytes: number;
    rightOriginalBytes: number;
    leftCanonical: string;
    leftHash: string;
    rightCanonical: string;
    rightHash: string;
    error: string | null;
  } | null>(null);
  const [comparingFp, setComparingFp] = useState(false);

  // Error Reference & Capability Details state
  const [errorSearch, setErrorSearch] = useState('');
  const [selectedError, setSelectedError] = useState<ProtocolErrorCatalogEntry | null>(null);
  const [selectedCapability, setSelectedCapability] = useState<CapabilityDescriptor | null>(null);

  // Authorized project operations & devices (read-only inspection mode)
  const devicesQuery = useQuery({
    queryKey: ['protocol', 'devices', activeWorkspace?.id, activeProject?.id],
    enabled: Boolean(isAuth && sourceMode === 'project' && activeWorkspace?.id && activeProject?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return fetchProjectDeviceOptions(
        apiBaseUrl,
        token,
        activeWorkspace?.id ?? '',
        activeProject?.id ?? '',
        signal,
      );
    },
    staleTime: 30_000,
  });

  const operationsQuery = useQuery({
    queryKey: ['protocol', 'operations', activeWorkspace?.id, activeProject?.id],
    enabled: Boolean(isAuth && sourceMode === 'project' && activeWorkspace?.id && activeProject?.id),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return fetchProjectOperations(
        apiBaseUrl,
        token,
        activeWorkspace?.id ?? '',
        activeProject?.id ?? '',
        { limit: 30, signal },
      );
    },
    staleTime: 15_000,
  });

  const operationDetailQuery = useQuery({
    queryKey: [
      'protocol',
      'operation-detail',
      activeWorkspace?.id,
      activeProject?.id,
      selectedOperationId,
    ],
    enabled: Boolean(
      isAuth &&
        sourceMode === 'project' &&
        activeWorkspace?.id &&
        activeProject?.id &&
        selectedOperationId,
    ),
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      return fetchProjectOperationDetail(
        apiBaseUrl,
        token,
        activeWorkspace?.id ?? '',
        activeProject?.id ?? '',
        selectedOperationId,
        signal,
      );
    },
    staleTime: 15_000,
  });

  // Live server capabilities observation for Compatibility tab
  const serverCapsQuery = useQuery({
    queryKey: ['protocol', 'server-capabilities', apiBaseUrl],
    queryFn: ({ signal }) => fetchServerProtocolCapabilities(apiBaseUrl, signal),
    staleTime: 60_000,
    retry: false,
  });

  // Only report real server protocol incompatibilities — NEVER synthetic Sandbox errors.
  useEffect(() => {
    if (!isAuth || !activeWorkspace?.id || !activeProject?.id) return;
    if (!serverCapsQuery.data) return;
    if (serverCapsQuery.data.supportedVersions.includes(PROTOCOL_VERSION)) return;
    void reportRuntimeEvent(apiBaseUrl, getAccessToken, {
      eventType: 'protocol.version_incompatible',
      workspaceId: activeWorkspace.id,
      projectId: activeProject.id,
      component: 'protocol-gateway',
      errorCode: 'PROTOCOL_VERSION_UNSUPPORTED',
    });
  }, [
    activeProject?.id,
    activeWorkspace?.id,
    apiBaseUrl,
    getAccessToken,
    isAuth,
    serverCapsQuery.data,
  ]);

  const operations = useMemo(
    () => operationsQuery.data?.operations ?? [],
    [operationsQuery.data?.operations],
  );
  const deviceNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of devicesQuery.data ?? []) {
      map.set(d.id, d.name);
    }
    return map;
  }, [devicesQuery.data]);

  // Reset selected operation when project changes (prevent cross-project stale view)
  useEffect(() => {
    setSelectedOperationId('');
  }, [activeWorkspace?.id, activeProject?.id]);

  // Auto-select first available operation in project inspection mode
  useEffect(() => {
    if (sourceMode !== 'project') return;
    if (selectedOperationId && operations.some((o) => o.operationId === selectedOperationId)) {
      return;
    }
    const first = operations[0];
    if (first) setSelectedOperationId(first.operationId);
  }, [operations, selectedOperationId, sourceMode]);

  const activeDraftText = useMemo(() => {
    if (
      sourceMode === 'project' &&
      activeWorkspace?.id &&
      activeProject?.id &&
      operationDetailQuery.data
    ) {
      return buildSanitizedOperationEnvelope(
        activeWorkspace.id,
        activeProject.id,
        operationDetailQuery.data,
      );
    }
    return jsonText;
  }, [activeProject?.id, activeWorkspace?.id, jsonText, operationDetailQuery.data, sourceMode]);

  const isProjectReadOnly = sourceMode === 'project';
  const isResultOutdated =
    validationState !== null && validationState.revision !== draftRevision && !isProjectReadOnly;

  const updateDraft = useCallback((next: string) => {
    setJsonText(next);
    setDraftRevision((r) => r + 1);
    setSyntaxError(null);
  }, []);

  const handleLoadExample = useCallback((kind: ExampleKind) => {
    setSourceMode('sandbox');
    setExampleKind(kind);
    setJsonText(buildSyntheticExample(kind));
    setDraftRevision((r) => r + 1);
    setSyntaxError(null);
    setValidationState(null);
  }, []);

  const handleSwitchSourceMode = useCallback(
    (next: MessageSourceMode) => {
      if (next === sourceMode) return;
      if (next === 'project' && !isAuth) {
        notify({
          title: 'Sign in required',
          description: 'Project operation inspection requires an authenticated session.',
          variant: 'info',
        });
        return;
      }
      setSourceMode(next);
      setSyntaxError(null);
      setValidationState(null);
      setDraftRevision((r) => r + 1);
    },
    [isAuth, notify, sourceMode],
  );

  const handleValidate = useCallback(() => {
    setSyntaxError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(activeDraftText);
    } catch {
      setSyntaxError('Invalid JSON syntax. Fix formatting before protocol validation.');
      setValidationState(null);
      return;
    }
    const result = validateProtocolMessage(parsed, DEFAULT_PROTOCOL_LIMITS);
    setValidationState({ revision: draftRevision, result, serverCheck: null });
  }, [activeDraftText, draftRevision]);

  const handleServerValidate = useCallback(async () => {
    if (!isAuth || serverValidating) return;
    setSyntaxError(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(activeDraftText);
    } catch {
      setSyntaxError('Invalid JSON syntax. Fix formatting before server validation.');
      return;
    }
    setServerValidating(true);
    const localResult = validateProtocolMessage(parsed, DEFAULT_PROTOCOL_LIMITS);
    try {
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      const serverCheck = await validateMessageOnServer(apiBaseUrl, token, parsed);
      setValidationState({ revision: draftRevision, result: localResult, serverCheck });
    } catch (err) {
      notify({
        title: 'Server validation unavailable',
        description: err instanceof Error ? err.message : 'Unable to reach /v1/protocol/validate.',
        variant: 'warning',
      });
      setValidationState({ revision: draftRevision, result: localResult, serverCheck: null });
    } finally {
      setServerValidating(false);
    }
  }, [activeDraftText, apiBaseUrl, draftRevision, getAccessToken, isAuth, notify, serverValidating]);

  const handleFormatJson = useCallback(() => {
    try {
      const parsed: unknown = JSON.parse(activeDraftText);
      updateDraft(JSON.stringify(parsed, null, 2));
    } catch {
      setSyntaxError('Cannot format invalid JSON.');
    }
  }, [activeDraftText, updateDraft]);

  const handleCopyMessage = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(activeDraftText);
      notify({ title: 'Message copied', variant: 'success' });
    } catch {
      notify({ title: 'Copy failed', variant: 'warning' });
    }
  }, [activeDraftText, notify]);

  const handleExportJson = useCallback(() => {
    const blob = new Blob([activeDraftText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = isProjectReadOnly
      ? `operation-${selectedOperationId || 'sanitized'}.json`
      : `protocol-${exampleKind}-draft.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [activeDraftText, exampleKind, isProjectReadOnly, selectedOperationId]);

  const handleImportFile = useCallback(
    async (file: File | undefined) => {
      if (!file) return;
      if (file.size > DEFAULT_PROTOCOL_LIMITS.maxRequestBytes) {
        setSyntaxError(
          `Imported file exceeds ${formatByteCount(DEFAULT_PROTOCOL_LIMITS.maxRequestBytes)} limit.`,
        );
        return;
      }
      const text = await file.text();
      setSourceMode('sandbox');
      updateDraft(text);
      setValidationState(null);
      notify({ title: 'Imported JSON draft', description: file.name, variant: 'info' });
    },
    [notify, updateDraft],
  );

  const handleCompareFingerprints = useCallback(async () => {
    setComparingFp(true);
    try {
      const leftParsed: unknown = JSON.parse(leftJson);
      const rightParsed: unknown = JSON.parse(rightJson);
      const [left, right] = await Promise.all([
        computeJsonSha256(leftParsed, DEFAULT_PROTOCOL_LIMITS),
        computeJsonSha256(rightParsed, DEFAULT_PROTOCOL_LIMITS),
      ]);
      setFpState({
        leftOriginalBytes: utf8ByteSize(leftJson),
        rightOriginalBytes: utf8ByteSize(rightJson),
        leftCanonical: left.canonical,
        leftHash: left.sha256,
        rightCanonical: right.canonical,
        rightHash: right.sha256,
        error: null,
      });
    } catch (err) {
      setFpState({
        leftOriginalBytes: utf8ByteSize(leftJson),
        rightOriginalBytes: utf8ByteSize(rightJson),
        leftCanonical: '',
        leftHash: '',
        rightCanonical: '',
        rightHash: '',
        error: err instanceof Error ? err.message : 'Unable to canonicalize inputs.',
      });
    } finally {
      setComparingFp(false);
    }
  }, [leftJson, rightJson]);

  const filteredErrors = useMemo(() => {
    const q = errorSearch.trim().toLowerCase();
    return Object.values(PROTOCOL_ERROR_CATALOG).filter(
      (entry) =>
        !q ||
        entry.code.toLowerCase().includes(q) ||
        entry.summary.toLowerCase().includes(q) ||
        entry.retry.toLowerCase().includes(q),
    );
  }, [errorSearch]);

  const validationSummaryItems = useMemo(() => {
    if (!validationState) return [];
    const { result, serverCheck } = validationState;
    return [
      {
        label: 'Message type',
        value: result.messageType ?? 'Unknown',
        mono: true,
      },
      {
        label: 'Protocol version',
        value: result.protocolVersion !== null ? `v${result.protocolVersion}` : 'Missing',
        mono: true,
      },
      {
        label: 'Encoded UTF-8 size',
        value: `${result.encodedBytes} bytes`,
        mono: true,
      },
      {
        label: 'Validation duration',
        value: `${result.durationMs} ms`,
        mono: true,
      },
      {
        label: 'Authorization',
        value:
          serverCheck && serverCheck.authorized !== null
            ? serverCheck.authorized
              ? 'Workspace member (server)'
              : 'Denied (server)'
            : 'Not verified locally',
      },
      ...(serverCheck?.fingerprint
        ? [
            {
              label: 'Server fingerprint',
              value: truncateId(serverCheck.fingerprint, 12, 8),
              mono: true,
            },
          ]
        : []),
    ];
  }, [validationState]);

  const safetyIndicator = (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label="Validation-only safety notice"
          className="size-[2.625rem] min-h-0 shrink-0 rounded-full border border-[var(--border)] bg-[var(--sidebar)] p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:h-[2.625rem] sm:w-auto sm:gap-1.5 sm:px-3.5 sm:text-xs"
        >
          <Icon name="shield" size={15} className="sm:size-[14px]" />
          <span className="hidden whitespace-nowrap sm:inline">Validation only</span>
          <Icon name="info" size={13} className="hidden sm:inline" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 space-y-2 p-3.5 text-xs">
        <p className="font-semibold text-[var(--foreground)]">
          Safe validation &amp; inspection boundary
        </p>
        <p className="leading-relaxed text-[var(--foreground-muted)]">
          Uses the canonical <span className="font-mono">@synclab/protocol</span> engine
          (wire <span className="font-mono">sync/v{PROTOCOL_VERSION}</span>). Schema validity never
          proves authorization, database commit, or synchronization success (
          <span className="font-mono">PRO-024</span>, <span className="font-mono">PRO-026</span>).
        </p>
        <p className="leading-relaxed text-[var(--foreground-muted)]">
          Sandbox messages never touch real workspace data. Project mode inspects sanitized
          operations read-only.
        </p>
      </PopoverContent>
    </Popover>
  );

  const resolvedCapabilities = useMemo(() => {
    const serverById = new Map<string, { status: 'implemented' | 'planned' }>();
    for (const row of serverCapsQuery.data?.registry ?? []) {
      serverById.set(row.capability, row);
    }
    return CAPABILITY_REGISTRY.map((base) => {
      const observed = serverById.get(base.capability);
      if (!observed) return { descriptor: base, serverSupports: null as boolean | null };
      const supports = observed.status === 'implemented';
      return {
        descriptor: {
          ...base,
          availability:
            base.availability === 'experimental'
              ? supports
                ? 'available'
                : 'experimental'
              : supports
                ? 'available'
                : base.serverSupport
                  ? 'unavailable'
                  : base.availability,
        } satisfies CapabilityDescriptor,
        serverSupports: supports,
      };
    });
  }, [serverCapsQuery.data?.registry]);

  const buildScopedModuleRoute = useCallback(
    (baseRoute: string) => {
      if (!activeWorkspace || !activeProject) return baseRoute;
      if (baseRoute === '/storage') {
        return `/w/${encodeURIComponent(activeWorkspace.slug)}/p/${encodeURIComponent(activeProject.slug)}/storage`;
      }
      if (
        baseRoute === '/protocol' ||
        baseRoute === '/sync' ||
        baseRoute === '/conflicts' ||
        baseRoute === '/datasets' ||
        baseRoute === '/convergence'
      ) {
        return `${baseRoute}?ws=${encodeURIComponent(activeWorkspace.slug)}&project=${encodeURIComponent(activeProject.slug)}`;
      }
      return baseRoute;
    },
    [activeProject, activeWorkspace],
  );

  const openInspectorPath =
    activeWorkspace && activeProject
      ? `/operations?ws=${encodeURIComponent(activeWorkspace.slug)}&project=${encodeURIComponent(activeProject.slug)}`
      : '/operations';

  return (
    <PageLayout variant="wide" className="min-w-0 max-w-full gap-4 px-3.5 pb-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Protocol"
        actionsClassName="w-full sm:w-auto"
        actions={
          <div className="flex w-full items-center gap-2 sm:w-auto">
            {isAuth ? (
              <ProjectScopeSelector
                workspaces={workspaces}
                selectedWorkspace={selectorWorkspace}
                projects={selectorProjects}
                selectedProject={
                  selectorWorkspace?.id === activeWorkspace?.id ? activeProject : null
                }
                loading={workspacesQuery.isLoading || selectorProjectsQuery.isLoading}
                onSelectWorkspace={(ws) => setSelectedWsSlug(ws.slug)}
                onSelectProject={(ws, proj) => {
                  writeLastProtocolProject(ws.slug, proj.slug);
                  setSelectedWsSlug(ws.slug);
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
                className="min-w-0 flex-1 sm:w-auto sm:min-w-[15rem] sm:max-w-[22rem]"
              />
            ) : null}
            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label="Protocol actions"
                  className="size-9 min-h-0 shrink-0 rounded-full p-0 sm:h-9 sm:w-auto sm:px-3"
                >
                  <Icon name="more" size={16} />
                  <span className="hidden sm:inline text-xs">Actions</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem disabled={isProjectReadOnly} onSelect={handleFormatJson}>
                  <Icon name="code" size={14} />
                  Format JSON
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void handleCopyMessage()}>
                  <Icon name="copy" size={14} />
                  Copy message
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => fileInputRef.current?.click()}>
                  <Icon name="download" size={14} />
                  Import JSON file…
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={handleExportJson}>
                  <Icon name="externalLink" size={14} />
                  Export sanitized JSON
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={isProjectReadOnly}
                  onSelect={() => handleLoadExample(exampleKind)}
                >
                  <Icon name="refresh" size={14} />
                  Reset example
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={isProjectReadOnly}
                  onSelect={() => {
                    updateDraft('{}');
                    setValidationState(null);
                  }}
                >
                  <Icon name="delete" size={14} />
                  Clear draft
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => void navigate(openInspectorPath)}>
                  <Icon name="queue" size={14} />
                  Open Operation Inspector
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void navigate('/docs/concepts/synchronization')}>
                  <Icon name="book" size={14} />
                  Protocol docs
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                void handleImportFile(file);
                e.target.value = '';
              }}
            />
          </div>
        }
      />

      <Tabs defaultValue="builder" className="min-w-0 w-full space-y-4">
        <div className="flex min-w-0 flex-nowrap items-center justify-between gap-2">
          <div className="scrollbar-none min-w-0 flex-1 overflow-x-auto">
            <TabsList className="inline-flex h-[2.625rem] w-max flex-nowrap">
              <TabsTrigger value="builder" className="whitespace-nowrap">
                Builder
              </TabsTrigger>
              <TabsTrigger value="canonical" className="whitespace-nowrap">
                Canonical
              </TabsTrigger>
              <TabsTrigger value="compatibility" className="whitespace-nowrap">
                Compatibility
              </TabsTrigger>
              <TabsTrigger value="reference" className="whitespace-nowrap">
                Reference
              </TabsTrigger>
            </TabsList>
          </div>
          {safetyIndicator}
        </div>

        {/* -------------------- BUILDER -------------------- */}
        <TabsContent value="builder" className="space-y-4">
          {/* Compact control strip */}
          <Card className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="flex min-w-0 flex-wrap items-center gap-2.5">
              <SegmentedControl<MessageSourceMode>
                aria-label="Message source"
                value={sourceMode}
                onValueChange={handleSwitchSourceMode}
                options={[
                  { value: 'sandbox', label: 'Sandbox' },
                  { value: 'project', label: 'Project operation' },
                ]}
              />

              {sourceMode === 'sandbox' ? (
                <div className="w-full min-w-[11rem] sm:w-52">
                  <Select
                    aria-label="Message type"
                    value={exampleKind}
                    onValueChange={(v) => handleLoadExample(v as ExampleKind)}
                    options={EXAMPLE_OPTIONS}
                  />
                </div>
              ) : (
                <div className="w-full min-w-[13rem] sm:w-72">
                  <Select
                    aria-label="Select project operation"
                    value={selectedOperationId}
                    onValueChange={(v) => {
                      setSelectedOperationId(v);
                      setValidationState(null);
                    }}
                    disabled={operationsQuery.isLoading || operations.length === 0}
                    options={
                      operations.length > 0
                        ? operations.map((op) => ({
                            value: op.operationId,
                            label: `${formatOperationTypeLabel(op.operationType)} · ${truncateId(op.operationId)} · ${formatOperationStatusLabel(op.status)}`,
                          }))
                        : [{ value: '', label: operationsQuery.isLoading ? 'Loading…' : 'No operations found' }]
                    }
                  />
                </div>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <SegmentedControl<EditorViewMode>
                aria-label="Editor view"
                value={editorView}
                onValueChange={setEditorView}
                options={[
                  { value: 'fields', label: 'Fields' },
                  { value: 'json', label: 'JSON' },
                ]}
              />
              <Button
                size="sm"
                className="flex-1 whitespace-nowrap sm:flex-none"
                onClick={handleValidate}
              >
                Validate
              </Button>
            </div>
          </Card>

          {sourceMode === 'project' && activeProject ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/40 px-3.5 py-2 text-xs">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Badge tone="neutral" size="compact">
                  Sanitized snapshot · read-only
                </Badge>
                {operationDetailQuery.data ? (
                  <>
                    <Badge
                      tone={operationStatusTone(operationDetailQuery.data.operation.status)}
                      size="compact"
                    >
                      {formatOperationStatusLabel(operationDetailQuery.data.operation.status)}
                    </Badge>
                    <span className="text-[var(--foreground-muted)]">
                      {operationDetailQuery.data.operation.deviceId
                        ? (deviceNameMap.get(operationDetailQuery.data.operation.deviceId) ??
                          truncateId(operationDetailQuery.data.operation.deviceId))
                        : 'No device'}{' '}
                      · {formatRelativeTime(operationDetailQuery.data.operation.receivedAt)}
                    </span>
                  </>
                ) : null}
              </div>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 rounded-full px-2.5 text-xs whitespace-nowrap"
                onClick={() => void navigate(openInspectorPath)}
              >
                Open in Operation Inspector
              </Button>
            </div>
          ) : null}

          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            {/* Message editor card */}
            <Card className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              <div className="flex flex-nowrap items-center justify-between gap-2">
                <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                  Message editor
                </h2>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge tone="neutral" size="compact" className="font-mono">
                    {formatByteCount(utf8ByteSize(activeDraftText))}
                  </Badge>
                  {editorView === 'json' && !isProjectReadOnly ? (
                    <Button
                      size="sm"
                      variant={editingJson ? 'secondary' : 'ghost'}
                      aria-label={editingJson ? 'Preview syntax-highlighted JSON' : 'Edit JSON'}
                      className="h-7 rounded-full px-2.5 text-xs whitespace-nowrap"
                      onClick={() => setEditingJson((prev) => !prev)}
                    >
                      <Icon name={editingJson ? 'check' : 'edit'} size={13} />
                      <span>{editingJson ? 'Done' : 'Edit'}</span>
                    </Button>
                  ) : null}
                  {editorView === 'fields' || editingJson ? (
                    <Tooltip content="Copy message JSON">
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Copy message JSON"
                        className="size-7 min-h-0 rounded-full p-0"
                        onClick={() => void handleCopyMessage()}
                      >
                        <Icon name="copy" size={13} />
                      </Button>
                    </Tooltip>
                  ) : null}
                </div>
              </div>

              {sourceMode === 'project' && (operationsQuery.isLoading || operationDetailQuery.isLoading) ? (
                <LoadingState label="Loading authorized operation snapshot…" />
              ) : sourceMode === 'project' && operationsQuery.isError ? (
                <Alert
                  tone="danger"
                  title="Unable to load project operations"
                  description="Verify project access or switch back to Sandbox mode."
                />
              ) : sourceMode === 'project' && operations.length === 0 ? (
                <EmptyState
                  icon="queue"
                  title="No project operations yet"
                  description="Create and push a record in Data Foundation or Synchronization to inspect its operation envelope here."
                />
              ) : editorView === 'fields' ? (
                <ProtocolFieldsEditor
                  jsonText={activeDraftText}
                  onChangeJson={updateDraft}
                  readOnly={isProjectReadOnly}
                  validationResult={validationState?.result ?? null}
                />
              ) : editingJson && !isProjectReadOnly ? (
                <FormField>
                  <FieldLabel htmlFor="proto-json-editor" className="sr-only">
                    Message JSON
                  </FieldLabel>
                  <Textarea
                    id="proto-json-editor"
                    rows={16}
                    value={activeDraftText}
                    onChange={(e) => updateDraft(e.target.value)}
                    spellCheck={false}
                    className="min-h-[20rem] w-full overflow-x-auto font-mono text-xs leading-relaxed"
                  />
                </FormField>
              ) : (
                <CodeBlock
                  code={activeDraftText}
                  language="json"
                  filename={
                    isProjectReadOnly && selectedOperationId
                      ? `${truncateId(selectedOperationId)}.json`
                      : `${exampleKind}.json`
                  }
                  showLineNumbers
                  allowCopy
                  allowWrapToggle
                  allowExpand
                  maxHeight={380}
                />
              )}

              {syntaxError ? <FieldError>{syntaxError}</FieldError> : null}
            </Card>

            {/* Validation results card */}
            <Card className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              <div className="flex flex-nowrap items-center justify-between gap-2">
                <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                  Validation results
                </h2>
                {isResultOutdated ? (
                  <Badge tone="warning" size="compact">
                    Outdated
                  </Badge>
                ) : null}
              </div>

              {!validationState ? (
                <EmptyState
                  icon="shield"
                  title="Ready to validate"
                  description="Click Validate to run runtime schema, byte-limit, scope, and prototype-pollution checks."
                />
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={validationState.result.valid ? 'success' : 'danger'}>
                      {validationState.result.valid ? 'Schema Valid' : 'Invalid'}
                    </Badge>
                    <Badge tone="neutral">Executed: false</Badge>
                    {validationState.serverCheck ? (
                      <Badge
                        tone={validationState.serverCheck.authorized ? 'success' : 'warning'}
                      >
                        {validationState.serverCheck.authorized
                          ? 'Server authorized'
                          : 'Server denied'}
                      </Badge>
                    ) : null}
                  </div>

                  {isResultOutdated ? (
                    <Alert
                      tone="warning"
                      title="Draft changed since last validation"
                      description="Click Validate to re-check the edited message."
                    />
                  ) : null}

                  <KeyValueList items={validationSummaryItems} />

                  {isAuth && !isProjectReadOnly ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        loading={serverValidating}
                        loadingText="Checking server…"
                        onClick={() => void handleServerValidate()}
                      >
                        Verify on server
                      </Button>
                      <span className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                        Calls <span className="font-mono">POST /v1/protocol/validate</span> (read-only)
                      </span>
                    </div>
                  ) : null}

                  {!validationState.result.valid ? (
                    <div className="space-y-2">
                      <p className="font-mono text-xs font-medium text-[var(--danger-foreground)]">
                        {validationState.result.errorCode} ({validationState.result.issues.length}{' '}
                        {validationState.result.issues.length === 1 ? 'issue' : 'issues'})
                      </p>
                      <ul className="space-y-2 text-xs">
                        {validationState.result.issues.map((issue, idx) => (
                          <li
                            key={`${issue.path}-${idx}`}
                            className="space-y-1 rounded-[var(--radius-panel)] border border-[var(--danger-border)] bg-[var(--danger-subtle)] p-2.5"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-mono font-medium text-[var(--foreground)]">
                                {issue.path}
                              </span>
                              <Badge tone="danger" size="compact" className="font-mono">
                                {issue.code}
                              </Badge>
                            </div>
                            <p className="text-[var(--foreground-muted)]">{issue.message}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              )}
            </Card>
          </div>
        </TabsContent>

        {/* -------------------- CANONICAL -------------------- */}
        <TabsContent value="canonical" className="space-y-4">
          <div className="grid min-w-0 gap-4 lg:grid-cols-2">
            <Card className="space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="fp-left">Payload A</FieldLabel>
                <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                  {formatByteCount(utf8ByteSize(leftJson))}
                </span>
              </div>
              <Textarea
                id="fp-left"
                rows={7}
                value={leftJson}
                onChange={(e) => setLeftJson(e.target.value)}
                spellCheck={false}
                className="font-mono text-xs"
              />
            </Card>
            <Card className="space-y-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <FieldLabel htmlFor="fp-right">Payload B</FieldLabel>
                <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                  {formatByteCount(utf8ByteSize(rightJson))}
                </span>
              </div>
              <Textarea
                id="fp-right"
                rows={7}
                value={rightJson}
                onChange={(e) => setRightJson(e.target.value)}
                spellCheck={false}
                className="font-mono text-xs"
              />
            </Card>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Button
              size="sm"
              loading={comparingFp}
              loadingText="Computing…"
              className="w-full sm:w-auto"
              onClick={() => void handleCompareFingerprints()}
            >
              Canonicalize &amp; compare SHA-256
            </Button>
            {fpState?.error ? <FieldError>{fpState.error}</FieldError> : null}
          </div>

          {fpState && !fpState.error ? (
            <Card className="min-w-0 space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
              <div className="flex flex-nowrap items-center justify-between gap-2">
                <h2 className="truncate text-sm font-semibold text-[var(--foreground)]">
                  Comparison
                </h2>
                <Badge
                  tone={fpState.leftHash === fpState.rightHash ? 'success' : 'warning'}
                  size="compact"
                  className="shrink-0 whitespace-nowrap"
                >
                  {fpState.leftHash === fpState.rightHash ? 'Identical fingerprint' : 'Different'}
                </Badge>
              </div>
              <div className="grid min-w-0 gap-3 lg:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <CodeBlock
                    code={fpState.leftCanonical}
                    language="json"
                    title={`Canonical A (${formatByteCount(fpState.leftOriginalBytes)} → ${formatByteCount(utf8ByteSize(fpState.leftCanonical))})`}
                    allowCopy
                    allowWrapToggle
                    allowExpand
                  />
                  <CopyableValue
                    value={fpState.leftHash}
                    displayValue={`SHA-256: ${truncateId(fpState.leftHash, 10, 8)}`}
                    label="Copy Payload A SHA-256 fingerprint"
                    className="w-full max-w-full"
                  />
                </div>
                <div className="min-w-0 space-y-2">
                  <CodeBlock
                    code={fpState.rightCanonical}
                    language="json"
                    title={`Canonical B (${formatByteCount(fpState.rightOriginalBytes)} → ${formatByteCount(utf8ByteSize(fpState.rightCanonical))})`}
                    allowCopy
                    allowWrapToggle
                    allowExpand
                  />
                  <CopyableValue
                    value={fpState.rightHash}
                    displayValue={`SHA-256: ${truncateId(fpState.rightHash, 10, 8)}`}
                    label="Copy Payload B SHA-256 fingerprint"
                    className="w-full max-w-full"
                  />
                </div>
              </div>
            </Card>
          ) : null}

          <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <Accordion title="Fingerprint field rules (RFC 8785)" variant="settings">
              <div className="pt-1">
                <KeyValueList
                  items={[
                    {
                      label: 'Included immutable fields',
                      value: FINGERPRINT_INCLUDED_FIELDS.join(', '),
                      mono: true,
                    },
                    {
                      label: 'Excluded volatile fields',
                      value: FINGERPRINT_EXCLUDED_FIELDS.join(', '),
                      mono: true,
                    },
                  ]}
                />
              </div>
            </Accordion>
          </Card>
        </TabsContent>

        {/* -------------------- COMPATIBILITY -------------------- */}
        <TabsContent value="compatibility" className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Card className="space-y-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--foreground-muted)]">Client protocol</p>
              <p className="font-mono text-lg font-bold text-[var(--foreground)]">
                sync/v{PROTOCOL_VERSION}
              </p>
              <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                Static package contract
              </p>
            </Card>
            <Card className="space-y-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--foreground-muted)]">Observed server</p>
              <p className="font-mono text-lg font-bold text-[var(--foreground)]">
                {serverCapsQuery.isLoading
                  ? 'Checking…'
                  : serverCapsQuery.data
                    ? `sync/v${serverCapsQuery.data.protocolVersion}`
                    : 'Unavailable'}
              </p>
              <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                {serverCapsQuery.data
                  ? 'GET /v1/protocol/capabilities'
                  : 'API unreachable or offline'}
              </p>
            </Card>
            <Card className="space-y-1 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4">
              <p className="text-xs text-[var(--foreground-muted)]">Negotiation status</p>
              <div className="pt-0.5">
                {serverCapsQuery.isLoading ? (
                  <Badge tone="info">Checking…</Badge>
                ) : serverCapsQuery.data ? (
                  <Badge
                    tone={
                      serverCapsQuery.data.supportedVersions.includes(PROTOCOL_VERSION)
                        ? 'success'
                        : 'danger'
                    }
                  >
                    {serverCapsQuery.data.supportedVersions.includes(PROTOCOL_VERSION)
                      ? 'Compatible'
                      : 'Incompatible'}
                  </Badge>
                ) : (
                  <Badge tone="neutral">Not observed</Badge>
                )}
              </div>
              <p className="text-[0.6875rem] text-[var(--foreground-subtle)]">
                Client vs server version overlap
              </p>
            </Card>
          </div>

          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-[var(--foreground)]">Version matrix</h2>
            <div className="space-y-2 sm:hidden">
              {PROTOCOL_COMPATIBILITY_MATRIX.map((row) => (
                <div
                  key={row.version}
                  className="space-y-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-[var(--foreground)]">
                      v{row.version}
                    </span>
                    <Badge tone="success" size="compact" className="capitalize">
                      {row.status}
                    </Badge>
                  </div>
                  <p className="font-mono text-[0.6875rem] text-[var(--foreground-muted)]">
                    {row.updateSemantics}
                  </p>
                  <p className="text-xs text-[var(--foreground-muted)]">{row.notes}</p>
                </div>
              ))}
            </div>
            <div className="hidden sm:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Version</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Update Semantics</TableHead>
                    <TableHead>Notes</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {PROTOCOL_COMPATIBILITY_MATRIX.map((row) => (
                    <TableRow key={row.version}>
                      <TableCell className="font-mono text-xs">v{row.version}</TableCell>
                      <TableCell>
                        <Badge tone="success" size="compact" className="capitalize">
                          {row.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">{row.updateSemantics}</TableCell>
                      <TableCell className="text-xs text-[var(--foreground-muted)]">
                        {row.notes}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>

          <Card className="space-y-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Protocol capabilities
              </h2>
              <span className="text-xs text-[var(--foreground-subtle)]">
                {resolvedCapabilities.filter((c) => c.descriptor.availability === 'available').length}{' '}
                of {resolvedCapabilities.length} available
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {resolvedCapabilities.map(({ descriptor }) => {
                const showBadge = descriptor.availability !== 'available';
                return (
                  <div
                    key={descriptor.capability}
                    className="flex min-w-0 items-start justify-between gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3 transition-colors hover:bg-[var(--surface-hover)]/50"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedCapability(descriptor)}
                      className="min-w-0 flex-1 space-y-0.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--foreground)]">
                          {descriptor.displayName}
                        </span>
                        {showBadge ? (
                          <Badge
                            tone={descriptor.availability === 'experimental' ? 'warning' : 'neutral'}
                            size="compact"
                            className="capitalize"
                          >
                            {descriptor.availability}
                          </Badge>
                        ) : null}
                      </div>
                      <p className="text-xs text-[var(--foreground-muted)]">
                        {descriptor.description}
                      </p>
                    </button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 shrink-0 rounded-full px-2.5 text-[0.6875rem] whitespace-nowrap"
                      onClick={() => void navigate(buildScopedModuleRoute(descriptor.moduleRoute))}
                    >
                      {descriptor.moduleLabel}
                    </Button>
                  </div>
                );
              })}
            </div>
          </Card>

          <CapabilityDetailsSheet
            capability={selectedCapability}
            serverObserved={Boolean(serverCapsQuery.data)}
            serverSupports={
              selectedCapability
                ? (resolvedCapabilities.find(
                    (c) => c.descriptor.capability === selectedCapability.capability,
                  )?.serverSupports ?? null)
                : null
            }
            onOpenChange={(open) => {
              if (!open) setSelectedCapability(null);
            }}
            onNavigateModule={(route) => void navigate(buildScopedModuleRoute(route))}
          />
        </TabsContent>

        {/* -------------------- REFERENCE -------------------- */}
        <TabsContent value="reference" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <SearchInput
              placeholder="Filter protocol error codes…"
              value={errorSearch}
              onChange={(e) => setErrorSearch(e.target.value)}
              onClear={() => setErrorSearch('')}
              className="w-full sm:max-w-sm"
            />
            <span className="text-xs text-[var(--foreground-subtle)]">
              {filteredErrors.length} error {filteredErrors.length === 1 ? 'code' : 'codes'}
            </span>
          </div>

          {/* Mobile error cards */}
          <div className="space-y-2.5 sm:hidden">
            {filteredErrors.map((entry) => (
              <button
                key={entry.code}
                type="button"
                onClick={() => setSelectedError(entry)}
                className="w-full space-y-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface)] p-3 text-left transition-colors hover:bg-[var(--surface-hover)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="break-all font-mono text-xs font-semibold text-[var(--foreground)]">
                    {entry.code}
                  </span>
                  <Badge tone={retryDispositionTone(entry.retry)} size="compact" className="shrink-0">
                    {formatRetryLabel(entry.retry)}
                  </Badge>
                </div>
                <p className="text-xs text-[var(--foreground-muted)]">{entry.summary}</p>
              </button>
            ))}
          </div>

          {/* Desktop error table */}
          <Card className="hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)] p-2 sm:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Error Code</TableHead>
                  <TableHead>Retry Disposition</TableHead>
                  <TableHead>Meaning</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredErrors.map((entry) => (
                  <TableRow
                    key={entry.code}
                    className="cursor-pointer hover:bg-[var(--surface-hover)]"
                    onClick={() => setSelectedError(entry)}
                  >
                    <TableCell className="font-mono text-xs font-medium text-[var(--foreground)]">
                      {entry.code}
                    </TableCell>
                    <TableCell>
                      <Badge tone={retryDispositionTone(entry.retry)} size="compact">
                        {formatRetryLabel(entry.retry)}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-[var(--foreground-muted)]">
                      {entry.summary}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          <ProtocolErrorInspector
            entry={selectedError}
            onOpenChange={(open) => {
              if (!open) setSelectedError(null);
            }}
          />
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
