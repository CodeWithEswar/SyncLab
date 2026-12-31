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

const PAGE_PATH = '/docs/concepts/network-failures';

const PAGE_MARKDOWN = `# Network failures

Network failures — disconnections, partitions, latency, jitter, packet/request loss, timeouts, duplicates, reordering, and lost acknowledgements — are normal operating conditions in offline-first systems. SyncLab isolates and simulates them deterministically per device using NetworkFailureEngine and DeviceTransportGate.
`;

const TERMINOLOGY_ROWS = [
  {
    term: 'Disconnection',
    meaning: 'Participant cannot communicate over the required network path.',
  },
  {
    term: 'Network partition',
    meaning: 'Some replicas cannot exchange required messages while others remain connected.',
  },
  {
    term: 'Latency / Jitter',
    meaning: 'Communication delay and variation in delay across requests.',
  },
  {
    term: 'Packet / request loss',
    meaning: 'Transport or application-level drops preventing delivery.',
  },
  { term: 'Timeout', meaning: 'Local waiting limit exceeded — does NOT prove remote rollback.' },
  {
    term: 'Uncertain outcome',
    meaning: 'Request may have committed remotely without returning an ack.',
  },
  {
    term: 'Reconnection & recovery',
    meaning: 'Communication resumes and eligible pending work reconciles.',
  },
] as const;

const FAILURE_MODELS_ROWS = [
  {
    type: 'Complete disconnection / blackout',
    effect: 'Outgoing requests blocked before dispatch.',
    synclab: 'Implemented (DeviceTransportGate / blackout)',
  },
  {
    type: 'Network partition (per-device)',
    effect: 'Isolated replica diverges until reconnected.',
    synclab: 'Implemented (device-scoped policies)',
  },
  {
    type: 'High latency & jitter',
    effect: 'Variable delay increases sync & timeout risk.',
    synclab: 'Implemented (0..30s latency, 0..10s jitter)',
  },
  {
    type: 'Request / response loss',
    effect: 'Dropped request or suppressed ack.',
    synclab: 'Implemented (lossProbability)',
  },
  {
    type: 'Duplicate delivery',
    effect: 'Same logical operation dispatched repeatedly.',
    synclab: 'Implemented (maxAdditionalCopies: 5)',
  },
  {
    type: 'Out-of-order delivery',
    effect: 'Messages arrive out of creation order.',
    synclab: 'Implemented (reorderProbability / window)',
  },
  {
    type: 'Bandwidth throttling',
    effect: 'Large batches incur transfer wait.',
    synclab: 'Implemented (8..1,000,000 kbps)',
  },
  {
    type: 'Request timeout',
    effect: 'Abort waiting after timeoutMs.',
    synclab: 'Implemented (default 15s HTTP / max 60s policy)',
  },
] as const;

const PARTITION_EXAMPLE_ROWS = [
  { stage: '1. Baseline', replicaA: 'rev 1', replicaB: 'rev 1', replicaC: 'rev 1 (online)' },
  {
    stage: '2. Replica C isolated',
    replicaA: 'rev 2 (synced)',
    replicaB: 'rev 2 (synced)',
    replicaC: 'local edit (pending)',
  },
  {
    stage: '3. Partition heals',
    replicaA: 'rev 2',
    replicaB: 'rev 2',
    replicaC: 'reconciles via push/pull',
  },
] as const;

const SAFETY_LIMITS_ROWS = [
  { limit: 'maxLatencyMs', value: '30_000 ms', note: 'Upper bound for directional base latency.' },
  { limit: 'maxJitterMs', value: '10_000 ms', note: 'Upper bound for uniform jitter delay.' },
  { limit: 'maxAdditionalCopies', value: '5', note: 'Caps duplicate dispatch fan-out.' },
  { limit: 'maxReorderWindowMs', value: '10_000 ms', note: 'Maximum reordering hold window.' },
  {
    limit: 'minBandwidthKbps / maxBandwidthKbps',
    value: '8 .. 1_000_000',
    note: 'Directional token-bucket throttle range.',
  },
  { limit: 'maxTimeoutMs', value: '60_000 ms', note: 'Policy timeout ceiling (HTTP default 15s).' },
  {
    limit: 'maxAbsClockOffsetMs',
    value: '±86_400_000 ms (±24h)',
    note: 'Simulated replica clock skew bound.',
  },
  { limit: 'maxDecisionHistory', value: '200', note: 'Bounded fault decision ring buffer.' },
] as const;

