import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ReactFlowProvider } from '@xyflow/react';
import { computeDeterministicLayout } from '@synclab/algorithms';
import {
  TOPOLOGY_FORMAT_VERSION,
  type DeviceProfile,
  type TopologyEdge,
  type TopologyGraphProjection,
  type TopologyNode,
  type TopologyNodeKind,
} from '@synclab/core';
import { Badge, Icon, Select, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, cn, type SyncLabIconName } from '@synclab/ui';
import { DocsContent } from '../docs/mdx/DocsContent';
import { Canvas } from '../playground/Canvas';
import { usePresentation } from '../playground/presentation';
import type { Line } from './lab';

type ArchView = 'overview' | 'local-write' | 'sync' | 'storage';

interface PartMeta {
  readonly id: string;
  readonly name: string;
  readonly layer: string;
  readonly kind: TopologyNodeKind;
  readonly column: number;
  readonly icon: SyncLabIconName;
  readonly role: string;
  readonly pkg: string;
  readonly data: string;
  readonly apis: string;
  readonly doc: string;
  readonly detail: string;
  readonly baseStatus: string;
  readonly views: readonly ArchView[];
}

const LAYER_LABELS: Readonly<Partial<Record<TopologyNodeKind, string>>> = {
  'virtual-device': 'Client / SDK',
  'transport-boundary': 'Queue / Network',
  'synchronization-api': 'Engines & API',
  'authoritative-database': 'Databases',
  'realtime-service': 'Signals',
};

