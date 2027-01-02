import { useId, useState } from 'react';
import { Link } from 'react-router';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Accordion,
  Badge,
  Button,
  Card,
  CodeBlock,
  Icon,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from '@synclab/ui';
import { DocsCallout } from '../docs/mdx/DocsCallout';
import { DocsContent } from '../docs/mdx/DocsContent';
import { SdkCommandBlock } from './SdkCommandBlock';

interface SyncStage {
  readonly step: string;
  readonly title: string;
  readonly plain: string;
  readonly technical: string;
  readonly api: string;
  readonly layer: 'Client' | 'Network' | 'Server';
}

const SYNC_STAGES: readonly SyncStage[] = [
  {
    step: '01',
    title: 'Local-first mutation',
    plain: 'The user saves a record and sees it immediately without waiting for Wi-Fi.',
    technical: 'Validates payload against the Zod collection schema, checks expectedRevision, and enforces <= 65,536 UTF-8 byte limit.',
    api: 'collection.create / update / remove',
    layer: 'Client',
  },
  {
    step: '02',
    title: 'Atomic record + outbox commit',
    plain: 'The data and its upload ticket save together — never one without the other.',
    technical: 'Computes canonical JSON SHA-256 fingerprint and writes both record and outbox entry inside one SQLite transaction with TEMP trigger capacity checks.',
    api: 'storage.applyAtomicMutation',
    layer: 'Client',
  },
  {
    step: '03',
    title: 'Pending operation scheduling',
    plain: 'The SDK picks the next small batch of waiting edits to upload.',
    technical: 'Claims active ops (pending / outcome_unknown) up to batchSize (default 50, max 100); recovers expired leases before dispatch.',
    api: 'PersistentQueueEngine',
    layer: 'Client',
  },
  {
    step: '04',
    title: 'Protocol & auth validation',
    plain: 'Checks the user is signed in and the destination URL is trusted.',
    technical: 'Requires HTTPS (or localhost HTTP), redirect: "error", valid UUID scope, and bearer token (single refresh attempt on HTTP 401).',
    api: 'HttpSyncTransport / createDispatcher',
    layer: 'Network',
  },
  {
    step: '05',
    title: 'Push request dispatch',
    plain: 'Sends the immutable batch to the API with its original operation IDs.',
    technical: 'Per-client CircuitBreaker gates unhealthy endpoints. Lost push responses transition ops to outcome_unknown instead of blindly replaying.',
    api: 'client.push()',
    layer: 'Network',
  },
  {
    step: '06',
    title: 'Server authorization',
    plain: 'The server verifies who you are and whether this device may edit the project.',
    technical: 'Fastify checks session JWT, workspace membership, RBAC permission, active registered device row lock, and collection schema version.',
    api: 'Fastify sync gateway',
    layer: 'Server',
  },
  {
    step: '07',
    title: 'Authoritative transaction',
    plain: 'The server writes the official copy of the record once and logs the change.',
    technical: 'PostgreSQL commits record, numeric change_log sequence, and idempotency receipt atomically under RLS.',
    api: 'PostgreSQL repository',
    layer: 'Server',
  },
  {
    step: '08',
    title: 'Idempotent receipt',
    plain: 'If you resend the same edit later, the server returns the original receipt instead of duplicating it.',
    technical: 'Checks (operationId, fingerprint); matching replay returns prior receipt, mismatched payload rejects with REVISION_CONFLICT.',
    api: 'transport.lookupReceipt',
    layer: 'Server',
  },
  {
    step: '09',
    title: 'Local acknowledgement',
    plain: 'Your device marks the waiting upload as done once confirmed.',
    technical: 'Updates outbox status to acknowledged, conflicted (preserving conflict evidence), rejected, or outcome_unknown; emits "operation" event.',
    api: 'storage.updateOperationStatus',
    layer: 'Client',
  },
  {
    step: '10',
    title: 'Incremental pull',
    plain: 'Your device asks for only the new changes after its saved bookmark.',
    technical: 'PullSyncEngine validates strictly increasing BigInt sequences (numeric ORDER BY) across up to maxPages (default 5, max 20).',
    api: 'client.pull()',
    layer: 'Network',
  },
  {
    step: '11',
    title: 'Durable page application',
    plain: 'Incoming changes are checked and written cleanly without overwriting open local conflicts.',
    technical: 'Validates Zod schema per change; preserves local conflicting edits for manual resolution. Expired cursors trigger bounded snapshot recovery (<= 10,000 rows).',
    api: 'storage.applyPage / SnapshotBootstrapEngine',
    layer: 'Client',
  },
  {
    step: '12',
    title: 'Checkpoint advancement',
    plain: 'Updates the bookmark in the same transaction as the new records.',
    technical: 'Commits nextCursor atomically with page rows; emits "change" events so subscribed UI refreshes immediately.',
    api: 'storage.setCheckpoint',
    layer: 'Client',
  },
];

