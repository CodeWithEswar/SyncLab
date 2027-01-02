import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import {
  COMPARISON_MODE_SPECS,
  PN_COUNTER_V1,
  buildMerkleTree,
  classifyRecordStateKind,
  compareMerkleTrees,
  computeRecordFingerprint,
  type ComparisonMode,
  type MerkleComparisonResult,
  type MerkleTree,
} from '@synclab/algorithms';
import {
  ConsistencyEngine,
  buildReconciliationPlan,
  type ConsistencyMatrixResult,
  type ReplicaSnapshotInput,
  type VerificationResult,
} from '@synclab/core';
import { deriveDatabaseId } from '@synclab/storage-contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  CodeBlock,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  CopyableValue,
  Dialog,
  DialogContent,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  EmptyState,
  FieldLabel,
  FormField,
  Icon,
  Input,
  SegmentedControl,
  Select,
  Sheet,
  SheetContent,
  Skeleton,
  SystemStateIllustration,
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
  Tooltip,
  cn,
  useToast,
} from '@synclab/ui';
import { ContextualHelpButton } from '../../components/help/ContextualHelpButton';
import type { ShellOutletContext } from '../../layouts/application-shell/ApplicationShell';
import { PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';
import { queryKeys } from '../../lib/realtime/query-keys';
import { useLocalDatabase } from '../../lib/sqlite/useLocalDatabase';
import { useAuth } from '../auth/providers/AuthProvider';
import { ExpandableTable } from '../local-storage/ExpandableTable';
import { ProjectScopeSelector } from '../operation-studio/ProjectScopeSelector';
import {
  fetchProjectCollectionOptions,
  fetchProjectDeviceOptions,
  fetchProjectOperations,
  formatRelativeTime,
} from '../operation-studio/operations-api';
import { useProjectsQuery, useWorkspacesListQuery } from '../workspaces/useWorkspaceQueries';
import type { ProjectDto, WorkspaceSummaryDto } from '../workspaces/workspace-api';
import { MerkleRadixCanvas } from './MerkleRadixCanvas';
import { MerkleTreeInspector } from './MerkleTreeInspector';
import {
  fetchAuthoritativeChangeLog,
  fetchConsistencyRuns,
  reconstructRecordsFromChangeLog,
  saveConsistencyRun,
  type SavedConsistencyRunDto,
} from './convergence-api';

type ConvergenceMode = 'project' | 'lab';
type ConvergenceTab = 'overview' | 'merkle' | 'replicas' | 'divergence' | 'invariants';
type MerkleViewMode = 'diagram' | 'list';

const LAB_WORKSPACE_ID = '00000000-0000-4000-8000-0000000000a1';
const LAB_PROJECT_ID = '00000000-0000-4000-8000-0000000000b1';
const LAB_COLLECTION_ID = 'inventory';
const INITIAL_LAB_VALUES: readonly number[] = [100, 200, 300, 400];
const LAB_BASE_CHECKPOINT = '125';
const LAB_LAG_CHECKPOINT = '120';
const LAST_CONVERGENCE_PROJECT_KEY = 'synclab.convergence.lastProject.v1';

const MODE_OPTIONS: { value: ComparisonMode; label: string }[] = [
  { value: 'authoritative-replica-state', label: 'Authoritative replica state' },
  { value: 'local-working-state', label: 'Local working state' },
  { value: 'crdt-internal-state', label: 'CRDT internal state' },
  { value: 'projected-application-state', label: 'Projected application state' },
];

const BRANCHING_OPTIONS = [
  { value: '2', label: '2 (binary tree)' },
  { value: '4', label: '4 (compact radix)' },
  { value: '8', label: '8 (wide radix)' },
  { value: '16', label: '16 (hex radix)' },
];

const DEPTH_OPTIONS = [
  { value: '1', label: 'Depth 1' },
  { value: '2', label: 'Depth 2' },
  { value: '3', label: 'Depth 3' },
];

interface ComparisonRecordRow {
  readonly key: string;
  readonly recordId: string;
  readonly collectionId: string;
  readonly sourceValue: string;
  readonly targetValue: string;
  readonly delta: string | null;
  readonly status: 'equivalent' | 'divergent' | 'missing_source' | 'missing_target' | 'invalid';
  readonly editableIndex: number | null;
}

interface VerificationBundle {
  readonly sourceLabel: string;
  readonly targetLabel: string;
  readonly sourceTree: MerkleTree;
  readonly targetTree: MerkleTree;
  readonly sourceInput: ReplicaSnapshotInput;
  readonly targetInput: ReplicaSnapshotInput;
  readonly comparison: MerkleComparisonResult;
  readonly verification: VerificationResult;
  readonly matrix: ConsistencyMatrixResult;
  readonly recordRows: readonly ComparisonRecordRow[];
  readonly totalReplicas: number;
  readonly verifiedReplicas: number;
  readonly boundaryLabel: string;
  readonly verifiedAt: string;
  readonly isLab: boolean;
  readonly targetUnavailableNote: string | null;
}

const engine = new ConsistencyEngine();

function readLastProject(): { workspaceSlug: string; projectSlug: string } | null {
  try {
    const raw = window.localStorage.getItem(LAST_CONVERGENCE_PROJECT_KEY);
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

function writeLastProject(workspaceSlug: string, projectSlug: string): void {
  try {
    window.localStorage.setItem(
      LAST_CONVERGENCE_PROJECT_KEY,
      JSON.stringify({ workspaceSlug, projectSlug }),
    );
  } catch {
    // Ignore storage quota errors.
  }
}

function statusTone(status: string): 'success' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'equivalent' || status === 'passed') return 'success';
  if (
    status === 'expected_lag' ||
    status === 'pending_local_changes' ||
    status === 'waiting_for_network' ||
    status === 'waiting_for_retry' ||
    status === 'actively_synchronizing'
  ) {
    return 'warning';
  }
  if (
    status === 'divergent' ||
    status === 'integrity_violation' ||
    status === 'failed' ||
    status === 'critical' ||
    status === 'high' ||
    status === 'missing_source' ||
    status === 'missing_target' ||
    status === 'invalid'
  ) {
    return 'danger';
  }
  if (status === 'incompatible' || status === 'info') return 'info';
  return 'neutral';
}

function formatStatusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}

function formatCompactStatusLabel(status: string): string {
  switch (status) {
    case 'pending_local_changes':
      return 'Pending local';
    case 'waiting_for_conflict_resolution':
      return 'Conflict wait';
    case 'waiting_for_network':
      return 'Network wait';
    case 'waiting_for_authentication':
      return 'Auth wait';
    case 'waiting_for_retry':
      return 'Retry wait';
    case 'waiting_for_dependency':
      return 'Dep wait';
    case 'actively_synchronizing':
      return 'Syncing';
    case 'integrity_violation':
      return 'Violation';
    case 'expected_lag':
      return 'Expected lag';
    default: {
      const label = status.replace(/_/g, ' ');
      return label.charAt(0).toUpperCase() + label.slice(1);
    }
  }
}

function shortHash(hash: string): string {
  return hash.slice(0, 12);
}

function formatGuaranteeValue(val: boolean | 'unknown'): {
  label: string;
  tone: 'success' | 'danger' | 'neutral';
} {
  if (val === true) return { label: 'Verified', tone: 'success' };
  if (val === false) return { label: 'Not met', tone: 'danger' };
  return { label: 'Unknown', tone: 'neutral' };
}

function summarizePayload(payload: unknown): string {
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const obj = payload as Record<string, unknown>;
    if (typeof obj['quantity'] === 'number') return String(obj['quantity']);
    if (typeof obj['name'] === 'string') return obj['name'];
    const keys = Object.keys(obj);
    if (keys.length === 0) return '{}';
    const firstKey = keys[0];
    if (firstKey !== undefined) return `${firstKey}: ${String(obj[firstKey])}`;
  }
  if (payload === null || payload === undefined) return '—';
  return String(payload);
}