const PARTS: readonly PartMeta[] = [
  {
    id: 'app',
    name: 'Application',
    layer: 'Consumer',
    kind: 'virtual-device',
    column: 0,
    icon: 'code',
    role: 'Calls the SDK directly or through a React provider.',
    pkg: 'Consumer app',
    data: 'Domain objects validated by Zod schemas.',
    apis: 'createSyncClient, collection()',
    doc: '/sdk/quick-start',
    detail: 'consumer',
    baseStatus: 'ready',
    views: ['overview', 'local-write', 'sync'],
  },
  {
    id: 'react',
    name: 'React SDK',
    layer: 'Adapter',
    kind: 'virtual-device',
    column: 0,
    icon: 'layers',
    role: 'Subscribes selectively to client state via useSyncExternalStore.',
    pkg: '@synclab/react',
    data: 'Status snapshots, record lists, pending counts.',
    apis: 'SyncProvider, useCollection, useMutation',
    doc: '/sdk/examples#react',
    detail: 'optional',
    baseStatus: 'ready',
    views: ['overview', 'local-write'],
  },
  {
    id: 'sdk',
    name: 'Core SDK',
    layer: 'SDK',
    kind: 'virtual-device',
    column: 1,
    icon: 'package',
    role: 'Coordinates 13-state lifecycle, mutations, sync cycles, and redacted errors.',
    pkg: '@synclab/sdk',
    data: 'Scoped envelopes, manifests, events, errors.',
    apis: 'initialize, start, sync, push, pull, dispose',
    doc: '/sdk/api',
    detail: '13-state',
    baseStatus: 'ready',
    views: ['overview', 'local-write', 'sync', 'storage'],
  },
  {
    id: 'memory',
    name: 'Memory adapter',
    layer: 'Testing',
    kind: 'virtual-device',
    column: 1,
    icon: 'testTube',
    role: 'Non-durable in-memory storage and mock transport for tests and labs only.',
    pkg: '@synclab/sdk/testing',
    data: 'Ephemeral tab-scoped Maps.',
    apis: 'createInMemoryStorageAdapter',
    doc: '/sdk/testing',
    detail: 'ephemeral',
    baseStatus: 'lab_only',
    views: ['overview', 'storage'],
  },
  {
    id: 'mutation',
    name: 'Mutation engine',
    layer: 'Core',
    kind: 'synchronization-api',
    column: 2,
    icon: 'edit',
    role: 'Commits a revision increment and an immutable outbox entry in one transaction.',
    pkg: '@synclab/core',
    data: 'Canonical JSON + SHA-256 fingerprint.',
    apis: 'collection.create / update / remove',
    doc: '/sdk/concepts',
    detail: 'atomic tx',
    baseStatus: 'ready',
    views: ['overview', 'local-write', 'storage'],
  },
  {
    id: 'sqlite',
    name: 'SQLite / OPFS',
    layer: 'Local DB',
    kind: 'authoritative-database',
    column: 2,
    icon: 'database',
    role: 'Persists scoped records, checkpoints, receipts, conflicts, and tombstones.',
    pkg: '@synclab/sqlite-adapter',
    data: 'Local tables + TEMP capacity triggers.',
    apis: 'createNodeSyncClient, createSqliteClient',
    doc: '/sdk/adapters',
    detail: 'durable',
    baseStatus: 'ready',
    views: ['overview', 'local-write', 'storage'],
  },
  {
    id: 'outbox',
    name: 'Outbox queue',
    layer: 'Local DB',
    kind: 'transport-boundary',
    column: 2,
    icon: 'queue',
    role: 'Retains pending operations across restarts; enforces 10,000 ops / 16 MiB cap.',
    pkg: '@synclab/core',
    data: 'Operation IDs, attempts, outcome_unknown state.',
    apis: 'getPendingOperations, getStatus',
    doc: '/sdk/recovery',
    detail: '10k cap',
    baseStatus: 'ready',
    views: ['overview', 'local-write', 'sync', 'storage'],
  },
  {
    id: 'realtime',
    name: 'Realtime',
    layer: 'Signal',
    kind: 'realtime-service',
    column: 3,
    icon: 'activity',
    role: 'Sends untrusted change hints that trigger coalesced pulls (never receipts).',
    pkg: 'Supabase Realtime',
    data: 'Project-scoped INSERT wakeup signal.',
    apis: 'subscribeWakeups',
    doc: '/sdk/examples#node',
    detail: 'hint only',
    baseStatus: 'signal_only',
    views: ['overview', 'sync'],
  },
  {
    id: 'sync',
    name: 'Sync engine',
    layer: 'Core',
    kind: 'synchronization-api',
    column: 3,
    icon: 'syncArrows',
    role: 'Pushes eligible batches, pulls numeric sequences, and reconciles receipts.',
    pkg: '@synclab/core',
    data: 'Batched envelopes, BigInt sequence cursors.',
    apis: 'push, pull, sync',
    doc: '/sdk/protocol',
    detail: 'batch sync',
    baseStatus: 'ready',
    views: ['overview', 'sync'],
  },
  {
    id: 'transport',
    name: 'HTTP transport',
    layer: 'Network',
    kind: 'transport-boundary',
    column: 3,
    icon: 'globe',
    role: 'HTTPS (or loopback) fetch with redirect: "error" and per-client CircuitBreaker.',
    pkg: '@synclab/sdk',
    data: 'Immutable JSON bodies, bearer token header.',
    apis: 'connection: { baseUrl, auth, maxRetries }',
    doc: '/sdk/algorithms',
    detail: 'https',
    baseStatus: 'disconnected',
    views: ['overview', 'sync'],
  },
  {
    id: 'pg',
    name: 'PostgreSQL',
    layer: 'Remote DB',
    kind: 'authoritative-database',
    column: 4,
    icon: 'storage',
    role: 'Authoritative records, receipts, and ordered change_log (69/69 tables RLS).',
    pkg: 'Supabase PG 17',
    data: 'Tenant-scoped rows under Row-Level Security.',
    apis: 'Server repositories',
    doc: '/sdk/readiness',
    detail: '69/69 RLS',
    baseStatus: 'remote',
    views: ['overview', 'sync'],
  },
  {
    id: 'api',
    name: 'Fastify API',
    layer: 'Remote',
    kind: 'synchronization-api',
    column: 4,
    icon: 'shield',
    role: 'Verifies session, membership, active device lock, and RBAC permission.',
    pkg: '@synclab/api',
    data: 'Validated push / pull / bootstrap RPCs.',
    apis: 'Server-side sync gateway',
    doc: '/sdk/security',
    detail: 'auth + rbac',
    baseStatus: 'remote',
    views: ['overview', 'sync'],
  },
];

