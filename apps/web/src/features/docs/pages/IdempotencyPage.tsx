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

const PAGE_PATH = '/docs/algorithms/idempotency';

const PAGE_MARKDOWN = `# Idempotency

Idempotency ensures repeated delivery of the same logical operation yields an equivalent authoritative effect within the receipt retention boundary (90-day full receipt default with identity tombstones preserved).
`;

const NATURAL_VS_NOT_ROWS = [
  {
    op: 'Set status to completed',
    repeated: 'Status remains completed',
    natural: 'Yes (ignoring side effects)',
  },
  { op: 'Set counter to 10', repeated: 'Counter remains 10', natural: 'Yes' },
  {
    op: 'Increment counter by 5',
    repeated: 'Counter increases repeatedly',
    natural: 'No — requires deduplication',
  },
  {
    op: 'Append item to a list',
    repeated: 'Duplicate entries created',
    natural: 'No — requires deduplication',
  },
  { op: 'Remove existing set member', repeated: 'Member remains absent', natural: 'Yes' },
  {
    op: 'Create record with generated ID',
    repeated: 'Multiple records created',
    natural: 'No — requires client identity',
  },
] as const;

const COUNTER_EXAMPLE_ROWS = [
  { behavior: 'Without duplicate protection', first: '15', second: '20', final: '20 (corrupted)' },
  {
    behavior: 'With effective deduplication',
    first: '15',
    second: 'No additional increment',
    final: '15 (expected)',
  },
] as const;

const DELIVERY_MODELS_ROWS = [
  {
    model: 'At-most-once delivery',
    meaning: 'Operation may be delivered 0 or 1 time; lost packets are not retried.',
  },
  {
    model: 'At-least-once delivery',
    meaning: 'Retries ensure delivery under availability assumptions; duplicates expected.',
  },
  {
    model: 'Exactly-once processing effect',
    meaning: 'Logical effect commits once inside a defined transactional boundary.',
  },
  {
    model: 'Idempotent processing',
    meaning: 'Repeated execution produces an equivalent intended effect.',
  },
] as const;

const DEDUP_CLASS_ROWS = [
  { code: 'new_operation', outcome: 'execute', note: 'First sighting — apply & persist receipt.' },
  {
    code: 'duplicate_applied',
    outcome: 'replay',
    note: 'Prior commit found with matching fingerprint.',
  },
  {
    code: 'duplicate_terminal_outcome',
    outcome: 'replay',
    note: 'Prior conflict or rejection replayed.',
  },
  {
    code: 'identity_mismatch',
    outcome: 'identity_mismatch',
    note: 'Same operationId reused with mutated payload — rejected.',
  },
  {
    code: 'concurrent_processing',
    outcome: 'temporarily_unavailable',
    note: 'Overlapping attempt currently executing.',
  },
  {
    code: 'retention_boundary_exceeded',
    outcome: 'recovery_required',
    note: 'Older than full receipt retention window.',
  },
] as const;

const HTTP_METHODS_ROWS = [
  { method: 'GET / HEAD', spec: 'Safe & idempotent', note: 'Read-only retrieval.' },
  { method: 'PUT', spec: 'Idempotent', note: 'Full replacement at target URI.' },
  { method: 'DELETE', spec: 'Idempotent', note: 'Target remains deleted.' },
  {
    method: 'POST',
    spec: 'Not inherently idempotent',
    note: 'SyncLab achieves idempotency via operationId + receipt ledger.',
  },
  { method: 'PATCH', spec: 'Depends on semantics', note: 'May or may not be idempotent.' },
] as const;

const RETENTION_ROWS = [
  { field: 'fullReceiptDays', value: '90', note: 'Full stored receipt retention window.' },
  {
    field: 'preserveIdentityTombstones',
    value: 'true',
    note: 'Keeps compact identity tombstones after archival.',
  },
  { field: 'maxBatchSize', value: '500', note: 'Maximum receipts processed per archival batch.' },
  {
    field: 'autoCleanupEnabled',
    value: 'false',
    note: 'Manual/explicit retention control by default.',
  },
] as const;

