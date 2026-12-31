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

const PAGE_PATH = '/docs/concepts/operation-lifecycle';

const PAGE_MARKDOWN = `# Operation lifecycle

An operation represents a discrete, immutable change processed through explicit outbox and inbox transition matrices from local creation through acknowledgement, conflict, or terminal handling.
`;

const OPERATION_TYPES_ROWS = [
  {
    type: 'create',
    baseRevision: 'null (required)',
    semantics: 'Inserts a new record with validated payload.',
  },
  {
    type: 'update',
    baseRevision: 'non-null decimal string',
    semantics: 'Full-replacement update (v1 never mixes patch/merge-patch).',
  },
  {
    type: 'delete',
    baseRevision: 'non-null decimal string',
    semantics: 'Records a deletion tombstone against the target revision.',
  },
] as const;

const METADATA_ROWS = [
  { field: 'protocolVersion', type: '1', purpose: 'Explicit wire protocol version check.' },
  {
    field: 'operationId',
    type: 'string (branded)',
    purpose: 'Immutable identifier for deduplication & receipt lookup.',
  },
  {
    field: 'workspaceId / projectId',
    type: 'string (UUID)',
    purpose: 'Tenant & project isolation scope verified per batch.',
  },
  {
    field: 'deviceId',
    type: 'string (branded)',
    purpose: 'Originating replica installation identity.',
  },
  {
    field: 'collectionId / recordId',
    type: 'string (branded)',
    purpose: 'Target collection and record identifiers.',
  },
  {
    field: 'baseRevision',
    type: 'string | null',
    purpose: 'Decimal bigint string preventing 53-bit precision loss.',
  },
  {
    field: 'fingerprint',
    type: 'string (64 hex)',
    purpose: 'Canonical SHA-256 digest blocking mutated-payload reuse.',
  },
  {
    field: 'fencingToken',
    type: 'number',
    purpose: 'Monotonic lease token guarding concurrent worker claims.',
  },
] as const;

const OUTBOX_STATE_ROWS = [
  {
    state: 'pending',
    meaning: 'Queued locally awaiting claim.',
    next: 'claimed, rejected, dead_letter',
  },
  {
    state: 'claimed',
    meaning: 'Leased by a worker with fencingToken.',
    next: 'in_flight, pending, rejected, dead_letter',
  },
  {
    state: 'in_flight',
    meaning: 'Committed locally before transport POST.',
    next: 'acknowledged, retry_waiting, outcome_unknown, conflict, rejected, dead_letter',
  },
  {
    state: 'retry_waiting',
    meaning: 'Awaiting backoff window for transient failure.',
    next: 'pending, claimed, dead_letter, rejected',
  },
  {
    state: 'outcome_unknown',
    meaning: 'Timeout or dropped response after send.',
    next: 'acknowledged, pending, retry_waiting, conflict, rejected, dead_letter',
  },
  {
    state: 'conflict',
    meaning: 'Server detected diverging base revision.',
    next: 'pending, rejected, dead_letter',
  },
  {
    state: 'rejected',
    meaning: 'Terminal validation or auth failure.',
    next: 'pending, dead_letter',
  },
  { state: 'dead_letter', meaning: 'Retry budget exhausted; operator review.', next: 'pending' },
  {
    state: 'acknowledged',
    meaning: 'Terminal confirmed commit or duplicate receipt.',
    next: '(terminal — none)',
  },
] as const;

const FAILURE_CLASS_ROWS = [
  {
    category: 'Temporary network / timeout',
    status: 'outcome_unknown or retry_waiting',
    disposition: 'Retryable (preserves operationId)',
  },
  {
    category: 'Duplicate receipt',
    status: 'acknowledged',
    disposition: 'Normal idempotent outcome (not an error)',
  },
  {
    category: 'Concurrent revision conflict',
    status: 'conflict',
    disposition: 'Requires policy resolution',
  },
  {
    category: 'Validation / auth denial',
    status: 'rejected',
    disposition: 'Terminal unless operator changes input/auth',
  },
  {
    category: 'Exhausted retry budget',
    status: 'dead_letter',
    disposition: 'Operator intervention required',
  },
] as const;

