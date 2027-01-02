import { useId } from 'react';
import { Link } from 'react-router';
import { SDK_PACKAGE, SDK_RUNTIME_COMPATIBILITY_MATRIX } from '@synclab/sdk';
import {
  Badge,
  Button,
  CodeBlock,
  Icon,
  InlineCode,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@synclab/ui';
import { DocsCallout } from '../docs/mdx/DocsCallout';
import { DocsContent } from '../docs/mdx/DocsContent';
import { DocsStep, DocsSteps } from '../docs/mdx/DocsSteps';
import { BrandIcon } from './BrandIcon';
import { SdkCommandBlock } from './SdkCommandBlock';
import { SdkPackageManagerBlock } from './SdkPackageManagerBlock';
import { BenchmarksLatencyChart } from './SdkDeepGuides';

export function WhySyncLabGuide() {
  return (
    <div className="space-y-6">
      <DocsCallout type="warning" title="Private prerelease">
        <p>
          <code className="font-mono font-bold text-[var(--interactive-foreground)]">
            {SDK_PACKAGE.name}@{SDK_PACKAGE.version}
          </code>{' '}
          is marked <code>private: true</code> and is not published on npm. Capabilities outside the
          durable SQLite client path are noted explicitly below. See{' '}
          <Link to="/sdk/readiness">Release readiness</Link> for verification evidence.
        </p>
      </DocsCallout>

      <DocsContent>
        <h2 id="intro">Built for a world that isn&apos;t always connected.</h2>
        <p>
          Networks fail. Devices disconnect. Requests time out. Users continue working. SyncLab
          provides an offline-first synchronization foundation so applications keep working locally
          and synchronize reliably when connectivity returns — without building every primitive from
          scratch.
        </p>

        <h2 id="problem">The problem with server-dependent applications</h2>
        <p>
          Applications that wait for a server request before finishing a user action break down when
          connectivity becomes unreliable:
        </p>
        <ul>
          <li>Users cannot save changes while offline.</li>
          <li>Failed requests require manual retries.</li>
          <li>Repeated requests can create duplicate operations.</li>
          <li>Concurrent edits can introduce data conflicts.</li>
          <li>Local and remote records can drift out of sync.</li>
          <li>Recovering from interrupted synchronization requires additional engineering.</li>
        </ul>
        <p>
          These are distributed systems problems, not simply networking problems. SyncLab addresses
          them through one explicit synchronization architecture.
        </p>

        <h2 id="local-first">Local first. Server authoritative.</h2>
        <p>
          Instead of waiting on the network, applications commit changes locally using a supported
          durable storage adapter. Each mutation creates a corresponding outbox operation that
          synchronizes when connectivity returns. The server remains authoritative for validation,
          authorization, and accepted state.
        </p>
        <p>
          <strong>Write locally. Synchronize reliably. Recover predictably.</strong>
        </p>

        <h2 id="differences">What makes SyncLab different</h2>
        <ul>
          <li>
            <strong>Offline-first by design</strong> — keep data available locally so supported
            operations continue without an active connection.
          </li>
          <li>
            <strong>Atomic local mutations</strong> — commit record updates and outbox operations in
            one local transaction.
          </li>
          <li>
            <strong>Reliable synchronization</strong> — push and pull cycles with stable operation
            identities, checkpoints, and acknowledgements.
          </li>
          <li>
            <strong>Safe retries</strong> — retry interrupted operations without repeating
            authoritative effects when server idempotency holds.
          </li>
          <li>
            <strong>Explicit conflict handling (Manual in SDK)</strong> — durable SQLite clients
            surface concurrent edits for explicit resolution via{' '}
            <InlineCode>client.conflicts.resolve()</InlineCode>; logical clocks live in{' '}
            <InlineCode>@synclab/algorithms</InlineCode>.
          </li>
          <li>
            <strong>Predictable recovery</strong> — durable operation state, receipt
            reconciliation, jittered backoff, and per-client circuit breaking.
          </li>
          <li>
            <strong>Verifiable consistency</strong> — flat SHA-256 collection manifests in the SDK
            (up to 10,000 rows); Merkle radix trees live in <InlineCode>@synclab/algorithms</InlineCode>.
          </li>
          <li>
            <strong>Developer visibility</strong> — typed client events, pending-queue inspection,
            structured error codes, and interactive SyncLab studios.
          </li>
        </ul>

        <h2 id="write-journey">From a local write to synchronized data</h2>
        <ol>
          <li>The user creates or updates a record.</li>
          <li>SyncLab validates the mutation.</li>
          <li>The record and outbox operation commit together locally.</li>
          <li>The synchronization engine processes pending operations when online.</li>
          <li>The server validates and applies the operation.</li>
          <li>The server returns an authoritative receipt.</li>
          <li>SyncLab acknowledges the operation locally.</li>
          <li>Other authorized replicas pull the committed changes.</li>
        </ol>

        <h2 id="scenarios">Platform and scenarios</h2>
        <p>
          SyncLab pairs the SDK integration layer with interactive engineering studios for testing
          network failures, inspecting queues, comparing logical clocks, experimenting with CRDTs,
          and verifying convergence. Target workloads include field data collection, inventory and
          warehouse management, note-taking tools, retail apps with intermittent connectivity, and
          distributed systems education. Application-specific business rules, authorization, and
          transactional constraints remain essential.
        </p>

        <h2 id="principles">Engineering principles</h2>
        <ul>
          <li>
            <strong>Correctness before speed.</strong> Fast synchronization is not useful if it
            produces incorrect data.
          </li>
          <li>
            <strong>Durability before acknowledgement.</strong> An operation is never reported
            completed before its required state commits.
          </li>
          <li>
            <strong>Explicit state over hidden behavior.</strong> Expose whether an operation is
            pending, processing, <InlineCode>outcome_unknown</InlineCode>, conflicted, or acknowledged.
          </li>
          <li>
            <strong>Recovery as a first-class capability.</strong> Treat failures as expected
            conditions.
          </li>
          <li>
            <strong>Transparency over assumptions.</strong> Report actual evidence, adapter
            capabilities, and known limitations.
          </li>
        </ul>

        <h2 id="when-to-use">When to use it</h2>
        <p>
          <strong>Good fit:</strong> collaborative web apps needing instant local saves, Node.js
          tools or worker clients requiring durable queues, and teams that want explicit conflict
          resolution and receipt-based recovery.
        </p>
        <p>
          <strong>Not the right fit yet:</strong> apps requiring public npm installs today,
          encrypted local SQLite databases out of the box, React Native / Expo native apps, or
          recovery cycles exceeding 10,000 rows.
        </p>

        <h2 id="start">Start building</h2>
      </DocsContent>
      <ul className="m-0 list-none space-y-3 p-0 text-sm">
        {[
          { to: '/sdk/concepts', title: 'Core concepts', desc: 'Learn outbox, idempotency, and checkpoints.' },
          { to: '/sdk/installation', title: 'Installation', desc: 'Configure the workspace SDK and storage adapter.' },
          { to: '/sdk/quick-start', title: 'Quick start', desc: 'Run your first offline-first example.' },
          { to: '/sdk/readiness', title: 'Release readiness', desc: 'Review evidence and limits.' },
        ].map((item) => (
          <li key={item.to} className="min-w-0 leading-relaxed">
            <Link
              to={item.to}
              className="inline border-b-2 border-[var(--border-strong)] pb-0.5 font-semibold text-[var(--foreground)] transition-colors hover:border-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)]"
            >
              {item.title}
            </Link>
            <span className="text-[var(--foreground-muted)]"> — {item.desc}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function InstallationGuide() {
  return (
    <div className="space-y-6">
      <DocsCallout type="warning" title="Private prerelease — not published to npm">
        <p>
          <code className="font-mono font-bold text-[var(--interactive-foreground)]">
            {SDK_PACKAGE.name}@{SDK_PACKAGE.version}
          </code>{' '}
          is marked <code>private: true</code>. Public registry installation is not available yet.
          Use the verified repository workspace or local tarball commands below.
        </p>
      </DocsCallout>

      <DocsContent>
        <h2 id="requirements">Requirements</h2>
        <p>
          Verify that your development environment matches the runtime and adapter requirements
          before setting up <InlineCode>{SDK_PACKAGE.name}</InlineCode>.
        </p>
      </DocsContent>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Requirement</TableHead>
            <TableHead>Supported version</TableHead>
            <TableHead>Purpose</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="whitespace-nowrap">
              <span className="inline-flex items-center gap-2 font-medium">
                <BrandIcon name="nodejs" size={16} />
                Node.js
              </span>
            </TableCell>
            <TableCell className="font-mono text-xs whitespace-nowrap">
              &gt;= 22.0.0 &lt; 25.0.0
            </TableCell>
            <TableCell className="whitespace-normal">
              Verified on <code>v24.18.0</code>; provides built-in <code>node:sqlite</code>.
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="whitespace-nowrap">
              <span className="inline-flex items-center gap-2 font-medium">
                <BrandIcon name="typescript" size={16} />
                TypeScript
              </span>
            </TableCell>
            <TableCell className="font-mono text-xs whitespace-nowrap">^5.8.3</TableCell>
            <TableCell className="whitespace-normal">
              Strict ESM types and generated declarations.
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="whitespace-nowrap">
              <span className="inline-flex items-center gap-2 font-medium">
                <BrandIcon name="pnpm" size={16} />
                pnpm
              </span>
            </TableCell>
            <TableCell className="font-mono text-xs whitespace-nowrap">12.23.0</TableCell>
            <TableCell className="whitespace-normal">
              Workspace package manager (<code>workspace:*</code> protocol).
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="whitespace-nowrap">
              <span className="inline-flex items-center gap-2 font-medium">
                <BrandIcon name="sqlite" size={16} />
                SQLite / OPFS
              </span>
            </TableCell>
            <TableCell className="font-mono text-xs whitespace-nowrap">node:sqlite / WASM</TableCell>
            <TableCell className="whitespace-normal">
              Optional for durable local persistence; memory adapter requires neither.
            </TableCell>
          </TableRow>
          <TableRow>
            <TableCell className="whitespace-nowrap">
              <span className="inline-flex items-center gap-2 font-medium">
                <BrandIcon name="zod" size={16} />
                Zod
              </span>
            </TableCell>
            <TableCell className="font-mono text-xs whitespace-nowrap">^4.6.7</TableCell>
            <TableCell className="whitespace-normal">
              Runtime schema validation for collection records.
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>

      <DocsContent>
        <h2 id="install">Install the SDK</h2>
        <p>
          Because <InlineCode>{SDK_PACKAGE.name}</InlineCode> is currently a private workspace package, the
          commands below are future registry references only. Use the{' '}
          <a href="#repository">repository installation instructions</a> until a release is
          published.
        </p>
      </DocsContent>

      <SdkPackageManagerBlock packageName={SDK_PACKAGE.name} />

      <DocsContent>
        <h2 id="repository">Install from the repository</h2>
        <p>
          To develop or consume <InlineCode>{SDK_PACKAGE.name}</InlineCode> inside the SyncLab monorepo (
          <code>pnpm</code> only), declare{' '}
          <code>&quot;@synclab/sdk&quot;: &quot;workspace:*&quot;</code> and{' '}
          <code>&quot;zod&quot;: &quot;^4.6.7&quot;</code>, then install and build from the
          repository root:
        </p>
      </DocsContent>

      <SdkCommandBlock command="pnpm install --frozen-lockfile" />
      <SdkCommandBlock command="pnpm exec turbo run build --filter=@synclab/sdk..." />

      <DocsContent>
        <p>
          To test outside the monorepo without <code>workspace:</code> references, pack all 9
          unpublished workspace packages into local <code>.tgz</code> archives and generate an
          isolated starter consumer under <code>tmp/</code>:
        </p>
      </DocsContent>

      <SdkCommandBlock
        command="pnpm exec node scripts/verify-sdk-consumer.mjs --starter"
        outputLabel="Example output"
        expectedOutput={
          'SDK tarball synclab-sdk-0.1.0-alpha.1.tgz 50 files\nIsolated ESM, declarations, examples, SSR and SQLite restart PASS'
        }
        exitCode={0}
      />

      <DocsContent>
        <h2 id="adapters">Choose a storage adapter</h2>
        <p>
          SyncLab separates synchronization behavior from storage. Choose an adapter based on your
          runtime environment and durability needs.
        </p>

        <h3>Memory adapter</h3>
        <p>
          The memory adapter (<InlineCode>@synclab/sdk/testing</InlineCode>) stores data temporarily in the
          current runtime. It is suited for learning, documentation sandboxes, and unit tests. All
          records and queued operations are discarded when the runtime closes.
        </p>

        <h3>Browser OPFS adapter</h3>
        <p>
          The browser SQLite adapter (<InlineCode>@synclab/sdk/sqlite</InlineCode>) runs in a dedicated worker
          using Web Locks and WASM over OPFS. Durability depends on browser capabilities, storage
          quotas, and eviction policies. Reload and single-writer checks passed in Chromium and
          Firefox; Windows WebKit 26 lacks <code>createSyncAccessHandle</code>.
        </p>

        <h3>Node.js SQLite adapter</h3>
        <p>
          The Node adapter (<InlineCode>@synclab/sdk/node</InlineCode>) provides file-backed transactions,
          migrations, outbox queues, and durable receipts via <code>node:sqlite</code>. Operate one
          writer per replica directory. Database files are not encrypted at rest by default — keep
          local directories private to the OS user.
        </p>
      </DocsContent>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Runtime</TableHead>
            <TableHead>Adapter</TableHead>
            <TableHead>Evidence</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {SDK_RUNTIME_COMPATIBILITY_MATRIX.map((r) => (
            <TableRow key={r.runtime}>
              <TableCell className="whitespace-normal">
                {r.runtime}
                <div className="mt-1.5">
                  <Badge size="sm" tone={r.status === 'verified_local' ? 'success' : 'neutral'}>
                    {r.status.replaceAll('_', ' ')}
                  </Badge>
                </div>
              </TableCell>
              <TableCell className="whitespace-normal">{r.adapter}</TableCell>
              <TableCell className="whitespace-normal">{r.notes}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <DocsContent>
        <h2 id="configure">Configure SyncLab</h2>
        <p>
          Create a client by binding your scope identifiers, Zod-validated collections, storage
          adapter, and transport:
        </p>
      </DocsContent>

      <CodeBlock
        filename="client.ts"
        language="ts"
        defaultWrap
        code={`import { z } from 'zod';
import { createSyncClient, defineCollection } from '@synclab/sdk';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';

const inventory = defineCollection({
  name: 'inventory',
  schema: z.object({ id: z.string(), product: z.string(), quantity: z.number() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

export const client = createSyncClient({
  workspaceId: 'ws-local',
  projectId: 'inventory-demo',
  replicaId: 'device-1',
  collections: [inventory],
  storage: createInMemoryStorageAdapter(),
  transport: createMockTransportAdapter(),
});`}
      />

      <DocsContent>
        <ul>
          <li>
            <code>workspaceId</code> and <code>projectId</code> — isolate local storage and sync
            boundaries per tenant scope.
          </li>
          <li>
            <code>replicaId</code> — identifies this independent device or runtime instance.
          </li>
          <li>
            <code>collections</code> — Zod schemas and conflict policy (durable SQLite enforces{' '}
            <code>&apos;manual&apos;</code>).
          </li>
          <li>
            <code>storage</code> — explicit persistence adapter; durable factories never silently
            fall back to memory.
          </li>
          <li>
            <code>transport</code> — handles push/pull communication and authentication tokens. Keep
            service-role credentials strictly on the server.
          </li>
        </ul>

        <h2 id="verify">Verify your installation</h2>
        <p>
          Run the offline CLI diagnostic to confirm Node.js runtime compatibility and workspace
          package metadata. Successful initialization confirms the local storage adapter opened —
          it does not verify remote backend connectivity or authentication.
        </p>
      </DocsContent>

      <SdkCommandBlock command="node apps/cli/dist/bin/synclab.js doctor --format json" />

      <DocsContent>
        <p>
          <strong>Common issues:</strong> if <code>node:sqlite</code> is missing, confirm Node.js is{' '}
          <code>&gt;= 22.0.0</code>. If a workspace import fails, re-run{' '}
          <InlineCode>pnpm exec turbo run build --filter=@synclab/sdk...</InlineCode> so declarations in{' '}
          <code>dist/</code> are current.
        </p>

        <h2 id="next-steps">Next steps</h2>
        <p>
          Your environment is ready. Continue to <Link to="/sdk/quick-start">Quick start</Link> to
          create a local record, simulate an offline interruption, and verify synchronization
          receipts.
        </p>
      </DocsContent>
    </div>
  );
}

export function QuickStartStepsGuide() {
  return (
    <section id="steps" className="space-y-2">
      <DocsContent>
        <h2>Step-by-step tutorial</h2>
        <p>
          This walkthrough uses an inventory collection in memory with a mock transport so you can
          focus on the synchronization lifecycle without external infrastructure.
        </p>
      </DocsContent>
      <DocsSteps>
        <DocsStep title="Step 1 — Prepare your workspace">
          <p>Install dependencies and build the SDK from the repository root.</p>
          <CodeBlock
            language="bash"
            compact
            code={`pnpm install --frozen-lockfile\npnpm exec turbo run build --filter=@synclab/sdk...`}
          />
        </DocsStep>
        <DocsStep title="Step 2 — Configure the client">
          <p>
            Import the verified SDK exports and bind a schema-validated collection, storage adapter,
            and transport. The mock transport simulates server responses locally.
          </p>
          <CodeBlock
            language="ts"
            compact
            defaultWrap
            code={`import { z } from 'zod';
import { createSyncClient, defineCollection } from '@synclab/sdk';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';

const inventory = defineCollection({
  name: 'inventory',
  schema: z.object({ id: z.string(), product: z.string(), quantity: z.number() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

const client = createSyncClient({
  workspaceId: 'local',
  projectId: 'demo',
  replicaId: 'replica-1',
  collections: [inventory],
  storage: createInMemoryStorageAdapter(),
  transport: createMockTransportAdapter(),
});`}
          />
        </DocsStep>
        <DocsStep title="Step 3 — Initialize the SDK">
          <p>Open the configured storage adapter and load local synchronization state.</p>
          <CodeBlock language="ts" compact defaultWrap code="await client.initialize();" />
        </DocsStep>
        <DocsStep title="Step 4 — Create a local record">
          <p>
            Write an inventory record. With a transactional durable adapter, the record and its
            corresponding outbox operation commit in the same local transaction.
          </p>
          <CodeBlock
            language="ts"
            compact
            defaultWrap
            code={`await client.start();
const items = client.collection('inventory');
await items.create({ id: 'rice-1', product: 'Rice', quantity: 100 });`}
          />
        </DocsStep>
        <DocsStep title="Step 5 — Read the local record">
          <p>Reads return directly from local storage without waiting on a network request.</p>
          <CodeBlock
            language="ts"
            compact
            defaultWrap
            code={`const record = await items.get('rice-1');
console.log(record?.data); // { id: 'rice-1', product: 'Rice', quantity: 100 }`}
          />
        </DocsStep>
        <DocsStep title="Step 6 — Simulate an offline connection">
          <p>
            Pausing affects only this SDK client&apos;s transport — not your device&apos;s real
            internet connection. Local writes remain available and queue in the outbox.
          </p>
          <CodeBlock
            language="ts"
            compact
            defaultWrap
            code={`client.pause();
await items.update('rice-1', { quantity: 120 });`}
          />
        </DocsStep>
        <DocsStep title="Step 7 — Reconnect and synchronize">
          <p>
            Resume synchronization to submit eligible pending operations, process receipts, and
            update local acknowledgement state.
          </p>
          <CodeBlock
            language="ts"
            compact
            defaultWrap
            code={`await client.resume();
const result = await client.sync();`}
          />
        </DocsStep>
        <DocsStep title="Step 8 — Verify the result">
          <p>
            Confirm the local record, acknowledgement count, and zero pending writes. With the mock
            transport, receipts are simulated rather than authoritative PostgreSQL commits.
          </p>
          <CodeBlock
            language="ts"
            compact
            defaultWrap
            code={`const status = await client.getStatus();
console.log({
  acknowledged: result.acknowledgedCount,
  pending: status.pendingCount,
  unknown: result.unknownCount,
  conflicts: result.conflictedCount,
});`}
          />
        </DocsStep>
        <DocsStep title="Step 9 — Release resources">
          <p>
            Dispose the client when done (for example on unmount or sign-out) to clear listeners,
            stop timers, and fence late responses.
          </p>
          <CodeBlock language="ts" compact defaultWrap code="await client.dispose();" />
        </DocsStep>
      </DocsSteps>
    </section>
  );
}

const ALGORITHM_ROWS = [
  ['Iterative 3-color DFS', 'PluginHost cycle detection', 'O(V + E)', 'O(V)'],
  ['Kahn topological sort + min-heap', 'Deterministic plugin activation', 'O((V + E) log V)', 'O(V + E)'],
  ['Canonical JSON + SHA-256', 'Operation fingerprints & manifests', 'O(n log k)', 'O(n)'],
  ['Full-jitter backoff & Retry-After', 'HTTP retry pacing (rejects "-5" dates)', 'O(1)', 'O(1)'],
  ['CircuitBreaker FSM', '5 failures / 30s → 30s open → 1 probe', 'O(f)', 'O(f + 20)'],
  ['RealtimeWakeupCoalescer', '150 ms debounce; 10k wakeups → 1 pull', 'O(1)', 'O(1)'],
  ['SQLite TEMP triggers', 'Incremental active outbox capacity', 'O(1) steady', 'O(1)'],
  ['G/PN-Counter, G/OR-Set, LWW, Map', 'Re-exported at @synclab/sdk/crdt', 'O(|A|+|B|) / O(dots)', 'Bounded'],
] as const;

function CircuitBreakerIsometricSvg() {
  const uid = useId();
  return (
    <figure className="m-0 overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/40 p-3 sm:p-5">
      <svg
        role="img"
        aria-labelledby={`${uid}-t ${uid}-d`}
        viewBox="0 0 680 210"
        className="h-auto w-full select-none"
      >
        <title id={`${uid}-t`}>Circuit breaker isometric state machine</title>
        <desc id={`${uid}-d`}>
          Closed transitions to Open after repeated transient failures, Open transitions to
          Half-open after cooldown, and Half-open returns to Closed when a probe succeeds or back
          to Open on failure.
        </desc>
        <defs>
          <marker id={`${uid}-arr-w`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,1 L9,5 L0,9 z" fill="var(--warning-foreground)" />
          </marker>
          <marker id={`${uid}-arr-b`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,1 L9,5 L0,9 z" fill="var(--interactive-outline)" />
          </marker>
          <marker id={`${uid}-arr-g`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,1 L9,5 L0,9 z" fill="var(--success-foreground)" />
          </marker>
          <linearGradient id={`${uid}-top-g`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--success-foreground)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--sidebar)" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id={`${uid}-top-w`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--warning-foreground)" stopOpacity="0.22" />
            <stop offset="100%" stopColor="var(--sidebar)" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id={`${uid}-top-b`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--interactive-outline)" stopOpacity="0.24" />
            <stop offset="100%" stopColor="var(--sidebar)" stopOpacity="0.95" />
          </linearGradient>
          <filter id={`${uid}-sh`} x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        {/* Subtle isometric construction floor grid */}
        <g stroke="var(--border)" strokeWidth="0.7" opacity="0.45">
          <line x1="40" y1="150" x2="640" y2="150" strokeDasharray="3 5" />
          <line x1="80" y1="120" x2="600" y2="120" strokeDasharray="2 6" opacity="0.6" />
        </g>

        {/* Feedback return path (Half-open -> Closed) */}
        <path
          d="M558,144 C558,194 122,194 122,144"
          fill="none"
          stroke="var(--success-foreground)"
          strokeWidth="1.5"
          strokeDasharray="5 4"
          markerEnd={`url(#${uid}-arr-g)`}
        />
        <rect x="282" y="170" width="116" height="20" rx="10" fill="var(--card)" stroke="var(--success-foreground)" strokeWidth="0.9" opacity="0.95" />
        <text x="340" y="183.5" textAnchor="middle" fontSize="10" fontFamily="var(--font-mono)" fill="var(--success-foreground)">
          probe succeeds
        </text>

        {/* Failure bounce path (Half-open -> Open) */}
        <path
          d="M500,56 C460,26 420,26 382,56"
          fill="none"
          stroke="var(--warning-foreground)"
          strokeWidth="1.25"
          strokeDasharray="3 3"
          opacity="0.85"
          markerEnd={`url(#${uid}-arr-w)`}
        />
        <text x="441" y="29" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--warning-foreground)">
          probe fails
        </text>

        {/* Primary flow arrows */}
        <path d="M188,92 L262,92" fill="none" stroke="var(--warning-foreground)" strokeWidth="1.8" markerEnd={`url(#${uid}-arr-w)`} />
        <text x="225" y="81" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
          failures
        </text>

        <path d="M412,92 L486,92" fill="none" stroke="var(--interactive-outline)" strokeWidth="1.8" markerEnd={`url(#${uid}-arr-b)`} />
        <text x="449" y="81" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
          cooldown
        </text>

        {/* 1. CLOSED — Isometric 3D Prism */}
        <g>
          <ellipse cx="122" cy="136" rx="54" ry="12" fill="var(--foreground)" opacity="0.1" filter={`url(#${uid}-sh)`} />
          <polygon points="122,44 184,68 122,92 60,68" fill={`url(#${uid}-top-g)`} stroke="var(--success-foreground)" strokeWidth="1.25" strokeLinejoin="round" />
          <polygon points="60,68 122,92 122,128 60,104" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.15" strokeLinejoin="round" />
          <polygon points="122,92 184,68 184,104 122,128" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.15" strokeLinejoin="round" />
          {/* Closed flow ring glyph on top face */}
          <ellipse cx="122" cy="68" rx="18" ry="7" fill="none" stroke="var(--success-foreground)" strokeWidth="1.3" />
          <circle cx="122" cy="68" r="3" fill="var(--success-foreground)" />
          <text x="122" y="148" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">
            Closed
          </text>
          <text x="122" y="162" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">
            normal traffic
          </text>
        </g>

        {/* 2. OPEN — Isometric 3D Barrier Gate Prism */}
        <g>
          <ellipse cx="340" cy="136" rx="58" ry="13" fill="var(--foreground)" opacity="0.12" filter={`url(#${uid}-sh)`} />
          {/* Base plinth */}
          <polygon points="340,78 402,102 340,126 278,102" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="278,102 340,126 340,134 278,110" fill="var(--sidebar)" stroke="var(--border-strong)" strokeWidth="1.1" strokeLinejoin="round" />
          <polygon points="340,126 402,102 402,110 340,134" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.1" strokeLinejoin="round" />
          {/* Raised amber barrier slab */}
          <polygon points="340,40 398,63 340,86 282,63" fill={`url(#${uid}-top-w)`} stroke="var(--warning-border)" strokeWidth="1.3" strokeLinejoin="round" />
          <polygon points="282,63 340,86 340,114 282,91" fill="var(--card)" stroke="var(--warning-border)" strokeWidth="1.2" strokeLinejoin="round" />
          <polygon points="340,86 398,63 398,91 340,114" fill="var(--surface-elevated)" stroke="var(--warning-border)" strokeWidth="1.2" strokeLinejoin="round" />
          {/* Break slash glyph on top face */}
          <line x1="326" y1="63" x2="354" y2="63" stroke="var(--warning-foreground)" strokeWidth="2.2" strokeLinecap="round" />
          <text x="340" y="148" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">
            Open
          </text>
          <text x="340" y="162" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--warning-foreground)">
            fail fast
          </text>
        </g>

        {/* 3. HALF-OPEN — Isometric 3D Split Probe Prism */}
        <g>
          <ellipse cx="558" cy="136" rx="54" ry="12" fill="var(--foreground)" opacity="0.1" filter={`url(#${uid}-sh)`} />
          <polygon points="558,44 620,68 558,92 496,68" fill={`url(#${uid}-top-b)`} stroke="var(--interactive-outline)" strokeWidth="1.25" strokeLinejoin="round" />
          <polygon points="496,68 558,92 558,128 496,104" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.15" strokeLinejoin="round" />
          <polygon points="558,92 620,68 620,104 558,128" fill="var(--surface-elevated)" stroke="var(--border-strong)" strokeWidth="1.15" strokeLinejoin="round" />
          {/* Split probe arcs */}
          <path d="M542,68 A16,6 0 0 1 574,68" fill="none" stroke="var(--interactive-outline)" strokeWidth="1.6" strokeDasharray="6 4" />
          <circle cx="558" cy="68" r="2.8" fill="var(--interactive-outline)" />
          <text x="558" y="148" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">
            Half-open
          </text>
          <text x="558" y="162" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--interactive-foreground)">
            1 probe request
          </text>
        </g>
      </svg>
    </figure>
  );
}

export function AlgorithmsGuide() {
  return (
    <div className="space-y-6">
      <section id="sdk-algorithms" className="space-y-3">
        <h2 className="sdk-heading">Algorithms in @synclab/sdk</h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Algorithm / Structure</TableHead>
              <TableHead>Role in SDK</TableHead>
              <TableHead>Time</TableHead>
              <TableHead>Space</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {ALGORITHM_ROWS.map(([name, role, time, space]) => (
              <TableRow key={name}>
                <TableCell className="font-medium whitespace-normal">{name}</TableCell>
                <TableCell className="whitespace-normal">{role}</TableCell>
                <TableCell className="font-mono text-xs whitespace-nowrap">{time}</TableCell>
                <TableCell className="font-mono text-xs whitespace-nowrap">{space}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <DocsContent>
        <h2 id="circuit-breaker">Circuit breaker state machine</h2>
        <p>
          Each client isolates transport outages using a bounded circuit breaker. Repeated
          transient errors open the circuit to stop retry storms; after the cooldown window a
          single probe checks recovery before normal sync traffic resumes.
        </p>
      </DocsContent>
      <CircuitBreakerIsometricSvg />
      <DocsContent>
        <h2 id="causality">Logical clocks &amp; ordering</h2>
        <p>
          Wall-clock timestamps drift between laptops, phones, and servers, so comparing{' '}
          <code>Date.now()</code> values cannot reliably tell which edit happened first. Logical
          clocks track cause-and-effect instead: Lamport clocks establish a partial order, while
          vector and hybrid logical clocks help detect truly concurrent edits that happened before
          two devices exchanged updates.
        </p>
        <p>
          Ordering information never silently resolves a business conflict on its own — SyncLab
          uses authoritative revisions and explicit conflict handling to avoid discarding user
          edits.
        </p>

        <h2 id="crdts">Where CRDTs fit (and where they do not)</h2>
        <p>
          SyncLab re-exports classic Conflict-Free Replicated Data Types (<code>G-Counter</code>,{' '}
          <code>PN-Counter</code>, <code>G-Set</code>, <code>OR-Set</code>,{' '}
          <code>LWW-Register</code>, and composable maps) from{' '}
          <InlineCode>@synclab/sdk/crdt</InlineCode>. Their merge functions are commutative,
          associative, and idempotent — meaning replicas converge regardless of delivery order or
          duplicates.
        </p>
        <p>
          However, CRDTs are not a drop-in replacement for business invariants like bank balances or
          limited stock counts, which still require authoritative server transactions. Persistent
          SQLite sync collections continue to require <code>conflictPolicy: &apos;manual&apos;</code>.
        </p>

        <h2 id="convergence">Deterministic hashing &amp; convergence</h2>
        <p>
          To confirm two devices hold the exact same state — not just the same number of records —{' '}
          <code>client.consistency.createManifest()</code> canonicalizes JSON keys deterministically
          and computes a SHA-256 digest over up to 10,000 records and tombstones in ID order.
          Matching digests prove equivalence only within the same workspace, project, collection,
          and schema scope once pending queues have drained.
        </p>

        <h2 id="guarantees">Protocol &amp; delivery guarantees</h2>
        <ul>
          <li>
            <strong>At-least-once delivery + idempotency</strong> — never advertised as exactly-once
            network delivery.
          </li>
          <li>
            <strong>Bounds:</strong> <code>batchSize</code> default 50 (max 100),{' '}
            <code>maxPages</code> default 5 (max 20), <code>timeoutMs</code> default 30s (max 60s),
            payload <code>&lt;= 65,536</code> bytes, active outbox <code>10,000</code> ops or{' '}
            <code>16 MiB</code>.
          </li>
          <li>
            <strong>CRDT boundary:</strong> <InlineCode>@synclab/sdk/crdt</InlineCode> re-exports algorithms for
            app/lab use; persistent SQLite sync requires <code>conflictPolicy: &apos;manual&apos;</code>.
          </li>
        </ul>
      </DocsContent>
    </div>
  );
}

const LOCAL_MEASURES = [
  ['Memory (non-durable)', '100', '3,226', '0.185', '0.654', '5.50 ms drain'],
  ['Memory (non-durable)', '1,000', '6,521', '0.115', '0.292', '11.55 ms drain'],
  ['Memory (non-durable)', '10,000', '9,477', '0.084', '0.206', '63.87 ms drain'],
  ['SQLite (Node 24 file)', '100', '421', '2.336', '3.175', '13.94 ms reopen'],
  ['SQLite (Node 24 file)', '1,000', '544', '1.553', '3.043', '13.29 ms reopen'],
  ['SQLite (Node 24 file)', '10,000', '257', '2.331', '10.610', '188.24 ms reopen'],
] as const;

export function BenchmarksGuide() {
  return (
    <div className="space-y-6">
      <DocsCallout type="info" title="Measured locally — not internet SLAs">
        <p>
          Fresh <code>node packages/sdk/measure.mjs</code> run on 2027-01-02 (Windows, Node 24.18.0,
          i5-1235U, 16 GiB RAM, overlapping concurrent tests). Quieter earlier baseline measured
          697 writes/s (p95 1.969 ms) at 10,000 SQLite records, up from 74 writes/s before TEMP
          trigger optimization.
        </p>
      </DocsCallout>
      <DocsContent>
        <h2 id="methodology">Methodology</h2>
        <p>
          Local measurements are executed via <InlineCode>node packages/sdk/measure.mjs</InlineCode>{' '}
          with a single writer and fresh temporary directories per workload size (100, 1,000, and
          10,000 operations). These results verify local adapter behavior — they do not represent
          sustained internet latency, mobile hardware, or production traffic SLAs.
        </p>
        <h2 id="reading-results">How to read these numbers</h2>
        <p>
          <strong>p50</strong> is the typical median operation time (half are faster, half slower).{' '}
          <strong>p95</strong> shows tail latency experienced by the slowest 5% of writes, which is
          usually where filesystem flushes or trigger scans appear. For durable SQLite storage,
          replacing full-table outbox scans with incremental <code>TEMP</code> triggers raised
          10,000-record throughput from roughly 74 writes/s to 697 writes/s on a quiet local run
          (257 writes/s when overlapping with concurrent test suites).
        </p>
      </DocsContent>
      <section id="local-benchmarks" className="space-y-3">
        <h2 className="sdk-heading">Node 24 microbenchmarks</h2>
        <BenchmarksLatencyChart />
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Adapter</TableHead>
              <TableHead>Records</TableHead>
              <TableHead>Writes/s</TableHead>
              <TableHead>p50 (ms)</TableHead>
              <TableHead>p95 (ms)</TableHead>
              <TableHead>Drain / Reopen</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {LOCAL_MEASURES.map(([adapter, count, ops, p50, p95, extra]) => (
              <TableRow key={`${adapter}-${count}`}>
                <TableCell className="whitespace-normal">{adapter}</TableCell>
                <TableCell className="font-mono">{count}</TableCell>
                <TableCell className="font-mono">{ops}</TableCell>
                <TableCell className="font-mono">{p50}</TableCell>
                <TableCell className="font-mono">{p95}</TableCell>
                <TableCell className="font-mono text-xs">{extra}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
      <section id="pg-timings" className="space-y-3">
        <h2 className="sdk-heading">Local PostgreSQL 17 loopback run (prior run)</h2>
        <dl className="sdk-metrics">
          <div>
            <dt>Push 1,000</dt>
            <dd>
              11.95<span className="text-sm"> s</span>
            </dd>
          </div>
          <div>
            <dt>Pull 1,000</dt>
            <dd>
              389<span className="text-sm"> ms</span>
            </dd>
          </div>
          <div>
            <dt>Restore 1,002</dt>
            <dd>
              209<span className="text-sm"> ms</span>
            </dd>
          </div>
        </dl>
      </section>
      <section id="limits" className="space-y-2">
        <h2 className="sdk-heading">Measurement limits</h2>
        <p className="sdk-note">
          Single trial per size, single writer, no physical disk exhaustion, no sustained internet
          traffic, no mobile hardware measurements. Full evidence is recorded in{' '}
          <InlineCode>docs/reports/sdk/SDK_BENCHMARK_REPORT.md</InlineCode>.
        </p>
        <Button asChild size="sm" variant="secondary">
          <Link to="/sdk/readiness">
            View release readiness <Icon name="arrowRight" size={14} />
          </Link>
        </Button>
      </section>
    </div>
  );
}
