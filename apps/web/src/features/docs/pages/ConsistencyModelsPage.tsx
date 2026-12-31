import { Link } from 'react-router';
import { SDK_VERSION } from '@synclab/sdk';
import { Accordion, Icon, InlineCode, useToast } from '@synclab/ui';
import { DOCS_CHANGELOG_URL, DOCS_GITHUB_REPO, getDocsNeighbors } from '../docs-registry';
import { DocsPagination } from '../DocsPagination';
import { DocsCallout } from '../mdx/DocsCallout';
import { DocsContent } from '../mdx/DocsContent';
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

const PAGE_PATH = '/docs/concepts/consistency-models';

const PAGE_MARKDOWN = `# Consistency models

A consistency model defines the guarantees a distributed system provides about the ordering and visibility of reads and writes. Offline-first systems permit temporary divergence during partitions rather than claiming global linearizability.
`;

const MODELS_ROWS = [
  {
    model: 'Linearizability',
    guarantee: 'Operations appear atomic and respect real-time precedence.',
    implications: 'Behaves like a single real-time object; requires coordination under partitions.',
  },
  {
    model: 'Sequential consistency',
    guarantee: 'Common sequential order preserving each process program order.',
    implications: 'Need not respect cross-process real-time precedence.',
  },
  {
    model: 'Causal consistency',
    guarantee: 'Causally related operations observed in causal order.',
    implications: 'Concurrent operations may appear in different orders.',
  },
  {
    model: 'Eventual consistency',
    guarantee: 'Replicas converge once updates cease under delivery/policy assumptions.',
    implications: 'Permits temporary divergence; no universal convergence deadline.',
  },
  {
    model: 'Strong eventual consistency',
    guarantee: 'Replicas with the same relevant updates converge without global agreement.',
    implications: 'Requires compatible CRDT or deterministic merge assumptions.',
  },
] as const;

const SESSION_ROWS = [
  { guarantee: 'Read-your-writes', meaning: 'A session observes its own completed writes.' },
  { guarantee: 'Monotonic reads', meaning: 'Later reads do not move backward in version order.' },
  { guarantee: 'Monotonic writes', meaning: 'Session writes apply in required session order.' },
  { guarantee: 'Writes-follow-reads', meaning: 'Writes respect dependencies from prior reads.' },
] as const;

const CAP_OPTIONS_ROWS = [
  {
    approach: 'Prioritize linearizable consistency',
    behavior: 'Block or reject operations that cannot coordinate across the partition.',
  },
  {
    approach: 'Prioritize availability (local-first)',
    behavior: 'Permit supported local operations while allowing temporary replica divergence.',
  },
] as const;

const SYNCLAB_BEHAVIOR_ROWS = [
  {
    layer: 'Local client reads & writes',
    behavior: 'Immediate local visibility; does not prove cloud commit.',
    status: 'Implemented',
  },
  {
    layer: 'Cloud PostgreSQL writes',
    behavior: 'ACID transactions with RLS & optimistic revision checks.',
    status: 'Implemented',
  },
  {
    layer: 'Push / pull replication',
    behavior: 'At-least-once delivery, scoped decimal cursors, explicit conflicts.',
    status: 'Implemented',
  },
  {
    layer: 'Global linearizability',
    behavior: 'Not claimed or implemented across disconnected replicas.',
    status: 'Non-claim',
  },
  {
    layer: 'Causal/CRDT models',
    behavior: 'Educational playgrounds & core algorithm library.',
    status: 'Educational / library',
  },
] as const;

