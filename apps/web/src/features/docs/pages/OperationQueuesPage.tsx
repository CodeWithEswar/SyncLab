import { Link } from 'react-router';
import { SDK_VERSION } from '@synclab/sdk';
import {
  Accordion,
  CodeBlock,
  CodeWorkspace,
  Icon,
  InlineCode,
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

const PAGE_PATH = '/docs/concepts/operation-queues';

const PAGE_MARKDOWN = `# Operation queues

Operation queues retain pending synchronization work, enforce topological dependency and priority ordering, coordinate leases with monotonic fencing tokens, and apply backpressure without silently dropping user operations.
`;

const QUEUE_TERMS_ROWS = [
  {
    term: 'Enqueue',
    meaning: 'Insert an immutable operation into local_outbox atomically with its record write.',
  },
  {
    term: 'Claim / lease',
    meaning: 'Acquire temporary exclusive ownership (claimOwner, leaseId, fencingToken).',
  },
  { term: 'Pending operation', meaning: 'Queued work in pending or eligible retry_waiting state.' },
  {
    term: 'In-flight operation',
    meaning: 'Leased operation persisted as in_flight before network transmission.',
  },
  {
    term: 'Retry',
    meaning: 'Re-scheduled attempt obeying backoff, jitter, and retry-budget rules.',
  },
  {
    term: 'Backpressure',
    meaning:
      'Capacity evaluation (ok / warning / critical) rejecting new inserts instead of dropping queued work.',
  },
  {
    term: 'Fencing token',
    meaning: 'Monotonic integer preventing stale workers from overwriting newer claims.',
  },
] as const;

const ORDERING_ROWS = [
  {
    strategy: 'FIFO (localSequence)',
    behavior: 'Selects earlier local mutations first.',
    synclab: 'Secondary tie-breaker',
  },
  {
    strategy: 'Priority-based',
    behavior: 'Lower numeric priority value selected first (with aging fairness boost).',
    synclab: 'Primary sort key',
  },
  {
    strategy: 'Dependency-aware (DAG)',
    behavior: 'Predecessor must be acknowledged or included earlier in batch.',
    synclab: 'Implemented (topologicalSort)',
  },
  {
    strategy: 'Deterministic tie-break',
    behavior: 'Breaks equal priority & sequence by operationId.',
    synclab: 'Implemented',
  },
] as const;

const QUEUE_STATE_ROWS = [
  {
    state: 'pending',
    eligible: 'Yes (when deps satisfied)',
    capacity: 'Counted',
    next: 'claimed, rejected, dead_letter',
  },
  {
    state: 'claimed',
    eligible: 'No (owned)',
    capacity: 'Counted',
    next: 'in_flight, pending, rejected, dead_letter',
  },
  {
    state: 'in_flight',
    eligible: 'No (owned)',
    capacity: 'Counted',
    next: 'acknowledged, retry_waiting, outcome_unknown, conflict, rejected, dead_letter',
  },
  {
    state: 'retry_waiting',
    eligible: 'Yes (when nextEligibleAt <= now)',
    capacity: 'Counted',
    next: 'pending, claimed, dead_letter, rejected',
  },
  {
    state: 'outcome_unknown',
    eligible: 'Replay/reconcile only',
    capacity: 'Counted',
    next: 'acknowledged, pending, retry_waiting, conflict, rejected, dead_letter',
  },
  {
    state: 'conflict',
    eligible: 'No (policy resolution)',
    capacity: 'Counted',
    next: 'pending, rejected, dead_letter',
  },
  { state: 'rejected', eligible: 'No', capacity: 'Not counted', next: 'pending, dead_letter' },
  {
    state: 'dead_letter',
    eligible: 'Manual reprocess only',
    capacity: 'Not counted',
    next: 'pending',
  },
  { state: 'acknowledged', eligible: 'Terminal', capacity: 'Not counted', next: '(none)' },
] as const;

const RETRY_CONFIG_ROWS = [
  { setting: 'version', value: "'retry-v1'", note: 'Default policy identifier.' },
  { setting: 'baseDelayMs', value: '1_000 ms', note: '0-based initial exponential backoff step.' },
  { setting: 'multiplier', value: '2', note: 'Growth factor per failed attempt.' },
  { setting: 'maxDelayMs', value: '60_000 ms', note: 'Upper cap before jitter.' },
  {
    setting: 'maxAttempts',
    value: '8',
    note: 'Attempt budget before terminal/dead_letter handling.',
  },
  {
    setting: 'maxElapsedMs',
    value: '900_000 ms (15 min)',
    note: 'Maximum total elapsed retry window.',
  },
  {
    setting: 'jitter',
    value: "'full'",
    note: 'Randomizes delay in [0, cappedDelayMs] to avoid thundering herds.',
  },
] as const;

const FAILURE_ROWS = [
  {
    category: 'network_unavailable / dns_failure',
    queued: 'Yes',
    retryable: 'Wait for network (does not consume budget)',
    intervention: 'No',
  },
  {
    category: 'network_timeout / connection_reset',
    queued: 'Yes (outcome_unknown)',
    retryable: 'Yes (idempotent replay)',
    intervention: 'No',
  },
  {
    category: 'rate_limited',
    queued: 'Yes (retry_waiting)',
    retryable: 'Yes (honors Retry-After)',
    intervention: 'No',
  },
  {
    category: 'validation_failed / authorization_denied',
    queued: 'No (rejected)',
    retryable: 'No',
    intervention: 'Yes',
  },
  {
    category: 'revision_conflict',
    queued: 'Yes (conflict)',
    retryable: 'No (policy resolution)',
    intervention: 'Policy-dependent',
  },
  {
    category: 'Retry budget exhausted',
    queued: 'Retained (dead_letter)',
    retryable: 'Manual reprocess',
    intervention: 'Yes',
  },
] as const;

const BATCH_COMPARISON_EXCERPT = `// Excerpt from packages/core/src/queues/batch-builder.ts
function compareOps(a: QueueOperationRecord, b: QueueOperationRecord): number {
  if (a.priority !== b.priority) return a.priority - b.priority;
  if (a.localSequence !== b.localSequence) return a.localSequence - b.localSequence;
  return a.operationId < b.operationId ? -1 : a.operationId > b.operationId ? 1 : 0;
}`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'packages/core/src/queues/contracts.ts',
    language: 'typescript',
    code: `export const DEFAULT_QUEUE_CAPACITY_POLICY: QueueCapacityPolicy = {
  maxPendingOperations: 10_000,
  maxPendingBytes: 16 * 1024 * 1024, // 16 MiB UTF-8
  warnRatio: 0.8,
};`,
  },
  {
    path: 'packages/algorithms/src/scheduling/backoff.ts',
    language: 'typescript',
    code: `export const DEFAULT_RETRY_POLICY: RetryPolicyConfig = {
  version: 'retry-v1',
  baseDelayMs: 1_000,
  multiplier: 2,
  maxDelayMs: 60_000,
  maxAttempts: 8,
  maxElapsedMs: 900_000, // 15 minutes
  jitter: 'full',
};`,
  },
  {
    path: 'packages/core/src/queues/state-machine.ts',
    language: 'typescript',
    code: `export const OWNED_OUTBOX_STATUSES: ReadonlySet<OutboxStatus> = new Set([
  'claimed',
  'in_flight',
]);

export const ACTIVE_CAPACITY_STATUSES: ReadonlySet<OutboxStatus> = new Set([
  'pending',
  'claimed',
  'in_flight',
  'retry_waiting',
  'outcome_unknown',
  'conflict',
]);`,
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
 * Source-verified Phase 02.05 article: Operation queues.
 */
export function OperationQueuesPage() {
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
            Operation queues
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Operation queues
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand how SyncLab retains, orders, leases, schedules, retries, and bounds pending
          synchronization operations without silently dropping user intent.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/packages/core/src/queues/engine.ts`}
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
            An operation queue decouples local mutation creation from remote network availability.
            In SyncLab, <InlineCode>PersistentQueueEngine</InlineCode> manages both outgoing{' '}
            <InlineCode>local_outbox</InlineCode> leasing and incoming inbox staging without
            executing network I/O inside database transactions.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="terminology">Queue terminology</Heading>
          <MdxTable aria-label="Operation queue terminology">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Term</MdxTH>
                <MdxTH>Meaning</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {QUEUE_TERMS_ROWS.map((row) => (
                <MdxTR key={row.term}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.term}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.meaning}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="queue-ordering">Queue ordering and dependencies</Heading>
          <p>
            <InlineCode>buildDeterministicBatch</InlineCode> loads operations into a{' '}
            <InlineCode>DependencyGraph</InlineCode> and runs{' '}
            <InlineCode>topologicalSort</InlineCode> so predecessor operations precede dependents.
            Cycles are blocked explicitly as <InlineCode>cycle_blocked</InlineCode> rather than
            silently skipped or spun indefinitely.
          </p>
          <CodeBlock
            code={BATCH_COMPARISON_EXCERPT}
            language="typescript"
            filename="packages/core/src/queues/batch-builder.ts"
            showLineNumbers
          />
          <MdxTable aria-label="Queue ordering strategies">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Strategy</MdxTH>
                <MdxTH>Behavior</MdxTH>
                <MdxTH>SyncLab status</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {ORDERING_ROWS.map((row) => (
                <MdxTR key={row.strategy}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.strategy}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.behavior}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.synclab}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="queue-states">Queue states and capacity accounting</Heading>
          <p>
            Capacity limits track <InlineCode>ACTIVE_CAPACITY_STATUSES</InlineCode> so completed,
            rejected, and dead-letter rows do not artificially block new writes, while
            unacknowledged work is never silently evicted.
          </p>
          <MdxTable aria-label="Outbox queue states and eligibility">
            <MdxTHead>
              <MdxTR>
                <MdxTH>State</MdxTH>
                <MdxTH>Claim eligible?</MdxTH>
                <MdxTH>Capacity</MdxTH>
                <MdxTH>Next states</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {QUEUE_STATE_ROWS.map((row) => (
                <MdxTR key={row.state}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.state}
                  </MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.eligible}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.capacity}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.next}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="claiming-and-leasing">Claiming batches and fencing leases</Heading>
          <DocsSteps>
            <DocsStep title="Run deterministic batch builder">
              Select eligible <InlineCode>pending</InlineCode> and due{' '}
              <InlineCode>retry_waiting</InlineCode> entries while enforcing both{' '}
              <InlineCode>maxOperations</InlineCode> and UTF-8 <InlineCode>maxBytes</InlineCode>{' '}
              caps.
            </DocsStep>
            <DocsStep title="Allocate monotonic fencing token">
              Inside <InlineCode>store.runAtomic</InlineCode>, increment the fencing counter, insert
              a <InlineCode>QueueLeaseRecord</InlineCode> with expiry, and transition entries to{' '}
              <InlineCode>claimed</InlineCode>.
            </DocsStep>
            <DocsStep title="Recover stale leases safely">
              If a worker crashes mid-flight, stale claim recovery invalidates the old lease so a
              late worker carrying an outdated <InlineCode>fencingToken</InlineCode> is rejected.
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="retry-scheduling">Retry scheduling and backoff</Heading>
          <p>
            <InlineCode>RetryDecisionEngine</InlineCode> evaluates failure classification, offline
            state, auth state, dependencies, circuit breakers, token-bucket budgets, and HTTP{' '}
            <InlineCode>Retry-After</InlineCode> headers. Offline waiting never consumes network
            attempt budget (<InlineCode>RET-018</InlineCode>).
          </p>
          <MdxTable aria-label="Default retry-v1 policy parameters">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Setting</MdxTH>
                <MdxTH>Default</MdxTH>
                <MdxTH>Note</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {RETRY_CONFIG_ROWS.map((row) => (
                <MdxTR key={row.setting}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.setting}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.value}</MdxTD>
                  <MdxTD className="text-xs">{row.note}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <Accordion title="Starvation prevention with age-based priority">
            <InlineCode>computeFairPriority</InlineCode> lowers effective numeric priority by 1 for
            every <InlineCode>30_000 ms</InlineCode> (30 s) spent queued, preventing low-priority
            mutations from starving under continuous high-priority inflow (
            <InlineCode>RET-012</InlineCode>).
          </Accordion>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="failure-categories">Backpressure and failure categories</Heading>
          <p>
            Default capacity policy caps active pending work at <InlineCode>10_000</InlineCode>{' '}
            operations or <InlineCode>16 MiB</InlineCode> UTF-8 encoded envelopes, warning at{' '}
            <InlineCode>80%</InlineCode> (<InlineCode>warnRatio: 0.8</InlineCode>). When full,{' '}
            <InlineCode>canAccept</InlineCode> becomes <InlineCode>false</InlineCode> rather than
            silently discarding existing queued operations.
          </p>
          <MdxTable aria-label="Queue failure categories and disposition">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Category</MdxTH>
                <MdxTH>Remains queued?</MdxTH>
                <MdxTH>Retryable?</MdxTH>
                <MdxTH>Intervention</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {FAILURE_ROWS.map((row) => (
                <MdxTR key={row.category}>
                  <MdxTD className="font-mono text-xs font-medium text-[var(--foreground)]">
                    {row.category}
                  </MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.queued}</MdxTD>
                  <MdxTD className="text-xs">{row.retryable}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.intervention}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="implementation">Implementation modules</Heading>
          <DocsFileTree>
            <DocsFolder name="packages/core/src/queues" defaultOpen>
              <DocsFile name="engine.ts" highlight />
              <DocsFile name="batch-builder.ts" highlight />
              <DocsFile name="capacity.ts" />
              <DocsFile name="contracts.ts" />
              <DocsFile name="state-machine.ts" />
              <DocsFile name="inbox.ts" />
              <DocsFile name="consistency.ts" />
            </DocsFolder>
            <DocsFolder name="packages/core/src/synchronization/retry">
              <DocsFile name="classifier.ts" />
              <DocsFile name="scheduler.ts" />
              <DocsFile name="circuit-breaker.ts" />
            </DocsFolder>
          </DocsFileTree>

          <CodeWorkspace
            title="Queue capacity & retry defaults"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="packages/core/src/queues/contracts.ts"
            maxHeight={260}
          />

          <TerminalBlock
            title="Run queue and retry tests"
            command="pnpm --filter @synclab/core test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Queue boundaries">
            <p>
              Queue insertion only guarantees durability when backed by a persistent SQLite adapter
              (not in-memory simulation stores). Queue selection order does not guarantee remote
              completion order under concurrency, retries do not guarantee eventual success, and
              cleanup never proves replica convergence.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Push and pull synchronization"
              description="Batch transport, receipts, scoped cursors, and checkpoints."
              href="/docs/concepts/push-pull-synchronization"
              icon="syncArrows"
            />
            <DocsLinkCard
              title="Operation lifecycle"
              description="Operation envelope schema and state transition rules."
              href="/docs/concepts/operation-lifecycle"
              icon="workflow"
            />
            <DocsLinkCard
              title="Local persistence"
              description="SQLite WASM/OPFS, Node WAL durability, and migrations."
              href="/docs/concepts/local-persistence"
              icon="database"
            />
            <DocsLinkCard
              title="Idempotency"
              description="Immutable operation IDs and SHA-256 fingerprint receipts."
              href="/docs/algorithms/idempotency"
              icon="shield"
            />
          </div>
        </section>
      </DocsContent>

      <DocsPagination prev={prev} next={next} />
    </article>
  );
}