const FINGERPRINT_EXCERPT = `// Excerpt from packages/protocol/src/fingerprints.ts
export const FINGERPRINT_INCLUDED_FIELDS = [
  'protocolVersion',
  'operationId',
  'workspaceId',
  'projectId',
  'deviceId',
  'collectionId',
  'recordId',
  'operation',
  'baseRevision',
  'schemaVersion',
] as const;

export const FINGERPRINT_EXCLUDED_FIELDS = [
  'requestId',
  'batchId',
  'retryAttempt',
  'createdAt',
  'authorizationToken',
  'traceContext',
] as const;`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'packages/core/src/synchronization/idempotency/types.ts',
    language: 'typescript',
    code: `export const CURRENT_FINGERPRINT_VERSION = 'jcs-sha256-v1' as const;

export const DEFAULT_RETENTION_POLICY: RetentionPolicy = {
  fullReceiptDays: 90,
  preserveIdentityTombstones: true,
  maxBatchSize: 500,
  autoCleanupEnabled: false,
};`,
  },
  {
    path: 'packages/protocol/src/fingerprints.ts',
    language: 'typescript',
    code: `// NOTE: A fingerprint is NOT a digital signature or proof of authorization.
export async function computeOperationFingerprint(
  envelope: OperationEnvelopeV1,
  limits: ProtocolLimits = DEFAULT_PROTOCOL_LIMITS,
): Promise<string> {
  const canonical = buildCanonicalOperationFingerprintInput(envelope, limits);
  const bytes = new TextEncoder().encode(canonical);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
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
 * Source-verified Phase 02.08 article: Idempotency.
 */
export function IdempotencyPage() {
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
            Idempotency
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Idempotency
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand how SyncLab handles repeated operation delivery, canonical SHA-256
          fingerprinting, receipt deduplication, and safe synchronization retries.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/packages/core/src/synchronization/idempotency/types.ts`}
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
            An operation is idempotent when applying it repeatedly produces an equivalent intended
            effect (conceptually <code>f(f(x)) = f(x)</code>). In distributed systems, retries and
            lost acknowledgements are unavoidable — idempotent processing prevents duplicate
            delivery from corrupting authoritative state.
          </p>
          <MdxTable aria-label="Idempotent vs non-idempotent operations">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Operation</MdxTH>
                <MdxTH>Repeated application</MdxTH>
                <MdxTH>Naturally idempotent?</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {NATURAL_VS_NOT_ROWS.map((row) => (
                <MdxTR key={row.op}>
                  <MdxTD className="text-xs font-medium text-[var(--foreground)]">{row.op}</MdxTD>
                  <MdxTD className="text-xs">{row.repeated}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.natural}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="duplicate-example">Duplicate delivery example</Heading>
          <p>
            Conceptual counter starting at <strong>10</strong> receiving the same logical{' '}
            <strong>+5</strong> increment twice:
          </p>
          <MdxTable aria-label="Conceptual duplicate increment comparison">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Processing behavior</MdxTH>
                <MdxTH>1st delivery</MdxTH>
                <MdxTH>2nd delivery</MdxTH>
                <MdxTH>Final value</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {COUNTER_EXAMPLE_ROWS.map((row) => (
                <MdxTR key={row.behavior}>
                  <MdxTD className="text-xs font-medium text-[var(--foreground)]">
                    {row.behavior}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs">{row.first}</MdxTD>
                  <MdxTD className="text-xs">{row.second}</MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.final}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="fingerprinting">Operation identity and canonical fingerprinting</Heading>
          <p>
            A unique <InlineCode>operationId</InlineCode> alone never proves idempotency. SyncLab
            hashes immutable fields using canonical JSON serialization (
            <InlineCode>jcs-sha256-v1</InlineCode>) while excluding volatile transport metadata so
            retries compute identical digests and tampered payloads trigger{' '}
            <InlineCode>identity_mismatch</InlineCode>.
          </p>
          <CodeBlock
            code={FINGERPRINT_EXCERPT}
            language="typescript"
            filename="packages/protocol/src/fingerprints.ts"
            showLineNumbers
          />
          <DocsCallout type="note" title="Fingerprints are not signatures">
            <p>
              As noted in <InlineCode>fingerprints.ts</InlineCode>, a SHA-256 fingerprint is a
              deterministic payload digest — not a digital signature or proof of authorization.
              Workspace isolation, auth, and PostgreSQL RLS still run on every request.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="deduplication-classifications">Deduplication classifications</Heading>
          <MdxTable aria-label="SyncLab DuplicateClassification values">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Classification</MdxTH>
                <MdxTH>Decision</MdxTH>
                <MdxTH>Meaning</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {DEDUP_CLASS_ROWS.map((row) => (
                <MdxTR key={row.code}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.code}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.outcome}</MdxTD>
                  <MdxTD className="text-xs">{row.note}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="lost-ack">Lost acknowledgement recovery flow</Heading>
          <DocsSteps>
            <DocsStep title="Transmit with immutable operationId">
              Send the operation batch with <InlineCode>operationId</InlineCode> and canonical
              payload.
            </DocsStep>
            <DocsStep title="Server commits & stores receipt atomically">
              Domain state update, change-log append, and receipt insert commit together.
            </DocsStep>
            <DocsStep title="Response drops — mark outcome_unknown">
              Client retains the exact <InlineCode>operationId</InlineCode> rather than generating a
              new identifier.
            </DocsStep>
            <DocsStep title="Replay matches receipt">
              Server verifies matching <InlineCode>operationFingerprint</InlineCode>, returns{' '}
              <InlineCode>status: duplicate</InlineCode>, and client marks the outbox entry{' '}
              <InlineCode>acknowledged</InlineCode>.
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="delivery-and-http">Delivery semantics and HTTP methods</Heading>
          <MdxTable aria-label="Delivery semantics comparison">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Model</MdxTH>
                <MdxTH>Meaning</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {DELIVERY_MODELS_ROWS.map((row) => (
                <MdxTR key={row.model}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.model}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.meaning}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <MdxTable aria-label="HTTP method idempotency semantics">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Method</MdxTH>
                <MdxTH>HTTP semantics</MdxTH>
                <MdxTH>SyncLab note</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {HTTP_METHODS_ROWS.map((row) => (
                <MdxTR key={row.method}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.method}
                  </MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.spec}</MdxTD>
                  <MdxTD className="text-xs">{row.note}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="retention-policy">Receipt retention boundaries</Heading>
          <MdxTable aria-label="Default idempotency retention policy">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Field</MdxTH>
                <MdxTH>Default</MdxTH>
                <MdxTH>Note</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {RETENTION_ROWS.map((row) => (
                <MdxTR key={row.field}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.field}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.value}</MdxTD>
                  <MdxTD className="text-xs">{row.note}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <Accordion title="External side effects require separate protection">
            Deduplicating a database write does not automatically deduplicate emails, webhooks, or
            third-party API calls. Downstream systems must enforce their own idempotency keys.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="implementation">Implementation modules</Heading>
          <DocsFileTree>
            <DocsFolder name="packages/core/src/synchronization/idempotency" defaultOpen>
              <DocsFile name="types.ts" highlight />
              <DocsFile name="engine.ts" />
              <DocsFile name="idempotency.test.ts" />
            </DocsFolder>
            <DocsFolder name="packages/protocol/src">
              <DocsFile name="fingerprints.ts" highlight />
              <DocsFile name="serialization.ts" />
            </DocsFolder>
          </DocsFileTree>

          <CodeWorkspace
            title="Idempotency retention & fingerprinting"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="packages/core/src/synchronization/idempotency/types.ts"
            maxHeight={260}
          />

          <TerminalBlock
            title="Run idempotency & replay tests"
            command="pnpm --filter @synclab/core test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Idempotency boundaries">
            <p>
              SyncLab never claims exactly-once network delivery or unbounded forever-deduplication.
              Idempotent effects depend on immutable <InlineCode>operationId</InlineCode>, canonical
              fingerprints, atomic database commits, tenant-scoped authorization, and the configured
              receipt retention window.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Replica convergence"
              description="Canonical hashing, Merkle trees, and quiescence checks."
              href="/docs/algorithms/convergence"
              icon="convergence"
            />
            <DocsLinkCard
              title="Conflict resolution"
              description="Concurrent edits vs. duplicate operation replay."
              href="/docs/concepts/conflict-resolution"
              icon="merge"
            />
            <DocsLinkCard
              title="Push and pull synchronization"
              description="Batch transport, acknowledgements, and scoped cursors."
              href="/docs/concepts/push-pull-synchronization"
              icon="syncArrows"
            />
            <DocsLinkCard
              title="Guarantees & limits"
              description="Verified system guarantees and explicit non-claims."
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