const CORE_CONCEPTS_SUMMARY_ROWS = [
  {
    num: '02.01',
    title: 'Offline-first architecture',
    href: '/docs/concepts/offline-first',
    focus: 'Local interaction, state separation & trade-offs',
  },
  {
    num: '02.02',
    title: 'Offline synchronization',
    href: '/docs/concepts/synchronization',
    focus: 'Data exchange, receipts & reconciliation',
  },
  {
    num: '02.03',
    title: 'Local persistence',
    href: '/docs/concepts/local-persistence',
    focus: 'SQLite WASM/OPFS, WAL durability & migrations',
  },
  {
    num: '02.04',
    title: 'Operation lifecycle',
    href: '/docs/concepts/operation-lifecycle',
    focus: 'Schemas, state transitions & final outcomes',
  },
  {
    num: '02.05',
    title: 'Operation queues',
    href: '/docs/concepts/operation-queues',
    focus: 'Ordering, leasing, fencing & backpressure',
  },
  {
    num: '02.06',
    title: 'Push and pull synchronization',
    href: '/docs/concepts/push-pull-synchronization',
    focus: 'Wire limits, batches & scoped cursors',
  },
  {
    num: '02.07',
    title: 'Conflict resolution',
    href: '/docs/concepts/conflict-resolution',
    focus: 'Conservative policies & deterministic tie-breaks',
  },
  {
    num: '02.08',
    title: 'Idempotency',
    href: '/docs/algorithms/idempotency',
    focus: 'SHA-256 fingerprints & receipt deduplication',
  },
  {
    num: '02.09',
    title: 'Replica convergence',
    href: '/docs/algorithms/convergence',
    focus: 'Quiescence, Merkle roots & CRDT laws',
  },
  {
    num: '02.10',
    title: 'Consistency models',
    href: '/docs/concepts/consistency-models',
    focus: 'Visibility, ordering, CAP & session guarantees',
  },
  {
    num: '02.11',
    title: 'Network failures',
    href: '/docs/concepts/network-failures',
    focus: 'Fault injection, timeouts, retries & recovery',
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
 * Source-verified Phase 02.10 educational article: Consistency models.
 */
export function ConsistencyModelsPage() {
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
            Consistency models
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Consistency models
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand distributed consistency models, session guarantees, CAP trade-offs, and the
          exact consistency boundaries of SyncLab.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/packages/core/src/consistency/contracts.ts`}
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
            A consistency model defines what values reads may return and how operations appear
            ordered across independently maintained state. Distributed consistency is distinct from
            ACID transaction consistency (preserving database invariants) and from replica
            convergence alone.
          </p>
          <MdxTable aria-label="Distributed consistency models overview">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Model</MdxTH>
                <MdxTH>Primary guarantee</MdxTH>
                <MdxTH>Implications</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {MODELS_ROWS.map((row) => (
                <MdxTR key={row.model}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.model}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.guarantee}</MdxTD>
                  <MdxTD className="text-xs">{row.implications}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <p>
            &ldquo;Strong consistency&rdquo; is an imprecise umbrella term — when a formal guarantee
            is required, specify the exact model (such as linearizability or strict
            serializability). Remember that Lamport timestamps alone do not implement causal
            consistency.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="session-guarantees">Session guarantees</Heading>
          <MdxTable aria-label="Client session consistency guarantees">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Guarantee</MdxTH>
                <MdxTH>Meaning</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {SESSION_ROWS.map((row) => (
                <MdxTR key={row.guarantee}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.guarantee}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.meaning}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <p>
            In offline-first apps, local writes appear immediately on the originating device, which
            resembles read-your-writes locally — yet local visibility does not prove remote
            persistence or cross-device read-your-writes guarantees.
          </p>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="cap-theorem">Network partitions and the CAP theorem</Heading>
          <p>
            During a network partition, a distributed system cannot simultaneously guarantee both{' '}
            <strong>linearizable consistency</strong> and <strong>CAP availability</strong> (every
            non-failing node eventually responds) for all affected operations. CAP is not
            &ldquo;pick any two at all times,&rdquo; CAP availability is not uptime percentage, and
            CAP consistency is not ACID consistency.
          </p>
          <MdxTable aria-label="Design choices during a network partition">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Approach</MdxTH>
                <MdxTH>Partition behavior</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {CAP_OPTIONS_ROWS.map((row) => (
                <MdxTR key={row.approach}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.approach}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.behavior}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <Accordion title="Consistency vs. database transaction isolation">
            PostgreSQL isolation levels (such as serializable or snapshot isolation) govern
            concurrent server transactions — they do not eliminate delayed visibility on offline
            client replicas.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="synclab-consistency">Consistency behavior in SyncLab</Heading>
          <MdxTable aria-label="SyncLab actual consistency behavior">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Layer</MdxTH>
                <MdxTH>Observed behavior</MdxTH>
                <MdxTH>Status</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {SYNCLAB_BEHAVIOR_ROWS.map((row) => (
                <MdxTR key={row.layer}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.layer}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.behavior}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.status}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>

          <DocsSteps>
            <DocsStep title="Isolate a replica in Device Studio (/devices)">
              Observe immediate local write visibility on <strong>Device Alpha</strong> while{' '}
              <strong>Device Beta</strong> continues showing the prior state.
            </DocsStep>
            <DocsStep title="Restore transport & synchronize">
              Click <strong>Enable transport</strong> and manually sync both replicas; inspect
              matching counts and verify digests in <InlineCode>/convergence</InlineCode>.
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Explicit non-claims">
            <p>
              Offline-first architecture does not automatically guarantee any single formal
              consistency model. Eventual consistency provides no universal convergence deadline;
              local writes do not imply global visibility; replica convergence does not imply
              linearizability; and CRDTs do not enforce all business invariants.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="core-concepts-summary">Core Concepts summary</Heading>
          <MdxTable aria-label="Core Concepts completed articles summary">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Phase</MdxTH>
                <MdxTH>Article</MdxTH>
                <MdxTH>Primary focus</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {CORE_CONCEPTS_SUMMARY_ROWS.map((row) => (
                <MdxTR key={row.num}>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.num}</MdxTD>
                  <MdxTD className="text-xs font-medium whitespace-nowrap">
                    {row.href === PAGE_PATH ? (
                      <span className="text-[var(--foreground)]">
                        {row.title}{' '}
                        <span className="font-normal text-[var(--foreground-muted)]">
                          (this page)
                        </span>
                      </span>
                    ) : (
                      <Link
                        to={row.href}
                        className="text-[var(--foreground)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--interactive-foreground)] hover:decoration-[var(--interactive-outline)]"
                      >
                        {row.title}
                      </Link>
                    )}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.focus}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <p>
            You have completed the <strong>Core Concepts</strong> section. Explore related published
            reference and Algorithm Academy pages:
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Replica convergence"
              description="Merkle tree verification and quiescence checks."
              href="/docs/algorithms/convergence"
              icon="convergence"
            />
            <DocsLinkCard
              title="Lamport logical clocks"
              description="Interactive scalar logical clock playground."
              href="/docs/algorithms/lamport-clocks"
              icon="clock"
            />
            <DocsLinkCard
              title="Vector clocks"
              description="Detecting happens-before vs. concurrent events."
              href="/docs/algorithms/vector-clocks"
              icon="layers"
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