const PART_MAP = new Map(PARTS.map((p) => [p.id, p]));
const EMPTY_PROFILES = new Map<string, DeviceProfile>();
const PRESENTATION_KEY = 'synclab.sdk.architecture.v1';

interface EdgeSpec {
  readonly source: string;
  readonly target: string;
  readonly label: string;
  readonly relationship: TopologyEdge['relationship'];
  readonly dashed?: boolean;
}

const EDGES: readonly EdgeSpec[] = [
  { source: 'app', target: 'react', label: 'hooks', relationship: 'device-to-transport' },
  { source: 'react', target: 'sdk', label: 'subscribe', relationship: 'device-to-transport' },
  { source: 'app', target: 'sdk', label: 'direct API', relationship: 'device-to-transport' },
  { source: 'sdk', target: 'mutation', label: 'write', relationship: 'device-to-transport' },
  { source: 'mutation', target: 'sqlite', label: 'atomic tx', relationship: 'sync-api-to-database' },
  { source: 'sqlite', target: 'outbox', label: 'enqueue', relationship: 'device-to-transport' },
  { source: 'outbox', target: 'sync', label: 'claim batch', relationship: 'transport-to-sync-api' },
  { source: 'sync', target: 'transport', label: 'push / pull', relationship: 'device-to-transport' },
  {
    source: 'transport',
    target: 'api',
    label: 'https',
    relationship: 'transport-to-sync-api',
    dashed: true,
  },
  {
    source: 'api',
    target: 'pg',
    label: 'authoritative tx',
    relationship: 'sync-api-to-database',
    dashed: true,
  },
  {
    source: 'pg',
    target: 'realtime',
    label: 'wake-up',
    relationship: 'device-to-realtime-service',
    dashed: true,
  },
  {
    source: 'realtime',
    target: 'sync',
    label: 'hint',
    relationship: 'device-to-realtime-service',
    dashed: true,
  },
  {
    source: 'sdk',
    target: 'memory',
    label: 'lab only',
    relationship: 'device-to-transport',
    dashed: true,
  },
];

