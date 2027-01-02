import { lazy, Suspense, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  SDK_ERROR_CODES,
  SDK_ERROR_METADATA,
  SDK_METHOD_REGISTRY,
  SDK_RUNTIME_COMPATIBILITY_MATRIX,
  type SdkErrorCode,
} from '@synclab/sdk';
import {
  Accordion,
  Badge,
  Button,
  CodeBlock,
  InlineCode,
  Input,
  Select,
  SystemLoadingState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@synclab/ui';
import { Console, Playground, type useLab } from './Playground';
import { DocsContent } from '../docs/mdx/DocsContent';
import {
  CoreConceptsGuide,
  LifecycleDocsSections,
  LifecycleStateDiagram,
} from './SdkConceptWidgets';
import {
  AlgorithmsGuide,
  BenchmarksGuide,
  InstallationGuide,
  QuickStartStepsGuide,
  WhySyncLabGuide,
} from './SdkGuides';
import {
  ConfigurationReferenceGuide,
  ProtocolSequenceGuide,
  SecurityGuide,
  TestingGuide,
  TroubleshootingGuide,
} from './SdkDeepGuides';
import { CliReferencePage, CommandReferencePage } from './SdkCommandsReference';
import { SdkCommandBlock } from './SdkCommandBlock';
import { SdkInteractiveTutorial } from './SdkInteractiveTutorial';
import { ClientApiReference } from './SdkClientApiReference';
import { ConflictResolutionLab } from './SdkConflictLab';
import { CrashRecoveryLab } from './SdkCrashRecoveryLab';
import { OfflineTwoReplicaPlayground } from './SdkOfflineSyncLab';
import { SdkPresentationMode } from './SdkPresentationMode';
import quick from './quick-start.ts?raw';
import react from './react-example.tsx?raw';
import node from './node-example.ts?raw';
import { Readiness } from './Readiness';

const Architecture = lazy(() => import('./Architecture'));

const usage: Record<string, string> = {
  createSyncClient: 'const client = createSyncClient(config)',
  'client.subscribe':
    "const off = client.subscribe('status', ({pendingCount}) => console.log(pendingCount))",
  'client.collection': "const tasks = client.collection('tasks')",
  'client.collection.get': "await tasks.get('one')",
  'client.collection.create': "await tasks.create({id:'one',title:'Draft'})",
  'client.collection.list': 'await tasks.list({limit:20,offset:0})',
  'client.collection.update': "await tasks.update('one',{title:'Final'})",
  'client.collection.remove': "await tasks.remove('one')",
  'client.collection.subscribe': 'const off = tasks.subscribe(({status}) => console.log(status))',
  'client.conflicts.get': 'await client.conflicts.get(conflictId)',
  'client.conflicts.resolve': 'await client.conflicts.resolve({conflictId,resolvedData})',
  'client.consistency.createManifest': "await client.consistency.createManifest('tasks')",
};

function errors(name: string): SdkErrorCode[] {
  if (name === 'createSyncClient') return ['CONFIGURATION_INVALID', 'PLUGIN_INITIALIZATION_FAILED'];
  if (name === 'client.initialize')
    return [
      'CLIENT_DISPOSED',
      'STORAGE_UNAVAILABLE',
      'STORAGE_CAPABILITY_MISSING',
      'STORAGE_INTEGRITY_FAILURE',
      'PLUGIN_INITIALIZATION_FAILED',
    ];
  if (name.endsWith('.subscribe')) return [];
  if (name === 'client.collection') return ['VALIDATION_FAILED'];
  if (/getStatus|getDiagnostics|dispose/.test(name)) return ['STORAGE_UNAVAILABLE'];
  const base: SdkErrorCode[] = ['CLIENT_DISPOSED', 'CLIENT_NOT_INITIALIZED'];
  if (/pull|push|sync/.test(name))
    base.push(
      'AUTHENTICATION_REQUIRED',
      'AUTHORIZATION_DENIED',
      'NETWORK_UNAVAILABLE',
      'REQUEST_TIMEOUT',
      'OUTCOME_UNKNOWN',
      'PROTOCOL_INCOMPATIBLE',
      'SCHEMA_INCOMPATIBLE',
      'OPERATION_CANCELLED',
      'RESOURCE_LIMIT_EXCEEDED',
      'STORAGE_CAPABILITY_MISSING',
    );
  if (/create|update|remove|resolve/.test(name))
    base.push(
      'VALIDATION_FAILED',
      'REVISION_CONFLICT',
      'RESOURCE_LIMIT_EXCEEDED',
      'OPERATION_CANCELLED',
      'AUTHORIZATION_DENIED',
      'OUTCOME_UNKNOWN',
      'STORAGE_CAPABILITY_MISSING',
    );
  if (name.includes('list')) base.push('RESOURCE_LIMIT_EXCEEDED');
  return base;
}

function Finder({ error = false }: { error?: boolean }) {
  const [params, change] = useSearchParams();
  const [category, filter] = useState('');
  const [retry, setRetry] = useState('');
  const [method, setMethod] = useState('');
  const query = params.get('q') ?? '';
  const matches = (text: string) => text.toLowerCase().includes(query.toLowerCase());
  const methods = SDK_METHOD_REGISTRY.filter((m) =>
    matches([m.name, m.description, m.signature].join(' ')),
  );
  const codes = SDK_ERROR_CODES.filter((code) => {
    const meta = SDK_ERROR_METADATA[code];
    return (
      (!category || meta.category === category) &&
      (!method || errors(method).includes(code)) &&
      (!retry || (meta.retryable ? 'Retryable' : 'Manual') === retry) &&
      matches(code + ' ' + meta.recommendedAction)
    );
  });

  function select(
    label: string,
    values: string[],
    value: string,
    onValueChange: (value: string) => void,
  ) {
    return (
      <Select
        aria-label={label}
        value={value || 'all'}
        options={[{ label, value: 'all' }, ...values.map((v) => ({ value: v, label: v }))]}
        onValueChange={(v) => onValueChange(v === 'all' ? '' : v)}
      />
    );
  }

  return (
    <section className="space-y-4">
      <h2 className="sdk-heading" id={error ? 'codes' : 'methods'}>
        {error ? 'Error codes' : 'Client methods'}{' '}
        <Badge size="sm">{error ? codes.length : methods.length}</Badge>
      </h2>
      <Input
        aria-label={error ? 'Find an error' : 'Find a method'}
        placeholder={
          error ? 'Search codes and recovery steps' : 'Search methods, types or behavior'
        }
        value={query}
        onChange={(e) => change(e.target.value ? { q: e.target.value } : {}, { replace: true })}
      />
      {error && (
        <>
          <div className="sdk-filters">
            {select(
              'All categories',
              [...new Set(SDK_ERROR_CODES.map((c) => SDK_ERROR_METADATA[c].category))],
              category,
              filter,
            )}
            {select('Any retry policy', ['Retryable', 'Manual'], retry, setRetry)}
            {select(
              'Any method',
              SDK_METHOD_REGISTRY.map((m) => m.name),
              method,
              setMethod,
            )}
            <Button
              variant="secondary"
              disabled={!query && !category && !retry && !method}
              onClick={() => {
                filter('');
                setMethod('');
                setRetry('');
                change({}, { replace: true });
              }}
            >
              Clear filters
            </Button>
          </div>
          <p className="sdk-note">
            Codes apply across runtimes. Check the recovery action before retrying a write.
          </p>
        </>
      )}
      <div className="sdk-shortcuts">
        <span className="sdk-note">{error ? 'Common errors' : 'Common methods'}</span>
        {(error
          ? Object.entries({
              OUTCOME_UNKNOWN: 'Unknown outcome',
              NETWORK_UNAVAILABLE: 'Network unavailable',
              REVISION_CONFLICT: 'Revision conflict',
            })
          : Object.entries({
              'client.initialize': 'Initialize',
              'client.sync': 'Sync',
              'client.subscribe': 'Subscribe',
            })
        ).map(([name, label]) => (
          <Button
            size="sm"
            variant={query === name ? 'primary' : 'secondary'}
            key={name}
            onClick={() => {
              filter('');
              setMethod('');
              setRetry('');
              change(query === name ? {} : { q: name }, { replace: true });
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      <div className="sdk-reference-list min-w-0 divide-y divide-[var(--border)]">
        {error
          ? codes.map((code) => {
              const meta = SDK_ERROR_METADATA[code];
              return (
                <Accordion
                  key={code + String(query === code)}
                  title={code}
                  defaultOpen={query === code}
                >
                  <Badge>{meta.category}</Badge>{' '}
                  <Badge>{meta.retryable ? 'Retryable' : 'Manual recovery'}</Badge>
                  <p className="my-3">{meta.recommendedAction}</p>
                  {code === 'OUTCOME_UNKNOWN' && (
                    <CodeBlock
                      compact
                      defaultWrap
                      language="ts"
                      code={`const queue = await client.getPendingOperations()
const uncertain = queue.filter(op => op.status === 'outcome_unknown')
// Keep these operation IDs when retrying.`}
                    />
                  )}
                  <div className="sdk-shortcuts">
                    {SDK_METHOD_REGISTRY.filter((m) => errors(m.name).includes(code)).map((m) => (
                      <Link key={m.name} className="underline" to={'/sdk/api?q=' + m.name}>
                        {m.name}
                      </Link>
                    ))}
                  </div>
                </Accordion>
              );
            })
          : methods.map((m) => {
              const group = m.name.slice(0, m.name.lastIndexOf('.'));
              const related = SDK_METHOD_REGISTRY.filter(
                (x) => x.name !== m.name && x.name.startsWith(group + '.'),
              ).slice(0, 3);
              return (
                <Accordion
                  key={m.name + String(query === m.name)}
                  title={m.name}
                  defaultOpen={query === m.name}
                >
                  <div className="space-y-3">
                    <p>{m.description}</p>
                    <CodeBlock language="ts" code={m.signature} defaultWrap compact />
                    <p>
                      {/initialize|createSyncClient|subscribe|getStatus|getDiagnostics|dispose|^client.collection$/.test(
                        m.name,
                      )
                        ? 'Available before initialization.'
                        : /sync|pull|push/.test(m.name)
                          ? 'Requires a ready or running client with a transport.'
                          : 'Initialize the client first.'}
                    </p>
                    <CodeBlock
                      language="ts"
                      compact
                      code={
                        usage[m.name] ?? (/pause|stop/.test(m.name) ? '' : 'await ') + m.name + '()'
                      }
                    />
                    <p>
                      Possible errors ·{' '}
                      {errors(m.name).join(', ') || 'No delivery guarantee after disposal.'}
                    </p>
                    {related.map((x) => (
                      <Link className="mr-3 underline" key={x.name} to={'/sdk/api?q=' + x.name}>
                        {x.name}
                      </Link>
                    ))}
                  </div>
                </Accordion>
              );
            })}
        {!(error ? codes : methods).length && (
          <p role="status">No matches. Try a shorter search or clear the filters.</p>
        )}
      </div>
    </section>
  );
}

const events = [
  ['status', 'Lifecycle or queue counts change. Read getStatus() for the latest snapshot.'],
  ['operation', 'A local write commits or a delivery outcome arrives.'],
  ['change', 'An incoming page commits or a local conflict is resolved. Re-read the record.'],
  ['conflict', 'Conflict evidence becomes available. Treat record payloads as private.'],
  ['error', 'Initialization or synchronization fails. Use the recovery action for its code.'],
];

export function Reference({ id, session }: { id: string; session: ReturnType<typeof useLab> }) {
  switch (id) {
    case 'why-synclab':
      return <WhySyncLabGuide />;
    case 'installation':
      return <InstallationGuide />;
    case 'concepts':
      return <CoreConceptsGuide />;
    case 'playground':
      return (
        <>
          <LifecycleStateDiagram current={session.view.lifecycle} />
          <Playground session={session} />
          <LifecycleDocsSections />
        </>
      );
    case 'offline-sync':
      return <OfflineTwoReplicaPlayground />;
    case 'conflicts':
      return <ConflictResolutionLab />;
    case 'recovery':
      return <CrashRecoveryLab />;
    case 'architecture':
      return (
        <Suspense fallback={<SystemLoadingState label="Loading architecture…" compact />}>
          <Architecture
            events={session.view.events}
            durable={session.mode === 'opfs'}
            showBoundaries
          />
        </Suspense>
      );
    case 'algorithms':
      return <AlgorithmsGuide />;
    case 'protocol':
      return <ProtocolSequenceGuide />;
    case 'configuration':
      return <ConfigurationReferenceGuide />;
    case 'security':
      return <SecurityGuide />;
    case 'testing':
      return <TestingGuide />;
    case 'commands':
      return <CommandReferencePage />;
    case 'cli':
      return <CliReferencePage />;
    case 'troubleshooting':
      return <TroubleshootingGuide />;
    case 'benchmarks':
      return <BenchmarksGuide />;
    case 'presentation':
      return <SdkPresentationMode />;
    case 'api':
      return <ClientApiReference />;
    case 'errors':
      return (
        <div className="space-y-6">
          <DocsContent>
            <h2 id="handling">Handling errors</h2>
            <p>
              Normalize unknown exceptions with <InlineCode>toSdkError(err)</InlineCode> before
              branching on <InlineCode>code</InlineCode>. Only retry operations flagged{' '}
              <InlineCode>retryable: true</InlineCode> — never blindly retry permanent validation,
              authorization, or <InlineCode>REVISION_CONFLICT</InlineCode> failures.
            </p>
          </DocsContent>
          <CodeBlock
            filename="handle-error.ts"
            language="ts"
            defaultWrap
            showLineNumbers={false}
            code={`import { toSdkError } from '@synclab/sdk';

try {
  await client.sync();
} catch (err) {
  const sdkErr = toSdkError(err);
  if (sdkErr.code === 'OUTCOME_UNKNOWN') {
    // Keep the original operationId and call client.push() to check receipts.
  } else if (sdkErr.code === 'REVISION_CONFLICT') {
    const conflicts = await client.conflicts.list();
    // Present conflicts explicitly for manual resolution.
  } else if (sdkErr.retryable) {
    // Schedule bounded backoff retry.
  } else {
    console.error(sdkErr.code, sdkErr.recommendedAction);
  }
}`}
          />
          <Finder error />
          <DocsContent>
            <p>
              See <Link to="/sdk/recovery">Crash recovery</Link> for{' '}
              <InlineCode>OUTCOME_UNKNOWN</InlineCode> receipt reconciliation and{' '}
              <Link to="/sdk/conflicts">Conflict resolution</Link> for manual revision conflicts.
            </p>
          </DocsContent>
        </div>
      );
    case 'quick-start':
      return (
        <div className="space-y-6">
          <DocsContent>
            <h2 id="what-you-build">What you will build</h2>
            <p>
              A small inventory workflow that saves records locally, keeps working during a
              simulated network interruption, and synchronizes pending changes when connectivity
              returns.
            </p>
            <h2 id="before-you-begin">Before you begin</h2>
            <p>
              Follow <Link to="/sdk/installation">Installation</Link> first so dependencies and
              TypeScript declarations are built. This walkthrough uses the{' '}
              <strong>in-memory adapter</strong> and a <strong>mock transport</strong>{' '}
              (<code>@synclab/sdk/testing</code>) — records are temporary and receipts are simulated
              locally rather than committed to PostgreSQL.
            </p>
          </DocsContent>

          <QuickStartStepsGuide />

          <DocsContent>
            <h2 id="first">Complete example</h2>
            <p>
              The repository&apos;s standalone example (
              <code>apps/web/src/features/sdk/quick-start.ts</code>) runs the same local write,
              pause, resume, and sync cycle and throws if any acknowledgement check fails:
            </p>
          </DocsContent>

          <CodeBlock filename="quick-start.ts" language="ts" defaultWrap code={quick} />

          <section id="tutorial" className="space-y-3">
            <DocsContent>
              <h2>Interactive playground</h2>
              <p>
                Run the same lifecycle step by step inside your browser using a real{' '}
                <code>@synclab/sdk</code> client backed by non-durable memory storage and mock
                receipts.
              </p>
            </DocsContent>
            <SdkInteractiveTutorial />
          </section>

          <DocsContent>
            <h2 id="learned">What you learned</h2>
            <p>
              A local mutation creates a pending operation. That operation waits until
              synchronization is possible. The server processes the submitted operation and returns
              a receipt, and the client records the local acknowledgement. Continue to{' '}
              <Link to="/sdk/concepts">Core concepts</Link> for deeper engineering details.
            </p>
          </DocsContent>
        </div>
      );
    case 'examples':
      return (
        <div className="space-y-6">
          <DocsContent>
            <p>
              Integrate <InlineCode>@synclab/sdk</InlineCode> to commit changes locally, synchronize
              them with an authoritative server, and recover safely when connectivity is
              interrupted.
            </p>
            <h2 id="react">React</h2>
            <p>
              Keep externally owned clients stable across renders and dispose them on sign-out.
              Passing <InlineCode>ownership=&quot;external&quot;</InlineCode> keeps React Strict
              Mode double-mounts from tearing down or duplicating your active client.
            </p>
          </DocsContent>
          <CodeBlock filename="TaskView.tsx" language="tsx" code={react} />
          <DocsContent>
            <h2 id="node">Node and authentication</h2>
            <p>
              Use a registered test device, UUID scope, and trusted HTTPS endpoint. Supply the
              signed-in session&apos;s token getter, refresh callback, and identity subscription.
              The <InlineCode>connectSupabase</InlineCode> helper verifies the account, initializes
              the replica, and starts Realtime pulls. Keep service-role keys strictly server-side.
            </p>
          </DocsContent>
          <CodeBlock filename="connect.ts" language="ts" code={node} defaultWrap maxHeight={440} />
          <DocsContent>
            <p>
              After signing in, pass the registered workspace, project, account, replica, and
              collection IDs in scope:
            </p>
          </DocsContent>
          <CodeBlock
            filename="sync-task.ts"
            language="ts"
            defaultWrap
            code={`import { connectSupabase } from './connect.js'

const client = await connectSupabase(
  scope, apiUrl, supabase, canEditOffline, report
)
try {
  const tasks = client.collection('tasks')
  await tasks.create({ id: crypto.randomUUID(), title: 'First task' })
  const result = await client.sync()
  if (result.unknownCount) report('Check pending operations before retrying')
  if (result.conflictedCount) report('Review conflicts before editing')
} finally {
  await client.dispose()
}`}
          />
          <DocsContent>
            <h2 id="cli">CLI diagnostics</h2>
            <p>
              Run the built CLI in the workspace to inspect runtime and package metadata.{' '}
              <InlineCode>doctor</InlineCode> runs offline. With the trusted environment described
              in <InlineCode>apps/cli/README.md</InlineCode>, <InlineCode>auth status</InlineCode>{' '}
              verifies a session, <InlineCode>sync status</InlineCode> opens the tasks v1 replica,
              and <InlineCode>sync run</InlineCode> sends one bounded cycle.
            </p>
          </DocsContent>
          <SdkCommandBlock command="node apps/cli/dist/bin/synclab.js doctor --format json" />
        </div>
      );
    case 'events':
      return (
        <>
          <section id="subscriptions" className="space-y-3">
            <h2 className="sdk-heading">Subscriptions</h2>
            <p>
              Callbacks run synchronously in registration order for each emission. Events are local
              and transient. Unsubscribe when leaving the scope.
            </p>
            <CodeBlock
              filename="observe.ts"
              language="ts"
              defaultWrap
              code={`// Subscribe before making changes.
const unsubscribe = client.subscribe('status', ({ pendingCount }) => {
  console.log('Pending writes', pendingCount)
})
try {
  await client.sync()
} finally {
  unsubscribe()
}`}
            />
            <p className="sdk-note">
              Choose an event to see when it fires. The console shows this tab’s playground history.
            </p>
            {events.map(([name, description]) => (
              <Accordion key={name} title={`client.subscribe('${name}', handler)`}>
                <p>{description}</p>
                <CodeBlock
                  language="ts"
                  code={
                    "const off = client.subscribe('" +
                    name +
                    "', () => void refreshView())\n// On cleanup\noff()"
                  }
                />
              </Accordion>
            ))}
          </section>
          <Console events={session.view.events} clear={session.clear} />
        </>
      );
    case 'adapters':
      return (
        <div className="space-y-6">
          <DocsContent>
            <h2 id="storage">Storage adapters</h2>
            <p>
              Storage adapters control where <InlineCode>@synclab/sdk</InlineCode> persists local
              records, pending outbox operations, and sync checkpoints. Every mutation writes both
              the record and its outbox entry inside the same local transaction boundary.
            </p>
            <figure className="not-prose my-4 rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--sidebar)]/50 p-4">
              <svg
                role="img"
                aria-label="Storage adapter transaction boundary: Application calls SyncLab SDK, which writes local records and the transactional outbox atomically through the storage adapter."
                viewBox="0 0 600 104"
                className="h-auto w-full select-none"
              >
                <rect x="8" y="28" width="110" height="48" rx="10" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.2" />
                <text x="63" y="56" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="var(--foreground)">Application</text>
                <line x1="118" y1="52" x2="152" y2="52" stroke="var(--border-strong)" strokeWidth="1.4" />
                <rect x="152" y="28" width="120" height="48" rx="10" fill="var(--card)" stroke="var(--interactive-outline)" strokeWidth="1.3" />
                <text x="212" y="56" textAnchor="middle" fontSize="11" fontWeight="700" fontFamily="var(--font-mono)" fill="var(--foreground)">@synclab/sdk</text>
                <line x1="272" y1="52" x2="306" y2="52" stroke="var(--border-strong)" strokeWidth="1.4" />
                <rect x="306" y="8" width="286" height="88" rx="14" fill="none" stroke="var(--border-strong)" strokeWidth="1.2" strokeDasharray="5 4" />
                <text x="449" y="24" textAnchor="middle" fontSize="9.5" fontFamily="var(--font-mono)" fill="var(--foreground-muted)">atomic local transaction</text>
                <rect x="320" y="34" width="122" height="48" rx="10" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.1" />
                <text x="381" y="62" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--foreground)">Local records</text>
                <rect x="456" y="34" width="122" height="48" rx="10" fill="var(--card)" stroke="var(--border-strong)" strokeWidth="1.1" />
                <text x="517" y="62" textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--foreground)">Outbox queue</text>
              </svg>
            </figure>
            <h3>Memory</h3>
            <p>
              Stores records and queue state temporarily inside the current runtime via{' '}
              <InlineCode>@synclab/sdk/testing</InlineCode>. Use it for tutorials and unit tests.
              Resetting or closing the runtime discards all data. See{' '}
              <Link to="/sdk/quick-start">Quick start</Link>.
            </p>
            <h3>SQLite · Node</h3>
            <p>
              Provides file-backed transactions, migrations, and durable receipts via{' '}
              <InlineCode>node:sqlite</InlineCode>. Operate one writer per replica directory. See{' '}
              <Link to="/sdk/examples#node">Node and authentication</Link>.
            </p>
            <h3>SQLite · OPFS</h3>
            <p>
              Runs inside a dedicated browser worker using Web Locks and WASM. Local lab only —
              reload and single-writer checks passed in Chromium and Firefox. Use memory when a
              browser lacks synchronous file handles. See{' '}
              <Link to="/sdk/playground">Client lifecycle</Link>.
            </p>
            <h2 id="compatibility">Runtime compatibility</h2>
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
            <h2 id="safety">Safety and constraints</h2>
            <ul>
              <li>
                <strong>No silent durable fallback:</strong> Configure{' '}
                <InlineCode>requiredCapabilities: [&apos;durablePersistence&apos;]</InlineCode> so
                missing persistent storage throws <InlineCode>STORAGE_CAPABILITY_MISSING</InlineCode>.
              </li>
              <li>
                <strong>Single writer per replica:</strong> Multiple tabs or processes must not open
                the same SQLite file concurrently.
              </li>
              <li>
                <strong>Unencrypted local files &amp; eviction:</strong> Local SQLite databases are
                not encrypted on disk, browser OPFS storage may be evicted under quota pressure, and
                physical device loss can destroy unsynchronized writes.
              </li>
            </ul>
            <p>
              <Link to="/sdk/readiness#gates">Review verification gates</Link>
            </p>
          </DocsContent>
        </div>
      );
    default:
      return <Readiness />;
  }
}