export default function ConvergenceStudioPage() {
  const outlet = useOutletContext<ShellOutletContext | undefined>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const routeParams = useParams<{ workspaceSlug?: string; projectSlug?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { notify } = useToast();
  const { accessMode, identity, getAccessToken } = useAuth();
  const isAuth = accessMode === 'authenticated';
  const isProjectRoute = Boolean(routeParams.workspaceSlug && routeParams.projectSlug);

  const apiBaseUrl = (
    outlet?.config.VITE_API_BASE_URL ??
    (import.meta.env.VITE_API_BASE_URL as string | undefined) ??
    'http://127.0.0.1:4000'
  ).replace(/\/$/, '');

  // Workspace & project queries (shared scope)
  const workspacesQuery = useWorkspacesListQuery();
  const workspaces = useMemo(() => workspacesQuery.data ?? [], [workspacesQuery.data]);
  const lastSaved = useMemo(() => readLastProject(), []);

  const urlWsSlug = routeParams.workspaceSlug ?? searchParams.get('ws') ?? lastSaved?.workspaceSlug;
  const selectedWorkspace: WorkspaceSummaryDto | null = useMemo(() => {
    if (!isAuth || workspaces.length === 0) return null;
    if (urlWsSlug) {
      const found = workspaces.find((w) => w.slug === urlWsSlug || w.id === urlWsSlug);
      if (found) return found;
    }
    return workspaces[0] ?? null;
  }, [isAuth, workspaces, urlWsSlug]);

  const projectsQuery = useProjectsQuery(selectedWorkspace?.id);
  const projects = useMemo(() => projectsQuery.data ?? [], [projectsQuery.data]);

  const urlProjSlug =
    routeParams.projectSlug ?? searchParams.get('project') ?? lastSaved?.projectSlug;
  const selectedProject: ProjectDto | null = useMemo(() => {
    if (!selectedWorkspace || projects.length === 0) return null;
    if (urlProjSlug) {
      const found = projects.find((p) => p.slug === urlProjSlug || p.id === urlProjSlug);
      if (found) return found;
    }
    return projects[0] ?? null;
  }, [selectedWorkspace, projects, urlProjSlug]);

  // Mode: default to Project when on a project route or authenticated with a project;
  // Lab remains explicitly selectable and never silently replaces missing project data.
  const [studioMode, setStudioMode] = useState<ConvergenceMode>(() =>
    isProjectRoute || isAuth ? 'project' : 'lab',
  );
  const [activeTab, setActiveTab] = useState<ConvergenceTab>('overview');
  const [merkleView, setMerkleView] = useState<MerkleViewMode>('diagram');

  // Shared configuration state
  const [comparisonMode, setComparisonMode] = useState<ComparisonMode>(
    'authoritative-replica-state',
  );
  const [branchingFactor, setBranchingFactor] = useState(4);
  const [maxDepth, setMaxDepth] = useState(2);
  const [configOpen, setConfigOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [specOpen, setSpecOpen] = useState(false);
  const [localDbDialogOpen, setLocalDbDialogOpen] = useState(false);
  const [unlockPassphrase, setUnlockPassphrase] = useState('');
  const [localDbActionBusy, setLocalDbActionBusy] = useState(false);
  const [localDbActionError, setLocalDbActionError] = useState<string | null>(null);
  const [localDbOpenAttempt, setLocalDbOpenAttempt] = useState(0);
  const pendingLocalDbOpenKindRef = useRef<'opfs' | 'memory' | null>(null);

  // Target replica selection (project mode)
  const [selectedTargetId, setSelectedTargetId] = useState<string>('local-sqlite');

  // Lab-only deterministic state
  const [labValues, setLabValues] = useState<readonly number[]>([...INITIAL_LAB_VALUES]);
  const [labLagEnabled, setLabLagEnabled] = useState(false);
  const [labPendingLocal, setLabPendingLocal] = useState(false);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState('');

  // Verification results
  const [bundle, setBundle] = useState<VerificationBundle | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [savingRun, setSavingRun] = useState(false);
  const [computeError, setComputeError] = useState<string | null>(null);
  const [runCounter, setRunCounter] = useState(1);

  // Sync resolved workspace & project into the URL on initial load so deep links match displayed scope.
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

  // Clear incompatible target replica selection on project change
  useEffect(() => {
    setSelectedTargetId('local-sqlite');
    if (studioMode === 'project') {
      setBundle(null);
      setComputeError(null);
    }
  }, [selectedProject?.id, studioMode]);

  // Project-scoped queries
  const devicesQuery = useQuery({
    queryKey: ['convergence-devices', identity?.userId, selectedWorkspace?.id, selectedProject?.id],
    enabled: isAuth && Boolean(selectedWorkspace && selectedProject),
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !selectedWorkspace || !selectedProject) return [];
      return fetchProjectDeviceOptions(
        apiBaseUrl,
        token,
        selectedWorkspace.id,
        selectedProject.id,
        signal,
      );
    },
  });

  const runsQuery = useQuery({
    queryKey: queryKeys.consistency.runs(identity?.userId, selectedWorkspace?.id, selectedProject?.id),
    enabled: isAuth && Boolean(selectedWorkspace && selectedProject),
    staleTime: 15_000,
    queryFn: async ({ signal }) => {
      const token = await getAccessToken();
      if (!token || !selectedWorkspace || !selectedProject) {
        return { projectId: '', runs: [], storageStatus: 'not_enabled_live' as const };
      }
      return fetchConsistencyRuns(
        apiBaseUrl,
        token,
        selectedWorkspace.id,
        selectedProject.id,
        signal,
      );
    },
  });

  const projectDevices = useMemo(() => devicesQuery.data ?? [], [devicesQuery.data]);
  const savedRuns: readonly SavedConsistencyRunDto[] = runsQuery.data?.runs ?? [];

  // Optional local SQLite session for the active project
  const localScope = useMemo(
    () => ({
      accountId: identity?.userId ?? 'anon',
      workspaceId: selectedWorkspace?.id ?? LAB_WORKSPACE_ID,
      projectId: selectedProject?.id ?? LAB_PROJECT_ID,
      deviceId: 'browser-primary',
      isGuest: !isAuth,
    }),
    [identity?.userId, selectedWorkspace?.id, selectedProject?.id, isAuth],
  );
  const localDbId = useMemo(
    () =>
      deriveDatabaseId({
        accountId: localScope.accountId,
        workspaceId: localScope.workspaceId,
        projectId: localScope.projectId,
        deviceId: localScope.deviceId,
        isGuest: localScope.isGuest,
      }),
    [localScope],
  );
  const localDb = useLocalDatabase({
    databaseId: localDbId,
    scope: localScope,
    autoOpen: false,
  });

  const targetOptions = useMemo(() => {
    const localLabel =
      localDb.status === 'ready'
        ? 'Local browser SQLite (ready)'
        : localDb.status === 'locked'
          ? 'Local browser SQLite (locked)'
          : localDb.status === 'failed'
            ? 'Local browser SQLite (failed)'
            : localDb.status === 'unsupported'
              ? 'Local browser SQLite (unsupported)'
              : 'Local browser SQLite (not open)';
    const opts = [
      {
        value: 'local-sqlite',
        label: localLabel,
      },
      {
        value: 'authoritative-self',
        label: 'Authoritative self-check (invariants only)',
      },
      ...projectDevices.map((d) => ({
        value: `device:${d.id}`,
        label: `${d.name} (${d.deviceProfile})`,
      })),
    ];
    return opts;
  }, [localDb.status, projectDevices]);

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
        return next;
      },
      { replace: true },
    );
  };

  const handleSelectProject = (ws: WorkspaceSummaryDto, proj: ProjectDto) => {
    writeLastProject(ws.slug, proj.slug);
    if (isProjectRoute) {
      navigate(`/w/${ws.slug}/p/${proj.slug}/convergence`);
      return;
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('ws', ws.slug);
        next.set('project', proj.slug);
        return next;
      },
      { replace: true },
    );
  };

  // Real Lab verification (isolated deterministic fixtures, real SHA-256 + Merkle trees)
  const runLabVerification = useCallback(
    async (signal?: AbortSignal) => {
      try {
        setVerifying(true);
        setComputeError(null);
        const nowIso = new Date().toISOString();

        const buildLabReplica = async (
          replicaId: string,
          values: readonly (number | null)[],
          checkpoint: string,
          pendingCount: number,
        ): Promise<ReplicaSnapshotInput> => {
          const fps = [];
          for (let i = 0; i < values.length; i++) {
            const val = values[i];
            if (val === null || val === undefined) continue;
            const payload = { quantity: val };
            const stateKind = classifyRecordStateKind({
              exists: true,
              deletedAt: null,
              payload,
            });
            fps.push(
              await computeRecordFingerprint(comparisonMode, {
                workspaceId: LAB_WORKSPACE_ID,
                projectId: LAB_PROJECT_ID,
                collectionId: LAB_COLLECTION_ID,
                recordId: `rec-${i + 1}`,
                recordIncarnation: 'inc-1',
                schemaVersion: 1,
                stateKind,
                revision: '1',
                deletedAt: null,
                payload,
              }),
            );
          }

          const tree = await buildMerkleTree({
            workspaceId: LAB_WORKSPACE_ID,
            projectId: LAB_PROJECT_ID,
            comparisonMode,
            comparisonBoundary: checkpoint,
            records: fps,
            bounds: { branchingFactor, maxDepth },
          });

          return {
            manifest: {
              manifestId: `lab-manifest-${replicaId}`,
              workspaceId: LAB_WORKSPACE_ID,
              projectId: LAB_PROJECT_ID,
              replicaId,
              comparisonMode,
              schemaVersion: 1,
              stateFormatVersion: 1,
              hashFormatVersion: 1,
              treeFormatVersion: 1,
              capturedCheckpoint: checkpoint,
              capturedGeneration: 1,
              recordCount: tree.manifest.recordCount,
              tombstoneCount: tree.manifest.tombstoneCount,
              rootFingerprint: tree.manifest.rootDigest,
              capturedAt: nowIso,
              merkleManifest: tree.manifest,
            },
            tree,
            checkpointSequenceNumeric: BigInt(checkpoint),
            quiescenceEvidence: {
              pendingOutgoingCount: pendingCount,
              inFlightCount: 0,
              outcomeUnknownCount: 0,
              retryWaitingCount: 0,
              dependencyBlockedCount: 0,
              unresolvedConflictCount: 0,
              stagedInboxCount: 0,
              activeLocalMutation: false,
              networkAvailable: !labLagEnabled,
              authenticated: true,
            },
          };
        };

        const source = await buildLabReplica('authoritative', INITIAL_LAB_VALUES, LAB_BASE_CHECKPOINT, 0);
        const target = await buildLabReplica(
          'replica-b',
          labValues,
          LAB_BASE_CHECKPOINT,
          labPendingLocal ? 1 : 0,
        );
        const lagValues: (number | null)[] = labLagEnabled
          ? [100, 200, 300, null]
          : [...INITIAL_LAB_VALUES];
        const peerC = await buildLabReplica(
          'replica-c',
          lagValues,
          labLagEnabled ? LAB_LAG_CHECKPOINT : LAB_BASE_CHECKPOINT,
          0,
        );

        const comparison = compareMerkleTrees(target.tree, source.tree);
        const verification = engine.verifyPair({
          verificationId: `lab-run-${String(runCounter).padStart(3, '0')}`,
          local: target,
          authoritative: source,
          invariantContext: {
            expectedWorkspaceId: LAB_WORKSPACE_ID,
            expectedProjectId: LAB_PROJECT_ID,
            knownCollectionIds: new Set([LAB_COLLECTION_ID]),
            records: labValues.map((qty, idx) => ({
              recordId: `rec-${idx + 1}`,
              workspaceId: LAB_WORKSPACE_ID,
              projectId: LAB_PROJECT_ID,
              collectionId: LAB_COLLECTION_ID,
              revision: 1n,
              deletedAt: null,
              payload: { quantity: qty },
            })),
            checkpointSequence: BigInt(LAB_BASE_CHECKPOINT),
            durableAppliedSequence: BigInt(LAB_BASE_CHECKPOINT),
            collectionDomainHints: { [LAB_COLLECTION_ID]: 'inventory' },
          },
          startedAt: nowIso,
          completedAt: nowIso,
        });

        const matrix = engine.buildMatrix(LAB_WORKSPACE_ID, LAB_PROJECT_ID, comparisonMode, [
          source,
          target,
          peerC,
        ]);

        const recordRows: ComparisonRecordRow[] = labValues.map((qty, idx) => {
          const src = INITIAL_LAB_VALUES[idx] ?? 0;
          const diff = qty - src;
          const isInvalid = qty < 0;
          return {
            key: `rec-${idx + 1}`,
            recordId: `rec-${idx + 1}`,
            collectionId: LAB_COLLECTION_ID,
            sourceValue: String(src),
            targetValue: String(qty),
            delta: diff === 0 ? '0' : diff > 0 ? `+${diff}` : String(diff),
            status: isInvalid ? 'invalid' : diff === 0 ? 'equivalent' : 'divergent',
            editableIndex: idx,
          };
        });

        if (!signal?.aborted) {
          setBundle({
            sourceLabel: 'Authoritative (Lab)',
            targetLabel: 'Replica B (Lab)',
            sourceTree: source.tree,
            targetTree: target.tree,
            sourceInput: source,
            targetInput: target,
            comparison,
            verification,
            matrix,
            recordRows,
            totalReplicas: 3,
            verifiedReplicas: 3,
            boundaryLabel: `cp ${LAB_BASE_CHECKPOINT}`,
            verifiedAt: nowIso,
            isLab: true,
            targetUnavailableNote: null,
          });
        }
      } catch (err) {
        if (!signal?.aborted) {
          setComputeError(err instanceof Error ? err.message : 'Failed to compute Merkle state.');
        }
      } finally {
        if (!signal?.aborted) {
          setVerifying(false);
        }
      }
    },
    [comparisonMode, branchingFactor, maxDepth, labValues, labLagEnabled, labPendingLocal, runCounter],
  );

  // Real Project verification (real change log + real collections + real quiescence + optional local SQLite)
  const runProjectVerification = useCallback(async () => {
    if (!isAuth || !selectedWorkspace || !selectedProject) {
      setComputeError('Select an authorized workspace and project to verify real replicas.');
      return;
    }
    try {
      setVerifying(true);
      setComputeError(null);
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required to verify project replicas.');

      const [changeLogRes, collectionsRes, opsRes] = await Promise.all([
        fetchAuthoritativeChangeLog(apiBaseUrl, token, selectedWorkspace.id, selectedProject.id, 200),
        fetchProjectCollectionOptions(apiBaseUrl, token, selectedWorkspace.id, selectedProject.id),
        fetchProjectOperations(apiBaseUrl, token, selectedWorkspace.id, selectedProject.id, {
          limit: 100,
        }),
      ]);

      const { records: authRecords, highWaterSequence } = reconstructRecordsFromChangeLog(
        changeLogRes.entries,
      );
      const nowIso = new Date().toISOString();
      const boundary = highWaterSequence.toString();

      const knownCollections = new Set(collectionsRes.map((c) => c.id));
      for (const r of authRecords) knownCollections.add(r.collectionId);
      const domainHints: Record<string, 'inventory' | 'ledger' | 'generic'> = {};
      for (const c of collectionsRes) {
        if (c.slug.includes('inventory')) domainHints[c.id] = 'inventory';
        else if (c.slug.includes('ledger')) domainHints[c.id] = 'ledger';
        else domainHints[c.id] = 'generic';
      }

      const authFps = [];
      for (const rec of authRecords) {
        const stateKind = classifyRecordStateKind({
          exists: true,
          deletedAt: rec.deletedAt,
          payload: rec.payload,
        });
        authFps.push(
          await computeRecordFingerprint(comparisonMode, {
            workspaceId: selectedWorkspace.id,
            projectId: selectedProject.id,
            collectionId: rec.collectionId,
            recordId: rec.recordId,
            recordIncarnation: 'inc-1',
            schemaVersion: rec.schemaVersion,
            stateKind,
            revision: rec.revision,
            deletedAt: rec.deletedAt,
            payload: rec.payload,
          }),
        );
      }

      const authTree = await buildMerkleTree({
        workspaceId: selectedWorkspace.id,
        projectId: selectedProject.id,
        comparisonMode,
        comparisonBoundary: boundary,
        records: authFps,
        bounds: { branchingFactor, maxDepth },
      });

      const authInput: ReplicaSnapshotInput = {
        manifest: {
          manifestId: `manifest-auth-${selectedProject.id}`,
          workspaceId: selectedWorkspace.id,
          projectId: selectedProject.id,
          replicaId: 'authoritative',
          comparisonMode,
          schemaVersion: 1,
          stateFormatVersion: 1,
          hashFormatVersion: 1,
          treeFormatVersion: 1,
          capturedCheckpoint: boundary,
          capturedGeneration: 1,
          recordCount: authTree.manifest.recordCount,
          tombstoneCount: authTree.manifest.tombstoneCount,
          rootFingerprint: authTree.manifest.rootDigest,
          capturedAt: nowIso,
          merkleManifest: authTree.manifest,
        },
        tree: authTree,
        checkpointSequenceNumeric: highWaterSequence,
        quiescenceEvidence: {
          pendingOutgoingCount: opsRes.counts.pending,
          inFlightCount: 0,
          outcomeUnknownCount: 0,
          retryWaitingCount: 0,
          dependencyBlockedCount: 0,
          unresolvedConflictCount: opsRes.counts.conflicted,
          stagedInboxCount: 0,
          activeLocalMutation: false,
          networkAvailable: true,
          authenticated: true,
        },
      };

      // Inspect target replica honestly
      let targetLabel = 'Authoritative';
      let targetInput: ReplicaSnapshotInput = authInput;
      let targetUnavailableNote: string | null = null;
      let targetRecordsMap = new Map<string, { payload: unknown; deletedAt: string | null }>();
      for (const r of authRecords) {
        targetRecordsMap.set(`${r.collectionId}:${r.recordId}`, {
          payload: r.payload,
          deletedAt: r.deletedAt,
        });
      }

      if (selectedTargetId === 'local-sqlite') {
        targetLabel = 'Local browser SQLite';
        if (localDb.status === 'ready') {
          const [page, cpPage] = await Promise.all([
            localDb.loadTableRows('local_records', 200, 0),
            localDb.loadTableRows('local_sync_checkpoints', 50, 0).catch(() => null),
          ]);
          const localRows = page?.rows ?? [];

          // Extract actual local checkpoint cursor_sequence (`registry.ts`: `local_sync_checkpoints`)
          let localCheckpointSeq = 0n;
          for (const cp of cpPage?.rows ?? []) {
            if (
              typeof cp['project_id'] === 'string' &&
              cp['project_id'] !== selectedProject.id
            ) {
              continue;
            }
            const rawCursor = cp['cursor_sequence'];
            if (typeof rawCursor === 'string' || typeof rawCursor === 'number') {
              try {
                const parsed = BigInt(rawCursor);
                if (parsed > localCheckpointSeq) localCheckpointSeq = parsed;
              } catch {
                // Ignore malformed cursor text.
              }
            }
          }
          const localBoundary = localCheckpointSeq.toString();

          const localFps = [];
          targetRecordsMap = new Map();
          for (const row of localRows) {
            const colId = String(row['collection_id'] ?? 'default');
            // Actual `local_records` PK column is `id` (fallback to `record_id` if present).
            const recId = String(row['id'] ?? row['record_id'] ?? '');
            if (!recId) continue;
            const deletedAt =
              row['deleted_at'] === null || row['deleted_at'] === undefined
                ? null
                : String(row['deleted_at']);
            let payloadObj: unknown = {};
            const rawPayload = row['payload'] ?? row['payload_json'];
            if (typeof rawPayload === 'string') {
              try {
                payloadObj = JSON.parse(rawPayload);
              } catch {
                payloadObj = {};
              }
            } else if (rawPayload && typeof rawPayload === 'object') {
              payloadObj = rawPayload;
            }
            targetRecordsMap.set(`${colId}:${recId}`, { payload: payloadObj, deletedAt });
            const stateKind = classifyRecordStateKind({
              exists: true,
              deletedAt,
              payload: payloadObj,
            });
            const serverRev = Number(row['server_revision'] ?? 0);
            const localRev = Number(row['local_revision'] ?? 1);
            const resolvedRevision =
              comparisonMode === 'local-working-state'
                ? String(Math.max(1, localRev))
                : String(serverRev > 0 ? serverRev : Math.max(1, localRev));
            localFps.push(
              await computeRecordFingerprint(comparisonMode, {
                workspaceId: selectedWorkspace.id,
                projectId: selectedProject.id,
                collectionId: colId,
                recordId: recId,
                recordIncarnation: 'inc-1',
                schemaVersion: Number(row['schema_version'] ?? 1),
                stateKind,
                revision: resolvedRevision,
                deletedAt,
                payload: payloadObj,
              }),
            );
          }

          const localTree = await buildMerkleTree({
            workspaceId: selectedWorkspace.id,
            projectId: selectedProject.id,
            comparisonMode,
            comparisonBoundary: localBoundary,
            records: localFps,
            bounds: { branchingFactor, maxDepth },
          });

          targetInput = {
            manifest: {
              manifestId: `manifest-local-${selectedProject.id}`,
              workspaceId: selectedWorkspace.id,
              projectId: selectedProject.id,
              replicaId: 'local-browser-sqlite',
              comparisonMode,
              schemaVersion: 1,
              stateFormatVersion: 1,
              hashFormatVersion: 1,
              treeFormatVersion: 1,
              capturedCheckpoint: localBoundary,
              capturedGeneration: 1,
              recordCount: localTree.manifest.recordCount,
              tombstoneCount: localTree.manifest.tombstoneCount,
              rootFingerprint: localTree.manifest.rootDigest,
              capturedAt: nowIso,
              merkleManifest: localTree.manifest,
            },
            tree: localTree,
            checkpointSequenceNumeric: localCheckpointSeq,
            ...(authInput.quiescenceEvidence
              ? { quiescenceEvidence: authInput.quiescenceEvidence }
              : {}),
          };
        } else {
          targetUnavailableNote =
            localDb.status === 'locked'
              ? 'Local browser SQLite is encrypted and locked in this tab. Unlock it here to compare live local records against PostgreSQL.'
              : localDb.status === 'failed'
                ? (localDb.errorMessage ??
                  'Local browser SQLite failed to open in this browser tab. Retry with OPFS or use Memory fallback.')
                : localDb.status === 'unsupported'
                  ? (localDb.errorMessage ??
                    'This browser environment does not support Web Workers and WebAssembly for local SQLite.')
                  : 'Local browser SQLite is not open in this tab yet. Enable it below (or switch to Authoritative self-check) to compare live local records against PostgreSQL.';
        }
      } else if (selectedTargetId.startsWith('device:')) {
        const devId = selectedTargetId.slice('device:'.length);
        const dev = projectDevices.find((d) => d.id === devId);
        targetLabel = dev ? dev.name : 'Selected device';
        targetUnavailableNote =
          `Remote device "${targetLabel}" does not expose its local SQLite snapshot over HTTP yet. Showing verified Authoritative invariants and quiescence without fabricating a peer match.`;
      }

      const comparison = compareMerkleTrees(targetInput.tree, authInput.tree);
      const verification = engine.verifyPair({
        verificationId: `proj-run-${Date.now()}`,
        local: targetInput,
        authoritative: authInput,
        invariantContext: {
          expectedWorkspaceId: selectedWorkspace.id,
          expectedProjectId: selectedProject.id,
          knownCollectionIds: knownCollections,
          records: authRecords.map((r) => ({
            recordId: r.recordId,
            workspaceId: selectedWorkspace.id,
            projectId: selectedProject.id,
            collectionId: r.collectionId,
            revision: (() => {
              try {
                return BigInt(r.revision);
              } catch {
                return 1n;
              }
            })(),
            deletedAt: r.deletedAt,
            payload: r.payload,
          })),
          checkpointSequence: highWaterSequence,
          durableAppliedSequence: highWaterSequence,
          collectionDomainHints: domainHints,
        },
        startedAt: nowIso,
        completedAt: nowIso,
      });

      const matrixInputs =
        targetUnavailableNote ||
        targetInput.manifest.replicaId === authInput.manifest.replicaId
          ? [authInput]
          : [authInput, targetInput];
      const matrix = engine.buildMatrix(
        selectedWorkspace.id,
        selectedProject.id,
        comparisonMode,
        matrixInputs,
      );

      // Build unified record comparison rows
      const allKeys = Array.from(
        new Set([
          ...authRecords.map((r) => `${r.collectionId}:${r.recordId}`),
          ...Array.from(targetRecordsMap.keys()),
        ]),
      ).sort();

      const authMap = new Map(authRecords.map((r) => [`${r.collectionId}:${r.recordId}`, r]));
      const recordRows: ComparisonRecordRow[] = allKeys.slice(0, 100).map((key) => {
        const src = authMap.get(key);
        const tgt = targetRecordsMap.get(key);
        const [colId = '', recId = key] = key.split(':');
        const srcStr = src ? summarizePayload(src.payload) : '—';
        const tgtStr = tgt ? summarizePayload(tgt.payload) : '—';
        let status: ComparisonRecordRow['status'] = 'equivalent';
        if (!src) status = 'missing_source';
        else if (!tgt) status = 'missing_target';
        else if (JSON.stringify(src.payload) !== JSON.stringify(tgt.payload)) status = 'divergent';
        return {
          key,
          recordId: recId,
          collectionId: colId,
          sourceValue: srcStr,
          targetValue: tgtStr,
          delta: null,
          status,
          editableIndex: null,
        };
      });

      const totalReplicas = Math.max(1, projectDevices.length + 1);
      const verifiedReplicas = targetUnavailableNote ? 1 : Math.min(2, totalReplicas);

      setBundle({
        sourceLabel: 'Authoritative (PostgreSQL)',
        targetLabel,
        sourceTree: authInput.tree,
        targetTree: targetInput.tree,
        sourceInput: authInput,
        targetInput,
        comparison,
        verification,
        matrix,
        recordRows,
        totalReplicas,
        verifiedReplicas,
        boundaryLabel: `seq ${boundary}`,
        verifiedAt: nowIso,
        isLab: false,
        targetUnavailableNote,
      });
    } catch (err) {
      setComputeError(err instanceof Error ? err.message : 'Project verification failed.');
    } finally {
      setVerifying(false);
    }
  }, [
    isAuth,
    selectedWorkspace,
    selectedProject,
    getAccessToken,
    apiBaseUrl,
    comparisonMode,
    branchingFactor,
    maxDepth,
    selectedTargetId,
    localDb,
    projectDevices,
  ]);

  // Auto-run Lab verification deterministically on Lab input changes
  useEffect(() => {
    if (studioMode !== 'lab') return;
    const controller = new AbortController();
    void runLabVerification(controller.signal);
    return () => controller.abort();
  }, [studioMode, runLabVerification]);

  // Report the actual outcome of an openDatabase() attempt (useLocalDatabase catches errors internally)
  // instead of showing a premature success toast before inspecting updated localDb.status.
  useEffect(() => {
    if (localDbOpenAttempt === 0) return;
    const kind = pendingLocalDbOpenKindRef.current;
    if (!kind) return;
    if (localDb.status === 'initializing' || localDb.status === 'idle') return;
    pendingLocalDbOpenKindRef.current = null;
    if (localDb.status === 'ready') {
      setLocalDbDialogOpen(false);
      notify(
        kind === 'memory'
          ? {
              variant: 'info',
              title: 'Temporary memory DB opened',
              description: 'OPFS persistence fallback enabled for this tab.',
            }
          : {
              variant: 'success',
              title: 'Local SQLite opened',
              description: 'Comparing live local records against PostgreSQL…',
            },
      );
    } else {
      setLocalDbActionError(
        localDb.errorMessage ??
          (localDb.status === 'locked'
            ? 'Local SQLite is locked by encryption or another tab.'
            : localDb.status === 'unsupported'
              ? 'Local SQLite is not supported in this browser environment.'
              : 'Failed to open local SQLite database.'),
      );
    }
  }, [localDbOpenAttempt, localDb.status, localDb.errorMessage, notify]);

  // Re-run project verification automatically when local SQLite transitions to ready
  // so stale "Local SQLite is not open" alerts clear immediately with fresh closure state.
  const prevLocalDbStatusRef = useRef(localDb.status);
  useEffect(() => {
    const prev = prevLocalDbStatusRef.current;
    prevLocalDbStatusRef.current = localDb.status;
    if (prev === 'ready' || localDb.status !== 'ready') return;
    if (
      studioMode !== 'project' ||
      selectedTargetId !== 'local-sqlite' ||
      !isAuth ||
      !selectedWorkspace ||
      !selectedProject
    ) {
      return;
    }
    void runProjectVerification();
  }, [
    localDb.status,
    studioMode,
    selectedTargetId,
    isAuth,
    selectedWorkspace,
    selectedProject,
    runProjectVerification,
  ]);

  const handlePrimaryVerify = () => {
    if (studioMode === 'lab') {
      setRunCounter((prev) => prev + 1);
    } else {
      void runProjectVerification();
    }
  };

  const handleSaveRun = async () => {
    if (!bundle || bundle.isLab || !selectedWorkspace || !selectedProject) return;
    try {
      setSavingRun(true);
      const token = await getAccessToken();
      if (!token) throw new Error('Sign in required.');
      await saveConsistencyRun(
        apiBaseUrl,
        token,
        selectedWorkspace.id,
        selectedProject.id,
        bundle.verification,
        [bundle.sourceInput.manifest, bundle.targetInput.manifest],
        bundle.verification.findings,
      );
      await queryClient.invalidateQueries({
        queryKey: queryKeys.consistency.runs(identity?.userId, selectedWorkspace.id, selectedProject.id),
      });
      notify({
        variant: 'success',
        title: 'Verification saved',
        description: 'Run summary, root manifests, and findings recorded in PostgreSQL.',
      });
    } catch (err) {
      notify({
        variant: 'warning',
        title: 'Could not save verification',
        description:
          err instanceof Error
            ? err.message
            : 'Consistency storage may not be enabled in this database yet.',
      });
    } finally {
      setSavingRun(false);
    }
  };

  const reconciliationPlan = useMemo(() => {
    if (!bundle) return null;
    return buildReconciliationPlan({
      planId: `plan-${runCounter}`,
      workspaceId: bundle.isLab ? LAB_WORKSPACE_ID : (selectedWorkspace?.id ?? LAB_WORKSPACE_ID),
      projectId: bundle.isLab ? LAB_PROJECT_ID : (selectedProject?.id ?? LAB_PROJECT_ID),
      verificationId: bundle.verification.verificationId,
      findings: bundle.verification.findings,
    });
  }, [bundle, runCounter, selectedWorkspace?.id, selectedProject?.id]);

  // Real CRDT internal state vs projected value comparison (CONS-004)
  const crdtDemo = useMemo(() => {
    const stateA = PN_COUNTER_V1.apply(
      PN_COUNTER_V1.initial(),
      { kind: 'increment', amount: 10n },
      { replicaId: 'A', eventId: 'ev-1' },
    );
    const stateB1 = PN_COUNTER_V1.apply(
      PN_COUNTER_V1.initial(),
      { kind: 'increment', amount: 25n },
      { replicaId: 'B', eventId: 'ev-2' },
    );
    const stateB = PN_COUNTER_V1.apply(
      stateB1,
      { kind: 'decrement', amount: 15n },
      { replicaId: 'B', eventId: 'ev-3' },
    );
    return {
      valA: PN_COUNTER_V1.value(stateA).toString(),
      valB: PN_COUNTER_V1.value(stateB).toString(),
      internalEqual: PN_COUNTER_V1.equals(stateA, stateB),
      stateAJson: JSON.stringify(
        { positive: stateA.positive.counts, negative: stateA.negative.counts },
        null,
        2,
      ),
      stateBJson: JSON.stringify(
        { positive: stateB.positive.counts, negative: stateB.negative.counts },
        null,
        2,
      ),
    };
  }, []);

  const handleOpenEdit = (idx: number) => {
    setEditingIndex(idx);
    setEditDraft(String(labValues[idx] ?? 0));
  };

  const handleSaveEdit = () => {
    if (editingIndex === null) return;
    const parsed = Number.parseInt(editDraft, 10);
    if (!Number.isFinite(parsed)) return;
    setLabValues((prev) => prev.map((v, i) => (i === editingIndex ? parsed : v)));
    setEditingIndex(null);
  };

  const handleRestoreEquivalent = () => {
    setLabValues([...INITIAL_LAB_VALUES]);
    setLabLagEnabled(false);
    setLabPendingLocal(false);
    setRunCounter((prev) => prev + 1);
  };

  const handleExportReport = () => {
    if (!bundle) return;
    const payload = JSON.stringify(
      {
        mode: studioMode,
        comparisonMode,
        verifiedAt: bundle.verifiedAt,
        verificationId: bundle.verification.verificationId,
        status: bundle.verification.status,
        quiescence: bundle.verification.quiescence,
        guarantees: bundle.verification.guarantees,
        sourceRoot: bundle.sourceTree.manifest.rootDigest,
        targetRoot: bundle.targetTree.manifest.rootDigest,
        visitedNodes: bundle.comparison.visitedNodes,
        excludedBranches: bundle.comparison.excludedBranches,
        differences: bundle.comparison.differences,
        findings: bundle.verification.findings,
        invariants: bundle.verification.invariantResults,
      },
      null,
      2,
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `synclab-convergence-${bundle.verification.verificationId}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const modeSpec = COMPARISON_MODE_SPECS[comparisonMode];
  const rootsMatch =
    bundle !== null &&
    bundle.sourceTree.manifest.rootDigest === bundle.targetTree.manifest.rootDigest;
  const divergentCount = bundle?.comparison.differences.length ?? 0;

  return (
    <PageLayout variant="wide" className="gap-4">
      <PageHeader
        title="Convergence"
        actionsClassName="w-full sm:w-auto"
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
                onSelectProject={(ws, proj) => {
                  setStudioMode('project');
                  handleSelectProject(ws, proj);
                }}
                className="min-w-0 flex-1 sm:w-auto sm:min-w-[14rem] sm:max-w-[20rem]"
              />
            ) : null}

            <ContextualHelpButton
              articleId="studio-convergence"
              troubleshootingArticleId="workflow-verify-convergence"
            />

            <Button
              type="button"
              size="sm"
              variant="secondary"
              aria-label="Verification history"
              className="h-9 w-9 shrink-0 gap-1.5 p-0 sm:w-auto sm:px-3"
              onClick={() => setHistoryOpen(true)}
            >
              <Icon name="clock" size={14} />
              <span className="hidden sm:inline">History</span>
            </Button>

            <DropdownMenu modal={false}>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-9 w-9 shrink-0 gap-1.5 p-0 sm:w-auto sm:px-3"
                  aria-label="Convergence actions"
                >
                  <Icon name="more" size={15} className="sm:hidden" />
                  <span className="hidden sm:inline">Actions</span>
                  <Icon name="chevronDown" size={14} className="hidden sm:inline" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuItem onSelect={() => setConfigOpen(true)}>
                  <Icon name="settings" size={14} className="mr-2" />
                  Configure verification
                </DropdownMenuItem>
                {studioMode === 'project' ? (
                  <DropdownMenuItem
                    onSelect={() => {
                      setLocalDbActionError(null);
                      setLocalDbDialogOpen(true);
                    }}
                  >
                    <Icon name="storage" size={14} className="mr-2" />
                    Manage local SQLite
                  </DropdownMenuItem>
                ) : null}
                {studioMode === 'lab' ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuLabel>Simulation scenarios</DropdownMenuLabel>
                    <DropdownMenuItem
                      onSelect={() => {
                        setLabValues([100, 200, 350, 400]);
                        setLabPendingLocal(false);
                      }}
                    >
                      <Icon name="warning" size={14} className="mr-2" />
                      Simulate divergent records
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setLabLagEnabled((prev) => !prev)}>
                      <Icon name="clock" size={14} className="mr-2" />
                      {labLagEnabled ? 'Catch up Replica C' : 'Simulate Replica C lag'}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setLabPendingLocal((prev) => !prev)}>
                      <Icon name="queue" size={14} className="mr-2" />
                      {labPendingLocal ? 'Clear pending local op' : 'Simulate pending local op'}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={handleRestoreEquivalent}>
                      <Icon name="recovery" size={14} className="mr-2" />
                      Restore equivalent state
                    </DropdownMenuItem>
                  </>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuLabel>Utilities</DropdownMenuLabel>
                {!bundle?.isLab && bundle && isAuth ? (
                  <DropdownMenuItem disabled={savingRun} onSelect={() => void handleSaveRun()}>
                    <Icon name="database" size={14} className="mr-2" />
                    {savingRun ? 'Saving…' : 'Save run to project'}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem disabled={!bundle} onSelect={handleExportReport}>
                  <Icon name="download" size={14} className="mr-2" />
                  Export report (JSON)
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        }
      />

      {/* Responsive verification toolbar */}
      <Card className="w-full min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3 sm:p-3.5">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="flex items-center justify-between gap-2 sm:justify-start">
              <SegmentedControl
                aria-label="Convergence verification mode"
                value={studioMode}
                onValueChange={(v) => setStudioMode(v as ConvergenceMode)}
                options={[
                  { value: 'project', label: 'Project' },
                  { value: 'lab', label: 'Lab' },
                ]}
                className="w-fit shrink-0"
              />
              <span className="truncate text-[11px] text-[var(--foreground-muted)] sm:hidden">
                {bundle
                  ? `Verified ${formatRelativeTime(bundle.verifiedAt)}`
                  : 'Not yet verified'}
              </span>
            </div>

            {studioMode === 'project' && isAuth && selectedProject ? (
              <div className="w-full min-w-0 sm:w-64">
                <Select
                  aria-label="Target replica"
                  value={selectedTargetId}
                  onValueChange={setSelectedTargetId}
                  options={targetOptions}
                />
              </div>
            ) : null}

            {studioMode === 'lab' ? (
              <div className="w-full min-w-0 sm:w-64">
                <Select
                  aria-label="Comparison mode"
                  value={comparisonMode}
                  onValueChange={(v) => setComparisonMode(v as ComparisonMode)}
                  options={MODE_OPTIONS}
                />
              </div>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center justify-end gap-2.5">
            <span className="hidden text-[11px] text-[var(--foreground-muted)] sm:inline">
              {bundle
                ? `Last verified ${formatRelativeTime(bundle.verifiedAt)}`
                : 'Not yet verified'}
            </span>
            <Button
              type="button"
              size="sm"
              loading={verifying}
              loadingText="Verifying…"
              disabled={studioMode === 'project' && (!isAuth || !selectedProject)}
              onClick={handlePrimaryVerify}
              className="h-9 w-full shrink-0 gap-1.5 sm:w-auto"
            >
              <Icon name="convergence" size={14} />
              Verify replicas
            </Button>
          </div>
        </div>
      </Card>

      {/* Actionable alerts only */}
      {computeError ? (
        <Alert tone="danger" title="Verification error" description={computeError} />
      ) : null}

      {bundle?.targetUnavailableNote ? (
        <Alert
          tone={
            selectedTargetId === 'local-sqlite' && localDb.status === 'failed' ? 'danger' : 'info'
          }
          title={
            selectedTargetId === 'local-sqlite'
              ? localDb.status === 'locked'
                ? 'Local SQLite is locked'
                : localDb.status === 'failed'
                  ? 'Local SQLite failed to open'
                  : localDb.status === 'unsupported'
                    ? 'Local SQLite is unsupported'
                    : 'Local SQLite is not open'
              : 'Peer snapshot unavailable from this browser'
          }
          description={bundle.targetUnavailableNote}
          action={
            selectedTargetId === 'local-sqlite' ? (
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                <Button
                  type="button"
                  size="sm"
                  className="w-full justify-center whitespace-nowrap sm:w-auto"
                  onClick={() => {
                    setLocalDbActionError(null);
                    setLocalDbDialogOpen(true);
                  }}
                >
                  <Icon name="storage" size={13} />
                  {localDb.status === 'locked'
                    ? 'Unlock SQLite'
                    : localDb.status === 'failed'
                      ? 'Retry SQLite'
                      : 'Enable SQLite'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="w-full justify-center whitespace-nowrap sm:w-auto"
                  onClick={() => setSelectedTargetId('authoritative-self')}
                >
                  Authoritative only
                </Button>
              </div>
            ) : undefined
          }
        />
      ) : null}

      {bundle && bundle.verification.status === 'integrity_violation' ? (
        <Alert
          tone="danger"
          title="Domain invariant violation detected"
          description={bundle.verification.summary}
        />
      ) : bundle && bundle.verification.status === 'divergent' ? (
        <Alert
          tone="danger"
          title="Replica divergence detected"
          description={bundle.verification.summary}
        />
      ) : bundle && bundle.verification.status === 'pending_local_changes' ? (
        <Alert
          tone="warning"
          title="Pending local changes"
          description={bundle.verification.summary}
        />
      ) : null}

      {/* 4 Operational KPI Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <Card className="flex min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3.5 sm:p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Verification</span>
          {bundle ? (
            <Badge
              tone={statusTone(bundle.verification.status)}
              title={formatStatusLabel(bundle.verification.status)}
              className="h-auto w-fit max-w-full whitespace-normal py-0.5 text-left leading-tight"
            >
              {formatCompactStatusLabel(bundle.verification.status)}
            </Badge>
          ) : verifying ? (
            <Skeleton className="h-6 w-24 rounded-full" />
          ) : (
            <p className="text-lg font-bold tracking-tight text-[var(--foreground)] sm:text-xl">
              Not verified
            </p>
          )}
          <span className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
            {bundle ? `Boundary ${bundle.boundaryLabel}` : 'Run verify to compare'}
          </span>
        </Card>

        <Card className="flex min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3.5 sm:p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Divergent records</span>
          <p className="text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {bundle ? divergentCount : '—'}
          </p>
          <span className="truncate text-[11px] text-[var(--foreground-muted)]">
            {!bundle
              ? 'Pending verification'
              : divergentCount === 0
                ? 'No differences'
                : `${bundle.comparison.mismatchedBranches.length} branch(es) differ`}
          </span>
        </Card>

        <Card className="flex min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3.5 sm:p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Verified replicas</span>
          <p className="text-2xl font-bold tracking-tight text-[var(--foreground)] tabular-nums">
            {bundle ? `${bundle.verifiedReplicas} / ${bundle.totalReplicas}` : '—'}
          </p>
          <span className="truncate text-[11px] text-[var(--foreground-muted)] tabular-nums">
            {bundle
              ? `${bundle.comparison.excludedBranches} branch${bundle.comparison.excludedBranches === 1 ? '' : 'es'} matched`
              : studioMode === 'project'
                ? `${projectDevices.length + 1} registered`
                : '3 lab replicas'}
          </span>
        </Card>

        <Card className="flex min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-3.5 sm:p-4">
          <span className="text-xs text-[var(--foreground-muted)]">Quiescence</span>
          {bundle ? (
            <Badge
              tone={statusTone(bundle.verification.quiescence.status)}
              title={formatStatusLabel(bundle.verification.quiescence.status)}
              className="h-auto w-fit max-w-full whitespace-normal py-0.5 text-left leading-tight"
            >
              {formatCompactStatusLabel(bundle.verification.quiescence.status)}
            </Badge>
          ) : (
            <p className="text-lg font-bold tracking-tight text-[var(--foreground)] sm:text-xl">
              Unknown
            </p>
          )}
          <span className="truncate text-[11px] text-[var(--foreground-muted)]">
            {!bundle
              ? 'Evidence pending'
              : bundle.verification.quiescence.safeForConvergenceClaim
                ? 'Safe to claim'
                : 'Not yet quiescent'}
          </span>
        </Card>
      </div>

      {/* Empty prompt for Project mode without auth/project */}
      {studioMode === 'project' && (!isAuth || !selectedProject) ? (
        <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-6">
          <EmptyState
            icon="convergence"
            title={isAuth ? 'Select a project to verify' : 'Sign in for project verification'}
            description={
              isAuth
                ? 'Choose a workspace and project above to compare authoritative PostgreSQL records against local replicas.'
                : 'Project mode compares real authorized records from your workspace. Switch to Lab mode to explore deterministic Merkle trees offline.'
            }
            primaryAction={
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setStudioMode('lab')}
              >
                Open Lab mode
              </Button>
            }
          />
        </Card>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as ConvergenceTab)}
          className="min-w-0 space-y-4"
        >
          <div className="scrollbar-none -mx-1 overflow-x-auto px-1 pb-1">
            <TabsList className="w-max min-w-full justify-start sm:w-auto sm:min-w-0">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="merkle">Merkle Tree</TabsTrigger>
              <TabsTrigger value="replicas">Replicas</TabsTrigger>
              <TabsTrigger value="divergence">
                Divergence
                {bundle && bundle.verification.findings.length > 0 ? (
                  <Badge
                    tone="danger"
                    size="sm"
                    className="ml-1.5 shrink-0 whitespace-nowrap tabular-nums"
                  >
                    {bundle.verification.findings.length}
                  </Badge>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="invariants">Invariants &amp; CRDT</TabsTrigger>
            </TabsList>
          </div>

          {/* Tab 1: Overview */}
          <TabsContent value="overview" className="space-y-4">
            {!bundle ? (
              <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-6">
                <EmptyState
                  icon="convergence"
                  title="Ready to verify replicas"
                  description="Click Verify replicas to compute canonical SHA-256 digests, build deterministic Merkle radix trees, check quiescence, and evaluate domain invariants."
                  primaryAction={
                    <Button
                      type="button"
                      size="sm"
                      loading={verifying}
                      loadingText="Verifying…"
                      onClick={handlePrimaryVerify}
                    >
                      Verify replicas
                    </Button>
                  }
                />
              </Card>
            ) : (
              <>
                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[var(--foreground)]">
                      Merkle root comparison
                    </h2>
                    <Badge
                      tone={rootsMatch ? 'success' : 'danger'}
                      size="compact"
                      className="shrink-0 whitespace-nowrap"
                    >
                      {rootsMatch ? 'Roots match' : 'Roots diverge'}
                    </Badge>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2">
                    <Card className="flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/50 text-[var(--foreground-muted)]">
                            <Icon name="database" size={16} />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                              {bundle.sourceLabel}
                            </p>
                            <p className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                              {bundle.boundaryLabel} · {bundle.sourceTree.manifest.recordCount}{' '}
                              records
                            </p>
                          </div>
                        </div>
                        <Badge tone="neutral" size="sm" className="shrink-0 whitespace-nowrap">
                          source
                        </Badge>
                      </div>
                      <CopyableValue
                        value={bundle.sourceTree.manifest.rootDigest}
                        displayValue={shortHash(bundle.sourceTree.manifest.rootDigest)}
                        label={`Copy ${bundle.sourceLabel} SHA-256 root`}
                        className="rounded-full px-2.5 py-1 text-xs"
                      />
                    </Card>

                    <Card
                      className={cn(
                        'flex min-w-0 flex-col gap-3 rounded-[var(--radius-card)] border bg-[var(--card)] p-4',
                        rootsMatch ? 'border-[var(--border)]' : 'border-[var(--danger)]/45',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div className="flex size-9 shrink-0 items-center justify-center rounded-[var(--radius-navigation)] border border-[var(--border)] bg-[var(--surface-elevated)]/50 text-[var(--foreground-muted)]">
                            <Icon name="device" size={16} />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[var(--foreground)]">
                              {bundle.targetLabel}
                            </p>
                            <p className="truncate font-mono text-[11px] text-[var(--foreground-muted)]">
                              {bundle.boundaryLabel} · {bundle.targetTree.manifest.recordCount}{' '}
                              records
                            </p>
                          </div>
                        </div>
                        <Badge
                          tone={rootsMatch ? 'success' : 'danger'}
                          size="sm"
                          className="shrink-0 whitespace-nowrap"
                        >
                          {rootsMatch ? 'match' : 'divergent'}
                        </Badge>
                      </div>
                      <CopyableValue
                        value={bundle.targetTree.manifest.rootDigest}
                        displayValue={shortHash(bundle.targetTree.manifest.rootDigest)}
                        label={`Copy ${bundle.targetLabel} SHA-256 root`}
                        className="rounded-full px-2.5 py-1 text-xs"
                      />
                    </Card>
                  </div>
                </section>

                <section className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[var(--foreground)]">
                      Record comparison
                    </h2>
                    {!bundle.isLab && isAuth ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        loading={savingRun}
                        loadingText="Saving…"
                        className="h-8 gap-1.5"
                        onClick={() => void handleSaveRun()}
                      >
                        <Icon name="database" size={13} />
                        Save run
                      </Button>
                    ) : null}
                  </div>

                  {bundle.recordRows.length === 0 ? (
                    <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-6">
                      <EmptyState
                        icon="database"
                        title="No records at this checkpoint"
                        description="Push records in Mutations or Synchronization to compare canonical record digests."
                      />
                    </Card>
                  ) : (
                    <>
                      {/* Mobile record cards */}
                      <div className="grid gap-2.5 md:hidden">
                        {bundle.recordRows.map((row) => (
                          <Card
                            key={row.key}
                            className="flex flex-col gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] p-3.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-mono font-semibold text-[var(--foreground)]">
                                {row.recordId}
                              </span>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <Badge tone={statusTone(row.status)} size="sm">
                                  {formatStatusLabel(row.status)}
                                </Badge>
                                {row.editableIndex !== null ? (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="compact"
                                    aria-label={`Edit Record ${row.editableIndex + 1}`}
                                    onClick={() => {
  if (row.editableIndex !== null) handleOpenEdit(row.editableIndex);
}}
                                    className="size-7 min-h-0 rounded-full p-0"
                                  >
                                    <Icon name="edit" size={13} />
                                  </Button>
                                ) : null}
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                              <div>
                                <span className="block text-[var(--foreground-muted)]">Source</span>
                                <span className="text-[var(--foreground)]">{row.sourceValue}</span>
                              </div>
                              <div>
                                <span className="block text-[var(--foreground-muted)]">Target</span>
                                <span className="text-[var(--foreground)]">{row.targetValue}</span>
                              </div>
                            </div>
                          </Card>
                        ))}
                      </div>

                      {/* Desktop table (no extra bordered Card wrapper) */}
                      <div className="hidden md:block">
                        <ExpandableTable
                          title="Replicated records"
                          description="Compare canonical source and target record values at the active boundary."
                        >
                          <div className="scrollbar-premium overflow-x-auto">
                            <Table className="min-w-[540px]">
                              <TableHeader>
                                <TableRow>
                                  <TableHead>Record</TableHead>
                                  <TableHead className="text-right">Source</TableHead>
                                  <TableHead className="text-right">Target</TableHead>
                                  <TableHead className="text-right">Delta</TableHead>
                                  <TableHead>Status</TableHead>
                                  {bundle.isLab ? (
                                    <TableHead className="w-16 text-right">Edit</TableHead>
                                  ) : null}
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {bundle.recordRows.map((row) => (
                                  <TableRow key={row.key}>
                                    <TableCell className="font-mono text-xs font-medium text-[var(--foreground)]">
                                      {row.recordId}
                                    </TableCell>
                                    <TableCell className="text-right font-mono text-xs tabular-nums">
                                      {row.sourceValue}
                                    </TableCell>
                                    <TableCell className="text-right font-mono text-xs tabular-nums">
                                      {row.targetValue}
                                    </TableCell>
                                    <TableCell
                                      className={cn(
                                        'text-right font-mono text-xs tabular-nums',
                                        row.delta === '0' || row.delta === null
                                          ? 'text-[var(--foreground-muted)]'
                                          : 'text-[var(--danger)]',
                                      )}
                                    >
                                      {row.delta ?? '—'}
                                    </TableCell>
                                    <TableCell>
                                      <Badge
                                        tone={statusTone(row.status)}
                                        size="sm"
                                        className="shrink-0 whitespace-nowrap"
                                      >
                                        {row.status === 'invalid'
                                          ? 'invalid qty'
                                          : formatStatusLabel(row.status)}
                                      </Badge>
                                    </TableCell>
                                    {bundle.isLab ? (
                                      <TableCell className="text-right">
                                        {row.editableIndex !== null ? (
                                          <Tooltip content={`Edit ${row.recordId}`}>
                                            <Button
                                              type="button"
                                              variant="ghost"
                                              size="compact"
                                              aria-label={`Edit Record ${row.editableIndex + 1}`}
                                              onClick={() => {
  if (row.editableIndex !== null) handleOpenEdit(row.editableIndex);
}}
                                              className="size-8 min-h-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                                            >
                                              <Icon name="edit" size={14} />
                                            </Button>
                                          </Tooltip>
                                        ) : null}
                                      </TableCell>
                                    ) : null}
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        </ExpandableTable>
                      </div>
                    </>
                  )}
                </section>

                <section className="space-y-2.5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    Guarantee breakdown
                  </h2>
                  <Card className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)]">
                    <div className="grid grid-cols-2 gap-2.5 p-3.5 sm:gap-3 sm:p-4 lg:grid-cols-4">
                      {(
                        [
                          [
                            'Replicated state',
                            bundle.verification.guarantees.replicatedStateEquivalent,
                          ],
                          [
                            'User-visible state',
                            bundle.verification.guarantees.userVisibleStateEquivalent,
                          ],
                          [
                            'Sync complete at boundary',
                            bundle.verification.guarantees.syncCompleteAtBoundary,
                          ],
                          [
                            'Domain invariants',
                            bundle.verification.guarantees.domainInvariantsSatisfied,
                          ],
                        ] as const
                      ).map(([label, val]) => {
                        const info = formatGuaranteeValue(val);
                        return (
                          <div
                            key={label}
                            className="flex h-full min-w-0 flex-col justify-between gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3"
                          >
                            <span className="text-xs leading-snug text-[var(--foreground-muted)]">
                              {label}
                            </span>
                            <Badge
                              tone={info.tone}
                              size="sm"
                              className="w-fit shrink-0 whitespace-nowrap"
                            >
                              {info.label}
                            </Badge>
                          </div>
                        );
                      })}
                    </div>

                    <Collapsible open={specOpen} onOpenChange={setSpecOpen}>
                      <CollapsibleTrigger asChild>
                        <button
                          type="button"
                          className="flex w-full min-w-0 items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface-elevated)]/15 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)] sm:px-4"
                        >
                          <span className="flex min-w-0 items-center gap-2 font-medium text-[var(--foreground)]">
                            <Icon
                              name={specOpen ? 'chevronDown' : 'arrowRight'}
                              size={14}
                              className="shrink-0 text-[var(--foreground-muted)]"
                            />
                            <span className="truncate">Comparison mode specification</span>
                          </span>
                          <span className="hidden shrink-0 font-mono text-[11px] text-[var(--foreground-muted)] tabular-nums sm:inline">
                            {modeSpec.includedFields.length} included ·{' '}
                            {modeSpec.excludedFields.length} excluded
                          </span>
                        </button>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div className="grid grid-cols-1 gap-4 border-t border-[var(--border)]/70 bg-[var(--surface-elevated)]/20 p-3.5 text-xs sm:p-4 md:grid-cols-2 md:gap-0 md:divide-x md:divide-[var(--border)]">
                          <div className="min-w-0 space-y-2 md:pr-4">
                            <p className="font-semibold text-[var(--foreground)]">
                              Included fields ({modeSpec.includedFields.length})
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {modeSpec.includedFields.map((f) => (
                                <code
                                  key={f}
                                  className="max-w-full rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground)] [overflow-wrap:anywhere]"
                                >
                                  {f}
                                </code>
                              ))}
                            </div>
                          </div>
                          <div className="min-w-0 space-y-2 border-t border-[var(--border)]/70 pt-3 md:border-t-0 md:pl-4 md:pt-0">
                            <p className="font-semibold text-[var(--foreground)]">
                              Excluded fields ({modeSpec.excludedFields.length})
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {modeSpec.excludedFields.map((f) => (
                                <code
                                  key={f}
                                  className="max-w-full rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground-muted)] [overflow-wrap:anywhere]"
                                >
                                  {f}
                                </code>
                              ))}
                            </div>
                          </div>
                        </div>
                      </CollapsibleContent>
                    </Collapsible>
                  </Card>
                </section>
              </>
            )}
          </TabsContent>

          {/* Tab 2: Interactive SVG Merkle Tree */}
          <TabsContent value="merkle" className="space-y-4">
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Merkle radix tree
                </h2>
                <SegmentedControl
                  aria-label="Merkle view mode"
                  value={merkleView}
                  onValueChange={(v) => setMerkleView(v as MerkleViewMode)}
                  options={[
                    { value: 'diagram', label: 'Tree diagram' },
                    { value: 'list', label: 'List' },
                  ]}
                  className="w-fit shrink-0"
                />
              </div>

              {bundle ? (
                merkleView === 'diagram' ? (
                  <MerkleRadixCanvas
                    sourceTree={bundle.sourceTree}
                    targetTree={bundle.targetTree}
                    comparison={bundle.comparison}
                    sourceLabel={bundle.sourceLabel}
                    targetLabel={bundle.targetLabel}
                    verifiedAt={bundle.verifiedAt}
                  />
                ) : (
                  <Card className="min-w-0 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                    <MerkleTreeInspector
                      sourceTree={bundle.sourceTree}
                      targetTree={bundle.targetTree}
                      comparison={bundle.comparison}
                      sourceLabel={bundle.sourceLabel}
                      targetLabel={bundle.targetLabel}
                    />
                  </Card>
                )
              ) : (
                <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-6">
                  <EmptyState
                    icon="hierarchy"
                    title="No Merkle tree computed yet"
                    description="Run Verify replicas to construct and inspect deterministic SHA-256 Merkle radix trees."
                  />
                </Card>
              )}
            </section>
          </TabsContent>

          {/* Tab 3: Replica Matrix */}
          <TabsContent value="replicas" className="space-y-4">
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[var(--foreground)]">
                  Pairwise replica matrix
                </h2>
                {bundle ? (
                  <span className="text-xs text-[var(--foreground-muted)]">
                    {bundle.matrix.replicaIds.length} replica
                    {bundle.matrix.replicaIds.length === 1 ? '' : 's'} ·{' '}
                    {bundle.matrix.equivalenceGroupCount} equivalence group
                    {bundle.matrix.equivalenceGroupCount === 1 ? '' : 's'}
                  </span>
                ) : null}
              </div>

              {bundle ? (
                <>
                  {/* Mobile cards */}
                  <div className="grid gap-2.5 md:hidden">
                    {bundle.matrix.cells.map((cell) => (
                      <Card
                        key={`${cell.leftReplicaId}-${cell.rightReplicaId}`}
                        className="flex flex-col gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] p-3.5 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono font-semibold text-[var(--foreground)]">
                            {cell.leftReplicaId} → {cell.rightReplicaId}
                          </span>
                          <Badge tone={statusTone(cell.status)} size="sm" className="shrink-0">
                            {cell.status}
                          </Badge>
                        </div>
                        <p className="text-[var(--foreground-muted)]">{cell.reason}</p>
                        <div className="flex items-center gap-3 font-mono text-[11px] text-[var(--foreground-muted)]">
                          <span>Root match: {cell.rootMatch ? 'yes' : 'no'}</span>
                          <span>Divergent: {cell.divergentRecordCount}</span>
                        </div>
                      </Card>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden md:block">
                    <ExpandableTable
                      title="Pairwise consistency checks"
                      description="All ordered replica comparisons evaluated at the active comparison mode."
                    >
                      <div className="scrollbar-premium overflow-x-auto">
                        <Table className="min-w-[680px]">
                          <TableHeader>
                            <TableRow>
                              <TableHead>Left Replica</TableHead>
                              <TableHead>Right Replica</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Root Match</TableHead>
                              <TableHead className="text-right">Divergent</TableHead>
                              <TableHead>Explanation</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {bundle.matrix.cells.map((cell) => (
                              <TableRow key={`${cell.leftReplicaId}-${cell.rightReplicaId}`}>
                                <TableCell className="font-mono text-xs whitespace-nowrap">
                                  {cell.leftReplicaId}
                                </TableCell>
                                <TableCell className="font-mono text-xs whitespace-nowrap">
                                  {cell.rightReplicaId}
                                </TableCell>
                                <TableCell>
                                  <Badge
                                    tone={statusTone(cell.status)}
                                    size="sm"
                                    className="shrink-0 whitespace-nowrap"
                                  >
                                    {cell.status}
                                  </Badge>
                                </TableCell>
                                <TableCell className="font-mono text-xs">
                                  {cell.rootMatch ? 'yes' : 'no'}
                                </TableCell>
                                <TableCell className="text-right font-mono text-xs tabular-nums">
                                  {cell.divergentRecordCount}
                                </TableCell>
                                <TableCell className="text-xs text-[var(--foreground-muted)]">
                                  {cell.reason}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </ExpandableTable>
                  </div>
                </>
              ) : (
                <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-6">
                  <EmptyState
                    icon="topology"
                    title="No matrix generated yet"
                    description="Run Verify replicas to compute pairwise equivalence across compared replicas."
                  />
                </Card>
              )}
            </section>
          </TabsContent>

          {/* Tab 4: Divergence & Reconciliation */}
          <TabsContent value="divergence" className="space-y-4">
            <section className="space-y-2.5">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Findings &amp; reconciliation plan
              </h2>
              <Card className="min-w-0 space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-4">
                {!bundle ? (
                  <EmptyState
                    icon="conflict"
                    title="No verification run yet"
                    description="Run Verify replicas to detect divergence findings and build a conservative reconciliation plan."
                  />
                ) : bundle.verification.findings.length === 0 ? (
                  <div className="flex flex-col items-center gap-3 py-8 text-center">
                    <SystemStateIllustration kind="empty-operations" size="sm" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[var(--foreground)]">
                        No divergence findings
                      </p>
                      <p className="max-w-md text-xs text-[var(--foreground-muted)]">
                        All compared records match at boundary {bundle.boundaryLabel}.
                        {bundle.isLab
                          ? ' Use Actions to simulate divergent records or pending local edits.'
                          : ''}
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    {/* Mobile finding cards */}
                    <div className="grid gap-2.5 md:hidden">
                      {bundle.verification.findings.map((f) => (
                        <div
                          key={f.findingId}
                          className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/25 p-3 text-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-[var(--foreground)] [overflow-wrap:anywhere]">
                              {f.recordId ?? 'Project scope'}
                            </span>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <Badge tone={f.severity === 'info' ? 'info' : 'danger'} size="sm">
                                {f.severity}
                              </Badge>
                              <Badge
                                tone={f.safeToAutoReconcile ? 'success' : 'warning'}
                                size="sm"
                              >
                                {f.safeToAutoReconcile ? 'safe auto' : 'review'}
                              </Badge>
                            </div>
                          </div>
                          <p className="font-mono text-[11px] text-[var(--foreground)] [overflow-wrap:anywhere]">
                            {f.classification}
                          </p>
                          <p className="leading-relaxed text-[var(--foreground-muted)]">
                            {f.explanation}
                          </p>
                          <code className="w-fit max-w-full rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--foreground-muted)] [overflow-wrap:anywhere]">
                            {f.recommendedAction}
                          </code>
                        </div>
                      ))}
                    </div>

                    {/* Desktop findings table */}
                    <div className="hidden md:block">
                      <ExpandableTable
                        title="Divergence findings"
                        description="Classified discrepancies and conservative remediation recommendations."
                      >
                        <div className="scrollbar-premium overflow-x-auto">
                          <Table className="min-w-[640px]">
                            <TableHeader>
                              <TableRow>
                                <TableHead className="whitespace-nowrap">Record</TableHead>
                                <TableHead className="whitespace-nowrap">Classification</TableHead>
                                <TableHead className="whitespace-nowrap">Severity</TableHead>
                                <TableHead className="whitespace-nowrap">Recommended Action</TableHead>
                                <TableHead className="text-right whitespace-nowrap">Auto-Safe</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {bundle.verification.findings.map((f) => (
                                <TableRow key={f.findingId}>
                                  <TableCell className="font-mono text-xs whitespace-nowrap">
                                    {f.recordId ?? '—'}
                                  </TableCell>
                                  <TableCell className="font-mono text-xs whitespace-nowrap">
                                    {f.classification}
                                  </TableCell>
                                  <TableCell>
                                    <Badge
                                      tone={f.severity === 'info' ? 'info' : 'danger'}
                                      size="sm"
                                      className="shrink-0 whitespace-nowrap"
                                    >
                                      {f.severity}
                                    </Badge>
                                  </TableCell>
                                  <TableCell className="font-mono text-xs whitespace-nowrap">
                                    {f.recommendedAction}
                                  </TableCell>
                                  <TableCell className="text-right text-xs whitespace-nowrap">
                                    <Badge
                                      tone={f.safeToAutoReconcile ? 'success' : 'warning'}
                                      size="sm"
                                      className="shrink-0 whitespace-nowrap"
                                    >
                                      {f.safeToAutoReconcile ? 'safe auto' : 'review required'}
                                    </Badge>
                                  </TableCell>
                                </TableRow>
                              ))}
                            </TableBody>
                          </Table>
                        </div>
                      </ExpandableTable>
                    </div>
                  </>
                )}

                {reconciliationPlan && reconciliationPlan.actions.length > 0 ? (
                  <div className="space-y-3 border-t border-[var(--border)] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-[var(--foreground)]">
                        Proposed reconciliation plan ({reconciliationPlan.actions.length})
                      </p>
                      <Badge
                        tone={reconciliationPlan.requiresManualReview ? 'warning' : 'success'}
                        size="sm"
                        className="shrink-0 whitespace-nowrap"
                      >
                        {reconciliationPlan.requiresManualReview
                          ? 'manual review required'
                          : 'safe to auto-reconcile'}
                      </Badge>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      {reconciliationPlan.actions.map((act) => (
                        <div
                          key={act.actionId}
                          className="flex min-w-0 flex-col justify-between gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3.5 text-xs"
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-semibold text-[var(--foreground)] [overflow-wrap:anywhere]">
                                {act.kind}
                              </span>
                              <Badge
                                tone={act.safeAutoExecutable ? 'success' : 'warning'}
                                size="sm"
                                className="shrink-0 whitespace-nowrap"
                              >
                                {act.safeAutoExecutable ? 'safe auto' : 'manual review'}
                              </Badge>
                            </div>
                            <p className="leading-relaxed text-[var(--foreground-muted)]">
                              {act.expectedOutcome}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)]/70 pt-2.5 font-mono text-[11px] text-[var(--foreground-muted)]">
                            <code className="rounded-[var(--radius-inline-code)] border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[var(--foreground)]">
                              {act.targetService}
                            </code>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              className="h-7 px-2.5 text-[11px]"
                              onClick={() => {
                                const base =
                                  selectedWorkspace && selectedProject
                                    ? `/w/${selectedWorkspace.slug}/p/${selectedProject.slug}`
                                    : '';
                                if (act.kind.includes('conflict')) navigate(`${base}/conflicts`);
                                else if (act.kind.includes('push') || act.kind.includes('pull'))
                                  navigate(`${base}/sync`);
                                else navigate(`${base}/queues`);
                              }}
                            >
                              Open studio
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </Card>
            </section>
          </TabsContent>

          {/* Tab 5: Invariants & CRDT */}
          <TabsContent value="invariants" className="space-y-4">
            <section className="space-y-2.5">
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Built-in invariants</h2>
              {bundle ? (
                <>
                  {/* Mobile invariant cards */}
                  <div className="grid gap-2.5 md:hidden">
                    {bundle.verification.invariantResults.map((inv) => (
                      <Card
                        key={inv.invariantId}
                        className="flex min-w-0 flex-col gap-2 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <span className="min-w-0 font-mono text-xs font-semibold text-[var(--foreground)] [overflow-wrap:anywhere]">
                            {inv.invariantId}
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <Badge tone={statusTone(inv.status)} size="sm">
                              {formatStatusLabel(inv.status)}
                            </Badge>
                            <Badge tone="neutral" size="sm">
                              {inv.severity}
                            </Badge>
                          </div>
                        </div>
                        <p className="leading-relaxed text-[var(--foreground-muted)]">
                          {inv.evidence}
                        </p>
                      </Card>
                    ))}
                  </div>

                  {/* Desktop invariant table */}
                  <div className="hidden md:block">
                    <ExpandableTable
                      title="Invariant evaluation results"
                      description="Evaluated independently of Merkle root equality so equivalent corrupt state is still caught."
                    >
                      <div className="scrollbar-premium overflow-x-auto">
                        <Table className="min-w-[680px]">
                          <TableHeader>
                            <TableRow>
                              <TableHead>Invariant</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead>Severity</TableHead>
                              <TableHead>Evidence</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {bundle.verification.invariantResults.map((inv) => (
                              <TableRow key={inv.invariantId}>
                                <TableCell className="font-mono text-xs whitespace-nowrap">
                                  {inv.invariantId}
                                </TableCell>
                                <TableCell>
                                  <Badge
                                    tone={statusTone(inv.status)}
                                    size="sm"
                                    className="shrink-0 whitespace-nowrap"
                                  >
                                    {formatStatusLabel(inv.status)}
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-xs whitespace-nowrap">
                                  {inv.severity}
                                </TableCell>
                                <TableCell className="text-xs text-[var(--foreground-muted)]">
                                  {inv.evidence}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    </ExpandableTable>
                  </div>
                </>
              ) : (
                <Card className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--card)] p-6">
                  <EmptyState
                    icon="shield"
                    title="No invariants evaluated yet"
                    description="Run Verify replicas to evaluate built-in tenant, identity, checkpoint, and domain invariants."
                  />
                </Card>
              )}
            </section>

            <section className="space-y-3">
              <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 space-y-0.5">
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    PN-Counter internal vs projected state
                  </h2>
                  <p className="text-xs text-[var(--foreground-muted)]">
                    Identical projected totals can hide distinct per-replica internal metadata.
                  </p>
                </div>
                <Badge
                  tone={crdtDemo.internalEqual ? 'success' : 'warning'}
                  size="compact"
                  className="h-auto w-fit max-w-full whitespace-normal py-0.5 text-left leading-tight"
                >
                  {crdtDemo.internalEqual
                    ? 'Internal metadata matches'
                    : 'no (distinct internal metadata)'}
                </Badge>
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <CodeBlock
                  title="Replica A"
                  code={crdtDemo.stateAJson}
                  language="json"
                  allowCopy
                  showLineNumbers={false}
                  className="h-full"
                  headerExtra={
                    <Badge
                      tone="neutral"
                      size="sm"
                      className="shrink-0 font-mono whitespace-nowrap tabular-nums"
                    >
                      projected: {crdtDemo.valA}
                    </Badge>
                  }
                />

                <CodeBlock
                  title="Replica B"
                  code={crdtDemo.stateBJson}
                  language="json"
                  allowCopy
                  showLineNumbers={false}
                  className="h-full"
                  headerExtra={
                    <Badge
                      tone="neutral"
                      size="sm"
                      className="shrink-0 font-mono whitespace-nowrap tabular-nums"
                    >
                      projected: {crdtDemo.valB}
                    </Badge>
                  }
                />
              </div>
            </section>
          </TabsContent>
        </Tabs>
      )}

      {/* Configuration Sheet */}
      <Sheet open={configOpen} onOpenChange={setConfigOpen}>
        <SheetContent
          side="right"
          title="Verification configuration"
          description="Configure canonical hashing scope and deterministic Merkle radix bounds."
        >
          <div className="space-y-4">
            <FormField>
              <FieldLabel htmlFor="conv-mode">Comparison mode</FieldLabel>
              <Select
                id="conv-mode"
                value={comparisonMode}
                onValueChange={(v) => setComparisonMode(v as ComparisonMode)}
                options={MODE_OPTIONS}
              />
              <p className="text-xs text-[var(--foreground-muted)]">{modeSpec.description}</p>
            </FormField>

            <div className="grid grid-cols-2 gap-3">
              <FormField>
                <FieldLabel htmlFor="conv-branching">Branching factor</FieldLabel>
                <Select
                  id="conv-branching"
                  value={String(branchingFactor)}
                  onValueChange={(v) => setBranchingFactor(Number(v))}
                  options={BRANCHING_OPTIONS}
                />
              </FormField>
              <FormField>
                <FieldLabel htmlFor="conv-depth">Max depth</FieldLabel>
                <Select
                  id="conv-depth"
                  value={String(maxDepth)}
                  onValueChange={(v) => setMaxDepth(Number(v))}
                  options={DEPTH_OPTIONS}
                />
              </FormField>
            </div>

            <div className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3 text-xs text-[var(--foreground-muted)]">
              <p className="font-semibold text-[var(--foreground)]">Persistence boundary</p>
              <p className="mt-1 leading-relaxed">
                Intermediate Merkle nodes, leaf comparisons, and tree positions stay strictly in
                runtime memory. Only explicitly saved verification summaries, root manifests, and
                findings are written to PostgreSQL.
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setConfigOpen(false)}
              >
                Close
              </Button>
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Saved History Sheet */}
      <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
        <SheetContent
          side="right"
          title="Verification history"
          description="Saved consistency runs recorded in authoritative PostgreSQL storage."
        >
          <div className="space-y-3">
            {runsQuery.data?.storageStatus === 'not_enabled_live' ? (
              <Alert
                tone="info"
                title="Consistency history storage not enabled"
                description="Phase 20 tables are not enabled in this live runtime yet. Run reports can still be exported as JSON."
              />
            ) : savedRuns.length === 0 ? (
              <EmptyState
                icon="clock"
                title="No saved runs yet"
                description="Run verification in Project mode and click Save run to record results here."
              />
            ) : (
              <div className="space-y-2.5">
                {savedRuns.map((run) => (
                  <Card
                    key={run.verificationId}
                    className="space-y-1.5 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone={statusTone(run.status)} size="sm">
                        {formatStatusLabel(run.status)}
                      </Badge>
                      <span className="text-[11px] text-[var(--foreground-muted)]">
                        {formatRelativeTime(run.completedAt ?? run.startedAt)}
                      </span>
                    </div>
                    <p className="text-[var(--foreground)]">{run.summary}</p>
                    <p className="font-mono text-[11px] text-[var(--foreground-muted)]">
                      {run.comparedRecords} records · {run.findingCount} findings ·{' '}
                      {run.visitedNodes} nodes
                    </p>
                  </Card>
                ))}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Local browser SQLite management dialog */}
      <Dialog
        open={localDbDialogOpen}
        onOpenChange={(open) => {
          setLocalDbDialogOpen(open);
          if (!open) {
            setLocalDbActionError(null);
            setUnlockPassphrase('');
          }
        }}
      >
        <DialogContent title="Local browser SQLite">
          <div className="space-y-4 text-xs">
            <dl className="grid grid-cols-2 gap-3 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--surface-elevated)]/30 p-3.5">
              <div className="min-w-0">
                <dt className="text-[11px] text-[var(--foreground-muted)]">Status</dt>
                <dd className="mt-0.5">
                  <Badge
                    tone={
                      localDb.status === 'ready'
                        ? 'success'
                        : localDb.status === 'locked'
                          ? 'warning'
                          : localDb.status === 'failed'
                            ? 'danger'
                            : 'neutral'
                    }
                    size="sm"
                  >
                    {localDb.status}
                  </Badge>
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] text-[var(--foreground-muted)]">Storage mode</dt>
                <dd className="mt-0.5 truncate font-mono font-medium text-[var(--foreground)]">
                  {localDb.persistenceMode ?? 'Not opened'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] text-[var(--foreground-muted)]">Local records</dt>
                <dd className="mt-0.5 font-mono font-medium text-[var(--foreground)] tabular-nums">
                  {localDb.status === 'ready'
                    ? (localDb.tableCounts?.['local_records'] ?? 0)
                    : '—'}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className="text-[11px] text-[var(--foreground-muted)]">Database scope</dt>
                <dd className="mt-0.5 truncate font-mono text-[var(--foreground)]" title={localDbId}>
                  {localDbId}
                </dd>
              </div>
            </dl>

            {localDbActionError || localDb.errorMessage ? (
              <Alert
                tone="danger"
                title="Local SQLite error"
                description={localDbActionError ?? localDb.errorMessage ?? 'Operation failed.'}
              />
            ) : null}

            {localDb.status === 'locked' ? (
              <FormField>
                <FieldLabel htmlFor="conv-sqlite-passphrase">Unlock passphrase</FieldLabel>
                <Input
                  id="conv-sqlite-passphrase"
                  type="password"
                  placeholder="Enter encryption passphrase"
                  value={unlockPassphrase}
                  onChange={(e) => setUnlockPassphrase(e.target.value)}
                />
              </FormField>
            ) : null}

            <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:items-center sm:justify-between">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="w-full justify-center whitespace-nowrap sm:w-auto"
                onClick={() => {
                  setLocalDbDialogOpen(false);
                  const base =
                    selectedWorkspace && selectedProject
                      ? `/w/${selectedWorkspace.slug}/p/${selectedProject.slug}`
                      : '';
                  navigate(`${base}/storage`);
                }}
              >
                <Icon name="storage" size={13} />
                Open Local Storage
              </Button>

              <div className="flex w-full flex-col-reverse gap-2 sm:w-auto sm:flex-row sm:items-center">
                {localDb.status === 'ready' ? (
                  <Button
                    type="button"
                    size="sm"
                    className="w-full justify-center whitespace-nowrap sm:w-auto"
                    loading={localDbActionBusy}
                    loadingText="Refreshing…"
                    onClick={async () => {
                      setLocalDbActionBusy(true);
                      setLocalDbActionError(null);
                      try {
                        await localDb.refreshDiagnostics();
                        setLocalDbDialogOpen(false);
                        void runProjectVerification();
                      } catch (err) {
                        setLocalDbActionError(
                          err instanceof Error ? err.message : 'Failed to refresh SQLite.',
                        );
                      } finally {
                        setLocalDbActionBusy(false);
                      }
                    }}
                  >
                    Refresh &amp; verify
                  </Button>
                ) : localDb.status === 'locked' ? (
                  <Button
                    type="button"
                    size="sm"
                    className="w-full justify-center whitespace-nowrap sm:w-auto"
                    loading={localDbActionBusy}
                    loadingText="Unlocking…"
                    disabled={!unlockPassphrase.trim()}
                    onClick={async () => {
                      setLocalDbActionBusy(true);
                      setLocalDbActionError(null);
                      try {
                        await localDb.unlockEncryption(unlockPassphrase);
                        setUnlockPassphrase('');
                        setLocalDbDialogOpen(false);
                        notify({
                          variant: 'success',
                          title: 'Local SQLite unlocked',
                          description: 'Re-running convergence verification with live local records.',
                        });
                        void runProjectVerification();
                      } catch (err) {
                        setLocalDbActionError(
                          err instanceof Error ? err.message : 'Invalid passphrase.',
                        );
                      } finally {
                        setLocalDbActionBusy(false);
                      }
                    }}
                  >
                    Unlock &amp; verify
                  </Button>
                ) : (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      className="w-full justify-center whitespace-nowrap sm:w-auto"
                      disabled={localDbActionBusy}
                      onClick={async () => {
                        setLocalDbActionBusy(true);
                        setLocalDbActionError(null);
                        pendingLocalDbOpenKindRef.current = 'memory';
                        try {
                          await localDb.openDatabase(true);
                          setLocalDbOpenAttempt((n) => n + 1);
                        } catch (err) {
                          pendingLocalDbOpenKindRef.current = null;
                          setLocalDbActionError(
                            err instanceof Error ? err.message : 'Failed to open memory fallback.',
                          );
                        } finally {
                          setLocalDbActionBusy(false);
                        }
                      }}
                    >
                      Memory fallback
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="w-full justify-center whitespace-nowrap sm:w-auto"
                      loading={localDbActionBusy || localDb.status === 'initializing'}
                      loadingText="Opening…"
                      onClick={async () => {
                        setLocalDbActionBusy(true);
                        setLocalDbActionError(null);
                        pendingLocalDbOpenKindRef.current = 'opfs';
                        try {
                          await localDb.openDatabase(false);
                          setLocalDbOpenAttempt((n) => n + 1);
                        } catch (err) {
                          pendingLocalDbOpenKindRef.current = null;
                          setLocalDbActionError(
                            err instanceof Error ? err.message : 'Failed to open local SQLite.',
                          );
                        } finally {
                          setLocalDbActionBusy(false);
                        }
                      }}
                    >
                      Enable OPFS SQLite
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Contextual Lab record editor dialog */}
      <Dialog
        open={editingIndex !== null}
        onOpenChange={(open) => {
          if (!open) setEditingIndex(null);
        }}
      >
        <DialogContent
          title={editingIndex !== null ? `Edit rec-${editingIndex + 1}` : 'Edit record'}
          description="Updates the isolated laboratory replica and recomputes real SHA-256 leaf and Merkle digests."
        >
          <div className="space-y-4">
            <FormField>
              <FieldLabel htmlFor="edit-lab-quantity">
                Quantity (Authoritative:{' '}
                {editingIndex !== null ? INITIAL_LAB_VALUES[editingIndex] : 0})
              </FieldLabel>
              <Input
                id="edit-lab-quantity"
                type="number"
                value={editDraft}
                onChange={(e) => setEditDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleSaveEdit();
                }}
              />
            </FormField>
            <p className="text-xs text-[var(--foreground-muted)]">
              Tip: enter a negative value to verify that{' '}
              <code className="font-mono text-[var(--foreground)]">inv.non-negative-inventory</code>{' '}
              flags domain violations independently of hash comparison.
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" size="sm" onClick={() => setEditingIndex(null)}>
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={handleSaveEdit}>
                Apply &amp; rehash
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}