const CLASSIFICATION_ROWS = [
  {
    failure: '401 Unauthorized',
    category: 'authentication_required',
    retry: 'Wait for re-authentication',
  },
  { failure: '403 Forbidden', category: 'authorization_denied', retry: 'No — resolve permissions' },
  { failure: '400 / 422 Invalid payload', category: 'validation_failed', retry: 'No — fix input' },
  { failure: '429 Rate limited', category: 'rate_limited', retry: 'Yes — honor Retry-After' },
  {
    failure: '5xx Server unavailable',
    category: 'server_unavailable',
    retry: 'Yes — exponential backoff + jitter',
  },
  {
    failure: 'Timeout / dropped ack',
    category: 'outcome_unknown',
    retry: 'Yes — preserve operationId',
  },
  {
    failure: 'Blackout / isolated_before_dispatch',
    category: 'network_unavailable',
    retry: 'Wait for transport (no budget spent)',
  },
] as const;

const RECOVERY_LEVELS_ROWS = [
  {
    level: 'Network connected / transport enabled',
    evidence: 'Allows dispatch only; exchanges no data yet.',
  },
  { level: 'Sync started', evidence: 'Batch claimed and persisted in_flight.' },
  {
    level: 'Acknowledgements received',
    evidence: 'Confirms per-op outcomes (applied/duplicate/conflict/rejected).',
  },
  {
    level: 'Incoming changes applied',
    evidence: 'Pull checkpoint committed atomically with records.',
  },
  { level: 'Conflicts resolved', evidence: 'Policy produced valid ResolutionPlan.' },
  {
    level: 'Convergence verified',
    evidence: 'Quiescent + matching canonical SHA-256 / Merkle roots.',
  },
] as const;

const SYMPTOMS_ROWS = [
  {
    symptom: 'Operations stay pending',
    cause: 'Transport isolated (DEV-020) or sync not triggered.',
    check: 'Inspect connectivity & queue eligibility.',
  },
  {
    symptom: 'Timeout looks like failed write',
    cause: 'Response suppressed after commit.',
    check: 'Treat as outcome_unknown; replay same operationId.',
  },
  {
    symptom: 'Replica remains stale',
    cause: 'Incoming pull changes not fetched or blocked.',
    check: 'Inspect pull checkpoint & inbox quarantine.',
  },
  {
    symptom: '401 / 403 stops sync',
    cause: 'Expired session or revoked permission.',
    check: 'Re-authenticate; never retry blindly.',
  },
  {
    symptom: 'Replicas differ after sync',
    cause: 'Unresolved conflict or order-sensitive edits.',
    check: 'Check Conflict Studio / Convergence Studio.',
  },
] as const;

const PIPELINE_EXCERPT = `// Excerpt from packages/core/src/networking/engine.ts
// - Strictly device-scoped: policies on Device B never touch Devices A or C (NET-003, NET-025).
// - Outbound: Blackout -> Request loss -> Duplicate expansion -> Latency/jitter -> Bandwidth -> Dispatch.
// - Inbound:  Response loss -> Response latency/jitter -> Deliver outcome.
// - Never fabricates 200 OK responses, never modifies payloads, zero hidden retries!`;

