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

const PAGE_PATH = '/docs/algorithms/convergence';

const PAGE_MARKDOWN = `# Replica convergence

Replica convergence describes independent replicas reaching equivalent state under defined delivery, quiescence, and reconciliation assumptions — verified in SyncLab using canonical SHA-256 fingerprints and Merkle trees.
`;

const BASIC_EXAMPLE_ROWS = [
  { stage: 'Initial state', replicaA: 'Draft', replicaB: 'Draft' },
  { stage: 'Offline update (A)', replicaA: 'Final', replicaB: 'Draft' },
  { stage: 'Before sync', replicaA: 'Final', replicaB: 'Draft' },
  { stage: 'After exchange & reconciliation', replicaA: 'Final', replicaB: 'Final' },
] as const;

const SYNC_VS_CONVERGENCE_ROWS = [
  {
    condition: 'Network connected',
    provesConvergence: 'No',
    note: 'Transport availability does not exchange data.',
  },
  {
    condition: 'Empty pending queue',
    provesConvergence: 'No',
    note: 'Remote changes may still remain unpulled.',
  },
  {
    condition: 'Sync request returned 200',
    provesConvergence: 'No',
    note: 'Partial failures or other replicas may lag.',
  },
  {
    condition: 'Quiescent + matching Merkle root',
    provesConvergence: 'Evidence for scope',
    note: 'Applies strictly to compared replica set & representation.',
  },
] as const;

const MERGE_PROPERTIES_ROWS = [
  { property: 'Associativity', meaning: 'merge(merge(a, b), c) = merge(a, merge(b, c))' },
  { property: 'Commutativity', meaning: 'merge(a, b) = merge(b, a)' },
  { property: 'Idempotence', meaning: 'merge(a, a) = a' },
] as const;

const VERIFICATION_STATUS_ROWS = [
  { status: 'equivalent', meaning: 'Canonical roots and counts match across compared manifests.' },
  {
    status: 'expected_lag',
    meaning: 'Replicas differ solely because pull cursor trails latest commit.',
  },
  {
    status: 'pending_local_changes',
    meaning: 'Unacknowledged outgoing writes still reside in local_outbox.',
  },
  {
    status: 'divergent',
    meaning: 'Unexpected mismatch requiring anti-entropy or operator review.',
  },
  { status: 'incompatible', meaning: 'Schema or hash/tree format version mismatch.' },
  { status: 'integrity_violation', meaning: 'Corrupted or tampered digest detected.' },
  {
    status: 'inconclusive / unavailable / stale',
    meaning: 'Insufficient quiescence or missing replica manifest.',
  },
] as const;

const FAILURE_ROWS = [
  { scenario: 'Missing operation', reason: 'Replicas incorporated different update sets.' },
  {
    scenario: 'Duplicate non-idempotent op',
    reason: 'One replica applied a repeated delta twice.',
  },
  {
    scenario: 'Incompatible merge policy',
    reason: 'Replicas resolve identical conflicts differently.',
  },
  {
    scenario: 'Order-sensitive ops',
    reason: 'Non-commutative ops (set=10, +5) executed in different orders.',
  },
  { scenario: 'Permanent validation failure', reason: 'Required update cannot be applied.' },
  { scenario: 'Persistent partition', reason: 'Relevant updates cannot be exchanged.' },
] as const;

