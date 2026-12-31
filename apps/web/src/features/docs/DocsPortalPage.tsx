import { Link } from 'react-router';
import { SDK_VERSION } from '@synclab/sdk';
import { CodeBlock, Icon, InlineCode, type SyncLabIconName } from '@synclab/ui';
import { DOCS_CHANGELOG_URL, DOCS_GITHUB_REPO, getDocsNeighbors } from './docs-registry';
import { DocsPagination } from './DocsPagination';
import { IntroductionArchitecture } from './IntroductionArchitecture';
import { IntroductionScenario } from './IntroductionScenario';
import { DocsCallout } from './mdx/DocsCallout';
import { DocsContent } from './mdx/DocsContent';
import { DocsLinkCard } from './mdx/DocsLinkCard';
import { docsMdxComponents } from './mdx/mdx-components';

const {
  table: MdxTable,
  thead: MdxTHead,
  tbody: MdxTBody,
  tr: MdxTR,
  th: MdxTH,
  td: MdxTD,
} = docsMdxComponents;

const PROBLEM_ROWS = [
  {
    problem: 'Offline connectivity',
    approach: 'Local state persistence and durable pending operations',
    to: '/docs/concepts/local-persistence',
  },
  {
    problem: 'Duplicate requests',
    approach: 'Idempotent operation processing within receipt retention window',
    to: '/docs/algorithms/idempotency',
  },
  {
    problem: 'Interrupted synchronization',
    approach: 'Bounded retry backoff and recovery workflows',
    to: '/docs/concepts/network-failures',
  },
  {
    problem: 'Concurrent changes',
    approach: 'Explicit three-way diffing and configured conflict policies',
    to: '/docs/concepts/conflict-resolution',
  },
  {
    problem: 'Inconsistent replicas',
    approach: 'Canonical state hashing and Merkle divergence checks',
    to: '/docs/algorithms/convergence',
  },
  {
    problem: 'Uncertain operation outcomes',
    approach: 'Operation identity tracking and receipt lookup',
    to: '/docs/reference/error-codes',
  },
  {
    problem: 'Network instability',
    approach: 'Seeded failure simulation for loss, delay, and reordering',
    to: '/playground',
  },
] as const;

const LIFECYCLE_STEPS = [
  {
    title: 'Step 1 — Local operations',
    body: 'A device creates or modifies a record against local storage. Where supported, the corresponding outgoing operation is committed atomically in the same transaction.',
  },
  {
    title: 'Step 2 — Pending synchronization',
    body: 'Unacknowledged mutations stay queued in the local outbox. Local commit success never implies authoritative server acknowledgement.',
  },
  {
    title: 'Step 3 — Network communication',
    body: 'When connectivity is available, the client exchanges batches with the synchronization service using typed transport adapters.',
  },
  {
    title: 'Step 4 — Operation processing',
    body: 'The server validates authorization, schemas, and request fingerprints. Duplicate operation IDs reuse recorded receipts inside the retention window.',
  },
  {
    title: 'Step 5 — Reconciliation',
    body: 'Clients pull authoritative change-log entries into a staging inbox, deduplicate by cursor, and apply conflict policies cleanly.',
  },
  {
    title: 'Step 6 — Verification',
    body: 'Developers inspect operation outcomes, compare replica manifests, and check whether replicas converge under the chosen protocol rules.',
  },
] as const;

const CAPABILITIES = [
  {
    title: 'Offline-first synchronization',
    body: 'Applications continue reading and mutating local state while disconnected, queuing outgoing operations durably.',
  },
  {
    title: 'Network failure simulation',
    body: 'Reproduce packet loss, latency, duplication, reordering, and interrupted acknowledgements using seeded deterministic streams.',
  },
  {
    title: 'Conflict resolution',
    body: 'Inspect overlapping field edits with structural three-way diffing, explicit policies, and operation-level merging where supported.',
  },
  {
    title: 'Recovery and reconciliation',
    body: 'Inspect dead-letter queues, retry budgets, stale claim recovery, and startup reconciliation after interrupted sync runs.',
  },
  {
    title: 'Replica convergence',
    body: 'Compare canonical collection digests and Merkle tree manifests to locate divergent partitions without transferring unchanged data.',
  },
  {
    title: 'Developer integration',
    body: 'Build against typed workspace packages: @synclab/sdk, @synclab/react, @synclab/algorithms, and the local CLI registry.',
  },
  {
    title: 'Distributed systems education',
    body: 'Run real BigInt Lamport clocks, Vector clocks, and PN-Counter CRDT merge playgrounds inside the Algorithm Academy.',
  },
] as const;

