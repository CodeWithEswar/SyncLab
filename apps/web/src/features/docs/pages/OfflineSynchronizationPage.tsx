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

const PAGE_PATH = '/docs/concepts/synchronization';

const PAGE_MARKDOWN = `# Offline synchronization

Offline synchronization exchanges and reconciles changes between independent replicas when connectivity resumes, using at-least-once push retries, idempotent receipts, and cursor-based incremental pulls.
`;

const TERMINOLOGY_ROWS = [
  {
    term: 'Replica',
    meaning: 'Independent device installation owning local state, clock, and queues.',
  },
  {
    term: 'Local operation',
    meaning: 'Immutable mutation record originating from a local replica.',
  },
  {
    term: 'Pending operation',
    meaning: 'Outbox entry awaiting claim, transmission, or acknowledgement.',
  },
  {
    term: 'Remote change',
    meaning: 'Authoritative change-log entry pulled from the server stream.',
  },
  {
    term: 'Acknowledgement',
    meaning: 'Validated receipt confirming applied, duplicate, conflict, or rejected.',
  },
  { term: 'Checkpoint', meaning: 'Durable decimal sequence cursor for incremental pull recovery.' },
  {
    term: 'Reconciliation',
    meaning: 'Applying validated acks and incoming changes inside local transactions.',
  },
  {
    term: 'Convergence',
    meaning: 'Replicas reaching equivalent state under required delivery and policy assumptions.',
  },
] as const;

const SYNC_MODEL_ROWS = [
  {
    model: 'State-based',
    summary: 'Transfers full records or snapshots.',
    synclab: 'Bootstrap snapshots only',
  },
  {
    model: 'Operation-based',
    summary: 'Transfers discrete immutable mutations.',
    synclab: 'Implemented (v1 full-replacement ops)',
  },
  {
    model: 'Delta-based',
    summary: 'Transfers incremental changes after a cursor.',
    synclab: 'Implemented (pull change-log sequence)',
  },
  {
    model: 'CRDT state merge',
    summary: 'Merges semilattice payloads without coordinator.',
    synclab: 'Educational / core CRDT module',
  },
] as const;

const FAILURE_ROWS = [
  {
    failure: 'Network disconnection',
    consequence: 'Transport cannot reach the API endpoint.',
    handling: 'Outbox retains pending entries; PushSyncEngine reports offline state.',
  },
  {
    failure: 'Request timeout',
    consequence: 'Server may or may not have committed the batch.',
    handling: 'Preserves operationId as outcome_unknown for safe replay.',
  },
  {
    failure: 'Lost acknowledgement',
    consequence: 'Committed receipt never reached the client.',
    handling: 'Replay triggers server receipt lookup returning status: duplicate.',
  },
  {
    failure: 'Validation or auth failure',
    consequence: 'Server rejects the operation permanently.',
    handling: 'Marks entry rejected with explicit error code; never loops forever.',
  },
  {
    failure: 'Concurrent update',
    consequence: 'baseRevision no longer matches authoritative server revision.',
    handling: 'Server returns status: conflict with conflictId and serverRevision.',
  },
] as const;

const EXAMPLE_SEQUENCE_ROWS = [
  {
    step: '1. Baseline',
    alpha: 'rev 1, outbox: 0',
    beta: 'rev 1, cursor: 1',
    server: 'seq 1, rev 1',
  },
  {
    step: '2. Alpha offline edit',
    alpha: 'local rev 2, outbox: 1',
    beta: 'rev 1, cursor: 1',
    server: 'seq 1, rev 1',
  },
  {
    step: '3. Alpha reconnects & pushes',
    alpha: 'in_flight -> acknowledged',
    beta: 'rev 1, cursor: 1',
    server: 'seq 2, rev 2 (receipt stored)',
  },
  {
    step: '4. Beta pulls cursor > 1',
    alpha: 'rev 2, outbox: 0',
    beta: 'applied seq 2, cursor: 2',
    server: 'seq 2, rev 2',
  },
] as const;

