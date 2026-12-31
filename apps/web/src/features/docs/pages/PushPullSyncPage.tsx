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

const PAGE_PATH = '/docs/concepts/push-pull-synchronization';

const PAGE_MARKDOWN = `# Push and pull synchronization

Push synchronization submits bounded batches of pending local operations for authoritative processing. Pull synchronization retrieves remote change-log entries strictly after a scoped decimal sequence cursor and advances checkpoints atomically.
`;

const PUSH_VS_PULL_ROWS = [
  {
    aspect: 'Direction',
    push: 'Local replica → remote server',
    pull: 'Remote server → local replica',
  },
  {
    aspect: 'Primary input',
    push: 'PushRequestV1 (operations batch)',
    pull: 'PullRequestV1 (streamId, scoped cursor, limit)',
  },
  {
    aspect: 'Primary result',
    push: 'PushResponseV1 (per-op acknowledgements)',
    pull: 'PullResponseV1 (changes, nextCursor, hasMore)',
  },
  {
    aspect: 'Local write target',
    push: 'Updates local_outbox delivery metadata',
    pull: 'Updates local records, inbox, & checkpoint (never local_outbox)',
  },
  {
    aspect: 'Common failure',
    push: 'Timeout / lost response → outcome_unknown',
    pull: 'Interrupted page → resume from last committed cursor',
  },
] as const;

const PUSH_FIELDS_ROWS = [
  {
    field: 'messageType',
    type: "'sync.push.request'",
    required: 'Yes',
    role: 'Discriminated protocol message tag.',
  },
  {
    field: 'protocolVersion',
    type: '1',
    required: 'Yes',
    role: 'Explicit wire compatibility version.',
  },
  {
    field: 'requestId / batchId',
    type: 'branded string',
    required: 'Yes',
    role: 'Request and batch correlation identifiers.',
  },
  {
    field: 'workspaceId / projectId / deviceId',
    type: 'UUID / branded',
    required: 'Yes',
    role: 'Verified against every operation inside the batch.',
  },
  {
    field: 'operations',
    type: 'OperationEnvelopeV1[]',
    required: 'Yes (1..100)',
    role: 'Immutable full-replacement mutations.',
  },
  {
    field: 'operationDependencies',
    type: 'Record<opId, predOpId>',
    required: 'No',
    role: 'External dependency map preserving envelope fingerprints.',
  },
] as const;

const PULL_FIELDS_ROWS = [
  {
    field: 'messageType',
    type: "'sync.pull.request'",
    required: 'Yes',
    role: 'Discriminated pull message tag.',
  },
  {
    field: 'protocolVersion',
    type: '1',
    required: 'Yes',
    role: 'Explicit wire compatibility version.',
  },
  {
    field: 'streamId',
    type: 'branded string',
    required: 'Yes',
    role: 'Logical change stream identifier.',
  },
  {
    field: 'cursor',
    type: 'string | null',
    required: 'Yes',
    role: 'Scoped cursor workspaceId:projectId:sequence (null = start).',
  },
  {
    field: 'limit',
    type: 'number (1..500)',
    required: 'Yes',
    role: 'Requested page size (default 100 in PullSyncEngine).',
  },
] as const;

const LIMITS_ROWS = [
  { limit: 'maxBatchOperations', value: '100', note: 'Operations per push batch.' },
  { limit: 'maxRequestBytes', value: '1_048_576 (1 MiB)', note: 'Matches Fastify bodyLimit.' },
  { limit: 'maxOperationBytes', value: '65_536 (64 KiB)', note: 'Matches PG/SQLite payload caps.' },
  { limit: 'maxPayloadDepth', value: '20', note: 'Prevents deeply nested JSON exhaustion.' },
  { limit: 'maxObjectProperties', value: '256', note: 'Per-object key bound.' },
  { limit: 'maxArrayLength', value: '1_000', note: 'Per-array element bound.' },
  { limit: 'maxStringLength', value: '16_384', note: 'Per-string character bound.' },
  { limit: 'maxPullPageSize', value: '500', note: 'Maximum changes per pull response.' },
] as const;

const PARTIAL_FAILURE_ROWS = [
  {
    scenario: 'Push request times out',
    consequence: 'Server commit outcome uncertain',
    handling: 'Keep operationId as outcome_unknown; replay safely.',
  },
  {
    scenario: 'Subset of batch rejected',
    consequence: 'Partial batch success',
    handling: 'Process each operationAcknowledgementSchema item independently.',
  },
  {
    scenario: 'Pull interrupted mid-run',
    consequence: 'Only earlier pages committed',
    handling: 'Resume from durable local checkpoint cursor.',
  },
  {
    scenario: 'Local apply transaction fails',
    consequence: 'Page changes not persisted',
    handling: 'Rollback keeps checkpoint behind unapplied entries.',
  },
  {
    scenario: 'Cursor expired / compacted',
    consequence: 'Server returns sync.resync.required',
    handling: 'Handle CURSOR_EXPIRED / HISTORY_COMPACTED via bootstrap.',
  },
] as const;