export function ProtocolSequenceGuide() {
  const [activeIdx, setActiveIdx] = useState(0);
  const current = SYNC_STAGES[activeIdx] ?? SYNC_STAGES[0];
  if (!current) return null;

  return (
    <div className="space-y-6">
      <DocsContent>
        <h2 id="guarantee">At-least-once delivery with idempotency</h2>
        <p>
          Networks drop packets and duplicate retries, so SyncLab never claims{' '}
          <em>exactly-once network delivery</em>. Instead, every mutation passes through 12 ordered
          stages using immutable operation IDs and transactional receipts so retries produce at most
          one authoritative effect.
        </p>
      </DocsContent>

      <section id="pipeline" className="min-w-0 space-y-3">
        <div className="flex flex-nowrap items-center justify-between gap-2">
          <h2 className="sdk-heading min-w-0 truncate">12-stage synchronization pipeline</h2>
          <Badge size="sm" tone="info" className="shrink-0">
            {current.step} · {current.layer}
          </Badge>
        </div>

        {/* Mobile compact stage selector */}
        <div className="sm:hidden">
          <Select
            aria-label="Synchronization stage"
            value={String(activeIdx)}
            onValueChange={(v) => setActiveIdx(Number(v))}
            options={SYNC_STAGES.map((stage, i) => ({
              value: String(i),
              label: `${stage.step}. ${stage.title}`,
            }))}
          />
        </div>

        {/* Desktop stage selector grid */}
        <div className="hidden gap-1.5 sm:grid sm:grid-cols-2 lg:grid-cols-3">
          {SYNC_STAGES.map((stage, i) => (
            <button
              key={stage.step}
              type="button"
              onClick={() => setActiveIdx(i)}
              className={cn(
                'flex cursor-pointer items-center gap-2.5 rounded-[var(--radius-navigation)] border px-3 py-2 text-left text-xs transition-colors',
                i === activeIdx
                  ? 'border-[var(--interactive-outline)] bg-[var(--selected-background)] font-bold text-[var(--interactive-foreground)]'
                  : 'border-[var(--border)] bg-[var(--card)] text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]',
              )}
            >
              <span className="font-mono opacity-70">{stage.step}</span>
              <span className="truncate">{stage.title}</span>
            </button>
          ))}
        </div>

        <Card className="space-y-3 p-4 sm:p-6" aria-live="polite">
          <div className="flex flex-nowrap items-center justify-between gap-2">
            <h3 className="min-w-0 truncate text-base font-bold text-[var(--foreground)]">
              {current.step}. {current.title}
            </h3>
            <Badge size="sm" tone={current.layer === 'Server' ? 'success' : 'neutral'} className="shrink-0">
              {current.layer}
            </Badge>
          </div>
          <p className="text-sm leading-relaxed text-[var(--foreground)]">{current.plain}</p>
          <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
            <strong>Engineering details:</strong> {current.technical}
          </p>
          <p className="font-mono text-xs text-[var(--foreground-muted)] break-words">
            <strong>API / Module:</strong> {current.api}
          </p>
          <div className="flex items-center justify-between pt-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={activeIdx === 0}
              onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
            >
              <Icon name="arrowLeft" size={14} /> Previous
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={activeIdx === SYNC_STAGES.length - 1}
              onClick={() => setActiveIdx((i) => Math.min(SYNC_STAGES.length - 1, i + 1))}
            >
              Next <Icon name="arrowRight" size={14} />
            </Button>
          </div>
        </Card>
      </section>

      <DocsContent>
        <h2 id="push-pull">Understanding push and pull</h2>
        <p>
          Synchronization runs as two separate, ordered directions so each failure can be reasoned
          about cleanly. <strong>Push</strong> sends your device&apos;s queued mutations upstream
          and only marks an entry finished once the server confirms an outcome (acknowledged,
          conflicted, or rejected). <strong>Pull</strong> asks the server for every committed change
          after your last saved checkpoint and writes each page locally before advancing that
          checkpoint.
        </p>

        <h2 id="idempotency">Why lost responses do not duplicate writes</h2>
        <p>
          Four distinct moments happen during a single remote write: the request reaches the server,
          the database transaction commits, the HTTP response travels back, and the client records
          its local acknowledgement. A timeout or dropped connection can happen <em>after</em> the
          server commits but <em>before</em> the client knows.
        </p>
        <p>
          To handle this safely, SyncLab stamps every mutation with a permanent{' '}
          <code>operationId</code> and canonical payload <code>fingerprint</code> before sending it.
          If the response is lost, the entry stays in <code>outcome_unknown</code>. On the next
          retry, the client queries <code>transport.lookupReceipt()</code> first — recovering the
          original acknowledgement without running the mutation twice. Reusing the same ID with a
          different payload is rejected as a conflict instead of silently ignored.
        </p>

        <h2 id="checkpoints">Checkpoints and snapshot recovery</h2>
        <p>
          A checkpoint is simply a numeric bookmark pointing to the last server change-log sequence
          your device has safely written to local storage. Because SyncLab applies each pulled page
          and advances the checkpoint together inside one local transaction, crashing halfway
          through a pull leaves the old checkpoint intact — so the next pull resumes cleanly with
          no skipped records.
        </p>
        <p>
          If a device stays offline long enough that its saved checkpoint expires on the server, the
          protocol triggers a bounded snapshot bootstrap (currently up to 10,000 rows on a stable
          project boundary) before resuming normal incremental pulls.
        </p>

        <h2 id="bounds">Protocol bounds &amp; realtime signals</h2>
        <ul>
          <li>
            <strong>Push batching:</strong> Default <code>batchSize</code> is 50 operations (max
            100). Lost push responses transition entries to <code>outcome_unknown</code> for
            receipt lookup via <code>transport.lookupReceipt()</code>.
          </li>
          <li>
            <strong>Pull pagination &amp; snapshots:</strong> Up to <code>maxPages</code> (default
            5, max 20) incremental pages per cycle. Expired cursors fall back to bounded snapshot
            recovery (up to 10,000 rows).
          </li>
          <li>
            <strong>Realtime wakeups:</strong> Events only trigger coalesced pull requests
            (150 ms debounce) — they never bypass the authoritative pull protocol or advance
            checkpoints directly.
          </li>
        </ul>
        <p>
          Try these mechanics live in <Link to="/sdk/offline-sync">Offline synchronization</Link> and{' '}
          <Link to="/sdk/recovery">Crash recovery</Link>.
        </p>
      </DocsContent>
    </div>
  );
}

