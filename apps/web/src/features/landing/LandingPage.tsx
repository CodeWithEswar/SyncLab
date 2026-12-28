import { Link, useNavigate } from 'react-router';
import {
  Badge,
  Button,
  CodeBlock,
  DiffBlock,
  Icon,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  TerminalBlock,
} from '@synclab/ui';
import { FaqAccordion } from './components/FaqAccordion';
import { InteractiveSyncDemo } from './components/InteractiveSyncDemo';
import { PublicFooter } from './components/PublicFooter';
import { PublicHeader } from './components/PublicHeader';
import {
  ARCHITECTURE_LAYERS,
  BENTO_ECOSYSTEM,
  CLI_SNIPPET,
  DIFF_MODIFIED_CONFIG,
  DIFF_ORIGINAL_CONFIG,
  ENGINEERING_PRINCIPLES,
  FAILURE_MODES,
  LANDING_FAQ,
  REACT_SNIPPET,
  REAL_WORLD_SOLUTIONS,
  SDK_SNIPPET,
  SYNC_PIPELINE_STAGES,
  TECH_STACK,
  VERIFIED_METRICS,
} from './data/landing-content';
import {
  ChaosFaultIllustration,
  ConvergenceIllustration,
  CrdtMergeIllustration,
  ExplodedStorageIllustration,
  HeroDistributedIllustration,
  IdempotencyFunnelIllustration,
  ThreeWayDiffIllustration,
  TimeMachineIllustration,
} from './illustrations/LandingIllustrations';

const PILLARS = [
  {
    id: 'idempotency',
    eyebrow: 'IDEMPOTENCY ENGINE',
    title: 'At-least-once delivery. Single authoritative effect.',
    description:
      'Retries never mint fresh operation IDs. Canonical RFC 8785 serialization and SHA-256 fingerprints let PostgreSQL return cached receipts instead of applying duplicate mutations.',
    route: '/sync',
    cta: 'Inspect Sync Studio',
    illustration: IdempotencyFunnelIllustration,
  },
  {
    id: 'conflicts',
    eyebrow: 'CONFLICT INTELLIGENCE',
    title: 'Three-way structural diffs instead of silent overwrites.',
    description:
      'Compare base, local, and authoritative versions side by side. Combine compatible field updates automatically, detect tombstone collisions, and guard domain invariants before committing.',
    route: '/conflicts',
    cta: 'Open Conflict Studio',
    illustration: ThreeWayDiffIllustration,
  },
  {
    id: 'crdt',
    eyebrow: 'MATHEMATICAL MERGES',
    title: 'State-based CRDTs where commutativity actually fits.',
    description:
      'Explore G-Counter, PN-Counter, G-Set, OR-Set, LWW-Register, and CRDT Map laboratories verified with property-based tests — while keeping transactional invariants for stock and ledgers.',
    route: '/crdt',
    cta: 'Explore CRDT Studio',
    illustration: CrdtMergeIllustration,
  },
  {
    id: 'chaos',
    eyebrow: 'CHAOS & NETWORK FAULTS',
    title: 'Break the network deliberately before production does.',
    description:
      'Inject seeded blackout, latency, jitter, ACK drop, and duplicate delivery directly at the transport layer — without touching your real internet connection or bypassing authorization.',
    route: '/chaos',
    cta: 'Open Chaos Studio',
    illustration: ChaosFaultIllustration,
  },
  {
    id: 'time-machine',
    eyebrow: 'DETERMINISTIC REPLAY',
    title: 'Rewind distributed failures and fork isolated timelines.',
    description:
      'Seek through recorded event sequences in O(log n) using verified snapshots, inspect divergence boundaries, and test alternative recovery strategies without mutating history.',
    route: '/time-machine',
    cta: 'Open Time Machine',
    illustration: TimeMachineIllustration,
  },
] as const;