const GCOUNTER_EXCERPT = `// Educational G-Counter componentwise-max merge
// Replica A: { A: 2, B: 0 }  |  Replica B: { A: 0, B: 3 }
// Merge (max per key): { A: 2, B: 3 }  =>  total = 5
// NOTE: Simply adding replica totals (2 + 3) is NOT safe under duplicate merges.`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'packages/core/src/consistency/contracts.ts',
    language: 'typescript',
    code: `export type VerificationStatus =
  | 'equivalent'
  | 'expected_lag'
  | 'pending_local_changes'
  | 'divergent'
  | 'incompatible'
  | 'integrity_violation'
  | 'inconclusive'
  | 'unavailable'
  | 'stale';

export type QuiescenceStatus =
  | 'quiescent'
  | 'actively_synchronizing'
  | 'waiting_for_network'
  | 'waiting_for_authentication'
  | 'waiting_for_retry'
  | 'waiting_for_dependency'
  | 'waiting_for_conflict_resolution'
  | 'unknown';`,
  },
  {
    path: 'packages/algorithms/src/crdt/g-counter.ts',
    language: 'typescript',
    code: `/**
 * State-based increment-only distributed counter (g-counter@1).
 * Merge: componentwise max — O(|A| + |B|).
 * Projection: sum of replica components — O(|R|).
 */
export interface GCounterState {
  readonly counts: Readonly<Record<string, string>>;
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
 * Source-verified Phase 02.09 article: Replica convergence.
 */
export function ReplicaConvergencePage() {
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
            Replica convergence
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Replica convergence
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand how SyncLab compares replica state with canonical SHA-256 digests and Merkle
          trees under explicit quiescence assumptions.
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
            Replica convergence is the property that independently maintained replicas reach
            equivalent state once relevant updates are exchanged and reconciled under compatible
            rules. Temporary divergence during partitions is expected, not automatically a failure.
          </p>
          <MdxTable aria-label="Conceptual two-replica convergence example">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Stage</MdxTH>
                <MdxTH>Replica A</MdxTH>
                <MdxTH>Replica B</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {BASIC_EXAMPLE_ROWS.map((row) => (
                <MdxTR key={row.stage}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.stage}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs">{row.replicaA}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.replicaB}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="sync-vs-convergence">Convergence vs. synchronization</Heading>
          <MdxTable aria-label="Conditions vs convergence proof">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Observed condition</MdxTH>
                <MdxTH>Proves convergence?</MdxTH>
                <MdxTH>Why</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {SYNC_VS_CONVERGENCE_ROWS.map((row) => (
                <MdxTR key={row.condition}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.condition}
                  </MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.provesConvergence}</MdxTD>
                  <MdxTD className="text-xs">{row.note}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="crdt-properties">CRDT merge properties and G-Counter example</Heading>
          <p>
            State-based CRDTs converge under their semilattice assumptions when merges are
            associative, commutative, and idempotent. Note that these properties alone never enforce
            business invariants such as non-negative stock.
          </p>
          <MdxTable aria-label="Semilattice CRDT merge properties">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Property</MdxTH>
                <MdxTH>Algebraic law</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {MERGE_PROPERTIES_ROWS.map((row) => (
                <MdxTR key={row.property}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.property}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs">{row.meaning}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <CodeBlock
            code={GCOUNTER_EXCERPT}
            language="typescript"
            filename="educational-g-counter-merge.ts"
            showLineNumbers
          />
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="verification-statuses">Quiescence and Merkle verification</Heading>
          <DocsSteps>
            <DocsStep title="Check quiescence evidence">
              Verify pending outgoing counts, in-flight batches, unresolved conflicts, staged inbox
              items, and <InlineCode>outcome_unknown</InlineCode> operations before claiming
              convergence (<InlineCode>safeForConvergenceClaim</InlineCode>).
            </DocsStep>
            <DocsStep title="Capture canonical StateManifestV1">
              Hash canonicalized records and build a Merkle tree manifest pinned to schema, hash,
              and tree format versions.
            </DocsStep>
            <DocsStep title="Compare manifests & classify divergence">
              Distinguish lag and pending edits from real divergence or integrity violations.
            </DocsStep>
          </DocsSteps>
          <MdxTable aria-label="SyncLab VerificationStatus values">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Status</MdxTH>
                <MdxTH>Meaning</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {VERIFICATION_STATUS_ROWS.map((row) => (
                <MdxTR key={row.status}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.status}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.meaning}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="failure-scenarios">Why replicas can fail to converge</Heading>
          <MdxTable aria-label="Convergence failure scenarios">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Scenario</MdxTH>
                <MdxTH>Cause of divergence</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {FAILURE_ROWS.map((row) => (
                <MdxTR key={row.scenario}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.scenario}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.reason}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <Accordion title="Explore interactively in Convergence Studio">
            Open{' '}
            <Link
              to="/convergence"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Convergence Studio
            </Link>{' '}
            (<InlineCode>/convergence</InlineCode>) to toggle simulated replica lag and inspect real
            SHA-256 fingerprints and Merkle tree comparisons.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="implementation">Implementation modules</Heading>
          <DocsFileTree>
            <DocsFolder name="packages/core/src/consistency" defaultOpen>
              <DocsFile name="contracts.ts" highlight />
              <DocsFile name="engine.ts" />
              <DocsFile name="quiescence.ts" />
              <DocsFile name="planner.ts" />
              <DocsFile name="invariants.ts" />
            </DocsFolder>
            <DocsFolder name="packages/algorithms/src">
              <DocsFolder name="merkle">
                <DocsFile name="tree-builder.ts" />
                <DocsFile name="tree-comparison.ts" />
              </DocsFolder>
              <DocsFolder name="crdt">
                <DocsFile name="g-counter.ts" highlight />
                <DocsFile name="pn-counter.ts" />
              </DocsFolder>
            </DocsFolder>
          </DocsFileTree>

          <CodeWorkspace
            title="Convergence verification contracts"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="packages/core/src/consistency/contracts.ts"
            maxHeight={260}
          />

          <TerminalBlock
            title="Run consistency & Merkle tests"
            command="pnpm --filter @synclab/algorithms test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Convergence boundaries">
            <p>
              Matching hashes are evidence about the chosen canonical representation and compared
              replica set — not unconditional proof of business correctness or formal equivalence
              for all possible executions.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Consistency models"
              description="Linearizability, causal, eventual, session guarantees, and CAP."
              href="/docs/concepts/consistency-models"
              icon="hierarchy"
            />
            <DocsLinkCard
              title="Idempotency"
              description="Preventing duplicate non-idempotent effects across retries."
              href="/docs/concepts/idempotency"
              icon="shield"
            />
            <DocsLinkCard
              title="CRDT fundamentals"
              description="State-based CRDTs and semilattice merge laws."
              href="/docs/algorithms/crdts"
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