const CONFIG_OPTIONS = [
  ['workspaceId', 'string', 'Required (UUID for SQLite)', 'Tenant workspace identifier bound to the client scope.'],
  ['projectId', 'string', 'Required (UUID for SQLite)', 'Project stream identifier; never changes after initialization.'],
  ['replicaId', 'string', 'Required (UUID for SQLite)', 'Registered device/replica identity (matches safe ID pattern).'],
  ['accountId', 'string | null', 'Optional (UUID for SQLite)', 'Signed-in user ID. Identity changes trigger client.dispose().'],
  ['collections', 'readonly CollectionDefinition[]', 'Required (non-empty)', 'Zod schemas, schemaVersion (1..1000), and conflictPolicy.'],
  ['batchSize', 'number', '50 (valid 1..100)', 'Operations per push batch and rows per pull page.'],
  ['maxPages', 'number', '5 (valid 1..20)', 'Maximum incremental pull pages per sync cycle.'],
  ['timeoutMs', 'number', '30,000 (valid 100..60,000)', 'Overall deadline for a single sync/push/pull cycle.'],
  ['maxQueryLimit', 'number', '100 (valid 1..500)', 'Maximum records returned per collection.list() call.'],
  ['requiredCapabilities', 'readonly (keyof AdapterCapabilities)[]', 'Optional', 'Fails with STORAGE_CAPABILITY_MISSING instead of falling back.'],
  ['plugins', 'readonly SyncPlugin[]', 'Optional', 'Local plugins ordered by Kahn topological sort.'],
  ['subscribeWakeups', '(notify) => () => void', 'Optional', 'Attaches coalesced Realtime pull triggers (150 ms debounce).'],
] as const;