const SOURCE_EXCERPT_FILES = [
  {
    path: 'packages/core/src/networking/contracts.ts',
    language: 'typescript',
    code: `export const NETWORK_SAFETY_LIMITS = {
  maxLatencyMs: 30_000,
  maxJitterMs: 10_000,
  maxAdditionalCopies: 5,
  maxReorderWindowMs: 10_000,
  minBandwidthKbps: 8,
  maxBandwidthKbps: 1_000_000,
  maxTimeoutMs: 60_000,
  maxAbsClockOffsetMs: 86_400_000, // +/- 24 hours
  maxDecisionHistory: 200,
} as const;`,
  },
  {
    path: 'packages/core/src/devices/transport-gate.ts',
    language: 'typescript',
    code: `// Isolation affects ONLY the owning virtual device — never browser navigator.onLine
// or sibling devices (DEV-020..DEV-022).
if (this.mode === 'isolated') {
  return {
    ok: false,
    reason: 'isolated_before_dispatch',
    possiblyDispatched: false,
    message: \`Device "\${this.deviceId}" transport is intentionally isolated.\`,
  };
}`,
  },
  {
    path: 'packages/core/src/synchronization/http-transport.ts',
    language: 'typescript',
    code: `function classifyHttpStatus(status: number): SyncErrorCategory {
  if (status === 401) return 'authentication_required';
  if (status === 403) return 'authorization_denied';
  if (status === 429) return 'rate_limited';
  if (status === 400 || status === 422) return 'validation_failed';
  if (status >= 500) return 'server_unavailable';
  return 'transport_failed';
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
 * Source-verified Phase 02.11 article: Network failures.
 */
export function NetworkFailuresPage() {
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
            Network failures
          </span>
        </nav>

        <h1 className="text-[clamp(1.75rem,4vw,2.5rem)] leading-[1.12] font-bold tracking-[-0.03em] text-[var(--foreground)]">
          Network failures
        </h1>
        <p className="max-w-2xl text-[0.9375rem] leading-relaxed text-[var(--foreground-muted)] sm:text-[1.0625rem]">
          Understand how network disruptions affect offline-first synchronization and how SyncLab
          injects, classifies, and recovers from failures deterministically.
        </p>

        <div className="flex flex-col pt-0.5 text-[0.8125rem] text-[var(--foreground-muted)] md:flex-row md:items-center md:justify-between md:gap-x-4">
          <div className="flex flex-nowrap items-center justify-between gap-2 overflow-x-auto pb-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:justify-start md:gap-1 md:pb-0">
            <a
              href={`${DOCS_GITHUB_REPO}/blob/main/packages/core/src/networking/engine.ts`}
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
            Network communication is inherently unreliable. Connections drop, latency spikes,
            responses vanish after server commits, and replicas temporarily partition. SyncLab
            treats these faults as normal operating conditions rather than rare edge cases.
          </p>
          <MdxTable aria-label="Network failure terminology">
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
          <Heading id="failure-models">Supported network failure models</Heading>
          <p>
            Application-level simulation intercepts requests via{' '}
            <InlineCode>NetworkFailureEngine</InlineCode> — it does not disable your real internet
            connection or emulate raw kernel TCP packets.
          </p>
          <MdxTable aria-label="Network failure types and SyncLab support">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Failure type</MdxTH>
                <MdxTH>Effect</MdxTH>
                <MdxTH>SyncLab status</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {FAILURE_MODELS_ROWS.map((row) => (
                <MdxTR key={row.type}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.type}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.effect}</MdxTD>
                  <MdxTD className="text-xs">{row.synclab}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>

          <MdxTable aria-label="Conceptual three-replica partition example">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Stage</MdxTH>
                <MdxTH>Replica A</MdxTH>
                <MdxTH>Replica B</MdxTH>
                <MdxTH>Replica C</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {PARTITION_EXAMPLE_ROWS.map((row) => (
                <MdxTR key={row.stage}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.stage}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs">{row.replicaA}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.replicaB}</MdxTD>
                  <MdxTD className="font-mono text-xs">{row.replicaC}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="lost-ack-and-recovery">Lost acknowledgements and recovery</Heading>
          <p>
            <InlineCode>HttpSyncTransport</InlineCode> never retries <InlineCode>POST</InlineCode>{' '}
            requests automatically (<InlineCode>PUSH-008</InlineCode>,{' '}
            <InlineCode>PUSH-011</InlineCode>) because a timeout or dropped response leaves the
            server commit outcome uncertain.
          </p>
          <DocsSteps>
            <DocsStep title="Transmit batch with immutable operationId">
              Send the operation batch once with a bounded timeout (HTTP default{' '}
              <InlineCode>15_000 ms</InlineCode>).
            </DocsStep>
            <DocsStep title="Server commits, response suppressed">
              Client observes <InlineCode>timeout_after_dispatch</InlineCode> or{' '}
              <InlineCode>response_suppressed</InlineCode> with{' '}
              <InlineCode>possiblyDispatched: true</InlineCode>.
            </DocsStep>
            <DocsStep title="Preserve outcome_unknown & replay safely">
              Retry scheduler uses exponential backoff + full jitter (
              <InlineCode>retry-v1</InlineCode>) with the identical{' '}
              <InlineCode>operationId</InlineCode>; the server returns{' '}
              <InlineCode>status: duplicate</InlineCode>.
            </DocsStep>
          </DocsSteps>
          <CodeBlock
            code={PIPELINE_EXCERPT}
            language="typescript"
            filename="packages/core/src/networking/engine.ts"
            showLineNumbers
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="classification-and-limits">Error classification and safety bounds</Heading>
          <MdxTable aria-label="HTTP and transport failure classification">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Failure</MdxTH>
                <MdxTH>Category</MdxTH>
                <MdxTH>Retry policy</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {CLASSIFICATION_ROWS.map((row) => (
                <MdxTR key={row.failure}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.failure}
                  </MdxTD>
                  <MdxTD className="font-mono text-xs whitespace-nowrap">{row.category}</MdxTD>
                  <MdxTD className="text-xs">{row.retry}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>

          <MdxTable aria-label="NETWORK_SAFETY_LIMITS bounds">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Limit</MdxTH>
                <MdxTH>Bound</MdxTH>
                <MdxTH>Purpose</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {SAFETY_LIMITS_ROWS.map((row) => (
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
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="recovery-and-troubleshooting">
            Recovery verification and troubleshooting
          </Heading>
          <MdxTable aria-label="Recovery evidence levels">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Condition</MdxTH>
                <MdxTH>What it actually proves</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {RECOVERY_LEVELS_ROWS.map((row) => (
                <MdxTR key={row.level}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.level}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.evidence}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>

          <MdxTable aria-label="Network failure troubleshooting">
            <MdxTHead>
              <MdxTR>
                <MdxTH>Symptom</MdxTH>
                <MdxTH>Possible cause</MdxTH>
                <MdxTH>Investigation</MdxTH>
              </MdxTR>
            </MdxTHead>
            <MdxTBody>
              {SYMPTOMS_ROWS.map((row) => (
                <MdxTR key={row.symptom}>
                  <MdxTD className="text-xs font-medium whitespace-nowrap text-[var(--foreground)]">
                    {row.symptom}
                  </MdxTD>
                  <MdxTD className="text-xs">{row.cause}</MdxTD>
                  <MdxTD className="text-xs">{row.check}</MdxTD>
                </MdxTR>
              ))}
            </MdxTBody>
          </MdxTable>

          <Accordion title="Explore interactively across SyncLab studios">
            Use{' '}
            <Link
              to="/devices"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Device Studio
            </Link>{' '}
            (<InlineCode>/devices</InlineCode>) for per-device isolation,{' '}
            <Link
              to="/network"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Network Conditions Studio
            </Link>{' '}
            (<InlineCode>/network</InlineCode>) for seeded fault probes,{' '}
            <Link
              to="/sync"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Push Sync Studio
            </Link>{' '}
            (<InlineCode>/sync</InlineCode>) for lost-response replay,{' '}
            <Link
              to="/chaos"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Chaos Studio
            </Link>{' '}
            (<InlineCode>/chaos</InlineCode>) for scripted scenarios, and{' '}
            <Link
              to="/recovery"
              className="font-medium text-[var(--foreground)] underline underline-offset-4"
            >
              Recovery Studio
            </Link>{' '}
            (<InlineCode>/recovery</InlineCode>) for backoff visualization. Emergency stop:{' '}
            <InlineCode>disableAllPolicies()</InlineCode> (<InlineCode>NET-027</InlineCode>) clears
            faults without deleting outboxes.
          </Accordion>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="implementation">Implementation modules</Heading>
          <DocsFileTree>
            <DocsFolder name="packages/core/src" defaultOpen>
              <DocsFolder name="networking">
                <DocsFile name="contracts.ts" highlight />
                <DocsFile name="engine.ts" highlight />
                <DocsFile name="networking.test.ts" />
              </DocsFolder>
              <DocsFolder name="devices">
                <DocsFile name="transport-gate.ts" highlight />
              </DocsFolder>
              <DocsFolder name="synchronization">
                <DocsFile name="http-transport.ts" />
                <DocsFolder name="retry">
                  <DocsFile name="classifier.ts" />
                  <DocsFile name="scheduler.ts" />
                  <DocsFile name="circuit-breaker.ts" />
                </DocsFolder>
              </DocsFolder>
            </DocsFolder>
          </DocsFileTree>

          <CodeWorkspace
            title="Networking limits, transport gate & HTTP classifier"
            files={[...SOURCE_EXCERPT_FILES]}
            defaultFile="packages/core/src/networking/contracts.ts"
            maxHeight={260}
          />

          <TerminalBlock
            title="Run networking & retry tests"
            command="pnpm --filter @synclab/core test"
            illustrative={false}
          />
        </section>

        <section className="min-w-0 space-y-3">
          <Heading id="guarantees-and-limitations">Guarantees and limitations</Heading>
          <DocsCallout type="important" title="Network failure boundaries">
            <p>
              Network availability does not prove backend availability; timeouts do not prove remote
              rollback; reconnection does not prove synchronization completed; retries do not
              guarantee success; simulation never reproduces every real-world kernel/ISP fault; and
              exactly-once network delivery is never assumed.
            </p>
          </DocsCallout>
        </section>

        <section className="min-w-0 space-y-4">
          <Heading id="next-steps">Next steps</Heading>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <DocsLinkCard
              title="Consistency models"
              description="Linearizability, causal, eventual, and CAP trade-offs."
              href="/docs/concepts/consistency-models"
              icon="hierarchy"
            />
            <DocsLinkCard
              title="Idempotency"
              description="Safe replays with SHA-256 operation fingerprints."
              href="/docs/algorithms/idempotency"
              icon="shield"
            />
            <DocsLinkCard
              title="Operation queues"
              description="Backpressure, priority aging, and fencing leases."
              href="/docs/concepts/operation-queues"
              icon="queue"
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