const ACK_SAMPLE_JSON = `{
  "messageType": "sync.push.response",
  "protocolVersion": 1,
  "requestId": "req_example_01",
  "batchId": "batch_example_01",
  "results": [
    {
      "operationId": "op_example_01",
      "status": "applied",
      "resultRevision": "2",
      "changeLogSequence": "42"
    },
    {
      "operationId": "op_example_02",
      "status": "duplicate",
      "originalResultRevision": "1",
      "changeLogSequence": "41"
    }
  ]
}`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'packages/protocol/src/limits.ts',
    language: 'typescript',
    code: `export const DEFAULT_PROTOCOL_LIMITS: ProtocolLimits = {
  maxBatchOperations: 100,
  maxRequestBytes: 1_048_576, // 1 MiB (matches Fastify bodyLimit)
  maxOperationBytes: 65_536, // 64 KiB (matches PG/SQLite payload caps)
  maxPayloadDepth: 20,
  maxObjectProperties: 256,
  maxArrayLength: 1_000,
  maxStringLength: 16_384,
  maxPullPageSize: 500,
};`,
  },
  {
    path: 'packages/protocol/src/schemas.ts',
    language: 'typescript',
    code: `export const scopedCursorSchema = z
  .string()
  .regex(
    /^[0-9a-fA-F-]{36}:[0-9a-fA-F-]{36}:(?:0|[1-9][0-9]*)$/,
    'Cursor must be formatted as workspaceId:projectId:sequence.',
  );

export const resyncReasonSchema = z.enum([
  'CURSOR_EXPIRED',
  'STREAM_RESET',
  'SCHEMA_INCOMPATIBLE',
  'HISTORY_COMPACTED',
  'CHECKPOINT_INVALID',
  'DEVICE_REINITIALIZATION_REQUIRED',
]);`,
  },
  {
    path: 'packages/core/src/synchronization/pull/bidirectional-coordinator.ts',
    language: 'typescript',
    code: `public rotateContextGeneration(): string {
  this.activeAbort?.abort();
  this.pushEngine.cancel();
  this.activeGeneration = generateOperationId();
  return this.activeGeneration;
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
 * Source-verified Phase 02.06 article: Push and pull synchronization.
 */
export function PushPullSyncPage() {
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
            Push and pull synchronization
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Push and pull synchronization
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand how SyncLab exchanges bounded outgoing operation batches and pulls incremental
          remote changes using scoped decimal sequence cursors.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/packages/core/src/synchronization/pull/pull-engine.ts`}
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
            Push and pull synchronization are complementary directions guarded by a unified{' '}
            <InlineCode>BidirectionalSyncCoordinator</InlineCode>. Calling{' '}
            <InlineCode>rotateContextGeneration()</InlineCode> on sign-out or workspace/project
            switch aborts in-flight requests and discards stale responses immediately (
            <InlineCode>INT-010</InlineCode>).
          </p>
          <MdxTable aria-label="Push vs pull synchronization comparison">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Characteristic</MdxTH>
                <MdxTH>Push</MdxTH>
                <MdxTH>Pull</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {PUSH_VS_PULL_ROWS.map((row) => (
                <MdxTR key={row.aspect}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.aspect}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.push}</MdxTD>
                  <MdxTD className="text-xs">{row.pull}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="push-protocol">Push request and response contracts</Heading>
          <MdxTable aria-label="PushRequestV1 schema fields">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Field</MdxTH>
                <MdxTH>Type</MdxTH>
                <MdxTH>Required</MdxTH>
                <MdxTH>Responsibility</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {PUSH_FIELDS_ROWS.map((row) => (
                <MdxTR key={row.field}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.field}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.type}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.required}</MdxTD>
                  <MdxTD className="text-xs">{row.role}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <CodeBlock
            code={ACK_SAMPLE_JSON}
            language="json"
            filename="sanitized-push-response.example.json"
            showLineNumbers
          />
          <p>
            Every response entry in <InlineCode>results</InlineCode> carries a unique{' '}
            <InlineCode>operationId</InlineCode> with status <InlineCode>applied</InlineCode>,{' '}
            <InlineCode>duplicate</InlineCode>, <InlineCode>conflict</InlineCode>,{' '}
            <InlineCode>rejected</InlineCode>, <InlineCode>dependency_blocked</InlineCode>, or{' '}
            <InlineCode>unknown</InlineCode>.
          </p>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="pull-and-cursors">Pull synchronization and scoped cursors</Heading>
          <DocsSteps>
            <DocsStep title="Validate active scope & read durable checkpoint">
              Confirm <InlineCode>workspaceId</InlineCode>, <InlineCode>projectId</InlineCode>, and{' '}
              <InlineCode>deviceId</InlineCode> match the local SQLite database, then load the
              current decimal sequence cursor.
            </DocsStep>
            <DocsStep title="Fetch bounded pages">
              Request up to <InlineCode>pageSize</InlineCode> entries (default{' '}
              <InlineCode>100</InlineCode>, capped at <InlineCode>500</InlineCode>) for up to{' '}
              <InlineCode>maxPages</InlineCode> pages per run (default <InlineCode>5</InlineCode>,
              capped at <InlineCode>20</InlineCode>).
            </DocsStep>
            <DocsStep title="Commit changes and checkpoint atomically">
              <InlineCode>PullSyncEngine</InlineCode> commits remote changes, shadow base state,
              conflict evidence, inbox metadata, and checkpoint advance inside ONE local transaction
              (<InlineCode>PULL-008</InlineCode>) — never writing outgoing{' '}
              <InlineCode>local_outbox</InlineCode> entries (<InlineCode>PULL-012</InlineCode>).
            </DocsStep>
          </DocsSteps>
          <MdxTable aria-label="PullRequestV1 schema fields">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Field</MdxTH>
                <MdxTH>Type</MdxTH>
                <MdxTH>Required</MdxTH>
                <MdxTH>Responsibility</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {PULL_FIELDS_ROWS.map((row) => (
                <MdxTR key={row.field}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.field}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.type}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.required}</MdxTD>
                  <MdxTD className="text-xs">{row.role}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="protocol-limits">Protocol safety limits</Heading>
          <MdxTable aria-label="DEFAULT_PROTOCOL_LIMITS safety bounds">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Limit</MdxTH>
                <MdxTH>Default</MdxTH>
                <MdxTH>Purpose</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {LIMITS_ROWS.map((row) => (
                <MdxTR key={row.limit}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.limit}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.value}</MdxTD>
                  <MdxTD className="text-xs">{row.note}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <Accordion title="Protocol security and tenant validation">
            Client-provided <InlineCode>workspaceId</InlineCode>, <InlineCode>projectId</InlineCode>
            , and <InlineCode>deviceId</InlineCode> fields are never trusted as proof of
            authorization. Every operation inside a push batch must match the batch scope, and
            server-side authentication plus PostgreSQL RLS remain mandatory.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="partial-failures">Partial failures and resync</Heading>
          <MdxTable aria-label="Push and pull partial failure handling">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Scenario</MdxTH>
                <MdxTH>Consequence</MdxTH>
                <MdxTH>Handling</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {PARTIAL_FAILURE_ROWS.map((row) => (
                <MdxTR key={row.scenario}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.scenario}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.consequence}</MdxTD>
                  <MdxTD className="text-xs">{row.handling}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="implementation">Implementation modules</Heading>
          <DocsFileTree>
            <DocsFolder name="packages/protocol/src" defaultOpen>
              <DocsFile name="schemas.ts" highlight />
              <DocsFile name="limits.ts" highlight />
              <DocsFile name="transport.ts" />
              <DocsFile name="cursors.ts" />
            </DocsFolder>
            <DocsFolder name="packages/core/src/synchronization">
              <DocsFile name="coordinator.ts" />
              <DocsFile name="ack-validator.ts" />
              <DocsFolder name="pull">
                <DocsFile name="pull-engine.ts" highlight />
                <DocsFile name="bidirectional-coordinator.ts" />
                <DocsFile name="bootstrap-engine.ts" />
                <DocsFile name="realtime-coalescer.ts" />
              </DocsFolder>
            </DocsFolder>
          </DocsFileTree>

          <CodeWorkspace
            title="Protocol limits & cursor contracts"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="packages/protocol/src/limits.ts"
            maxHeight={260}
          />

          <TerminalBlock
            title="Run protocol validation tests"
            command="pnpm --filter @synclab/protocol test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Protocol boundaries">
            <p>
              A successful push does not prove all other replicas pulled the change, and a
              successful pull does not acknowledge pending outgoing writes. Cursor values are
              strictly scoped decimals (never wall-clock timestamps), and exactly-once network
              delivery is never assumed.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Conflict resolution"
              description="Concurrent edits, structural diffs, and conservative policies."
              href="/docs/concepts/conflict-resolution"
              icon="merge"
            />
            <DocsLinkCard
              title="Operation queues"
              description="Priority ordering, leases, fencing tokens, and backpressure."
              href="/docs/concepts/operation-queues"
              icon="queue"
            />
            <DocsLinkCard
              title="Idempotency"
              description="Immutable operation IDs and SHA-256 receipt verification."
              href="/docs/algorithms/idempotency"
              icon="shield"
            />
            <DocsLinkCard
              title="Replica convergence"
              description="Canonical SHA-256 hashing and Merkle tree checks."
              href="/docs/algorithms/convergence"
              icon="convergence"
            />
          </div>
        </section>
      </DocsContent>

      <DocsPagination prev={prev} next={next} />
    </article>
  );
}