export function ConfigurationReferenceGuide() {
  return (
    <div className="space-y-6">
      <section id="options" className="space-y-3">
        <h2 className="sdk-heading">SyncClientConfig options</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Option</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Default / Bounds</TableHead>
              <TableHead>Description</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {CONFIG_OPTIONS.map(([name, type, def, desc]) => (
              <TableRow key={name}>
                <TableCell className="font-mono text-xs font-bold whitespace-nowrap">{name}</TableCell>
                <TableCell className="font-mono text-xs whitespace-normal">{type}</TableCell>
                <TableCell className="text-xs whitespace-normal">{def}</TableCell>
                <TableCell className="whitespace-normal">{desc}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section id="contracts" className="space-y-3">
        <h2 className="sdk-heading">Adapter &amp; plugin contracts</h2>
        <CodeBlock
          language="ts"
          filename="contracts.ts"
          defaultWrap
          showLineNumbers={false}
          code={`// Core exported interfaces from @synclab/sdk
interface AdapterCapabilities {
  readonly durablePersistence: boolean;
  readonly atomicTransactions: boolean;
  readonly crossCollectionTransactions: boolean;
  readonly workerIsolation: boolean;
  readonly multiInstanceOwnership: boolean;
  readonly indexedQueries: boolean;
  readonly integrityVerification: boolean;
  readonly storageSizeObservation: boolean;
}

// Required on createSqliteClient / createNodeSyncClient:
// - UUIDs for accountId, workspaceId, projectId, replicaId, collectionIds
// - conflictPolicy: 'manual' on every collection
// - connection.maxRetries: default 1 (valid 0..3)`}
        />
      </section>

      <DocsContent>
        <h2 id="storage-contract">Storage adapter contract</h2>
        <p>
          Implement <code>SdkStorageAdapter</code> to persist records, pending outbox entries, sync
          checkpoints, and conflict records. <code>applyAtomicMutation</code> must commit the local
          record and its outbox operation in one transaction, returning{' '}
          <code>&#123; duplicate: true &#125;</code> on matching repeat{' '}
          <code>operationId</code> values. See <Link to="/sdk/adapters">Storage adapters</Link>.
        </p>

        <h2 id="transport-contract">Transport adapter contract</h2>
        <p>
          Implement <code>SdkTransportAdapter</code> with <code>push()</code>, <code>pull()</code>,
          and optional <code>lookupReceipt()</code>. Returning receipts from{' '}
          <code>lookupReceipt()</code> allows safe recovery after dropped HTTP responses without
          re-applying mutations. See <Link to="/sdk/recovery">Crash recovery</Link> and{' '}
          <Link to="/sdk/api">Client API</Link>.
        </p>
      </DocsContent>
    </div>
  );
}

const SECURITY_CONTROLS = [
  ['TM-229', 'Cross-account response bleed', 'auth.subscribe() disposes client and cancels in-flight sync on identity change or sign-out.'],
  ['TM-230', 'Silent durable → memory fallback', 'requiredCapabilities throws STORAGE_CAPABILITY_MISSING; memory adapter isolated in /testing.'],
  ['TM-231', 'Duplicate writes on lost ACK', 'Network failures mark pending ops outcome_unknown preserving immutable operationId.'],
  ['TM-232', 'Credential or SQL leakage in errors', 'SdkError v1 allowlists safeDetails (numeric issueCount only) and UUID correlationId.'],
  ['TM-233', 'Global singleton state leak', 'Zero mutable module-level client state; verified by fast-check property tests.'],
  ['TM-234', 'Plugin cycle or listener crash', 'Iterative 3-color DFS detects cycles; listener exceptions are caught and isolated.'],
  ['TM-235', 'Server code in browser bundle', 'check:boundaries verifies root . imports zero node:*, React, Fastify, or Supabase.'],
  ['TM-236', 'Accidental publish or secret leak', 'private: true, files: ["dist", "README.md"], verified 50-file SDK tarball.'],
] as const;

function SecurityBoundariesIsometricSvg() {
  const uid = useId();
  return (
    <figure className="m-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3 sm:p-5">
      <svg
        role="img"
        aria-labelledby={`${uid}-t ${uid}-d`}
        viewBox="0 0 700 186"
        className="h-auto w-full select-none"
      >
        <title id={`${uid}-t`}>SyncLab security trust boundaries</title>
        <desc id={`${uid}-d`}>
          Client and unencrypted local disk communicate over HTTPS and bearer JWT to the Fastify
          Sync API enforcing RBAC and scope validation, backed by PostgreSQL with 69/69 RLS tables
          enabled.
        </desc>
        <defs>
          <linearGradient id={`${uid}-amber`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--warning-foreground)" stopOpacity="0.2" />
            <stop offset="100%" stopColor="var(--sidebar)" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id={`${uid}-blue`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--interactive-outline)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--sidebar)" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id={`${uid}-green`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--success-foreground)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--sidebar)" stopOpacity="0.95" />
          </linearGradient>
          <marker id={`${uid}-arr`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
            <path d="M0,1 L9,5 L0,9 z" fill="var(--border-strong)" />
          </marker>
          <filter id={`${uid}-sh`} x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        {/* Subtle floor guideline */}
        <line x1="24" y1="138" x2="676" y2="138" stroke="var(--border)" strokeWidth="0.7" strokeDasharray="3 5" opacity="0.5" />

        {/* Trust boundary vertical divider */}
        <line x1="176" y1="14" x2="176" y2="164" stroke="var(--warning-border)" strokeWidth="1" strokeDasharray="4 4" opacity="0.6" />
        <text x="176" y="12" textAnchor="middle" fontSize="8.5" fontFamily="var(--font-mono)" fill="var(--warning-foreground)">
          trust boundary
        </text>

        {/* Isometric connection paths */}
        <line x1="134" y1="84" x2="210" y2="84" stroke="var(--border-strong)" strokeWidth="1.5" strokeDasharray="4 3" markerEnd={`url(#${uid}-arr)`} />
        <line x1="312" y1="84" x2="386" y2="84" stroke="var(--border-strong)" strokeWidth="1.5" markerEnd={`url(#${uid}-arr)`} />
        <line x1="494" y1="84" x2="554" y2="84" stroke="var(--border-strong)" strokeWidth="1.5" markerEnd={`url(#${uid}-arr)`} />

        {/* 1. CLIENT & LOCAL DISK — Isometric Layered Device Slab */}
        <g>
          <ellipse cx="86" cy="130" rx="46" ry="11" fill="var(--foreground)" opacity="0.11" filter={`url(#${uid}-sh)`} />
          {/* Lower disk slab */}
          <polygon points="86,84 134,102 86,120 38,102" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1.05" strokeLinejoin="round" />
          <polygon points="38,102 86,120 86,129 38,111" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.05" strokeLinejoin="round" />
          <polygon points="86,120 134,102 134,111 86,129" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.05" strokeLinejoin="round" />
          {/* Upper client device slab */}
          <polygon points="86,44 134,62 86,80 38,62" fill={`url(#${uid}-amber)`} stroke="var(--warning-border)" strokeWidth="1.25" strokeLinejoin="round" />
          <polygon points="38,62 86,80 86,98 38,80" fill="var(--card)" stroke="var(--warning-border)" strokeWidth="1.15" strokeLinejoin="round" />
          <polygon points="86,80 134,62 134,80 86,98" fill="var(--surface-elevated)" stroke="var(--warning-border)" strokeWidth="1.15" strokeLinejoin="round" />
          <circle cx="86" cy="62" r="3" fill="var(--warning-foreground)" />
          <text x="86" y="150" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--foreground)">
            Client &amp; disk
          </text>
          <text x="86" y="164" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--warning-foreground)">
            unencrypted
          </text>
        </g>

        {/* 2. TRANSPORT — Isometric Tunnel Prism + Lock */}
        <g>
          <ellipse cx="262" cy="130" rx="44" ry="10" fill="var(--foreground)" opacity="0.1" filter={`url(#${uid}-sh)`} />
          <polygon points="262,48 310,66 262,84 214,66" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1.2" strokeLinejoin="round" />
          <polygon points="214,66 262,84 262,118 214,100" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.15" strokeLinejoin="round" />
          <polygon points="262,84 310,66 310,100 262,118" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.15" strokeLinejoin="round" />
          {/* Minimal padlock emblem on top face */}
          <rect x="255" y="64" width="14" height="9" rx="2" fill="none" stroke="var(--foreground)" strokeWidth="1.2" />
          <path d="M258,64 v-3 a4,4 0 0 1 8,0 v3" fill="none" stroke="var(--foreground)" strokeWidth="1.2" />
          <text x="262" y="150" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--foreground)">
            Transport
          </text>
          <text x="262" y="164" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
            HTTPS + JWT
          </text>
        </g>

        {/* 3. SYNC API — Stacked Isometric Gateway Layers */}
        <g>
          <ellipse cx="440" cy="130" rx="48" ry="11" fill="var(--foreground)" opacity="0.12" filter={`url(#${uid}-sh)`} />
          {/* Lower RBAC layer */}
          <polygon points="440,84 490,102 440,120 390,102" fill="var(--sidebar)" stroke="var(--interactive-outline)" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="390,102 440,120 440,128 390,110" fill="var(--card)" stroke="var(--interactive-outline)" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="440,120 490,102 490,110 440,128" fill="var(--surface-elevated)" stroke="var(--interactive-outline)" strokeWidth="1.1" strokeLinejoin="round" />
          {/* Middle scope layer */}
          <polygon points="440,62 490,80 440,98 390,80" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="390,80 440,98 440,105 390,87" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1" strokeLinejoin="round" />
          <polygon points="440,98 490,80 490,87 440,105" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1" strokeLinejoin="round" />
          {/* Top API gateway slab */}
          <polygon points="440,38 490,56 440,74 390,56" fill={`url(#${uid}-blue)`} stroke="var(--interactive-outline)" strokeWidth="1.25" strokeLinejoin="round" />
          <polygon points="390,56 440,74 440,82 390,64" fill="var(--card)" stroke="var(--interactive-outline)" strokeWidth="1.15" strokeLinejoin="round" />
          <polygon points="440,74 490,56 490,64 440,82" fill="var(--surface-elevated)" stroke="var(--interactive-outline)" strokeWidth="1.15" strokeLinejoin="round" />
          <circle cx="440" cy="56" r="3" fill="var(--interactive-outline)" />
          <text x="440" y="150" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--foreground)">
            Sync API
          </text>
          <text x="440" y="164" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--interactive-foreground)">
            RBAC + scope
          </text>
        </g>

        {/* 4. POSTGRESQL — Isometric 3D Database Cylinder */}
        <g>
          <ellipse cx="608" cy="130" rx="50" ry="12" fill="var(--foreground)" opacity="0.12" filter={`url(#${uid}-sh)`} />
          <path d="M558,58 v56 a50,14 0 0 0 100,0 v-56" fill="var(--card)" stroke="var(--success-foreground)" strokeWidth="1.25" />
          <path d="M558,76 a50,14 0 0 0 100,0" fill="none" stroke="var(--border-strong)" strokeWidth="1" opacity="0.7" />
          <path d="M558,95 a50,14 0 0 0 100,0" fill="none" stroke="var(--border-strong)" strokeWidth="1" opacity="0.7" />
          <ellipse cx="608" cy="58" rx="50" ry="14" fill={`url(#${uid}-green)`} stroke="var(--success-foreground)" strokeWidth="1.3" />
          {/* Shield emblem centered on top */}
          <path d="M608,49 l8,3 v5 c0,5 -3.5,8 -8,10 c-4.5,-2 -8,-5 -8,-10 v-5 z" fill="var(--card)" stroke="var(--success-foreground)" strokeWidth="1.2" />
          <polyline points="604.5,58 607,60.5 612,55.5" fill="none" stroke="var(--success-foreground)" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          <text x="608" y="150" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--foreground)">
            PostgreSQL
          </text>
          <text x="608" y="164" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--success-foreground)">
            69/69 RLS
          </text>
        </g>
      </svg>
    </figure>
  );
}

