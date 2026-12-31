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

const PAGE_PATH = '/docs/getting-started/first-simulation';

const PAGE_MARKDOWN = `# Your first simulation

Run a realistic distributed systems experiment across SyncLab's isolated laboratory studios:
1. \`/devices\` — Isolate \`Device Alpha\`, record offline mutations, observe \`DEV-020\`, reconnect, and sync \`Device Beta\`.
2. \`/sync\` — Switch network mode to **Lose response after server commit** (\`RESPONSE_LOST_AFTER_COMMIT\`) and replay to observe idempotent \`duplicate\` receipt handling.
3. \`/conflicts\` — Compare concurrent inventory edits (base \`100\`, deltas \`-10\` and \`-20\`) across \`operation-based-merge\`, \`last-write-wins\`, and \`manual-resolution\`.
4. \`/convergence\` — Inspect real SHA-256 fingerprints and Merkle tree comparisons across replicas.
`;

const CAPABILITY_ROWS = [
  { capability: 'Device isolation & manual sync', route: '/devices', status: 'Implemented' },
  { capability: 'Lost-response & duplicate replay', route: '/sync', status: 'Implemented' },
  { capability: 'Seeded network fault probes', route: '/network', status: 'Implemented' },
  { capability: 'Three-way diff & conflict preview', route: '/conflicts', status: 'Implemented' },
  { capability: 'Trace & redacted op inspector', route: '/operations', status: 'Implemented' },
  {
    capability: 'SHA-256 / Merkle tree verification',
    route: '/convergence',
    status: 'Implemented',
  },
  {
    capability: 'CRDT & clock playgrounds',
    route: '/docs/algorithms/lamport-clocks',
    status: 'Educational',
  },
] as const;

const SCENARIO_ROWS = [
  {
    setting: 'Simulation scope',
    value: 'Isolated in-memory laboratory studios (no production data)',
  },
  {
    setting: 'Replicas',
    value: 'Device Alpha & Device Beta (/devices); inventory record (/conflicts)',
  },
  {
    setting: 'Initial state',
    value:
      'Both replicas connected; inventory base { name: "Laptop", quantity: 100, price: 45000 }',
  },
  {
    setting: 'Failure condition',
    value: 'Transport isolated (DEV-020) and Lose response after server commit',
  },
  {
    setting: 'Conflict condition',
    value: 'Concurrent edits: local quantity 90 (-10) vs remote quantity 80 (-20)',
  },
  {
    setting: 'Recovery condition',
    value: 'Restore transport, retry with immutable operationId, reconcile peers',
  },
] as const;

const OPERATION_FIELDS_ROWS = [
  {
    field: 'operationId',
    meaning: 'Immutable client-generated identifier used for receipt lookup.',
  },
  {
    field: 'fingerprint',
    meaning: 'SHA-256 digest guarding against mutated payloads reusing an ID.',
  },
  { field: 'status', meaning: 'applied (first commit) or duplicate (reused receipt on replay).' },
  {
    field: 'resultRevision',
    meaning: 'Authoritative server record revision returned in the receipt.',
  },
  {
    field: 'changeLogSequence',
    meaning: 'Monotonic server change-log cursor used by incremental pulls.',
  },
  {
    field: 'error.code',
    meaning: 'Explicit failure code such as NETWORK_OFFLINE or RESPONSE_LOST_AFTER_COMMIT.',
  },
] as const;

const VERIFICATION_ROWS = [
  {
    check: 'Transport recovery (/devices)',
    expected: 'transport returns to enabled; Outbox drains to 0 after Sync now.',
  },
  {
    check: 'Duplicate replay (/sync)',
    expected: 'Server receipt status returns duplicate; one authoritative effect occurs.',
  },
  {
    check: 'Conflict policy (/conflicts)',
    expected: 'overlapping_field_changes surfaces explicitly; inventory LWW is blocked by default.',
  },
  {
    check: 'Convergence (/convergence)',
    expected: 'Authoritative Merkle roots report equivalent once lag clears.',
  },
] as const;