const PLATFORM_GROUPS = [
  {
    label: 'Build',
    links: [
      { label: 'TypeScript SDK', to: '/sdk' },
      { label: 'React integration', to: '/react' },
      { label: 'Local persistence', to: '/storage' },
      { label: 'Dataset studio', to: '/datasets' },
    ],
  },
  {
    label: 'Simulate',
    links: [
      { label: 'Network Playground', to: '/playground' },
      { label: 'Virtual devices', to: '/devices' },
      { label: 'Network conditions', to: '/network' },
      { label: 'Chaos experiments', to: '/chaos' },
    ],
  },
  {
    label: 'Synchronize',
    links: [
      { label: 'Operation queues', to: '/queues' },
      { label: 'Push sync studio', to: '/sync' },
      { label: 'Conflict studio', to: '/conflicts' },
      { label: 'CRDT studio', to: '/crdt' },
    ],
  },
  {
    label: 'Recover',
    links: [
      { label: 'Recovery studio', to: '/recovery' },
      { label: 'Operation inspector', to: '/operations' },
      { label: 'Mutation engine', to: '/mutations' },
      { label: 'Protocol studio', to: '/protocol' },
    ],
  },
  {
    label: 'Verify',
    links: [
      { label: 'Convergence studio', to: '/convergence' },
      { label: 'Observability', to: '/observability' },
      { label: 'Benchmarks', to: '/benchmarks' },
      { label: 'Time Machine', to: '/time-machine' },
    ],
  },
] as const;

const AUDIENCES = [
  {
    role: 'Application developers',
    detail:
      'Building interfaces that stay usable offline and synchronize independent local state safely.',
  },
  {
    role: 'Backend engineers',
    detail:
      'Designing idempotent operation processing, retries, conflict handling, and durable checkpoints.',
  },
  {
    role: 'Software architects',
    detail:
      'Evaluating adapter boundaries, persistence trade-offs, and eventual consistency invariants.',
  },
  {
    role: 'Students and learners',
    detail:
      'Exploring logical clocks, vector causality, CRDT semilattices, and recovery interactively.',
  },
  {
    role: 'Technical reviewers',
    detail:
      'Assessing SyncLab’s architecture, code quality, security isolation, and honest guarantees.',
  },
] as const;

const WORKSPACE_PACKAGES = [
  { pkg: '@synclab/protocol', role: 'Wire contracts and canonical JSON serialization.' },
  {
    pkg: '@synclab/algorithms',
    role: 'Logical clocks, 3-way diff, CRDTs, hashing, and Merkle trees.',
  },
  { pkg: '@synclab/storage-contracts', role: 'Runtime-independent storage and queue interfaces.' },
  { pkg: '@synclab/sqlite-adapter', role: 'Local SQLite storage adapter implementations.' },
  { pkg: '@synclab/core', role: 'Core synchronization engine decoupled from frameworks.' },
  { pkg: '@synclab/sdk', role: 'Public TypeScript client, collection definitions, and errors.' },
  { pkg: '@synclab/react', role: 'StrictMode-safe React bindings via useSyncExternalStore.' },
  { pkg: '@synclab/permissions', role: 'Shared RBAC role and workspace slug validators.' },
] as const;

const VERIFIED_SDK_SNIPPET = `import { z } from 'zod';
import { createSyncClient, defineCollection } from '@synclab/sdk';

const tasks = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string(), completed: z.boolean() }),
  schemaVersion: 1,
  conflictPolicy: 'three-way-merge',
});

// Supply typed storage and transport adapters for your runtime.
const client = createSyncClient({
  workspaceId: 'ws_example',
  projectId: 'proj_example',
  replicaId: 'device-a',
  storage: localStorageAdapter,
  transport: httpTransportAdapter,
  collections: [tasks],
});`;

interface ExploreCard {
  readonly title: string;
  readonly description: string;
  readonly to: string;
  readonly icon: SyncLabIconName;
}