const ACK_EXCERPT = `// Excerpt from packages/protocol/src/schemas.ts
export const operationAcknowledgementSchema = z.discriminatedUnion('status', [
  z.object({
    operationId: operationIdSchema,
    status: z.literal('applied'),
    resultRevision: decimalRevisionSchema,
    receiptId: z.string().uuid().optional(),
    changeLogSequence: decimalRevisionSchema.optional(),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }).strict(),
  z.object({
    operationId: operationIdSchema,
    status: z.literal('duplicate'),
    originalResultRevision: decimalRevisionSchema.nullable(),
    receiptId: z.string().uuid().optional(),
    changeLogSequence: decimalRevisionSchema.optional(),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }).strict(),
  // ... conflict and rejected variants
]);`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'packages/core/src/synchronization/coordinator.ts',
    language: 'typescript',
    code: `// Excerpt — PushSyncEngine guarantees:
// - Zero network requests execute inside SQLite transactions (PUSH-021).
// - Uncertain/lost responses preserve operationId as outcome_unknown (PUSH-008, PUSH-009).
// - Never advances pull synchronization checkpoints (PUSH-026).
// - Never claims replica convergence (PUSH-025).
export class PushSyncEngine {
  public getLifecycleState(): SyncLifecycleState {
    return this.lifecycle;
  }
  public cancel(): void {
    this.activeAbortController?.abort();
  }
}`,
  },
  {
    path: 'packages/protocol/src/transport.ts',
    language: 'typescript',
    code: `export interface SyncTransport {
  handshake(request: HandshakeRequest, options?: TransportOptions): Promise<HandshakeResponse>;
  push(request: PushRequestV1, options?: TransportOptions): Promise<PushResponseV1>;
  pull(request: PullRequestV1, options?: TransportOptions): Promise<PullResponseV1>;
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
 * Source-verified Phase 02.02 article: Offline synchronization mechanics.
 */
export function OfflineSynchronizationPage() {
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
            Offline synchronization
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Offline synchronization
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand how SyncLab exchanges local changes, processes synchronization operations, and
          reconciles replica state when connectivity becomes available.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/packages/core/src/synchronization/coordinator.ts`}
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
            Offline synchronization is the exchange and reconciliation of changes between
            independently maintained application states once communication resumes. Reconnecting a
            device alone never guarantees synchronization: outgoing operations must be validated,
            transmitted, acknowledged, and incoming remote changes must be applied cleanly.
          </p>
          <p>
            In SyncLab, <InlineCode>PushSyncEngine</InlineCode> coordinates outgoing batches
            separately from pull checkpointing (<InlineCode>PUSH-026</InlineCode>) so push retries
            never accidentally skip unread remote changes.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="terminology">Synchronization terminology</Heading>
          <MdxTable aria-label="Synchronization terminology">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Term</MdxTH>
                <MdxTH>Meaning</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {TERMINOLOGY_ROWS.map((row) => (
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

        <section className="min-w-0 space-y-3">
          <Heading id="synchronization-models">Synchronization models</Heading>
          <MdxTable aria-label="Synchronization model comparison">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Model</MdxTH>
                <MdxTH>Mechanism</MdxTH>
                <MdxTH>SyncLab status</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {SYNC_MODEL_ROWS.map((row) => (
                <MdxTR key={row.model}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.model}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.summary}</MdxTD>
                  <MdxTD className="text-xs">{row.synclab}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="push-pipeline">Synchronization lifecycle</Heading>
          <p>
            SyncLab executes outgoing synchronization as a single-runner pipeline with zero network
            calls inside SQLite transactions (<InlineCode>PUSH-021</InlineCode>):
          </p>
          <DocsSteps>
            <DocsStep title="Check connectivity & claim batch">
              Verify transport eligibility, acquire a queue lease with a monotonic fencing token,
              and assemble a size-bounded <InlineCode>PushRequestV1</InlineCode> batch.
            </DocsStep>
            <DocsStep title="Persist in_flight before network I/O">
              Transition claimed operations to <InlineCode>in_flight</InlineCode> locally and commit
              the SQLite transaction before opening an HTTP request.
            </DocsStep>
            <DocsStep title="Transmit over SyncTransport">
              Send the authenticated batch with <InlineCode>workspaceId</InlineCode>,{' '}
              <InlineCode>projectId</InlineCode>, <InlineCode>deviceId</InlineCode>, and correlation
              headers.
            </DocsStep>
            <DocsStep title="Validate acknowledgements">
              Run <InlineCode>validatePushResponseForBatch</InlineCode> to verify every returned
              acknowledgement matches an operation ID in the request batch.
            </DocsStep>
            <DocsStep title="Reconcile atomically with fencing check">
              Apply <InlineCode>applied</InlineCode>, <InlineCode>duplicate</InlineCode>,{' '}
              <InlineCode>conflict</InlineCode>, or <InlineCode>rejected</InlineCode> outcomes using
              fencing evidence; keep ambiguous timeouts as <InlineCode>outcome_unknown</InlineCode>.
            </DocsStep>
            <DocsStep title="Pull incremental remote changes">
              Separately fetch server change-log entries strictly after the durable decimal{' '}
              <InlineCode>sequence</InlineCode> cursor, deduplicating via the inbox before advancing
              the checkpoint.
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="acknowledgements-and-duplicates">
            Acknowledgements and duplicate delivery
          </Heading>
          <p>
            An HTTP response alone does not prove durable commitment unless the protocol carries an
            explicit per-operation acknowledgement. SyncLab&apos;s v1 schema differentiates first
            commits from idempotent replays:
          </p>
          <CodeBlock
            code={ACK_EXCERPT}
            language="typescript"
            filename="packages/protocol/src/schemas.ts"
            showLineNumbers
          />
          <p>
            Retries, dropped responses, and interrupted requests naturally produce duplicate
            delivery. SyncLab designs for <strong>at-least-once delivery</strong> paired with
            immutable <InlineCode>operationId</InlineCode> + SHA-256{' '}
            <InlineCode>fingerprint</InlineCode> receipts so duplicate delivery does not cause
            duplicate authoritative effects.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="ordering">Operation ordering</Heading>
          <p>
            SyncLab orders local outgoing writes using a monotonic integer{' '}
            <InlineCode>localSequence</InlineCode> and tracks server commits with a decimal bigint{' '}
            <InlineCode>changeLogSequence</InlineCode> string to avoid JavaScript 53-bit precision
            loss. Wall-clock timestamps are never used as the authoritative change-log cursor. For
            educational causal ordering models, see{' '}
            <Link
              to="/docs/algorithms/lamport-clocks"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Lamport logical clocks
            </Link>{' '}
            and{' '}
            <Link
              to="/docs/algorithms/vector-clocks"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Vector clocks
            </Link>
            .
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="failures-and-recovery">Failures and recovery</Heading>
          <MdxTable aria-label="Synchronization failures and handling">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Failure</MdxTH>
                <MdxTH>Consequence</MdxTH>
                <MdxTH>SyncLab handling</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {FAILURE_ROWS.map((row) => (
                <MdxTR key={row.failure}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.failure}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.consequence}</MdxTD>
                  <MdxTD className="text-xs">{row.handling}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <Accordion title="Retry eligibility and circuit breakers">
            Retry scheduling, backoff, jitter, and circuit-breaker state live in{' '}
            <InlineCode>packages/core/src/synchronization/retry/</InlineCode> (
            <InlineCode>classifier.ts</InlineCode>, <InlineCode>scheduler.ts</InlineCode>,{' '}
            <InlineCode>circuit-breaker.ts</InlineCode>). Only transient failures are retried;
            validation and authorization failures stop immediately.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="example">Two-replica synchronization example</Heading>
          <p>Conceptual trace showing push acknowledgement followed by incremental pull:</p>
          <MdxTable aria-label="Two-replica synchronization sequence">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Step</MdxTH>
                <MdxTH>Device Alpha</MdxTH>
                <MdxTH>Device Beta</MdxTH>
                <MdxTH>Server</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {EXAMPLE_SEQUENCE_ROWS.map((row) => (
                <MdxTR key={row.step}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.step}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs">{row.alpha}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.beta}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.server}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="implementation">Implementation modules</Heading>
          <DocsFileTree>
            <DocsFolder name="packages/core/src/synchronization" defaultOpen>
              <DocsFile name="coordinator.ts" highlight />
              <DocsFile name="ack-validator.ts" />
              <DocsFile name="http-transport.ts" />
              <DocsFile name="types.ts" />
              <DocsFolder name="pull">
                <DocsFile name="pull-engine.ts" />
                <DocsFile name="bidirectional-coordinator.ts" />
                <DocsFile name="bootstrap-engine.ts" />
                <DocsFile name="realtime-coalescer.ts" />
              </DocsFolder>
              <DocsFolder name="retry">
                <DocsFile name="classifier.ts" />
                <DocsFile name="scheduler.ts" />
                <DocsFile name="circuit-breaker.ts" />
              </DocsFolder>
              <DocsFolder name="idempotency">
                <DocsFile name="engine.ts" />
              </DocsFolder>
            </DocsFolder>
          </DocsFileTree>

          <CodeWorkspace
            title="Synchronization contracts"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="packages/core/src/synchronization/coordinator.ts"
            maxHeight={260}
          />

          <TerminalBlock
            title="Run synchronization unit tests"
            command="pnpm --filter @synclab/core test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Synchronization boundaries">
            <p>
              Synchronization completion is not automatically proof of replica convergence; local
              application is not remote acknowledgement; retries do not guarantee recovery; and
              duplicate delivery is expected rather than impossible. See{' '}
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
              title="Local persistence"
              description="SQLite WASM/OPFS, Node WAL durability, and migrations."
              href="/docs/concepts/local-persistence"
              icon="database"
            />
            <DocsLinkCard
              title="Operation lifecycle"
              description="States, transitions, validation, and final outcomes."
              href="/docs/concepts/operation-lifecycle"
              icon="workflow"
            />
            <DocsLinkCard
              title="Idempotency"
              description="Operation identity, fingerprints, and receipt retention."
              href="/docs/algorithms/idempotency"
              icon="shield"
            />
            <DocsLinkCard
              title="Conflict resolution"
              description="Handling concurrent edits when base revisions diverge."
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
