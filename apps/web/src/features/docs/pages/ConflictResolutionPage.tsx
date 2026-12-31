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

const PAGE_PATH = '/docs/concepts/conflict-resolution';

const PAGE_MARKDOWN = `# Conflict resolution

SyncLab detects overlapping changes via conflict-v1 evidence, applies conservative policy defaults (manual-resolution; LWW blocked on inventory and financial ledgers), and uses HLC → replicaId → operationId deterministic tie-breaking when logical ordering is permitted.
`;

const TERMS_ROWS = [
  {
    term: 'Concurrent operations',
    meaning: 'Mutations without a causal happens-before relationship.',
  },
  {
    term: 'Conflict detection',
    meaning: 'Evaluating revisions, field overlaps, tombstones, and domain invariants.',
  },
  {
    term: 'Conflict resolution',
    meaning: 'Producing a deterministic ResolutionPlan under an explicit policy.',
  },
  {
    term: 'Deterministic tie-break',
    meaning: 'Equivalent candidates yield identical winners via HLC → replicaId → operationId.',
  },
  {
    term: 'Convergence',
    meaning: 'Replicas reaching equivalent state under required delivery and merge assumptions.',
  },
] as const;

const CONCURRENT_EXAMPLE_ROWS = [
  { stage: 'Initial state', replicaA: 'Draft', replicaB: 'Draft' },
  { stage: 'Independent update', replicaA: 'Project Alpha', replicaB: 'Project Beta' },
  { stage: 'Before reconciliation', replicaA: 'Project Alpha', replicaB: 'Project Beta' },
  { stage: 'After reconciliation', replicaA: 'Policy-dependent', replicaB: 'Policy-dependent' },
] as const;

const STRATEGIES_ROWS = [
  {
    id: 'manual-resolution',
    risk: 'Low (explicit)',
    auto: 'No',
    notes: 'Default conservative strategy requiring human decision & reason.',
  },
  {
    id: 'server-wins',
    risk: 'Medium',
    auto: 'Policy-gated',
    notes: 'Preserves authoritative remote revision over local intent.',
  },
  {
    id: 'client-wins',
    risk: 'High',
    auto: 'Disabled by default',
    notes: 'Requires allowClientWinsOverride: true.',
  },
  {
    id: 'last-write-wins',
    risk: 'High (drops loser)',
    auto: 'Blocked on inventory/ledger',
    notes: 'Uses HLC → replicaId → operationId total order (RES-031).',
  },
  {
    id: 'first-write-wins',
    risk: 'High',
    auto: 'Policy-gated',
    notes: 'Retains the earlier candidate under deterministic order.',
  },
  {
    id: 'three-way-merge / field-level-merge',
    risk: 'Low on disjoint paths',
    auto: 'Validation required',
    notes: 'Disjoint edits flagged as merge-candidate (CON-018), never blindly applied.',
  },
  {
    id: 'operation-based-merge',
    risk: 'Low for numeric deltas',
    auto: 'Policy-gated',
    notes: 'Replays explicit deltas (e.g., inventory -10 and -20).',
  },
  {
    id: 'delete-wins',
    risk: 'High',
    auto: 'Policy-gated',
    notes: 'Default deletionPolicy is manual-review to prevent silent data loss.',
  },
  {
    id: 'custom-domain-resolution',
    risk: 'Domain-specific',
    auto: 'Policy-gated',
    notes: 'Evaluates domain invariants before accepting merged output.',
  },
] as const;

const DUP_VS_CONFLICT_ROWS = [
  {
    case: 'Same operationId + identical fingerprint',
    classification: 'Duplicate (not a conflict)',
    handling: 'Return original committed receipt (status: duplicate).',
  },
  {
    case: 'Same operationId + mutated fingerprint',
    classification: 'Identity mismatch error',
    handling: 'Reject explicitly — never overwrite prior receipt.',
  },
  {
    case: 'Distinct operations on disjoint fields',
    classification: 'merge-candidate (CON-018)',
    handling: 'Eligible for three-way merge after validation.',
  },
  {
    case: 'Distinct operations on overlapping field',
    classification: 'overlapping_field_changes',
    handling: 'Apply configured policy or manual review.',
  },
  {
    case: 'Update vs delete on same record',
    classification: 'concurrent_update_delete',
    handling: 'No silent resurrection (CON-017); manual-review by default.',
  },
] as const;

