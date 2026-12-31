import { Link } from 'react-router';
import { SDK_VERSION } from '@synclab/sdk';
import {
  Accordion,
  CodeBlock,
  CodeWorkspace,
  Icon,
  InlineCode,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TerminalBlock,
  useToast,
} from '@synclab/ui';
import { DOCS_CHANGELOG_URL, DOCS_GITHUB_REPO, getDocsNeighbors } from '../docs-registry';
import { DocsPagination } from '../DocsPagination';
import { DocsCallout } from '../mdx/DocsCallout';
import { DocsContent } from '../mdx/DocsContent';
import { DocsFile, DocsFileTree, DocsFolder } from '../mdx/DocsFileTree';
import { DocsLinkCard } from '../mdx/DocsLinkCard';
import { DocsStep, DocsSteps } from '../mdx/DocsSteps';
import { docsMdxComponents } from '../mdx/mdx-components';

const {
  table: MdxTable,
  thead: MdxTHead,
  tbody: MdxTBody,
  tr: MdxTR,
  th: MdxTH,
  td: MdxTD,
} = docsMdxComponents;

const PAGE_PATH = '/docs/concepts/offline-first';

const PAGE_MARKDOWN = `# Offline-first architecture

Offline-first architecture prioritizes local interaction so supported workflows continue when connectivity is unreliable or unavailable.

SyncLab separates local persistence, operation queuing, network transport, conflict resolution, and consistency verification into framework-independent packages under \`packages/*\`.
`;

const COMPARISON_ROWS = [
  {
    aspect: 'Data access',
    traditional: 'Often depends on remote availability',
    offlineFirst: 'Prioritizes available local data',
  },
  {
    aspect: 'User interaction',
    traditional: 'May wait for remote responses',
    offlineFirst: 'Supported actions can complete locally',
  },
  {
    aspect: 'Network interruption',
    traditional: 'May block dependent actions',
    offlineFirst: 'Local functionality can remain available',
  },
  {
    aspect: 'Synchronization',
    traditional: 'Commonly request-response driven',
    offlineFirst: 'Deferred or background operation processing',
  },
  {
    aspect: 'Conflicts',
    traditional: 'Often handled centrally',
    offlineFirst: 'Requires explicit reconciliation strategies',
  },
  {
    aspect: 'Consistency',
    traditional: 'Depends on backend guarantees',
    offlineFirst: 'Permits temporary replica divergence',
  },
  {
    aspect: 'Complexity',
    traditional: 'Generally simpler state management',
    offlineFirst: 'Additional persistence, retry, and recovery state',
  },
] as const;

const STATE_KIND_ROWS = [
  {
    kind: 'Local application state',
    meaning: 'Current records read by UI components from local storage or memory.',
    authority: 'Local replica view (not proof of cloud commit)',
  },
  {
    kind: 'Pending local operations',
    meaning: 'Queued mutations awaiting transmission, acknowledgement, or reconciliation.',
    authority: 'Unacknowledged client intent',
  },
  {
    kind: 'Cached remote state',
    meaning: 'Previously fetched server data retained for offline reads.',
    authority: 'Stale-capable snapshot',
  },
  {
    kind: 'Remote persisted state',
    meaning: 'Committed rows protected by PostgreSQL constraints and RLS policies.',
    authority: 'Authoritative server record',
  },
  {
    kind: 'Acknowledged change log',
    meaning: 'Monotonic server sequence cursor used by incremental pull sync.',
    authority: 'Authoritative ordered stream',
  },
] as const;