function ArchitectureInner({
  events,
  durable,
  showBoundaries = false,
}: {
  events: Line[];
  durable: boolean;
  showBoundaries?: boolean;
}) {
  const { prefs, set } = usePresentation(PRESENTATION_KEY);
  const [view, setView] = useState<ArchView>('overview');
  const [selection, setSelection] = useState<string[]>(['sdk']);
  const [lastNodeId, setLastNodeId] = useState<string>('sdk');
  const [expanded, setExpanded] = useState(false);

  const observed = events.some((e) => e.phase === 'operation');

  const visibleParts = useMemo(
    () => PARTS.filter((p) => p.views.includes(view)),
    [view],
  );
  const visibleIds = useMemo(() => new Set(visibleParts.map((p) => p.id)), [visibleParts]);

  const { graph, dashedEdges } = useMemo<{
    graph: TopologyGraphProjection;
    dashedEdges: ReadonlySet<string>;
  }>(() => {
    const positionMap = new Map(prefs.layout.positions.map((p) => [p.id, { x: p.x, y: p.y }]));
    const computed = computeDeterministicLayout(
      visibleParts.map((p) => {
        const saved = positionMap.get(p.id);
        return {
          id: p.id,
          layer: p.column,
          pinned: prefs.layout.mode === 'manual' && saved !== undefined,
          ...(saved ? { position: saved } : {}),
        };
      }),
      prefs.layout.mode,
    );

    const nodes: TopologyNode[] = visibleParts.map((part) => {
      const isObserved =
        observed &&
        (part.id === 'sdk' ||
          (durable
            ? ['mutation', 'sqlite', 'outbox'].includes(part.id)
            : part.id === 'memory'));
      return {
        id: part.id,
        kind: part.kind,
        resourceId: part.id,
        label: part.name,
        layer: part.column,
        position: computed[part.id] ?? { x: part.column * 320, y: 0 },
        pinned: prefs.layout.mode === 'manual',
        hidden: false,
        presentationVersion: TOPOLOGY_FORMAT_VERSION,
        status: isObserved ? 'active' : part.baseStatus,
        metadata: {
          pkg: part.pkg,
          layerLabel: part.layer,
          detail: part.detail,
        },
      };
    });

    const dashed = new Set<string>();
    const edges: TopologyEdge[] = EDGES.filter(
      (e) => visibleIds.has(e.source) && visibleIds.has(e.target),
    ).map((e) => {
      const id = `edge:${e.source}->${e.target}`;
      if (e.dashed) dashed.add(id);
      const isLive =
        observed &&
        ((durable &&
          ['sdk', 'mutation', 'sqlite', 'outbox'].includes(e.source) &&
          ['mutation', 'sqlite', 'outbox'].includes(e.target)) ||
          (!durable && e.source === 'sdk' && e.target === 'memory'));
      return {
        id,
        sourceNodeId: e.source,
        targetNodeId: e.target,
        relationship: e.relationship,
        state: isLive ? 'request_observed' : e.dashed ? 'unknown' : 'enabled',
        label: e.label,
      };
    });

    return {
      graph: {
        workspaceId: 'sdk-docs',
        projectId: 'sdk-architecture',
        nodes,
        edges,
        hiddenNodeIds: [],
        missingResourceIds: [],
      },
      dashedEdges: dashed,
    };
  }, [visibleParts, visibleIds, prefs.layout.mode, prefs.layout.positions, observed, durable]);

  const handleSelect = useCallback((ids: string[]) => {
    setSelection(ids);
    const nodeHit = ids.find((id) => PART_MAP.has(id));
    if (nodeHit) setLastNodeId(nodeHit);
  }, []);

  const handleViewChange = useCallback((next: string) => {
    const nextView = next as ArchView;
    setView(nextView);
    const stillVisible = PARTS.some((p) => p.id === lastNodeId && p.views.includes(nextView));
    if (!stillVisible) {
      setLastNodeId('sdk');
      setSelection(['sdk']);
    }
  }, [lastNodeId]);

  const nodeAppearance = useCallback((node: TopologyNode) => {
    const part = PART_MAP.get(node.id);
    if (!part) return { icon: 'package' as const, subtitle: 'Component' };
    return {
      icon: part.icon,
      subtitle: `${part.layer} · ${part.pkg}`,
      detail: part.detail,
    };
  }, []);

  const selectedEdge = useMemo(() => {
    const hit = selection.find((id) => id.startsWith('edge:'));
    return hit ? graph.edges.find((e) => e.id === hit) ?? null : null;
  }, [selection, graph.edges]);

  const selected =
    (visibleIds.has(lastNodeId) ? PART_MAP.get(lastNodeId) : undefined) ?? PART_MAP.get('sdk');
  if (!selected) return null;

  const connected = EDGES.filter((e) => e.source === selected.id || e.target === selected.id).map(
    (e) => PART_MAP.get(e.source === selected.id ? e.target : e.source)?.name,
  );

  return (
    <section id="architecture" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h2 className="sdk-heading">SDK architecture</h2>
          <p className="sdk-note">Dashed lines mark remote or optional boundaries.</p>
        </div>
        <div className="w-full sm:w-48 sm:shrink-0">
          <Select
            aria-label="Architecture view"
            value={view}
            onValueChange={handleViewChange}
            options={[
              { value: 'overview', label: 'View: Overview' },
              { value: 'local-write', label: 'View: Local write' },
              { value: 'sync', label: 'View: Synchronization' },
              { value: 'storage', label: 'View: Storage' },
            ]}
          />
        </div>
      </div>

      <div
        className={cn(
          expanded
            ? 'fixed inset-0 z-40 flex flex-col bg-[var(--background)] p-2'
            : 'overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]',
        )}
      >
        <div
          className={cn(
            'overflow-hidden',
            expanded
              ? 'flex min-h-0 flex-1 flex-col rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface)]'
              : '',
          )}
        >
          <div
            className="relative overflow-hidden"
            style={{
              height: expanded ? '100%' : 'clamp(380px, 54dvh, 560px)',
              flex: expanded ? 1 : undefined,
            }}
          >
            <Canvas
              graph={graph}
              profiles={EMPTY_PROFILES}
              prefs={prefs}
              set={set}
              selection={selection}
              select={handleSelect}
              fullscreen={expanded}
              expand={() => setExpanded((v) => !v)}
              ariaLabel="SDK architecture canvas"
              flexibleHandles
              layerLabels={LAYER_LABELS}
              nodeAppearance={nodeAppearance}
              dashedEdges={dashedEdges}
            />
          </div>

          <div
            className="space-y-2.5 border-t border-[var(--border)] bg-[var(--card)] p-3.5 text-sm sm:space-y-2 sm:p-4"
            aria-live="polite"
          >
            {selectedEdge ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Icon name="workflow" size={15} className="shrink-0 text-[var(--foreground-muted)]" />
                  <strong className="min-w-0 text-[var(--foreground)]">
                    {PART_MAP.get(selectedEdge.sourceNodeId)?.name ?? selectedEdge.sourceNodeId} →{' '}
                    {PART_MAP.get(selectedEdge.targetNodeId)?.name ?? selectedEdge.targetNodeId}
                  </strong>
                  <Badge size="sm" tone="neutral">
                    {selectedEdge.label}
                  </Badge>
                  {dashedEdges.has(selectedEdge.id) && (
                    <Badge size="sm" tone="warning">
                      remote / optional
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[var(--foreground-muted)]">
                  Relationship: <code className="font-mono">{selectedEdge.relationship}</code>
                </p>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <div className="flex flex-nowrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Icon
                        name={selected.icon}
                        size={15}
                        className="shrink-0 text-[var(--foreground-muted)]"
                      />
                      <strong className="truncate text-[var(--foreground)]">{selected.name}</strong>
                      <Badge size="sm" tone="neutral" className="hidden shrink-0 sm:inline-flex">
                        {selected.pkg}
                      </Badge>
                    </div>
                    <Link
                      className="sdk-example-link shrink-0 whitespace-nowrap text-xs"
                      to={selected.doc}
                    >
                      Open guide <Icon name="arrowRight" size={12} />
                    </Link>
                  </div>
                  <Badge size="sm" tone="neutral" className="w-fit sm:hidden">
                    {selected.pkg}
                  </Badge>
                </div>
                <p className="text-[13px] leading-relaxed text-[var(--foreground-secondary)] sm:text-sm">
                  {selected.role}
                </p>
                <div className="grid gap-1 text-xs leading-relaxed text-[var(--foreground-muted)] sm:flex sm:flex-wrap sm:gap-x-4 sm:gap-y-1">
                  <span className="break-words">
                    <strong>Data:</strong> {selected.data}
                  </span>
                  <span className="break-words">
                    <strong>APIs:</strong> <code className="font-mono">{selected.apis}</code>
                  </span>
                  <span className="break-words">
                    <strong>Connected:</strong> {connected.filter(Boolean).join(', ')}
                  </span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {showBoundaries && (
        <div className="mt-8 space-y-8">
          <DocsContent>
            <h2 id="overview">How the system fits together</h2>
            <p>
              SyncLab separates your application&apos;s user interface from durable local storage
              and remote synchronization. Offline-first does not mean serverless: the local store
              keeps edits fast and available when the network drops, while the backend API and
              PostgreSQL remain authoritative for authentication, permissions, conflict checks, and
              shared state.
            </p>
            <p>
              When a user creates or edits a record, the SDK validates it against your Zod schema
              and writes both the record and an immutable outbox operation inside a single local
              transaction. That means a write is either <strong>locally committed</strong> with its
              upload ticket or rolled back cleanly — never half-saved. When connectivity allows, the
              synchronization engine pushes queued operations, receives receipts, and pulls new
              changes committed by other devices after your last saved checkpoint.
            </p>

            <h2 id="boundaries">Package boundaries</h2>
            <p>
              The root entry point (<code>.</code>) is SSR-safe with zero React, Fastify, or
              Supabase imports and 0 boundary violations. <code>@synclab/sdk</code> depends only on{' '}
              <code>@synclab/algorithms</code>, <code>@synclab/protocol</code>,{' '}
              <code>@synclab/core</code>, <code>@synclab/sqlite-adapter</code>, and{' '}
              <code>zod</code>. Keeping protocol rules and core algorithms framework-independent
              allows the same synchronization engine to run inside browsers, Node.js workers, and
              automated tests. <code>PluginContext</code> is an API boundary, not a JavaScript
              security sandbox.
            </p>

            <h2 id="ownership">Data ownership</h2>
            <p>
              Every piece of state in SyncLab has one clear owner and persistence lifetime so
              recovery never has to guess which copy is authoritative:
            </p>
          </DocsContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Where it lives</TableHead>
                <TableHead>Owner &amp; durability</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>Local records</TableCell>
                <TableCell className="font-mono text-xs">SQLite / OPFS / Memory</TableCell>
                <TableCell>Client replica cache plus pending unacknowledged edits.</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Pending operations</TableCell>
                <TableCell className="font-mono text-xs">Transactional outbox</TableCell>
                <TableCell>Client queue until acknowledged, rejected, or resolved.</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Authoritative records</TableCell>
                <TableCell className="font-mono text-xs">PostgreSQL</TableCell>
                <TableCell>Server source of truth validated under RLS and RBAC.</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Idempotency receipts</TableCell>
                <TableCell className="font-mono text-xs">PostgreSQL</TableCell>
                <TableCell>Server record of processed operation IDs and outcomes.</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Sync checkpoint</TableCell>
                <TableCell className="font-mono text-xs">Local storage</TableCell>
                <TableCell>Last durably applied numeric change-log cursor.</TableCell>
              </TableRow>
              <TableRow>
                <TableCell>Open conflicts</TableCell>
                <TableCell className="font-mono text-xs">Local storage</TableCell>
                <TableCell>Preserved competing versions until resolved manually.</TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <DocsContent>
            <h2 id="trade-offs">Key design trade-offs</h2>
            <ul>
              <li>
                <strong>Manual conflict resolution on persistent replicas:</strong> SyncLab refuses
                to silently enable last-write-wins for durable data because silent overwrites hide
                lost user edits.
              </li>
              <li>
                <strong>At-least-once delivery with idempotency:</strong> Instead of promising
                impossible exactly-once networking, SyncLab persists stable operation identities and
                checks server receipts on retries.
              </li>
              <li>
                <strong>Single writer per SQLite replica:</strong> Limiting a local database file or
                OPFS handle to one writer prevents lock corruption and keeps transaction semantics
                predictable.
              </li>
              <li>
                <strong>Explicit failure over silent fallback:</strong> Missing durable storage
                fails loudly rather than silently switching to temporary memory.
              </li>
            </ul>
            <p>
              Continue to <Link to="/sdk/protocol">Synchronization protocol</Link> to trace each
              message end-to-end, or open <Link to="/sdk/playground">Client lifecycle</Link> to
              experiment with state transitions directly.
            </p>
          </DocsContent>
        </div>
      )}
    </section>
  );
}

export default function Architecture(props: {
  events: Line[];
  durable: boolean;
  showBoundaries?: boolean;
}) {
  return (
    <ReactFlowProvider>
      <ArchitectureInner {...props} />
    </ReactFlowProvider>
  );
}