const SEQUENCE_ROWS = [
  {
    stage: 'Initial state',
    behavior: 'Replicas start synchronized with clean outbox and matching checkpoints.',
  },
  {
    stage: 'Disconnection',
    behavior: 'Isolating transport blocks outgoing sync requests explicitly (DEV-020).',
  },
  {
    stage: 'Offline update',
    behavior: 'Local writes commit to replica state and increment pending Outbox.',
  },
  {
    stage: 'Lost response',
    behavior: 'Server commits receipt, response drops; outcome is marked outcome_unknown.',
  },
  {
    stage: 'Concurrent update',
    behavior: 'Independent writes to the same field path create overlapping_field_changes.',
  },
  {
    stage: 'Reconciliation',
    behavior: 'Replay reuses receipt safely; conflict policy determines merge vs manual handling.',
  },
  {
    stage: 'Verification',
    behavior: 'Merkle comparison distinguishes equivalent, expected_lag, and divergent states.',
  },
] as const;

const TROUBLESHOOTING_ROWS = [
  {
    problem: 'Sync now fails with DEV-020',
    check: 'Expected while Device Alpha is isolated. Click Enable transport before retrying.',
  },
  {
    problem: 'Response lost after server commit looks like a failure',
    check:
      'It is intentionally outcome_unknown. Retry the operation — the sandbox server reuses the committed receipt (status: duplicate).',
  },
  {
    problem: 'Last-write-wins is blocked in Conflict Studio',
    check:
      'Intentional conservative default on inventory records so concurrent stock decrements cannot silently overwrite each other.',
  },
  {
    problem: 'Changes disappeared after page reload',
    check:
      'Simulation studios run in isolated in-memory stores. Refreshing intentionally resets the experiment.',
  },
  {
    problem: 'Convergence Studio shows expected_lag or pending_local_changes',
    check:
      'Toggle off simulated lag or pending local edits to observe authoritative Merkle equivalence.',
  },
] as const;