const OPERATION_STATES_ROWS = [
  {
    stage: 'pending',
    meaning: 'Recorded atomically in local outbox, awaiting worker claim.',
    cloudGuaranteed: 'No',
  },
  {
    stage: 'claimed / in_flight',
    meaning: 'Leased with fencing token and actively being pushed over transport.',
    cloudGuaranteed: 'No',
  },
  {
    stage: 'retry_waiting',
    meaning: 'Transient failure encountered; waiting for backoff window.',
    cloudGuaranteed: 'No',
  },
  {
    stage: 'outcome_unknown',
    meaning: 'Request timed out or response was lost after possible server commit.',
    cloudGuaranteed: 'Unknown — replay with same operationId',
  },
  {
    stage: 'conflict',
    meaning: 'Server rejected overwrite because base revision diverged.',
    cloudGuaranteed: 'No — requires policy resolution',
  },
  {
    stage: 'acknowledged',
    meaning: 'Server confirmed commit (or duplicate receipt) with authoritative revision.',
    cloudGuaranteed: 'Yes',
  },
  {
    stage: 'rejected / dead_letter',
    meaning: 'Permanent validation/auth failure or retry budget exhausted.',
    cloudGuaranteed: 'No — requires operator action',
  },
] as const;

const DIVERGENCE_ROWS = [
  {
    step: '1. Baseline (online)',
    deviceA: 'quantity: 100 (rev 1)',
    deviceB: 'quantity: 100 (rev 1)',
    server: 'quantity: 100 (rev 1)',
  },
  {
    step: '2. Device A offline edit',
    deviceA: 'quantity: 90 (pending)',
    deviceB: 'quantity: 100 (rev 1)',
    server: 'quantity: 100 (rev 1)',
  },
  {
    step: '3. Device B concurrent edit',
    deviceA: 'quantity: 90 (pending)',
    deviceB: 'quantity: 80 (rev 2)',
    server: 'quantity: 80 (rev 2)',
  },
  {
    step: '4. Device A reconnects',
    deviceA: 'conflict surfaced',
    deviceB: 'quantity: 80 (rev 2)',
    server: 'explicit policy decides merge / reject',
  },
] as const;

const FAILURE_ROWS = [
  {
    failure: 'Network interruption',
    mechanism: 'Local commit stays queued; transport gate blocks outgoing sync explicitly.',
    recovery: 'Retry after connectivity returns.',
  },
  {
    failure: 'Lost response after commit',
    mechanism: 'Marked outcome_unknown rather than discarded or blindly recreated.',
    recovery: 'Replay with immutable operationId + SHA-256 fingerprint.',
  },
  {
    failure: 'Duplicate delivery',
    mechanism: 'Server receipt table detects prior commit and returns duplicate status.',
    recovery: 'Reconcile local outbox to acknowledged without double effect.',
  },
  {
    failure: 'Interrupted push batch',
    mechanism: 'Queue leases expire with monotonic fencing tokens.',
    recovery: 'Stale claim recovery re-queues unacknowledged items.',
  },
  {
    failure: 'Application restart',
    mechanism: 'Durable SQLite persistence retains outbox and checkpoints (when enabled).',
    recovery: 'Startup reconciliation resumes pending work (in-memory stores reset on reload).',
  },
] as const;

const TRADEOFF_ROWS = [
  {
    dimension: 'Responsiveness',
    benefit: 'Supported local reads and edits avoid network round trips.',
    cost: 'Must distinguish local commit from remote confirmation in UI.',
  },
  {
    dimension: 'Storage & migrations',
    benefit: 'Data stays usable offline across disconnects.',
    cost: 'Requires local schema versioning, quota checks, and corruption recovery.',
  },
  {
    dimension: 'Correctness & conflicts',
    benefit: 'Concurrent work is preserved instead of silently failing.',
    cost: 'Requires explicit diffing, conflict policies, and domain invariants.',
  },
  {
    dimension: 'Security & auth',
    benefit: 'Cached reads survive brief network drops.',
    cost: 'Cached permissions can go stale; remote RLS remains mandatory on sync.',
  },
  {
    dimension: 'Domain suitability',
    benefit: 'Strong fit for field apps, notes, drafts, and task lists.',
    cost: 'Reservations, permissions, and final ledger settlement still need remote coordination.',
  },
] as const;