const TIE_BREAK_EXCERPT = `// Excerpt from packages/core/src/resolution/strategies.ts
function compareCandidatesByLogicalOrder(a: CandidateVersion, b: CandidateVersion): -1 | 0 | 1 {
  if (a.clock && b.clock) {
    const ca = deserializeCausalClockV1(a.clock);
    const cb = deserializeCausalClockV1(b.clock);
    const hlcCmp = compareHlcTimestamps(ca.hlc, cb.hlc);
    if (hlcCmp !== 0) return hlcCmp;
  }
  if (a.replicaId < b.replicaId) return -1;
  if (a.replicaId > b.replicaId) return 1;
  if (a.operationId < b.operationId) return -1;
  if (a.operationId > b.operationId) return 1;
  return 0;
}`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'packages/core/src/resolution/contracts.ts',
    language: 'typescript',
    code: `export const DEFAULT_CONSERVATIVE_POLICY: ResolutionPolicy = {
  policyId: 'default-conservative',
  policyVersion: 1,
  defaultStrategyId: 'manual-resolution',
  defaultStrategyVersion: 1,
  automaticResolutionEnabled: false,
  allowedStrategies: [
    'manual-resolution',
    'server-wins',
    'three-way-merge',
    'field-level-merge',
    'operation-based-merge',
    'delete-wins',
  ],
  allowLwwOnDomainSensitive: false,
  allowClientWinsOverride: false,
  allowNegativeInventory: false,
  deletionPolicy: 'manual-review',
};`,
  },
  {
    path: 'packages/algorithms/src/crdt/pn-counter.ts',
    language: 'typescript',
    code: `// Projected value = value(positive) - value(negative) (may become negative!).
// NEVER use as a substitute for transactional financial ledgers or
// non-negative stock (CRDT-036).`,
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
 * Source-verified Phase 02.07 article: Conflict resolution.
 */
export function ConflictResolutionPage() {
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
            Conflict resolution
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Conflict resolution
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand how SyncLab classifies concurrent changes, applies conservative resolution
          policies, and enforces deterministic tie-breaking without silently losing data.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/packages/core/src/resolution/strategies.ts`}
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
            Conflicts arise when independent replicas produce changes that cannot be applied safely
            without an explicit reconciliation policy. Concurrent edits are not automatically
            conflicts — classification depends on field overlap, tombstones, causal metadata, and
            domain invariants.
          </p>
          <MdxTable aria-label="Conflict resolution terminology">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Term</MdxTH>
                <MdxTH>Meaning</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {TERMS_ROWS.map((row) => (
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
          <Heading id="concurrent-example">Concurrent modification example</Heading>
          <p>Conceptual two-replica edit to the same title field while disconnected:</p>
          <MdxTable aria-label="Conceptual concurrent modification table">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Stage</MdxTH>
                <MdxTH>Replica A</MdxTH>
                <MdxTH>Replica B</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {CONCURRENT_EXAMPLE_ROWS.map((row) => (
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
          <Heading id="strategies">Conflict-resolution strategies</Heading>
          <p>
            SyncLab ships <InlineCode>DEFAULT_CONSERVATIVE_POLICY</InlineCode> with{' '}
            <InlineCode>automaticResolutionEnabled: false</InlineCode> and{' '}
            <InlineCode>defaultStrategyId: &apos;manual-resolution&apos;</InlineCode>. Default LWW
            is explicitly blocked on <InlineCode>inventory</InlineCode> and{' '}
            <InlineCode>ledger</InlineCode> records (
            <InlineCode>LWW_FORBIDDEN_FOR_DOMAIN</InlineCode>
            ).
          </p>
          <MdxTable aria-label="SyncLab conflict resolution strategies">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Strategy ID</MdxTH>
                <MdxTH>Data loss risk</MdxTH>
                <MdxTH>Default auto</MdxTH>
                <MdxTH>Behavior</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {STRATEGIES_ROWS.map((row) => (
                <MdxTR key={row.id}>
                  <MdxTD className="font-mono text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.id}
                  </MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.risk}</MdxTD>
                  <MdxTD className="text-xs whitespace-nowrap">{row.auto}</MdxTD>
                  <MdxTD className="text-xs">{row.notes}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="tie-breaking">Deterministic tie-breaking and causality</Heading>
          <p>
            Last-write-wins never relies on local wall-clock time alone. SyncLab compares Hybrid
            Logical Clocks (HLC), breaking ties deterministically by{' '}
            <InlineCode>replicaId</InlineCode> and then <InlineCode>operationId</InlineCode>.
            Remember that a lower Lamport timestamp does not prove a happens-before relationship —
            see{' '}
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
          <CodeBlock
            code={TIE_BREAK_EXCERPT}
            language="typescript"
            filename="packages/core/src/resolution/strategies.ts"
            showLineNumbers
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="duplicates-vs-conflicts">Duplicates vs. conflicts</Heading>
          <MdxTable aria-label="Duplicate operations vs conflict classifications">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Case</MdxTH>
                <MdxTH>Classification</MdxTH>
                <MdxTH>Handling</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {DUP_VS_CONFLICT_ROWS.map((row) => (
                <MdxTR key={row.case}>
                  <MdxTD className="text-xs font-medium text-[var(--foreground)]">{row.case}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.classification}</MdxTD>
                  <MdxTD className="text-xs">{row.handling}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
          <Accordion title="CRDTs and business-level invariants">
            <InlineCode>packages/algorithms/src/crdt/</InlineCode> implements{' '}
            <InlineCode>g-counter</InlineCode>, <InlineCode>pn-counter</InlineCode>,{' '}
            <InlineCode>g-set</InlineCode>, <InlineCode>or-set</InlineCode>,{' '}
            <InlineCode>lww-register</InlineCode>, and <InlineCode>crdt-map</InlineCode>. State
            convergence never enforces business invariants like non-negative stock or balanced
            financial ledgers (<InlineCode>CRDT-036</InlineCode>). See{' '}
            <Link
              to="/docs/algorithms/crdts"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              CRDT fundamentals
            </Link>
            .
          </Accordion>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="resolution-lifecycle">Resolution lifecycle</Heading>
          <DocsSteps>
            <DocsStep title="Classify evidence (conflict-v1)">
              Produce a <InlineCode>DetectionResult</InlineCode> (
              <InlineCode>no-conflict</InlineCode>, <InlineCode>conflict</InlineCode>,{' '}
              <InlineCode>merge-candidate</InlineCode>,{' '}
              <InlineCode>insufficient-evidence</InlineCode>, or{' '}
              <InlineCode>invalid-input</InlineCode>).
            </DocsStep>
            <DocsStep title="Evaluate configured ResolutionPolicy">
              Select an allowed strategy and compute a fingerprinted{' '}
              <InlineCode>ResolutionPlan</InlineCode> bound to{' '}
              <InlineCode>expectedAuthoritativeRevision</InlineCode>.
            </DocsStep>
            <DocsStep title="Validate invariants before commit">
              Check schema rules and domain constraints (for example,{' '}
              <InlineCode>allowNegativeInventory</InlineCode>); stale plans fail safely instead of
              overwriting newer revisions.
            </DocsStep>
          </DocsSteps>
          <p>
            Experiment hands-on in{' '}
            <Link
              to="/conflicts"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Conflict Studio
            </Link>{' '}
            (<InlineCode>/conflicts</InlineCode>).
          </p>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="implementation">Implementation modules</Heading>
          <DocsFileTree>
            <DocsFolder name="packages/core/src" defaultOpen>
              <DocsFolder name="conflicts">
                <DocsFile name="types.ts" highlight />
                <DocsFile name="engine.ts" />
                <DocsFile name="inspector.ts" />
                <DocsFile name="dependencies.ts" />
              </DocsFolder>
              <DocsFolder name="resolution">
                <DocsFile name="contracts.ts" highlight />
                <DocsFile name="strategies.ts" highlight />
                <DocsFile name="engine.ts" />
              </DocsFolder>
            </DocsFolder>
            <DocsFolder name="packages/algorithms/src">
              <DocsFolder name="diff">
                <DocsFile name="three-way-diff.ts" />
              </DocsFolder>
              <DocsFolder name="crdt">
                <DocsFile name="pn-counter.ts" />
                <DocsFile name="or-set.ts" />
              </DocsFolder>
            </DocsFolder>
          </DocsFileTree>

          <CodeWorkspace
            title="Conservative policy & CRDT invariant notes"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="packages/core/src/resolution/contracts.ts"
            maxHeight={260}
          />

          <TerminalBlock
            title="Run conflict, resolution & CRDT tests"
            command="pnpm --filter @synclab/algorithms test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Resolution boundaries">
            <p>
              Deterministic resolution does not guarantee preservation of all user intent; LWW can
              discard concurrent updates; Lamport clocks alone do not detect concurrency; CRDT
              convergence depends on datatype and delivery assumptions; and technical convergence
              never automatically enforces business invariants.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Idempotency"
              description="Immutable operation IDs and SHA-256 fingerprint receipts."
              href="/docs/algorithms/idempotency"
              icon="shield"
            />
            <DocsLinkCard
              title="Replica convergence"
              description="Canonical hashing and Merkle tree verification."
              href="/docs/algorithms/convergence"
              icon="convergence"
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