const EXAMPLE_TRANSITIONS_ROWS = [
  {
    stage: '1. Created & committed',
    from: '(new)',
    to: 'pending',
    note: 'Written atomically with local_records.',
  },
  {
    stage: '2. Claimed by worker',
    from: 'pending',
    to: 'claimed',
    note: 'Lease acquired with fencingToken: 1.',
  },
  {
    stage: '3. Before HTTP POST',
    from: 'claimed',
    to: 'in_flight',
    note: 'Persisted before network I/O.',
  },
  {
    stage: '4. Response dropped (failure case)',
    from: 'in_flight',
    to: 'outcome_unknown',
    note: 'Retains operationId for safe replay.',
  },
  {
    stage: '5. Replay returns duplicate receipt',
    from: 'outcome_unknown',
    to: 'acknowledged',
    note: 'Single authoritative server effect.',
  },
] as const;

const ENVELOPE_EXCERPT = `// Excerpt from packages/protocol/src/schemas.ts
export const mutationOperationSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('create'), payload: recordPayloadSchema }).strict(),
  z.object({ type: z.literal('update'), payload: recordPayloadSchema }).strict(),
  z.object({ type: z.literal('delete') }).strict(),
]);`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'packages/core/src/queues/state-machine.ts',
    language: 'typescript',
    code: `export const OUTBOX_TRANSITIONS: Readonly<Record<OutboxStatus, readonly OutboxStatus[]>> = {
  pending: ['claimed', 'rejected', 'dead_letter'],
  claimed: ['in_flight', 'pending', 'rejected', 'dead_letter'],
  in_flight: [
    'acknowledged',
    'retry_waiting',
    'outcome_unknown',
    'conflict',
    'rejected',
    'dead_letter',
  ],
  acknowledged: [],
  retry_waiting: ['pending', 'claimed', 'dead_letter', 'rejected'],
  outcome_unknown: [
    'acknowledged',
    'pending',
    'retry_waiting',
    'conflict',
    'rejected',
    'dead_letter',
  ],
  conflict: ['pending', 'rejected', 'dead_letter'],
  rejected: ['pending', 'dead_letter'],
  dead_letter: ['pending'],
};`,
  },
  {
    path: 'packages/core/src/queues/contracts.ts',
    language: 'typescript',
    code: `export const INBOX_STATUSES = [
  'received',
  'validated',
  'ready',
  'applied',
  'blocked',
  'quarantined',
] as const;`,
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
 * Source-verified Phase 02.04 article: Operation lifecycle.
 */
export function OperationLifecyclePage() {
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
            Operation lifecycle
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Operation lifecycle
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand how synchronization operations are created, validated, queued, transmitted,
          retried, acknowledged, and finalized in SyncLab.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/packages/core/src/queues/state-machine.ts`}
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
            An operation captures a single immutable intent that SyncLab validates locally, stores
            in <InlineCode>local_outbox</InlineCode>, transmits with fencing protection, and
            reconciles against authoritative server acknowledgements.
          </p>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="operation-types">Operation types</Heading>
          <CodeBlock
            code={ENVELOPE_EXCERPT}
            language="typescript"
            filename="packages/protocol/src/schemas.ts"
            showLineNumbers
          />
          <MdxTable aria-label="Supported v1 mutation operation types">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Type</MdxTH>
                <MdxTH>baseRevision</MdxTH>
                <MdxTH>Semantics</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {OPERATION_TYPES_ROWS.map((row) => (
                <MdxTR key={row.type}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.type}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.baseRevision}</MdxTD>
                  <MdxTD className="text-xs">{row.semantics}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="operation-metadata">Operation identity and metadata</Heading>
          <p>
            SyncLab pairs an immutable <InlineCode>operationId</InlineCode> with a canonical SHA-256{' '}
            <InlineCode>fingerprint</InlineCode> so a mutated payload cannot silently reuse an
            existing identifier.
          </p>
          <MdxTable aria-label="Verified operation envelope and queue metadata fields">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Field</MdxTH>
                <MdxTH>Type</MdxTH>
                <MdxTH>Responsibility</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {METADATA_ROWS.map((row) => (
                <MdxTR key={row.field}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.field}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.type}</MdxTD>
                  <MdxTD className="text-xs">{row.purpose}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="outbox-states">Outbox states and transitions</Heading>
          <p>
            Only transitions listed in <InlineCode>OUTBOX_TRANSITIONS</InlineCode> are permitted;
            every other transition returns <InlineCode>INVALID_TRANSITION</InlineCode>. Workers must
            present matching <InlineCode>claimOwner</InlineCode> and{' '}
            <InlineCode>fencingToken</InlineCode> while in <InlineCode>claimed</InlineCode> or{' '}
            <InlineCode>in_flight</InlineCode>.
          </p>
          <MdxTable aria-label="Outbox state transition matrix">
            <MdxTHead>
              <MdxTR>
                <MdxTH>State</MdxTH>
                <MdxTH>Meaning</MdxTH>
                <MdxTH>Permitted next states</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {OUTBOX_STATE_ROWS.map((row) => (
                <MdxTR key={row.state}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.state}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.meaning}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.next}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="lifecycle-overview">Lifecycle overview</Heading>
          <DocsSteps>
            <DocsStep title="Creation & local validation">
              Construct an <InlineCode>OperationEnvelopeV1</InlineCode> with strict Zod schema,
              canonical JSON encoding, and UTF-8 size checks.
            </DocsStep>
            <DocsStep title="Atomic local commit & queueing">
              Update <InlineCode>local_records</InlineCode>,{' '}
              <InlineCode>local_record_versions</InlineCode>, and{' '}
              <InlineCode>local_outbox</InlineCode> (<InlineCode>pending</InlineCode>) inside one
              SQLite transaction.
            </DocsStep>
            <DocsStep title="Claim, send & validate acknowledgement">
              Lease with <InlineCode>fencingToken</InlineCode>, persist{' '}
              <InlineCode>in_flight</InlineCode>, send over <InlineCode>SyncTransport</InlineCode>,
              and validate returned acknowledgements against the request batch.
            </DocsStep>
            <DocsStep title="Reconcile & finalize">
              Transition to <InlineCode>acknowledged</InlineCode> (terminal),{' '}
              <InlineCode>outcome_unknown</InlineCode>, <InlineCode>conflict</InlineCode>,{' '}
              <InlineCode>rejected</InlineCode>, or <InlineCode>dead_letter</InlineCode>.
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="failure-classification">Failure classification and example</Heading>
          <MdxTable aria-label="Operation failure classification">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Category</MdxTH>
                <MdxTH>Outbox status</MdxTH>
                <MdxTH>Disposition</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {FAILURE_CLASS_ROWS.map((row) => (
                <MdxTR key={row.category}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.category}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs">{row.status}</MdxTD>
                  <MdxTD className="text-xs">{row.disposition}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>

          <MdxTable aria-label="Example operation transition sequence">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Stage</MdxTH>
                <MdxTH>From</MdxTH>
                <MdxTH>To</MdxTH>
                <MdxTH>Note</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {EXAMPLE_TRANSITIONS_ROWS.map((row) => (
                <MdxTR key={row.stage}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.stage}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs">{row.from}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.to}</MdxTD>
                  <MdxTD className="text-xs">{row.note}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>

          <Accordion title="Inspecting operation traces safely">
            In the web application,{' '}
            <Link
              to="/operations"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Operation Studio
            </Link>{' '}
            (<InlineCode>/operations</InlineCode>) displays redacted trace timelines and dead-letter
            recovery plans — authorization headers, cookies, API keys, and passwords are stripped
            before display.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="implementation">Implementation modules</Heading>
          <DocsFileTree>
            <DocsFolder name="packages/core/src/queues" defaultOpen>
              <DocsFile name="contracts.ts" highlight />
              <DocsFile name="state-machine.ts" highlight />
              <DocsFile name="engine.ts" />
              <DocsFile name="batch-builder.ts" />
              <DocsFile name="capacity.ts" />
              <DocsFile name="inbox.ts" />
            </DocsFolder>
            <DocsFolder name="packages/protocol/src">
              <DocsFile name="schemas.ts" />
              <DocsFile name="fingerprints.ts" />
            </DocsFolder>
          </DocsFileTree>

          <CodeWorkspace
            title="State machine & inbox contracts"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="packages/core/src/queues/state-machine.ts"
            maxHeight={280}
          />

          <TerminalBlock
            title="Run protocol & core tests"
            command="pnpm --filter @synclab/protocol test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Lifecycle correctness boundaries">
            <p>
              Creating an operation does not guarantee processing; local commit does not guarantee
              durability in memory mode; transmission does not guarantee remote application; remote
              commit does not guarantee local acknowledgement receipt; and retries do not guarantee
              eventual success. See{' '}
              <Link
                to="/docs/reliability/guarantees-and-limits"
                className="font-medium text-[var(--foreground)] underline underline-offset-4"
              >
                Guarantees &amp; limits
              </Link>
              .
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Offline synchronization"
              description="Outgoing push pipeline, pull cursors, and acknowledgements."
              href="/docs/concepts/synchronization"
              icon="syncArrows"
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
            <DocsLinkCard
              title="Conflict resolution"
              description="Three-way diffing, inventory LWW guard, and manual review."
              href="/docs/concepts/conflict-resolution"
              icon="merge"
            />
          </div>
        </section>
      </DocsContent>

      <DocsPagination prev={prev} next={next} />
    </article>
  );
}