export default function LandingPage() {
  const navigate = useNavigate();

  return (
    <div className="scrollbar-premium min-h-screen overflow-x-clip bg-[var(--background)] text-[var(--foreground)]">
      <PublicHeader />

      <main>
        {/* 1. Editorial Hero */}
        <section className="relative border-b border-[var(--border)]">
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 md:py-24 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:px-8">
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="neutral">0.1.0-alpha.1</Badge>
                <span className="font-mono text-[0.6875rem] tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
                  Offline-first sync engine &amp; distributed systems lab
                </span>
              </div>

              <h1 className="text-4xl font-semibold tracking-[-0.035em] text-balance text-[var(--foreground)] sm:text-5xl lg:text-[3.4rem] lg:leading-[1.06]">
                Break the network.
                <br />
                Trust the data.
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-[var(--foreground-secondary)]">
                SyncLab pairs an atomic local SQLite engine, versioned sync protocol, idempotency
                receipts, CRDTs, and chaos testing inside one precision TypeScript workspace and
                developer SDK.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => void navigate('/overview')}
                  trailingIcon={<Icon name="arrowRight" size={15} />}
                >
                  Launch SyncLab
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  onClick={() => void navigate('/playground')}
                  leadingIcon={<Icon name="topology" size={15} />}
                >
                  Open Playground
                </Button>
                <Link
                  to="/recruiter"
                  className="px-2 py-1.5 text-sm font-medium text-[var(--foreground-muted)] underline-offset-4 transition-colors hover:text-[var(--foreground)] hover:underline"
                >
                  60s Recruiter Tour
                </Link>
              </div>

              <p className="text-xs text-[var(--foreground-subtle)]">
                Local studios &amp; playground require zero cloud setup. Evidence-driven prerelease
                — not deployed publicly or published to npm yet.
              </p>
            </div>

            <div className="min-w-0 rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]/45 p-3 sm:p-4">
              <HeroDistributedIllustration />
            </div>
          </div>
        </section>

        {/* 2. Verified Capability Strip */}
        <section
          aria-label="Verified repository metrics"
          className="border-b border-[var(--border)] bg-[var(--sidebar)]"
        >
          <div className="mx-auto grid max-w-7xl grid-cols-1 gap-px bg-[var(--border)] sm:grid-cols-2 lg:grid-cols-4">
            {VERIFIED_METRICS.map((metric) => (
              <div key={metric.label} className="bg-[var(--sidebar)] px-6 py-6">
                <p className="font-mono text-2xl font-semibold tracking-[-0.02em] text-[var(--foreground)]">
                  {metric.value}
                </p>
                <p className="mt-1 text-xs font-medium text-[var(--foreground-secondary)]">
                  {metric.label}
                </p>
                <p className="mt-1 text-[0.6875rem] leading-relaxed text-[var(--foreground-subtle)]">
                  {metric.detail}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Problem Storytelling */}
        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-3">
            <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
              Why naive CRUD breaks
            </p>
            <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)] sm:text-3xl">
              Networks fail silently. Your storage layer should expect it.
            </h2>
          </div>

          <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {FAILURE_MODES.map((item) => (
              <article
                key={item.id}
                className="flex flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5"
              >
                <div className="space-y-2.5">
                  <Badge tone={item.tone}>{item.title}</Badge>
                  <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                    {item.problem}
                  </p>
                </div>
                <p className="border-t border-[var(--border)] pt-3 text-xs leading-relaxed text-[var(--foreground-secondary)]">
                  {item.response}
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* 4. Interactive Sync Demo */}
        <section id="demo" className="border-y border-[var(--border)] bg-[var(--sidebar)]/60 py-20">
          <div className="mx-auto max-w-7xl space-y-8 px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl space-y-2">
              <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
                Interactive walkthrough
              </p>
              <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)] sm:text-3xl">
                Watch lost ACKs and duplicate retries resolve safely.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
                Powered directly by <code className="font-mono">@synclab/core</code> — zero
                duplicate simulation code.
              </p>
            </div>
            <InteractiveSyncDemo />
          </div>
        </section>

        {/* 5. 9-Stage Horizontal-to-Vertical Sync Pipeline */}
        <section className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
              Synchronization pipeline
            </p>
            <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)] sm:text-3xl">
              Nine explicit stages from offline write to verified convergence.
            </h2>
          </div>

          <ol className="mt-10 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {SYNC_PIPELINE_STAGES.map((stage) => (
              <li
                key={stage.index}
                className="flex items-start gap-3 rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4"
              >
                <span className="font-mono text-xs font-semibold text-[var(--foreground-muted)]">
                  {stage.index}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-[var(--foreground)]">
                      {stage.title}
                    </span>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        stage.status === 'local'
                          ? 'bg-[var(--success-foreground)]'
                          : stage.status === 'transit'
                            ? 'bg-[var(--warning-foreground)]'
                            : 'bg-[var(--foreground)]'
                      }`}
                      aria-hidden="true"
                    />
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--foreground-muted)]">
                    {stage.detail}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* 6. Exploded Local SQLite Engine */}
        <section className="border-y border-[var(--border)] bg-[var(--sidebar)]/50 py-20">
          <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:px-8">
            <div className="space-y-4">
              <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
                Local-first durability
              </p>
              <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)] sm:text-3xl">
                A local mutation never commits without its outbox operation.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
                SyncLab writes the domain row, causal revision history, and immutable outbox
                envelope inside one SQLite WAL transaction. Reusing prepared statements cuts 2,000
                raw <code className="font-mono">node:sqlite</code> inserts from 14.35ms to 4.39ms.
              </p>
              <div className="pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void navigate('/storage')}
                  trailingIcon={<Icon name="arrowRight" size={14} />}
                >
                  Inspect Storage Studio
                </Button>
              </div>
            </div>
            <div className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--background)] p-4">
              <ExplodedStorageIllustration />
            </div>
          </div>
        </section>

        {/* 7. Five Alternating Engineering Pillars */}
        <section className="mx-auto max-w-7xl space-y-20 px-4 py-20 sm:px-6 lg:px-8">
          {PILLARS.map((pillar, idx) => {
            const Illustration = pillar.illustration;
            const reversed = idx % 2 === 1;
            return (
              <div key={pillar.id} className="grid items-center gap-10 lg:grid-cols-2">
                <div className={`space-y-4 ${reversed ? 'lg:order-2' : ''}`}>
                  <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
                    {pillar.eyebrow}
                  </p>
                  <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)]">
                    {pillar.title}
                  </h2>
                  <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
                    {pillar.description}
                  </p>
                  <Link
                    to={pillar.route}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--foreground)] underline-offset-4 hover:underline"
                  >
                    {pillar.cta}
                    <Icon name="arrowRight" size={14} />
                  </Link>
                </div>
                <div
                  className={`rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)]/60 p-4 ${
                    reversed ? 'lg:order-1' : ''
                  }`}
                >
                  <Illustration />
                </div>
              </div>
            );
          })}
        </section>

        {/* 8. Asymmetric Bento Ecosystem */}
        <section className="border-y border-[var(--border)] bg-[var(--sidebar)]/50 py-20">
          <div className="mx-auto max-w-7xl space-y-8 px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl space-y-2">
              <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
                Studio ecosystem
              </p>
              <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)] sm:text-3xl">
                Interactive laboratories sharing one real protocol.
              </h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              {BENTO_ECOSYSTEM.map((card) => (
                <Link
                  key={card.id}
                  to={card.href}
                  className={`group flex flex-col justify-between gap-5 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)] ${
                    card.span === 'wide' ? 'md:col-span-2' : ''
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[0.6875rem] tracking-[0.06em] text-[var(--foreground-subtle)] uppercase">
                        {card.eyebrow}
                      </span>
                      <Icon
                        name={card.icon}
                        size={16}
                        className="text-[var(--foreground-muted)] transition-colors group-hover:text-[var(--foreground)]"
                      />
                    </div>
                    <h3 className="text-base font-semibold text-[var(--foreground)]">
                      {card.title}
                    </h3>
                    <p className="max-w-lg text-xs leading-relaxed text-[var(--foreground-secondary)]">
                      {card.description}
                    </p>
                  </div>
                  <div className="flex items-center justify-between border-t border-[var(--border)] pt-3">
                    <span className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                      {card.metric}
                    </span>
                    <Icon name="arrowRight" size={14} className="text-[var(--foreground-muted)]" />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* 9. Interactive Architecture Explorer */}
        <section id="architecture" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
              Architecture explorer
            </p>
            <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)] sm:text-3xl">
              Strict separation from algorithm core to cloud authority.
            </h2>
          </div>

          <Tabs defaultValue="client" className="mt-8 space-y-5">
            <TabsList aria-label="Architecture layers" className="flex-wrap">
              {ARCHITECTURE_LAYERS.map((layer) => (
                <TabsTrigger key={layer.id} value={layer.id}>
                  {layer.label}
                </TabsTrigger>
              ))}
            </TabsList>

            {ARCHITECTURE_LAYERS.map((layer) => (
              <TabsContent key={layer.id} value={layer.id}>
                <div className="grid gap-6 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                  <div className="space-y-3">
                    <h3 className="text-lg font-semibold text-[var(--foreground)]">
                      {layer.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
                      {layer.summary}
                    </p>
                    <div className="flex flex-wrap gap-1.5 pt-2">
                      {layer.packages.map((pkg) => (
                        <Badge key={pkg} tone="neutral">
                          <span className="font-mono">{pkg}</span>
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-4">
                    <div>
                      <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)] uppercase">
                        Responsibilities
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs text-[var(--foreground-secondary)]">
                        {layer.responsibilities.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <Icon
                              name="check"
                              size={13}
                              className="mt-0.5 text-[var(--success-foreground)]"
                            />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="border-t border-[var(--border)] pt-3">
                      <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)] uppercase">
                        Boundaries
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs text-[var(--foreground-muted)]">
                        {layer.boundaries.map((item) => (
                          <li key={item} className="flex items-start gap-2">
                            <Icon name="shield" size={13} className="mt-0.5" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </TabsContent>
            ))}
          </Tabs>
        </section>

        {/* 10. Real-World Solutions */}
        <section
          id="solutions"
          className="border-y border-[var(--border)] bg-[var(--sidebar)]/50 py-20"
        >
          <div className="mx-auto max-w-7xl space-y-8 px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl space-y-2">
              <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
                Real-world solutions
              </p>
              <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)] sm:text-3xl">
                Built around business invariants, not just JSON blobs.
              </h2>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {REAL_WORLD_SOLUTIONS.map((sol) => (
                <Link
                  key={sol.id}
                  to={sol.route}
                  className="group flex flex-col justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--border)] bg-[var(--surface)] p-5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"
                >
                  <div className="space-y-2.5">
                    <Icon name={sol.icon} size={18} className="text-[var(--foreground-muted)]" />
                    <h3 className="text-sm font-semibold text-[var(--foreground)]">{sol.title}</h3>
                    <p className="text-xs font-medium text-[var(--foreground-secondary)]">
                      {sol.tagline}
                    </p>
                    <p className="text-xs leading-relaxed text-[var(--foreground-muted)]">
                      {sol.challenge}
                    </p>
                  </div>
                  <p className="border-t border-[var(--border)] pt-3 text-[0.6875rem] leading-relaxed text-[var(--success-foreground)]">
                    {sol.guarantee}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* 11. Developer SDK, React & CLI Showcase */}
        <section id="developers" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
              Developer platform
            </p>
            <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)] sm:text-3xl">
              One typed synchronization contract for SDK, React, and CLI.
            </h2>
            <p className="text-xs text-[var(--foreground-muted)]">
              Local workspace packages verified via{' '}
              <code className="font-mono">npm pack --dry-run</code> (not yet published to npm).
            </p>
          </div>

          <Tabs defaultValue="sdk" className="mt-8 space-y-4">
            <TabsList aria-label="Code examples">
              <TabsTrigger value="sdk">@synclab/sdk</TabsTrigger>
              <TabsTrigger value="react">@synclab/react</TabsTrigger>
              <TabsTrigger value="cli">@synclab/cli</TabsTrigger>
              <TabsTrigger value="diff">Retry Policy Diff</TabsTrigger>
            </TabsList>
            <TabsContent value="sdk">
              <CodeBlock
                code={SDK_SNIPPET}
                language="typescript"
                filename="sync-client.ts"
                showLineNumbers
                highlightLines={[11, 12, 13, 14]}
                allowExpand
                allowWrapToggle
              />
            </TabsContent>
            <TabsContent value="react">
              <CodeBlock
                code={REACT_SNIPPET}
                language="tsx"
                filename="task-board.tsx"
                showLineNumbers
                highlightLines={[4, 5]}
                allowExpand
                allowWrapToggle
              />
            </TabsContent>
            <TabsContent value="cli">
              <TerminalBlock
                title="synclab — terminal"
                command="synclab doctor --non-interactive --format json"
                output={CLI_SNIPPET}
                illustrative
              />
            </TabsContent>
            <TabsContent value="diff">
              <DiffBlock
                filename="sync-config.ts"
                original={DIFF_ORIGINAL_CONFIG}
                modified={DIFF_MODIFIED_CONFIG}
              />
            </TabsContent>
          </Tabs>
        </section>

        {/* 12. Engineering Principles & Tech Stack */}
        <section className="border-y border-[var(--border)] bg-[var(--sidebar)]/50 py-20">
          <div className="mx-auto grid max-w-7xl gap-12 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
            <div className="space-y-5">
              <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
                Engineering principles
              </p>
              <div className="space-y-4">
                {ENGINEERING_PRINCIPLES.map((principle) => (
                  <div
                    key={principle.code}
                    className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4"
                  >
                    <p className="font-mono text-[0.6875rem] text-[var(--foreground-subtle)]">
                      {principle.code}
                    </p>
                    <h3 className="mt-1 text-sm font-semibold text-[var(--foreground)]">
                      {principle.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--foreground-muted)]">
                      {principle.body}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-5">
              <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
                Technology stack
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {TECH_STACK.map((group) => (
                  <div
                    key={group.category}
                    className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-4"
                  >
                    <h3 className="text-xs font-semibold text-[var(--foreground)]">
                      {group.category}
                    </h3>
                    <ul className="mt-2.5 space-y-1.5 font-mono text-xs text-[var(--foreground-muted)]">
                      {group.items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 13. Accessible FAQ */}
        <section id="faq" className="mx-auto max-w-4xl space-y-6 px-4 py-20 sm:px-6 lg:px-8">
          <div className="space-y-2 text-center">
            <p className="font-mono text-xs tracking-[0.06em] text-[var(--foreground-muted)] uppercase">
              FAQ
            </p>
            <h2 className="text-2xl font-semibold tracking-[-0.025em] text-[var(--foreground)] sm:text-3xl">
              Clear guarantees, honest boundaries.
            </h2>
          </div>
          <FaqAccordion items={LANDING_FAQ} />
        </section>

        {/* 14. Final Convergence CTA */}
        <section className="border-t border-[var(--border)] bg-[var(--background)] py-20">
          <div className="mx-auto flex max-w-3xl flex-col items-center gap-6 px-4 text-center sm:px-6">
            <div className="w-full max-w-sm">
              <ConvergenceIllustration />
            </div>
            <h2 className="text-3xl font-semibold tracking-[-0.03em] text-balance text-[var(--foreground)] sm:text-4xl">
              Ready to break the network?
            </h2>
            <p className="max-w-xl text-sm leading-relaxed text-[var(--foreground-secondary)]">
              Launch the Graphite workspace locally, run deterministic fault scenarios, or walk
              through the 60-second recruiter showcase with zero setup.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Button
                variant="primary"
                size="lg"
                onClick={() => void navigate('/overview')}
                trailingIcon={<Icon name="arrowRight" size={15} />}
              >
                Launch SyncLab
              </Button>
              <Button variant="outline" size="lg" onClick={() => void navigate('/docs')}>
                Read Documentation
              </Button>
              <Button variant="ghost" size="lg" onClick={() => void navigate('/recruiter')}>
                Recruiter Tour
              </Button>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