const MODULE_ROWS = [
  {
    area: 'Local mutations & outbox',
    path: 'packages/core/src/mutations/, queues/',
    classification: 'Implemented',
  },
  {
    area: 'Push/pull coordinator & retry',
    path: 'packages/core/src/synchronization/',
    classification: 'Implemented',
  },
  {
    area: 'Conflict detection & resolution',
    path: 'packages/core/src/conflicts/, resolution/',
    classification: 'Implemented',
  },
  {
    area: 'Convergence & Merkle checks',
    path: 'packages/core/src/consistency/',
    classification: 'Implemented',
  },
  {
    area: 'Storage & wire contracts',
    path: 'packages/storage-contracts/, protocol/',
    classification: 'Implemented',
  },
  {
    area: 'Browser & Node SQLite adapters',
    path: 'packages/sqlite-adapter/src/browser/, node/',
    classification: 'Implemented',
  },
  {
    area: 'Developer SDK & React hooks',
    path: 'packages/sdk/, packages/react/',
    classification: 'Implemented',
  },
  {
    area: 'PostgreSQL authoritative adapter',
    path: 'packages/postgres-adapter/, supabase/',
    classification: 'Implemented',
  },
  {
    area: 'Interactive web studios',
    path: 'apps/web/src/features/*',
    classification: 'Implemented (in-memory sandboxes)',
  },
  {
    area: 'CRDT & clock playgrounds',
    path: 'apps/web/src/features/docs/DocsPlaygrounds.tsx',
    classification: 'Educational',
  },
] as const;

const PENDING_OP_EXCERPT = `// Excerpt from packages/sdk/src/contracts.ts
export type MutationOutcomeStatus =
  | 'locally_committed'
  | 'pending_sync'
  | 'acknowledged'
  | 'conflicted'
  | 'rejected'
  | 'outcome_unknown';

export interface PendingOperationRecord {
  readonly operationId: string;
  readonly idempotencyKey: string;
  readonly collection: string;
  readonly recordId: string;
  readonly opType: 'create' | 'update' | 'remove';
  readonly baseRevision: number;
  readonly nextRevision: number;
  readonly payload: Readonly<Record<string, unknown>> | null;
  readonly fingerprint: string;
  readonly status: MutationOutcomeStatus;
  readonly createdAt: string;
  readonly attempts: number;
}`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'packages/protocol/src/transport.ts',
    language: 'typescript',
    code: `export interface SyncTransport {
  handshake(request: HandshakeRequest, options?: TransportOptions): Promise<HandshakeResponse>;
  push(request: PushRequestV1, options?: TransportOptions): Promise<PushResponseV1>;
  pull(request: PullRequestV1, options?: TransportOptions): Promise<PullResponseV1>;
}`,
  },
  {
    path: 'packages/core/src/queues/contracts.ts',
    language: 'typescript',
    code: `export const OUTBOX_STATUSES = [
  'pending',
  'claimed',
  'in_flight',
  'acknowledged',
  'retry_waiting',
  'outcome_unknown',
  'conflict',
  'rejected',
  'dead_letter',
] as const;

export const INBOX_STATUSES = [
  'received',
  'validated',
  'ready',
  'applied',
  'blocked',
  'quarantined',
] as const;`,
  },
  {
    path: 'packages/core/src/synchronization/types.ts',
    language: 'typescript',
    code: `export type SyncLifecycleState =
  | 'idle'
  | 'offline'
  | 'preparing'
  | 'claiming'
  | 'pushing'
  | 'reconciling'
  | 'completed'
  | 'partially_completed'
  | 'blocked'
  | 'failed'
  | 'cancelled';`,
  },
  {
    path: 'packages/sqlite-adapter/src/browser/index.ts',
    language: 'typescript',
    code: `// Browser SQLite WASM opener (opfs-sahpool VFS; explicit memory opt-in)
export interface BrowserOpenOptions {
  readonly databaseId: string;
  readonly allowMemoryFallback: boolean;
}`,
  },
] as const;

function Heading({ id, children }: { readonly id: string; readonly children: string }) {
  return (
    <h2
      id={id}
      className="min-w-0 text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
    >
      {children}
    </h2>
  );
}

/**
 * Source-verified Phase 02.01 Core Concepts article: Offline-first architecture.
 * Reuses centralized MDX and @synclab/ui components — zero duplicates or custom SVGs.
 */