export function SecurityGuide() {
  return (
    <div className="space-y-6">
      <DocsCallout type="warning" title="Local storage is unencrypted">
        <p>
          <code>@synclab/sdk/node</code> and <code>@synclab/sdk/sqlite</code> do not currently
          encrypt SQLite database files on disk. Store replica directories in private OS paths and
          never place service-role keys in client code.
        </p>
      </DocsCallout>
      <section id="boundaries" className="space-y-3">
        <h2 className="sdk-heading">Trust boundaries</h2>
        <SecurityBoundariesIsometricSvg />
      </section>
      <section id="threats" className="space-y-3">
        <h2 className="sdk-heading">Threat controls (TM-229 – TM-236)</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>ID</TableHead>
              <TableHead>Threat</TableHead>
              <TableHead>Implemented Control</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {SECURITY_CONTROLS.map(([id, threat, control]) => (
              <TableRow key={id}>
                <TableCell className="font-mono text-xs whitespace-nowrap">{id}</TableCell>
                <TableCell className="font-medium whitespace-normal">{threat}</TableCell>
                <TableCell className="whitespace-normal">{control}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <DocsContent>
        <h2 id="auth-model">Authentication &amp; session lifecycle</h2>
        <p>
          Every remote sync call attaches a bearer token retrieved through your{' '}
          <code>SdkAuthProvider</code>. If the API responds with HTTP <code>401</code>, the client
          attempts at most one token refresh before failing with <code>AUTHENTICATION_REQUIRED</code>.
          When the signed-in account changes or signs out, the SDK cancels in-flight sync work,
          disposes the client, and fences late responses so data from one account can never leak
          into another session.
        </p>

        <h2 id="local-storage">Local storage protection</h2>
        <p>
          Understand the difference between <strong>origin isolation</strong>,{' '}
          <strong>transport encryption</strong>, and <strong>encryption at rest</strong>. HTTPS
          protects data while it travels across the network, and browser origin policies isolate
          OPFS storage from unrelated websites. However, neither encrypts the SQLite file itself —
          anyone with direct access to a device&apos;s user profile or filesystem can inspect
          unencrypted local data.
        </p>

        <h2 id="database">Database &amp; transport hardening</h2>
        <ul>
          <li>
            <strong>Row-Level Security:</strong> Live read-only check on <code>2027-01-02</code>{' '}
            confirmed <strong>69/69</strong> <code>public</code> tables have RLS enabled.
          </li>
          <li>
            <strong>Transport:</strong> <code>createSqliteClient</code> permits only{' '}
            <code>https:</code> (or loopback <code>http:</code> for local tests), blocks URL
            credentials/query/hash, and enforces <code>redirect: &apos;error&apos;</code>.
          </li>
          <li>
            <strong>Trust boundary:</strong> <code>PluginContext</code> is an API boundary, not a
            JavaScript security sandbox.
          </li>
        </ul>

        <h2 id="responsibilities">Host application responsibilities</h2>
        <p>
          SyncLab enforces client scoping, schema validation, and structured error redaction, but
          production security also depends on your deployment. Always keep service-role keys
          strictly server-side, store Node.js SQLite directories in private OS paths, enforce
          server-side RBAC on every route, and perform an independent security review before
          handling regulated or sensitive production data.
        </p>
      </DocsContent>
    </div>
  );
}

export function TestingGuide() {
  return (
    <div className="space-y-6">
      <DocsContent>
        <p>
          Verify local writes, atomic outbox commits, synchronization cycles, and recovery paths
          against isolated fixtures before connecting production data.
        </p>
        <h2 id="strategy">Testing strategy</h2>
      </DocsContent>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Layer</TableHead>
            <TableHead>Tooling</TableHead>
            <TableHead>What it verifies</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>SDK unit &amp; property</TableCell>
            <TableCell className="font-mono text-xs">Vitest</TableCell>
            <TableCell>Lifecycle transitions, scoping, retries, and disposal.</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Storage conformance</TableCell>
            <TableCell className="font-mono text-xs">@synclab/sdk/testing</TableCell>
            <TableCell>Atomic writes, duplicate op IDs, checkpoints, tombstones.</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>Fault injection</TableCell>
            <TableCell className="font-mono text-xs">createMockTransportAdapter</TableCell>
            <TableCell>Offline blackouts, outcome_unknown, deterministic conflicts.</TableCell>
          </TableRow>
          <TableRow>
            <TableCell>UI &amp; accessibility</TableCell>
            <TableCell className="font-mono text-xs">RTL + axe-core</TableCell>
            <TableCell>Interactive playgrounds, keyboard navigation, ARIA compliance.</TableCell>
          </TableRow>
        </TableBody>
      </Table>
      <DocsContent>
        <h2 id="conformance">Adapter conformance harness</h2>
        <p>
          Validate any custom <code>SdkStorageAdapter</code> implementation using the exported
          conformance suite from <code>@synclab/sdk/testing</code>. It tests initialization,
          integrity, atomic CRUD, duplicate <code>operationId</code> idempotency, checkpoint
          persistence, and tombstone filtering.
        </p>
      </DocsContent>
      <CodeBlock
        filename="adapter.test.ts"
        language="ts"
        defaultWrap
        code={`import { expect, it } from 'vitest';
import {
  createInMemoryStorageAdapter,
  runStorageAdapterConformanceSuite,
} from '@synclab/sdk/testing';

it('satisfies SyncLab storage adapter contracts', async () => {
  const result = await runStorageAdapterConformanceSuite(
    'in-memory',
    createInMemoryStorageAdapter,
  );
  expect(result.failed).toEqual([]);
  expect(result.passed).toBe(3);
});`}
      />
      <DocsContent>
        <h2 id="fault-mocks">Testing network failures &amp; conflicts</h2>
        <p>
          <code>createMockTransportAdapter</code> accepts deterministic fault options without
          hitting a live server.
        </p>
      </DocsContent>
      <CodeBlock
        filename="sync-faults.test.ts"
        language="ts"
        defaultWrap
        code={`import { createMockTransportAdapter } from '@synclab/sdk/testing';

// Simulate network blackout (verifies outcome_unknown preservation)
const offlineTransport = createMockTransportAdapter({ failPush: true });

// Inject deterministic conflict on a specific record ID
const conflictTransport = createMockTransportAdapter({
  injectConflictForRecordId: 'task-conflict',
});`}
      />
      <DocsContent>
        <h2 id="commands">Verification commands</h2>
      </DocsContent>
      <SdkCommandBlock
        title="SDK, React, and CLI test suites"
        command="pnpm --filter @synclab/sdk --filter @synclab/react --filter @synclab/cli test"
      />
      <SdkCommandBlock
        title="SDK Explorer UI & accessibility tests"
        command="pnpm --filter @synclab/web exec vitest run sdk-explorer"
      />
      <SdkCommandBlock
        title="Static governance gates"
        command="pnpm check:gates"
      />
      <DocsContent>
        <h2 id="evidence">Test evidence and readiness</h2>
        <p>
          Unit tests alone do not establish production readiness. Review the current verified
          integration checks, blocked hosted tests, and known limits on the{' '}
          <Link to="/sdk/readiness">Release readiness</Link> page.
        </p>
      </DocsContent>
    </div>
  );
}

const FAQ_ITEMS = [
  [
    'Why does npm install @synclab/sdk fail?',
    'The package is currently private (0.1.0-alpha.1, unpublished). Use workspace:* inside this monorepo or pack local tarballs with pnpm exec node scripts/verify-sdk-consumer.mjs --starter.',
  ],
  [
    'Why did createSqliteClient throw CONFIGURATION_INVALID?',
    'Persistent SQLite clients require valid UUIDs for accountId, workspaceId, projectId, replicaId, and every collectionIds entry, plus conflictPolicy: "manual" on all collections.',
  ],
  [
    'How do I recover safely from OUTCOME_UNKNOWN?',
    'Never regenerate a new operationId. Keep the same SQLite database and retry push()/sync() — the SDK looks up the existing receipt or replays idempotently.',
  ],
  [
    'Why did a concurrent edit return REVISION_CONFLICT instead of auto-merging?',
    'Persistent SQLite replicas enforce conflictPolicy: "manual" so user edits are never silently overwritten. Inspect competing versions with client.conflicts.list() and resolve explicitly via client.conflicts.resolve().',
  ],
  [
    'Why does getPendingOperations() show acknowledged operations in SQLite?',
    'The SQLite view retains acknowledged history for receipt inspection (up to 500 per page). Always read getStatus().pendingCount for active unsynced operations.',
  ],
  [
    'Why is Browser OPFS disabled or throwing STORAGE_UNAVAILABLE?',
    'OPFS requires a dedicated worker, Web Locks, and synchronous file handles (not supported on Windows WebKit 26). Close other tabs using the lab, or explicitly choose temporary Memory mode.',
  ],
  [
    'How do I verify my local workspace before integrating?',
    'Run pnpm --filter @synclab/sdk test and pnpm check:gates from the repository root. See Command reference for all verified commands.',
  ],
] as const;

export function TroubleshootingGuide() {
  const [query, setQuery] = useState('');
  const filteredFaq = FAQ_ITEMS.filter(([q, a]) =>
    (q + ' ' + a).toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div className="min-w-0 space-y-6">
      <DocsContent>
        <p>
          Diagnose common installation, lifecycle, storage, conflict, and recovery errors across{' '}
          <code>@synclab/sdk</code>. For individual error codes, check{' '}
          <Link to="/sdk/errors">Error handling</Link>.
        </p>
      </DocsContent>

      <section id="faq" className="min-w-0 space-y-3">
        <h2 className="sdk-heading">Common issues &amp; FAQ</h2>
        <Input
          aria-label="Search troubleshooting FAQ"
          placeholder="Search issues (e.g. OPFS, OUTCOME_UNKNOWN, UUID)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="sdk-reference-list divide-y divide-[var(--border)]">
          {filteredFaq.map(([q, a]) => (
            <Accordion key={q} title={q}>
              <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">{a}</p>
            </Accordion>
          ))}
          {!filteredFaq.length && (
            <p className="sdk-note py-3" role="status">
              No FAQ entries match your search.
            </p>
          )}
        </div>
      </section>

      <section id="known-limits" className="space-y-3">
        <h2 className="sdk-heading">Known limitations</h2>
        <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-[var(--foreground-secondary)]">
          <li>Use one writer per SQLite replica; multi-process Node ownership is unsupported.</li>
          <li>Local SQLite database files are not encrypted by the SDK.</li>
          <li>Snapshot recovery supports up to 10,000 rows on a stable project boundary.</li>
          <li>Persistent conflict resolution is manual-only (CRDTs are algorithm re-exports).</li>
          <li>Physical disk exhaustion, multi-day offline soak, mobile devices, and Google OAuth hosted verification remain pending.</li>
        </ul>
        <div className="flex flex-wrap gap-2 pt-1">
          <Button asChild size="sm" variant="secondary" className="w-full sm:w-auto">
            <Link to="/sdk/readiness">
              Open full readiness report <Icon name="arrowRight" size={14} />
            </Link>
          </Button>
        </div>
      </section>
    </div>
  );
}

const LATENCY_DATA = [
  { size: '100 ops', p50: 2.336, p95: 3.175, p99: 5.882 },
  { size: '1,000 ops', p50: 1.553, p95: 3.043, p99: 5.578 },
  { size: '10,000 ops', p50: 2.331, p95: 10.61, p99: 38.747 },
];

/**
 * Recharts latency profile plotting exact 2027-01-02 measure.mjs durable SQLite timings.
 */
export function BenchmarksLatencyChart() {
  const gradP95 = useId();
  const gradP50 = useId();
  return (
    <Card className="space-y-3 p-5">
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <h3 className="min-w-0 truncate text-sm font-bold text-[var(--foreground)]">
          SQLite write latency profile (Node 24, ms)
        </h3>
        <Badge size="sm" tone="neutral" className="hidden shrink-0 sm:inline-flex">
          measure.mjs · 2027-01-02
        </Badge>
      </div>
      <div className="h-56 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={LATENCY_DATA} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
            <defs>
              <linearGradient id={gradP95} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--interactive-outline)" stopOpacity={0.28} />
                <stop offset="95%" stopColor="var(--interactive-outline)" stopOpacity={0.02} />
              </linearGradient>
              <linearGradient id={gradP50} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor="var(--success-foreground)" stopOpacity={0.24} />
                <stop offset="95%" stopColor="var(--success-foreground)" stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="size"
              tick={{ fill: 'var(--foreground-muted)', fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: 'var(--foreground-muted)', fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <RechartsTooltip
              contentStyle={{
                background: 'var(--card)',
                borderColor: 'var(--border)',
                borderRadius: '12px',
                fontSize: '12px',
              }}
            />
            <Area
              type="monotone"
              dataKey="p95"
              name="p95 (ms)"
              stroke="var(--interactive-outline)"
              strokeWidth={2}
              fill={`url(#${gradP95})`}
            />
            <Area
              type="monotone"
              dataKey="p50"
              name="p50 (ms)"
              stroke="var(--success-foreground)"
              strokeWidth={2}
              fill={`url(#${gradP50})`}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Card>
  );
}