const EXPLORE_DOCS: readonly ExploreCard[] = [
  {
    title: 'Quickstart',
    description: 'Run your first synchronization workflow with @synclab/sdk.',
    to: '/docs/getting-started/quickstart',
    icon: 'rocket',
  },
  {
    title: 'Core concepts',
    description: 'Understand offline state, sync queues, and conflict resolution.',
    to: '/docs/concepts/synchronization',
    icon: 'syncArrows',
  },
  {
    title: 'TypeScript SDK',
    description: 'Explore the client API, collections, and typed error contracts.',
    to: '/docs/sdk/typescript-sdk',
    icon: 'package',
  },
  {
    title: 'React hooks',
    description: 'Connect verified synchronization state cleanly to React components.',
    to: '/docs/sdk/react-hooks',
    icon: 'code',
  },
  {
    title: 'Algorithm Academy',
    description: 'Experiment with Lamport, Vector Clock, and CRDT playgrounds.',
    to: '/docs/algorithms/lamport-clocks',
    icon: 'workflow',
  },
  {
    title: 'Guarantees & limits',
    description: 'Review what SyncLab guarantees today and its explicit boundaries.',
    to: '/docs/reliability/guarantees-and-limits',
    icon: 'shield',
  },
];

export default function DocsPortalPage() {
  const { next } = getDocsNeighbors('/docs');

  return (
    <article className="docs-article min-w-0 max-w-full space-y-10">
      <header className="space-y-3 border-b border-[var(--border)] pb-5">
        <nav
          aria-label="Breadcrumb"
          className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-xs whitespace-nowrap text-[var(--foreground-muted)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <span className="shrink-0">Docs</span>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span className="shrink-0">Getting started</span>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span className="shrink-0 font-medium text-[var(--foreground)]">Introduction</span>
        </nav>

        <h1 className="text-[clamp(2rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Introduction
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Build, test, and understand resilient offline-first applications with SyncLab.
        </p>

        <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pt-1 text-[0.8125rem] text-[var(--foreground-muted)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex shrink-0 items-center gap-1">
            <Link
              to="/docs/getting-started/quickstart"
              className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] px-2.5 font-semibold whitespace-nowrap text-[var(--interactive-foreground)] transition-colors hover:bg-[var(--surface-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Icon name="rocket" size={14} />
              <span>Quickstart</span>
            </Link>
            <a
              href={DOCS_GITHUB_REPO}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] px-2.5 font-medium whitespace-nowrap transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Icon name="github" size={14} />
              <span>GitHub</span>
            </a>
            <a
              href={DOCS_CHANGELOG_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-button)] px-2.5 font-medium whitespace-nowrap transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              <Icon name="clock" size={14} />
              <span>Changelog</span>
            </a>
          </div>
        </div>
      </header>

      <DocsContent className="space-y-10">
        <section className="space-y-3">
          <h2
            id="what-is-synclab"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            What is SyncLab?
          </h2>
          <p className="text-[var(--foreground-secondary)]">
            SyncLab is a developer-focused synchronization engine and interactive failure simulation
            platform designed to help you build, test, and understand offline-first and distributed
            applications.
          </p>
          <p className="text-[var(--foreground-secondary)]">
            Rather than assuming networks are always available, SyncLab makes unreliable
            connectivity, duplicate requests, delayed operations, and synchronization conflicts
            explicit parts of the engineering workflow — connecting reusable TypeScript packages
            with simulation studios and educational distributed systems experiments.
          </p>
        </section>

        <section className="space-y-4">
          <h2
            id="why-synclab"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            Why SyncLab?
          </h2>
          <p className="text-[var(--foreground-secondary)]">
            Real applications run in environments where connectivity drops mid-request, messages
            arrive more than once, and independent devices edit overlapping state:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-[var(--foreground-secondary)]">
            <li>Network connectivity can disappear unexpectedly during writes.</li>
            <li>Requests may be delayed, reordered, or delivered more than once.</li>
            <li>A server may commit an operation before the client receives confirmation.</li>
            <li>Independent replicas can temporarily disagree while disconnected.</li>
            <li>Recovery requires idempotent replay and reconciliation — not just reconnecting.</li>
          </ul>

          <blockquote className="rounded-r-[var(--radius-navigation)] border-l-2 border-[var(--interactive-outline)] bg-[var(--sidebar)] px-4 py-3 text-[0.9375rem] leading-relaxed font-medium text-[var(--foreground)]">
            Reliable synchronization is not just about transferring data. It is about preserving
            correctness when communication becomes unreliable.
          </blockquote>

          <MdxTable aria-label="Engineering problems and SyncLab approaches">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Engineering problem</MdxTH>
                <MdxTH>SyncLab approach</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {PROBLEM_ROWS.map((row) => (
                <MdxTR key={row.problem}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap">
                    <Link
                      to={row.to}
                      className="text-[var(--foreground)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:decoration-[var(--interactive-outline)]"
                    >
                      {row.problem}
                    </Link>
                  </MdxTD>
                  <MdxTD className="text-xs text-[var(--foreground-muted)]">{row.approach}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="space-y-4">
          <h2
            id="how-it-works"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            How SyncLab works
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {LIFECYCLE_STEPS.map((item) => (
              <div
                key={item.title}
                className="rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)] p-4"
              >
                <h3 className="text-sm font-semibold text-[var(--foreground)]">{item.title}</h3>
                <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-[var(--foreground-muted)]">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
          <IntroductionArchitecture />
        </section>

        <section className="space-y-4">
          <h2
            id="core-capabilities"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            Core capabilities
          </h2>
          <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            {CAPABILITIES.map((cap) => (
              <div key={cap.title} className="space-y-1 border-t border-[var(--border)] pt-3">
                <dt className="text-sm font-semibold text-[var(--foreground)]">{cap.title}</dt>
                <dd className="text-[0.8125rem] leading-relaxed text-[var(--foreground-muted)]">
                  {cap.body}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="space-y-4">
          <h2
            id="explore-the-platform"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            Explore the platform
          </h2>
          <p className="text-[var(--foreground-secondary)]">
            Public documentation runs independently of the engineering workspace. Studio links open
            directly inside the SyncLab application shell; private multi-tenant workspaces require
            authentication.
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {PLATFORM_GROUPS.map((group) => (
              <div key={group.label} className="space-y-2">
                <h3 className="font-mono text-[0.6875rem] font-semibold tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
                  {group.label}
                </h3>
                <ul className="space-y-1 text-[0.875rem]">
                  {group.links.map((link) => (
                    <li key={link.to}>
                      <Link
                        to={link.to}
                        className="text-[var(--foreground-secondary)] underline-offset-4 transition-colors hover:text-[var(--foreground)] hover:underline"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-4">
          <h2
            id="who-is-it-for"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            Who is SyncLab for?
          </h2>
          <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
            {AUDIENCES.map((aud) => (
              <div key={aud.role} className="space-y-1 border-t border-[var(--border)] pt-3">
                <dt className="text-sm font-semibold text-[var(--foreground)]">{aud.role}</dt>
                <dd className="text-[0.8125rem] leading-relaxed text-[var(--foreground-muted)]">
                  {aud.detail}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="space-y-4">
          <h2
            id="scenario"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            A simple synchronization scenario
          </h2>
          <p className="text-[var(--foreground-secondary)]">
            Trace what happens when two independent devices modify the same record while one is
            offline. Final outcomes depend on the configured resolution strategy — not every
            conflict resolves automatically or by wall-clock timestamps.
          </p>
          <IntroductionScenario />
          <p className="text-xs text-[var(--foreground-muted)]">
            Continue reading:{' '}
            <Link
              to="/docs/concepts/synchronization"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Offline synchronization
            </Link>{' '}
            and{' '}
            <Link
              to="/docs/concepts/conflict-resolution"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Conflict resolution
            </Link>
            .
          </p>
        </section>

        <section className="space-y-4">
          <h2
            id="build-with-synclab"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            Build with SyncLab
          </h2>
          <p className="text-[var(--foreground-secondary)]">
            Core protocol logic and algorithms stay framework-independent across workspace packages.
            Packages are currently consumed via local pnpm workspace links (no public npm release
            yet).
          </p>
          <MdxTable aria-label="SyncLab workspace packages">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Package</MdxTH>
                <MdxTH>Responsibility</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {WORKSPACE_PACKAGES.map((item) => (
                <MdxTR key={item.pkg}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap">
                    {item.pkg}
                  </MdxTD>
                  <MdxTD className="text-xs text-[var(--foreground-muted)]">{item.role}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <CodeBlock
            code={VERIFIED_SDK_SNIPPET}
            language="typescript"
            filename="sync-client.ts"
            showLineNumbers
            allowWrapToggle
            allowExpand
            collapseAfterLines={14}
          />
        </section>

        <section className="space-y-4">
          <h2
            id="guarantees-and-limitations"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            Guarantees and limitations
          </h2>
          <p className="text-[var(--foreground-secondary)]">
            Distributed synchronization always involves explicit assumptions and trade-offs. SyncLab
            distinguishes between three separate concepts:
          </p>
          <ul className="list-disc space-y-1.5 pl-5 text-[var(--foreground-secondary)]">
            <li>
              <strong className="font-semibold text-[var(--foreground)]">
                Exactly-once network delivery:
              </strong>{' '}
              Not achievable over unreliable networks and never claimed by SyncLab.
            </li>
            <li>
              <strong className="font-semibold text-[var(--foreground)]">
                Idempotent processing:
              </strong>{' '}
              Repeated deliveries sharing an immutable operation ID and matching SHA-256 fingerprint
              yield one authoritative effect inside the receipt retention window.
            </li>
            <li>
              <strong className="font-semibold text-[var(--foreground)]">
                Effectively-once application effects:
              </strong>{' '}
              Holds only under documented transactional, retention, and conflict-policy assumptions.
            </li>
          </ul>
          <DocsCallout type="important" title="Explicit boundaries">
            <p>
              Lamport timestamps do not prove causality in both directions, offline replicas are not
              immediately consistent during partitions, and CRDT convergence does not enforce
              nonnegative inventory or financial ledger balances.
            </p>
          </DocsCallout>
          <p className="text-xs">
            <Link
              to="/docs/reliability/guarantees-and-limits"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Read the full Guarantees &amp; limits matrix →
            </Link>
          </p>
        </section>

        <section className="space-y-3">
          <h2
            id="security-and-isolation"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            Security and isolation
          </h2>
          <p className="text-[var(--foreground-secondary)]">
            Multi-tenant workspace access is enforced server-side via authenticated sessions,
            role-based access control, strict input validation, and PostgreSQL Row Level Security
            (RLS). Frontend route guards improve navigation UX and never substitute for backend
            authorization.
          </p>
          <p className="text-[var(--foreground-secondary)]">
            Public documentation routes never load private workspace data, SQLite workers, or
            authenticated Realtime subscriptions. Service-role credentials remain strictly
            server-side.
          </p>
          <p className="text-xs">
            <Link
              to="/docs/security/guarantees"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Explore Security &amp; isolation →
            </Link>
          </p>
        </section>

        <section className="space-y-3">
          <h2
            id="project-status"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            Project status
          </h2>
          <DocsCallout type="note" title="Local prerelease">
            <p>
              SyncLab (<InlineCode>{SDK_VERSION}</InlineCode>) is currently a local prerelease under
              active development. APIs and experimental studios may evolve between releases. Consult
              the{' '}
              <Link
                to="/docs/resources/changelog"
                className="font-medium text-[var(--foreground)] underline underline-offset-4"
              >
                changelog
              </Link>{' '}
              and documented limitations before integrating SyncLab into critical workloads.
            </p>
          </DocsCallout>
        </section>

        <section className="space-y-4">
          <h2
            id="explore-documentation"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            Explore the documentation
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {EXPLORE_DOCS.map((card) => (
              <DocsLinkCard
                key={card.to}
                title={card.title}
                description={card.description}
                href={card.to}
                icon={card.icon}
              />
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2
            id="next-steps"
            className="text-[clamp(1.375rem,2.5vw,1.625rem)] leading-tight font-bold tracking-[-0.02em] text-[var(--foreground)]"
          >
            Next steps
          </h2>
          <p className="text-[var(--foreground-secondary)]">
            Start with the{' '}
            <Link
              to="/docs/getting-started/quickstart"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Quickstart
            </Link>{' '}
            to wire up your first synchronization workflow, explore{' '}
            <Link
              to="/docs/concepts/synchronization"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Core concepts
            </Link>{' '}
            for the underlying protocol, or jump into the{' '}
            <Link
              to="/docs/algorithms/lamport-clocks"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Algorithm Academy
            </Link>
            .
          </p>
        </section>
      </DocsContent>

      <DocsPagination prev={null} next={next} />
    </article>
  );
}