export function OfflineFirstPage() {
  const { notify } = useToast();
  const { prev, next } = getDocsNeighbors(PAGE_PATH);

  const handleCopyMarkdown = () => {
    void navigator.clipboard
      ?.writeText(PAGE_MARKDOWN)
      .then(() => {
        notify({ id: 'docs-copied', title: 'Copied article as Markdown', variant: 'success' });
      })
      .catch(() => {
        notify({ id: 'docs-copy-fail', title: 'Clipboard unavailable', variant: 'warning' });
      });
  };

  return (
    <article className="docs-article min-w-0 max-w-full space-y-8">
      <header className="space-y-3 border-b border-[var(--border)] pb-4">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-xs whitespace-nowrap text-[var(--foreground-muted)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <Link to="/docs" className="shrink-0 hover:text-[var(--foreground)]">
            Docs
          </Link>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span className="shrink-0">Core concepts</span>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span aria-current="page" className="shrink-0 font-medium text-[var(--foreground)]">
            Offline-first architecture
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Offline-first architecture
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand the architectural principles behind offline-first applications, local state,
          synchronization, and distributed data reconciliation.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/packages/sdk/src/contracts.ts`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] px-2 font-medium whitespace-nowrap transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Icon name="github" size={14} />
              <span>View source</span>
            </a>
            <a
              href={DOCS_CHANGELOG_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Changelog"
              title="Changelog"
              className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-[var(--radius-button)] px-2 font-medium whitespace-nowrap transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] md:px-2.5"
            >
              <Icon name="clock" size={15} />
              <span className="sr-only md:not-sr-only">Changelog</span>
            </a>
          </div>

          <div className="flex flex-nowrap items-center justify-between gap-3 overflow-x-auto border-t border-[var(--border)] pt-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-end md:border-t-0 md:pt-0">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[var(--foreground-muted)]">
              <Icon name="package" size={14} />
              <span>
                <span className="hidden sm:inline">Workspace </span>
                <span className="sm:hidden">V</span>
                <span className="hidden sm:inline">v</span>ersion:
              </span>
              <span className="inline-flex min-h-6 items-center rounded-[var(--radius-pill)] border border-[var(--border)] bg-[var(--card)] px-2 font-mono text-[0.6875rem] font-medium text-[var(--foreground-secondary)] tabular-nums">
                {SDK_VERSION}
              </span>
            </span>
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-[var(--radius-button)] px-2 font-medium whitespace-nowrap text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Icon name="copy" size={14} />
              <span>Copy page</span>
            </button>
          </div>
        </div>
      </header>

      <DocsContent className="space-y-9">
        <section className="min-w-0 space-y-3">
          <p>
            Offline-first architecture prioritizes local interaction so supported workflows remain
            usable when network connectivity is slow, unreliable, or unavailable. Instead of waiting
            for a remote round trip before acknowledging every edit, the application maintains local
            state and reconciles changes through an explicit synchronization policy.
          </p>
          <p>
            This page separates general distributed systems concepts from SyncLab&apos;s verified
            implementation across <InlineCode>packages/*</InlineCode> and{' '}
            <InlineCode>apps/*</InlineCode>.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="why-offline-first">Why offline-first architecture?</Heading>
          <p>
            Distributed clients operate over imperfect networks. Real applications routinely face
            unstable Wi-Fi or cellular links, high latency, temporary outages, dropped responses
            after a server commit, multiple independent devices editing the same record, and
            temporary replica divergence.
          </p>
          <p>
            Separating supported local actions from remote transport keeps user interactions
            responsive and makes failures explicit. It does not eliminate network failures — it
            changes how applications represent, queue, retry, and recover from them.
          </p>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="traditional-vs-offline-first">Traditional vs. offline-first</Heading>
          <p>
            Traditional applications can still adopt caching, optimistic updates, and retries. The
            key distinction is whether remote availability sits on the critical path of supported
            user actions.
          </p>

          <Tabs defaultValue="offline-first" className="min-w-0">
            <TabsList aria-label="Interaction model comparison">
              <TabsTrigger value="offline-first">Offline-first (conceptual)</TabsTrigger>
              <TabsTrigger value="traditional">Traditional (remote-dependent)</TabsTrigger>
            </TabsList>
            <TabsContent value="offline-first" className="mt-3">
              <ol>
                <li>User performs a supported action.</li>
                <li>Application validates the action against local state and schema.</li>
                <li>Local state updates inside the client storage layer.</li>
                <li>
                  A synchronization operation is recorded when remote replication is required.
                </li>
                <li>Transport attempts communication when connectivity allows.</li>
                <li>Remote acknowledgements and incoming changes are processed.</li>
                <li>State is reconciled according to an explicit conflict policy.</li>
              </ol>
            </TabsContent>
            <TabsContent value="traditional" className="mt-3">
              <ol>
                <li>User performs an action.</li>
                <li>Application sends a remote request.</li>
                <li>Remote service validates and commits the request.</li>
                <li>Application waits for the response.</li>
                <li>Interface updates based on the response (or blocks on failure).</li>
              </ol>
            </TabsContent>
          </Tabs>

          <MdxTable aria-label="Traditional vs offline-first architecture comparison">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Characteristic</MdxTH>
                <MdxTH>Network-dependent architecture</MdxTH>
                <MdxTH>Offline-first architecture</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {COMPARISON_ROWS.map((row) => (
                <MdxTR key={row.aspect}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.aspect}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.traditional}</MdxTD>
                  <MdxTD className="text-xs">{row.offlineFirst}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="core-principles">Core principles</Heading>
          <div className="space-y-3">
            <h3 className="text-base font-semibold text-[var(--foreground)]">Local interaction</h3>
            <p>
              Supported user actions should not block on immediate remote reachability when local
              validation and storage can record intent safely.
            </p>
            <h3 className="text-base font-semibold text-[var(--foreground)]">
              Local state &amp; persistence
            </h3>
            <p>
              Retain required application records and pending operations according to durability
              needs. Keep cached data distinct from durable outgoing mutations.
            </p>
            <h3 className="text-base font-semibold text-[var(--foreground)]">
              Network independence
            </h3>
            <p>
              Decouple local operation commits from HTTP or WebSocket transport so retries and
              reconnects do not mutate user intent.
            </p>
            <h3 className="text-base font-semibold text-[var(--foreground)]">
              Explicit reconciliation &amp; failure awareness
            </h3>
            <p>
              Define how concurrent updates merge, win, or require manual review. Surface pending
              work, conflicts, and <InlineCode>outcome_unknown</InlineCode> states explicitly.
            </p>
            <h3 className="text-base font-semibold text-[var(--foreground)]">
              Security boundaries
            </h3>
            <p>
              Offline availability never relaxes authorization. Scope local databases by workspace
              and account, and re-verify permissions server-side when synchronizing.
            </p>
          </div>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="local-and-remote-state">Local and remote state</Heading>
          <p>
            Local state and remote state legitimately differ while operations are queued or incoming
            changes have not yet been pulled. In SyncLab&apos;s architecture,{' '}
            <strong>PostgreSQL with Row Level Security</strong> is authoritative for cloud state,
            while local client storage records unacknowledged intent.
          </p>
          <MdxTable aria-label="Local and remote state categories">
            <MdxTHead>
              <MdxTR>
                <MdxTH>State category</MdxTH>
                <MdxTH>Meaning</MdxTH>
                <MdxTH>Authority</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {STATE_KIND_ROWS.map((row) => (
                <MdxTR key={row.kind}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.kind}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.meaning}</MdxTD>
                  <MdxTD className="text-xs">{row.authority}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="local-persistence">Local persistence</Heading>
          <p>
            Durable local storage allows pending operations and local records to survive tab reloads
            and temporary disconnects. In SyncLab, <InlineCode>packages/sqlite-adapter</InlineCode>{' '}
            implements two verified backends:
          </p>
          <ul>
            <li>
              <strong>Browser SQLite WASM</strong> (<InlineCode>@sqlite.org/sqlite-wasm</InlineCode>
              ) using <InlineCode>opfs-sahpool</InlineCode> VFS inside a Web Worker, avoiding global
              COOP/COEP headers that can interfere with OAuth flows.
            </li>
            <li>
              <strong>Node SQLite</strong> (<InlineCode>node-sqlite-adapter.ts</InlineCode>) backing
              integration, crash-recovery, and multi-device reliability tests.
            </li>
            <li>
              <strong>Explicit memory mode:</strong> When OPFS is unavailable, callers must pass{' '}
              <InlineCode>allowMemoryFallback: true</InlineCode>; SyncLab never silently downgrades
              durable storage to ephemeral memory.
            </li>
          </ul>
          <p>
            See{' '}
            <Link
              to="/docs/concepts/local-persistence"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Local persistence
            </Link>{' '}
            for contracts and recovery behavior.
          </p>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="operation-based-architecture">Operation-based architecture</Heading>
          <p>
            Representing edits as discrete operations with immutable identities enables safe retries
            and duplicate receipt lookup. Below is the verified contract exported from{' '}
            <InlineCode>@synclab/sdk</InlineCode>:
          </p>
          <CodeBlock
            code={PENDING_OP_EXCERPT}
            language="typescript"
            filename="packages/sdk/src/contracts.ts"
            showLineNumbers
          />
          <p>
            A unique <InlineCode>operationId</InlineCode> alone does not guarantee idempotency: the
            server also verifies a canonical SHA-256 <InlineCode>fingerprint</InlineCode> against
            mutated payloads reusing the same identifier.
          </p>
          <MdxTable aria-label="Outbox operation lifecycle states">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Outbox state</MdxTH>
                <MdxTH>Meaning</MdxTH>
                <MdxTH>Cloud commit proven?</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {OPERATION_STATES_ROWS.map((row) => (
                <MdxTR key={row.stage}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.stage}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.meaning}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.cloudGuaranteed}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="network-independence">Network independence</Heading>
          <p>
            A browser &ldquo;online&rdquo; indicator never guarantees that the API endpoint is
            reachable or authenticated. SyncLab isolates wire communication behind{' '}
            <InlineCode>SyncTransport</InlineCode> (<InlineCode>@synclab/protocol</InlineCode>) and{' '}
            <InlineCode>SdkTransportAdapter</InlineCode> (<InlineCode>@synclab/sdk</InlineCode>),
            allowing timeouts, aborts, HTTP errors, and lost responses to be modeled explicitly.
          </p>
          <p>
            Operations requiring immediate remote authorization or server-side coordination (such as
            role changes or final inventory reservations) cannot be assumed finalized while offline.
          </p>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="synchronization-lifecycle">Synchronization lifecycle</Heading>
          <p>Conceptual lifecycle separating local intent from remote reconciliation:</p>
          <DocsSteps>
            <DocsStep title="Create local operation">
              Assign an immutable <InlineCode>operationId</InlineCode>, target record ID, base
              revision, and canonical payload.
            </DocsStep>
            <DocsStep title="Validate and commit locally">
              Write the record update and outbox entry atomically inside the local database
              transaction.
            </DocsStep>
            <DocsStep title="Queue while offline">
              Retain unacknowledged entries as <InlineCode>pending</InlineCode> until connectivity
              and authorization allow sync.
            </DocsStep>
            <DocsStep title="Claim and transmit">
              Acquire a queue lease with a monotonic fencing token and push bounded batches through{' '}
              <InlineCode>SyncTransport</InlineCode>.
            </DocsStep>
            <DocsStep title="Process acknowledgements">
              Mark committed or duplicate receipts <InlineCode>acknowledged</InlineCode>; keep
              ambiguous timeouts as <InlineCode>outcome_unknown</InlineCode> for safe replay.
            </DocsStep>
            <DocsStep title="Pull remote changes">
              Fetch authoritative changes after the durable checkpoint sequence and deduplicate
              through the inbox.
            </DocsStep>
            <DocsStep title="Reconcile and verify">
              Surface overlapping edits for conflict resolution and compare replica hashes / Merkle
              roots when checking convergence.
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="replica-divergence">Replica divergence</Heading>
          <p>
            When two independent replicas modify the same record during a disconnection, temporary
            divergence is expected. Illustrative example (conceptual values):
          </p>
          <MdxTable aria-label="Conceptual two-device replica divergence">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Step</MdxTH>
                <MdxTH>Device A</MdxTH>
                <MdxTH>Device B</MdxTH>
                <MdxTH>Server</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {DIVERGENCE_ROWS.map((row) => (
                <MdxTR key={row.step}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.step}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs">{row.deviceA}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.deviceB}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.server}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="conflict-handling">Conflict handling</Heading>
          <p>
            Distributed systems commonly choose between server-wins, last-write-wins (LWW),
            version-based conflict detection, CRDT-based merging, and manual resolution. In SyncLab:
          </p>
          <ul>
            <li>
              <strong>Core conflict detection</strong> (
              <InlineCode>packages/core/src/conflicts</InlineCode>) classifies overlapping edits,
              disjoint paths (<InlineCode>CON-018</InlineCode> merge candidates), and update/delete
              pairs without silent resurrection.
            </li>
            <li>
              <strong>Conservative defaults:</strong> Inventory stock mutations block naive LWW by
              default because syntactic resolution does not enforce business invariants.
            </li>
            <li>
              <strong>Educational algorithms:</strong> Lamport clocks, vector clocks, and CRDT
              playgrounds live in the Algorithm Academy; Lamport timestamps alone do not identify
              concurrent operations.
            </li>
          </ul>
          <p>
            Continue to{' '}
            <Link
              to="/docs/concepts/conflict-resolution"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Conflict resolution
            </Link>{' '}
            for supported policies.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="failure-recovery">Failure recovery</Heading>
          <p>
            Retrying a request is not the same as proving recovery. Recovery depends on immutable
            operation identity, bounded retry budgets, lease fencing, and durable persistence.
          </p>
          <MdxTable aria-label="Failure modes and recovery mechanisms">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Failure scenario</MdxTH>
                <MdxTH>Behavior</MdxTH>
                <MdxTH>Recovery path</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {FAILURE_ROWS.map((row) => (
                <MdxTR key={row.failure}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.failure}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.mechanism}</MdxTD>
                  <MdxTD className="text-xs">{row.recovery}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="consistency-and-convergence">Consistency and convergence</Heading>
          <p>
            <strong>Immediate consistency</strong>, <strong>eventual consistency</strong>, and{' '}
            <strong>replica convergence</strong> describe different guarantees. Offline-first
            architecture permits temporary divergence during partitions; eventual convergence still
            requires connectivity to resume, operations to be delivered, and a deterministic
            reconciliation policy to agree on final state.
          </p>
          <Accordion title="How SyncLab verifies convergence">
            SyncLab computes canonical SHA-256 record fingerprints and Merkle trees in{' '}
            <InlineCode>packages/core/src/consistency/</InlineCode> to distinguish{' '}
            <InlineCode>equivalent</InlineCode>, <InlineCode>expected_lag</InlineCode>,{' '}
            <InlineCode>pending_local_changes</InlineCode>, and <InlineCode>divergent</InlineCode>{' '}
            states — rather than assuming replicas converged after a sync call returns.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="architectural-trade-offs">Architectural trade-offs</Heading>
          <MdxTable aria-label="Offline-first architectural trade-offs">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Dimension</MdxTH>
                <MdxTH>Benefit</MdxTH>
                <MdxTH>Cost / constraint</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {TRADEOFF_ROWS.map((row) => (
                <MdxTR key={row.dimension}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.dimension}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.benefit}</MdxTD>
                  <MdxTD className="text-xs">{row.cost}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="offline-first-in-synclab">Offline-first architecture in SyncLab</Heading>
          <MdxTable aria-label="SyncLab offline-first module responsibilities">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Area</MdxTH>
                <MdxTH>Repository path</MdxTH>
                <MdxTH>Status</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {MODULE_ROWS.map((row) => (
                <MdxTR key={row.area}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.area}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs">{row.path}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.classification}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>

          <DocsFileTree>
            <DocsFolder name="packages" defaultOpen>
              <DocsFolder name="core/src" defaultOpen>
                <DocsFile name="mutations/types.ts" />
                <DocsFile name="queues/contracts.ts" highlight />
                <DocsFile name="synchronization/types.ts" highlight />
                <DocsFile name="conflicts/" />
                <DocsFile name="consistency/" />
              </DocsFolder>
              <DocsFolder name="protocol/src">
                <DocsFile name="transport.ts" highlight />
              </DocsFolder>
              <DocsFolder name="sqlite-adapter/src">
                <DocsFile name="browser/index.ts" />
                <DocsFile name="node/node-sqlite-adapter.ts" />
              </DocsFolder>
              <DocsFolder name="sdk/src">
                <DocsFile name="contracts.ts" />
              </DocsFolder>
            </DocsFolder>
          </DocsFileTree>

          <CodeWorkspace
            title="Verified architecture contracts"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="packages/protocol/src/transport.ts"
            maxHeight={260}
          />

          <TerminalBlock
            title="Run architecture package tests"
            command="pnpm --filter @synclab/core test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Explicit correctness boundaries">
            <p>
              Offline-first architecture does <strong>not</strong> guarantee exactly-once network
              delivery, immediate cross-replica consistency, conflict-free business logic, recovery
              from every failure, zero data loss, unlimited offline duration, continuous offline
              authorization validity, or universal automatic convergence. Read{' '}
              <Link
                to="/docs/reliability/guarantees-and-limits"
                className="font-medium text-[var(--foreground)] underline underline-offset-4"
              >
                Guarantees &amp; limits
              </Link>{' '}
              for SyncLab&apos;s verified boundaries.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="best-practices">Best practices</Heading>
          <ul>
            <li>Separate supported local actions from unnecessary synchronous network calls.</li>
            <li>
              Choose durable local persistence explicitly; never silently fall back to memory.
            </li>
            <li>Represent pending work, retries, and ambiguous outcomes explicitly in UI state.</li>
            <li>Pair immutable operation IDs with payload fingerprints for idempotent handling.</li>
            <li>
              Keep conflict resolution deliberate and validate domain invariants after merges.
            </li>
            <li>
              Enforce workspace isolation, session expiration checks, and PostgreSQL RLS on sync —
              never assume cached offline permissions remain valid indefinitely.
            </li>
            <li>
              Verify convergence with deterministic hashes rather than assuming sync succeeded.
            </li>
          </ul>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <p>
            Continue to <strong>Offline synchronization</strong> to explore how queued operations
            are exchanged, acknowledged, and reconciled across replicas.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Offline synchronization"
              description="Outbox retries, pull checkpoints, and at-least-once delivery."
              href="/docs/concepts/synchronization"
              icon="syncArrows"
            />
            <DocsLinkCard
              title="Local persistence"
              description="SQLite WASM/OPFS, Node adapters, and scope isolation."
              href="/docs/concepts/local-persistence"
              icon="database"
            />
            <DocsLinkCard
              title="Conflict resolution"
              description="Three-way structural diffing and conservative merge policies."
              href="/docs/concepts/conflict-resolution"
              icon="merge"
            />
            <DocsLinkCard
              title="Idempotency"
              description="Immutable operation IDs and SHA-256 receipt verification."
              href="/docs/algorithms/idempotency"
              icon="shield"
            />
            <DocsLinkCard
              title="Network failures"
              description="Partitions, timeouts, dropped responses, and backoff."
              href="/docs/concepts/network-failures"
              icon="networkOff"
            />
            <DocsLinkCard
              title="Guarantees & limits"
              description="Explicit system guarantees and non-claims."
              href="/docs/reliability/guarantees-and-limits"
              icon="alert"
            />
          </div>
        </section>
      </DocsContent>

      <DocsPagination prev={prev} next={next} />
    </article>
  );
}
