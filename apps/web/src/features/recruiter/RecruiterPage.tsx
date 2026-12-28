import { useState } from 'react';
import { Link } from 'react-router';
import { RECRUITER_DEMO_STEPS, getRecruiterDemoStep } from '@synclab/core';
import {
  Alert,
  Badge,
  Button,
  PanelBody,
  PanelHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@synclab/ui';
import { ContentPanel, PageHeader, PageLayout } from '../../layouts/page-layout/PageLayout';

const DEEP_DIVE_MODULES = [
  {
    topic: '1. Offline SQLite & Local Persistence',
    route: '/storage',
    detail: 'Node WAL + browser capability-driven storage, migrations & statement cache.',
  },
  {
    topic: '2. Atomic Mutations & Persistent Queues',
    route: '/queues',
    detail: 'Single-transaction record+outbox admission, fencing leases & dead-letter isolation.',
  },
  {
    topic: '3. Bidirectional Sync & Idempotency',
    route: '/sync',
    detail: 'At-least-once delivery, immutable operation IDs, receipts & lost-response recovery.',
  },
  {
    topic: '4. Logical Clocks, Conflicts & CRDTs',
    route: '/crdt',
    detail: 'Lamport, Vector, HLC, 3-way diff, G/PN-Counter, OR-Set & Merkle convergence.',
  },
  {
    topic: '5. Network Faults & Chaos Engineering',
    route: '/playground',
    detail: 'React Flow topology, latency/loss/duplicate injection & reliability assertions.',
  },
  {
    topic: '6. Real-World Business Scenarios',
    route: '/examples',
    detail:
      'Inventory overselling guard, Tasks (@synclab/react), ₹5,000 double-entry Ledger & Notes.',
  },
  {
    topic: '7. Security, Performance, QA & Release',
    route: '/quality',
    detail:
      'Static RLS/sink gates, −63% entry bundle split, 3-device WAL test & prerelease manifest.',
  },
] as const;

export default function RecruiterPage() {
  const [stepIndex, setStepIndex] = useState(0);
  const step = getRecruiterDemoStep(stepIndex);

  return (
    <PageLayout>
      <PageHeader
        title="SyncLab — Break the network. Trust the data."
        description="An offline-first synchronization engine, distributed systems simulation lab, and developer SDK built with TypeScript, React 19, Fastify 5, SQLite, and Supabase PostgreSQL."
        status={<Badge tone="info">0.1.0-alpha.1 prerelease</Badge>}
      />

      <Alert
        tone="warning"
        title="Evidence-driven prerelease — not a v1.0 launch claim"
        description="All interactive walkthroughs below use isolated synthetic data. Zero fabricated user counts, GitHub stars, testimonials, or unverified production uptime metrics appear in SyncLab."
      />

      <Tabs defaultValue="demo" className="space-y-4">
        <TabsList aria-label="Recruiter Tour sections">
          <TabsTrigger value="demo">60s Guided Demo</TabsTrigger>
          <TabsTrigger value="overview">30s Overview</TabsTrigger>
          <TabsTrigger value="deep-dive">5m Technical Deep Dive</TabsTrigger>
        </TabsList>

        <TabsContent value="demo" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--foreground)]">
                    Step {step.stepNumber} of {RECRUITER_DEMO_STEPS.length}: {step.title}
                  </h2>
                  <p className="mt-0.5 text-xs text-[var(--foreground-secondary)]">
                    {step.summary}
                  </p>
                </div>
                <Badge tone={step.deviceAStatus === 'online' ? 'success' : 'warning'}>
                  Device A: {step.deviceAStatus}
                </Badge>
              </div>
            </PanelHeader>
            <PanelBody className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Authoritative stock</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">
                    {step.authoritativeStock}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">
                    Device A / B local stock
                  </div>
                  <div className="mt-1 font-mono text-2xl font-semibold">
                    {step.deviceAStock} / {step.deviceBStock}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Pending ops</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">
                    {step.pendingOperations}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Delivery attempts</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">
                    {step.deliveryAttempts}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Unique effects</div>
                  <div className="mt-1 font-mono text-2xl font-semibold">
                    {step.uniqueAuthoritativeEffects}
                  </div>
                </div>
                <div className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-4">
                  <div className="text-xs text-[var(--foreground-muted)]">Mode</div>
                  <div className="mt-1 font-mono text-sm font-medium text-[var(--foreground)]">
                    Local educational model
                  </div>
                </div>
              </div>

              <p className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--foreground-secondary)]">
                {step.outcomeNote}
              </p>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="compact"
                    disabled={stepIndex === 0}
                    onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="primary"
                    size="compact"
                    disabled={stepIndex >= RECRUITER_DEMO_STEPS.length - 1}
                    onClick={() =>
                      setStepIndex((i) => Math.min(RECRUITER_DEMO_STEPS.length - 1, i + 1))
                    }
                  >
                    Next step
                  </Button>
                </div>
                <Button variant="ghost" size="compact" onClick={() => setStepIndex(0)}>
                  Restart
                </Button>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="overview" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                Why SyncLab Exists (30-Second Summary)
              </h2>
            </PanelHeader>
            <PanelBody className="space-y-3 text-xs leading-relaxed text-[var(--foreground-secondary)]">
              <p>
                Ordinary CRUD applications assume reliable networks. SyncLab explores what happens
                when devices lose connectivity, modify records concurrently, duplicate HTTP
                requests, or lose acknowledgements after a server commit.
              </p>
              <p>
                Built as a 16-project TypeScript monorepo combining React 19, Vite 6, Fastify 5,
                `node:sqlite` (WAL) + SQLite WASM capabilities, Supabase PostgreSQL with RLS, Zod
                v4, `fast-check` property testing, `@synclab/sdk`, `@synclab/cli`, and
                `@synclab/react`.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                <Link
                  to="/playground"
                  className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                >
                  Open Network Playground
                </Link>
                <Link
                  to="/docs"
                  className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                >
                  Open Docs &amp; Academy
                </Link>
                <Link
                  to="/benchmarks"
                  className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]"
                >
                  View Benchmarks
                </Link>
              </div>
            </PanelBody>
          </ContentPanel>
        </TabsContent>

        <TabsContent value="deep-dive" className="space-y-4">
          <ContentPanel>
            <PanelHeader>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">
                5-Minute Architecture Walkthrough
              </h2>
            </PanelHeader>
            <PanelBody className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Topic</TableHead>
                    <TableHead>What to inspect</TableHead>
                    <TableHead>Studio</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {DEEP_DIVE_MODULES.map((m) => (
                    <TableRow key={m.topic}>
                      <TableCell className="text-xs font-medium">{m.topic}</TableCell>
                      <TableCell className="text-xs text-[var(--foreground-secondary)]">
                        {m.detail}
                      </TableCell>
                      <TableCell>
                        <Link
                          to={m.route}
                          className="font-mono text-xs text-[var(--foreground)] underline underline-offset-4"
                        >
                          {m.route}
                        </Link>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </PanelBody>
          </ContentPanel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
}