const PUSH_LAB_EXCERPT = `// Excerpt from apps/web/src/features/sync-studio/PushStudioPage.tsx
const existing = srv.receipts.get(op.operationId);
if (existing) {
  return {
    operationId: op.operationId,
    status: 'duplicate' as const,
    originalResultRevision: existing.resultRevision,
    receiptId: existing.receiptId,
    changeLogSequence: existing.changeLogSequence,
  };
}`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'apps/web/src/features/sync-studio/PushStudioPage.tsx',
    language: 'typescript',
    code: PUSH_LAB_EXCERPT,
  },
  {
    path: 'apps/web/src/features/conflicts/ConflictStudioPage.tsx',
    language: 'typescript',
    code: `// Excerpt — default inventory conflict lab base record
const BASE_RECORD = { name: 'Laptop', quantity: 100, price: 45000 };

// Classifications enforced by ConflictDetectionEngine:
// - overlapping_field_changes
// - structural_field_conflict
// - non_overlapping_field_changes (merge candidate ONLY — CON-018)
// - concurrent_update_delete (no silent resurrection — CON-017)
// - domain_constraint_conflict (CON-019)
// - missing_base_version (CON-010)`,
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
 * Source-verified Phase 01.05 simulation tutorial.
 * Uses existing SyncLab studios and Phase 00.01 MDX / @synclab/ui components — zero duplicates or SVGs.
 */
export function FirstSimulationPage() {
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
          <span className="shrink-0">Getting started</span>
          <span aria-hidden="true" className="shrink-0">
            /
          </span>
          <span aria-current="page" className="shrink-0 font-medium text-[var(--foreground)]">
            Your first simulation
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Your first simulation
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Run a realistic synchronization experiment involving offline changes, lost responses,
          concurrent updates, conflict resolution, and Merkle tree verification.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/apps/web/src/features/sync-studio/PushStudioPage.tsx`}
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
            Unlike{' '}
            <Link
              to="/docs/getting-started/quickstart"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Quickstart
            </Link>
            , which demonstrates a single offline edit and recovery, this guide exercises
            SyncLab&apos;s failure modes across four dedicated, isolated laboratory studios.
          </p>
          <MdxTable aria-label="Verified simulation capabilities">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Capability</MdxTH>
                <MdxTH>Route</MdxTH>
                <MdxTH>Classification</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {CAPABILITY_ROWS.map((row) => (
                <MdxTR key={row.capability}>
                  <MdxTD className="text-xs font-medium text-[var(--foreground)]">
                    {row.capability}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.route}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.status}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="what-you-will-learn">What you will learn</Heading>
          <ul>
            <li>
              Isolate replica transport and verify explicit failure handling (
              <InlineCode>DEV-020</InlineCode>).
            </li>
            <li>Simulate a lost HTTP response after server commit and verify idempotent replay.</li>
            <li>
              Compare concurrent edits using structural diffing and conservative conflict policies.
            </li>
            <li>Inspect real SHA-256 record fingerprints and Merkle tree divergence checks.</li>
            <li>
              Distinguish local state commits, server acknowledgements, and convergence proofs.
            </li>
          </ul>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="prerequisites">Prerequisites</Heading>
          <ul>
            <li>
              SyncLab running locally (<InlineCode>pnpm --filter @synclab/web dev</InlineCode>) —
              see{' '}
              <Link
                to="/docs/getting-started/installation"
                className="font-medium text-[var(--foreground)] underline underline-offset-4"
              >
                Installation
              </Link>
              .
            </li>
            <li>
              Familiarity with{' '}
              <Link
                to="/docs/getting-started/quickstart"
                className="font-medium text-[var(--foreground)] underline underline-offset-4"
              >
                Quickstart
              </Link>
              .
            </li>
            <li>
              No cloud account is needed; all laboratory studios run in isolated guest-accessible
              in-memory stores.
            </li>
          </ul>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="simulation-scenario">Simulation scenario</Heading>
          <MdxTable aria-label="Simulation scenario configuration">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Configuration</MdxTH>
                <MdxTH>Value</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {SCENARIO_ROWS.map((row) => (
                <MdxTR key={row.setting}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.setting}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.value}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <DocsCallout type="important" title="Honest experimental scope">
            <p>
              SyncLab separates each failure concern into its own sandbox studio rather than sharing
              mutable production state across routes. Completing these experiments demonstrates
              engine behavior for the tested scenarios — not exactly-once network delivery,
              immediate consistency during partitions, or universal conflict-free convergence.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="run-the-simulation">Run the simulation</Heading>
          <DocsSteps>
            <DocsStep title="Isolate a replica in Device Studio">
              <p>
                Open{' '}
                <Link
                  to="/devices"
                  className="font-medium text-[var(--foreground)] underline underline-offset-4"
                >
                  Device Studio
                </Link>{' '}
                (<InlineCode>/devices</InlineCode>). Confirm <strong>Device Alpha</strong> and{' '}
                <strong>Device Beta</strong> are both <InlineCode>running</InlineCode> with{' '}
                <InlineCode>transport: enabled</InlineCode>. Click <strong>Add record</strong> on{' '}
                <strong>Device Alpha</strong>, click <strong>Sync now</strong> on both devices to
                establish matching counts, then click <strong>Isolate</strong> on{' '}
                <strong>Device Alpha</strong> and add an offline record.
              </p>
              <p>
                Attempting <strong>Sync now</strong> while isolated raises{' '}
                <strong>Action blocked</strong> (<InlineCode>DEV-020</InlineCode>). Click{' '}
                <strong>Enable transport</strong> and manually click <strong>Sync now</strong> on
                both replicas to reconcile.
              </p>
            </DocsStep>

            <DocsStep title="Simulate a lost response and duplicate replay in Push Sync Studio">
              <p>
                Open{' '}
                <Link
                  to="/sync"
                  className="font-medium text-[var(--foreground)] underline underline-offset-4"
                >
                  Push Sync Studio
                </Link>{' '}
                (<InlineCode>/sync</InlineCode>). Queue an inventory mutation (
                <InlineCode>{`{ product: 'Rice batch', qty: 100 }`}</InlineCode>), switch the
                network mode selector to <strong>Lose response after server commit</strong>, and
                push the batch.
              </p>
              <p>
                The server commits the receipt inside its sandbox ledger, then suppresses the HTTP
                response — producing <InlineCode>RESPONSE_LOST_AFTER_COMMIT</InlineCode> (
                <InlineCode>outcome_unknown</InlineCode>). Switch back to{' '}
                <strong>Normal delivery</strong> and retry: the server recognizes the immutable{' '}
                <InlineCode>operationId</InlineCode> and returns{' '}
                <InlineCode>status: duplicate</InlineCode> with the original{' '}
                <InlineCode>receiptId</InlineCode>, avoiding a second authoritative effect.
              </p>
              <CodeBlock
                code={PUSH_LAB_EXCERPT}
                language="typescript"
                filename="idempotent-receipt-lookup.ts"
                showLineNumbers
              />
            </DocsStep>

            <DocsStep title="Inspect operation fields and redacted traces">
              <p>
                Open{' '}
                <Link
                  to="/operations"
                  className="font-medium text-[var(--foreground)] underline underline-offset-4"
                >
                  Operation Studio
                </Link>{' '}
                (<InlineCode>/operations</InlineCode>) to examine the redacted{' '}
                <InlineCode>op_8f21</InlineCode> trace timeline and dead-letter recovery plan.
                Authorization headers, cookies, API keys, and passwords are redacted before display.
              </p>
              <MdxTable aria-label="Operation metadata fields">
                <MdxTHead>
                  <MdxTR>
                    <MdxTH>Field</MdxTH>
                    <MdxTH>Meaning</MdxTH>
                  </MdxTR>
                </MdxTHead>
                <MdxTBody>
                  {OPERATION_FIELDS_ROWS.map((row) => (
                    <MdxTR key={row.field}>
                      <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                        {row.field}
                      </MdxTD>
                      <MdxTD className="text-xs">{row.meaning}</MdxTD>
                    </MdxTR>
                  ))}
                </MdxTBody>
              </MdxTable>
            </DocsStep>

            <DocsStep title="Introduce concurrent edits in Conflict Studio">
              <p>
                Open{' '}
                <Link
                  to="/conflicts"
                  className="font-medium text-[var(--foreground)] underline underline-offset-4"
                >
                  Conflict Studio
                </Link>{' '}
                (<InlineCode>/conflicts</InlineCode>). Starting from base{' '}
                <InlineCode>{`{ name: "Laptop", quantity: 100, price: 45000 }`}</InlineCode>, the
                default inputs represent two concurrent edits: local quantity{' '}
                <InlineCode>90</InlineCode> (delta <InlineCode>-10</InlineCode>) and remote quantity{' '}
                <InlineCode>80</InlineCode> (delta <InlineCode>-20</InlineCode>).
              </p>
              <p>Compare resolution previews using the strategy selector:</p>
              <ul>
                <li>
                  <strong>Operation-based merge (deltas -10, -20)</strong> preserves both stock
                  decrements.
                </li>
                <li>
                  <strong>Last-write-wins</strong> is blocked by default on inventory to prevent
                  silent stock loss.
                </li>
                <li>
                  <strong>Three-way merge</strong> requires disjoint field paths (
                  <InlineCode>CON-018</InlineCode> marks them as merge candidates, never blindly
                  auto-merged).
                </li>
                <li>
                  <strong>Manual resolution</strong> lets an operator provide an explicit value and
                  reason.
                </li>
              </ul>
              <DocsCallout type="warning" title="Conflict resolution vs business correctness">
                <p>
                  Resolving a conflict syntactically does not automatically enforce domain
                  invariants such as non-negative inventory or balanced financial ledgers. SyncLab
                  evaluates constraints explicitly before accepting merged output.
                </p>
              </DocsCallout>
            </DocsStep>

            <DocsStep title="Verify replica convergence with Merkle trees">
              <p>
                Open{' '}
                <Link
                  to="/convergence"
                  className="font-medium text-[var(--foreground)] underline underline-offset-4"
                >
                  Convergence Studio
                </Link>{' '}
                (<InlineCode>/convergence</InlineCode>). Choose{' '}
                <strong>Authoritative replica state</strong> and inspect the computed SHA-256
                fingerprints and Merkle tree roots. Toggle simulated replica lag or pending local
                changes to see status shift between <InlineCode>equivalent</InlineCode>,{' '}
                <InlineCode>expected_lag</InlineCode>,{' '}
                <InlineCode>pending_local_changes</InlineCode>, and{' '}
                <InlineCode>divergent</InlineCode>.
              </p>
            </DocsStep>

            <DocsStep title="Verify outcomes and reset">
              <MdxTable aria-label="Simulation verification outcomes">
                <MdxTHead>
                  <MdxTR>
                    <MdxTH>Verification</MdxTH>
                    <MdxTH>Expected outcome</MdxTH>
                  </MdxTR>
                </MdxTHead>
                <MdxTBody>
                  {VERIFICATION_ROWS.map((row) => (
                    <MdxTR key={row.check}>
                      <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                        {row.check}
                      </MdxTD>
                      <MdxTD className="text-xs">{row.expected}</MdxTD>
                    </MdxTR>
                  ))}
                </MdxTBody>
              </MdxTable>
              <p>
                Reload any laboratory route (<InlineCode>/devices</InlineCode>,{' '}
                <InlineCode>/sync</InlineCode>, <InlineCode>/conflicts</InlineCode>,{' '}
                <InlineCode>/convergence</InlineCode>) to reset its in-memory state cleanly.
              </p>
            </DocsStep>
          </DocsSteps>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="optional-experiments">Optional network fault experiments</Heading>
          <Accordion title="Explore seeded fault injection in Network Conditions Studio (/network)">
            Open <InlineCode>/network</InlineCode> to test{' '}
            <InlineCode>NETWORK_PRESETS_V1</InlineCode> with deterministic seeds, outbound/inbound
            loss probabilities, and instant virtual waits via{' '}
            <InlineCode>NetworkFailureEngine</InlineCode>. Compare estimated first-attempt response
            rates against observed probe decisions.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="what-happened">What happened?</Heading>
          <MdxTable aria-label="Simulation sequence summary">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Stage</MdxTH>
                <MdxTH>Observed behavior</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {SEQUENCE_ROWS.map((row) => (
                <MdxTR key={row.stage}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.stage}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.behavior}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="explore-implementation">Explore the implementation</Heading>
          <DocsFileTree>
            <DocsFolder name="packages/core/src" defaultOpen>
              <DocsFile name="synchronization/" highlight />
              <DocsFile name="conflicts/" />
              <DocsFile name="resolution/" />
              <DocsFile name="consistency/" />
              <DocsFile name="networking/" />
              <DocsFile name="devices/" />
            </DocsFolder>
            <DocsFolder name="apps/web/src/features">
              <DocsFile name="devices/DeviceStudioPage.tsx" />
              <DocsFile name="sync-studio/PushStudioPage.tsx" highlight />
              <DocsFile name="conflicts/ConflictStudioPage.tsx" />
              <DocsFile name="consistency/ConvergenceStudioPage.tsx" />
            </DocsFolder>
          </DocsFileTree>
          <CodeWorkspace
            title="Simulation source excerpts"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="apps/web/src/features/sync-studio/PushStudioPage.tsx"
            maxHeight={260}
          />
          <TerminalBlock
            title="Run related automated tests"
            command="pnpm --filter @synclab/web test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="troubleshooting">Troubleshooting</Heading>
          <MdxTable aria-label="Simulation troubleshooting">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Problem</MdxTH>
                <MdxTH>What to check</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {TROUBLESHOOTING_ROWS.map((row) => (
                <MdxTR key={row.problem}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.problem}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.check}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <p>
            You have completed the <strong>Getting Started</strong> documentation track. Continue
            into <strong>Core Concepts</strong> and the <strong>Algorithm Academy</strong>:
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Offline synchronization"
              description="Dive into at-least-once delivery, outboxes, and checkpoints."
              href="/docs/concepts/synchronization"
              icon="syncArrows"
            />
            <DocsLinkCard
              title="Conflict resolution"
              description="Study three-way structural diffing and manual policies."
              href="/docs/concepts/conflict-resolution"
              icon="merge"
            />
            <DocsLinkCard
              title="Idempotency"
              description="Understand immutable operation IDs and SHA-256 fingerprints."
              href="/docs/algorithms/idempotency"
              icon="shield"
            />
            <DocsLinkCard
              title="Guarantees & limits"
              description="Review explicit boundaries and non-claims."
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
