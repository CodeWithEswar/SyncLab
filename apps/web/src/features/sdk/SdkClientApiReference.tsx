import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { SDK_METHOD_REGISTRY, type SdkErrorCode, type SdkMethodMeta } from '@synclab/sdk';
import {
  Button,
  CodeBlock,
  Icon,
  InlineCode,
  Input,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tooltip,
  useCopyToClipboard,
} from '@synclab/ui';
import { DocsContent } from '../docs/mdx/DocsContent';

type ApiCategory =
  | 'Client creation'
  | 'Lifecycle management'
  | 'Collections & records'
  | 'Synchronization'
  | 'Conflicts & recovery'
  | 'Events & subscriptions'
  | 'Runtime & diagnostics'
  | 'Consistency';

const CATEGORY_ORDER: readonly ApiCategory[] = [
  'Client creation',
  'Lifecycle management',
  'Collections & records',
  'Synchronization',
  'Conflicts & recovery',
  'Events & subscriptions',
  'Runtime & diagnostics',
  'Consistency',
];

function classifyMethod(name: string): ApiCategory {
  if (name === 'createSyncClient') return 'Client creation';
  if (/^client\.(initialize|start|pause|resume|stop|dispose)$/.test(name)) {
    return 'Lifecycle management';
  }
  if (/^client\.collection(\.|$)/.test(name) && !name.endsWith('.subscribe')) {
    return 'Collections & records';
  }
  if (/^client\.(sync|push|pull)$/.test(name)) return 'Synchronization';
  if (/^client\.conflicts\./.test(name)) return 'Conflicts & recovery';
  if (name.endsWith('.subscribe')) return 'Events & subscriptions';
  if (/^client\.consistency\./.test(name)) return 'Consistency';
  return 'Runtime & diagnostics';
}

const USAGE_EXAMPLES: Readonly<Record<string, string>> = {
  createSyncClient: `import { createSyncClient } from '@synclab/sdk';

const client = createSyncClient(config);`,
  'client.initialize': 'await client.initialize();',
  'client.start': 'await client.start();',
  'client.pause': 'client.pause();',
  'client.resume': 'await client.resume();',
  'client.stop': 'client.stop();',
  'client.dispose': 'await client.dispose();',
  'client.getStatus': 'const status = await client.getStatus();',
  'client.getDiagnostics': 'const diag = await client.getDiagnostics();',
  'client.getPendingOperations': 'const pending = await client.getPendingOperations({ limit: 50, offset: 0 });',
  'client.collection': "const tasks = client.collection('tasks');",
  'client.collection.get': "const task = await tasks.get('task-1');",
  'client.collection.list': 'const page = await tasks.list({ limit: 20, offset: 0 });',
  'client.collection.create': "await tasks.create({ id: 'task-1', title: 'Draft', completed: false });",
  'client.collection.update': "await tasks.update('task-1', { title: 'Final' });",
  'client.collection.remove': "await tasks.remove('task-1');",
  'client.collection.subscribe': 'const off = tasks.subscribe(({ status }) => console.log(status));',
  'client.sync': 'const summary = await client.sync();',
  'client.push': 'const pushed = await client.push();',
  'client.pull': 'const pulled = await client.pull();',
  'client.subscribe': "const off = client.subscribe('status', ({ pendingCount }) => console.log(pendingCount));",
  'client.conflicts.list': 'const conflicts = await client.conflicts.list();',
  'client.conflicts.get': 'const conflict = await client.conflicts.get(conflictId);',
  'client.conflicts.resolve': 'const record = await client.conflicts.resolve({ conflictId, resolvedData });',
  'client.consistency.createManifest': "const manifest = await client.consistency.createManifest('tasks');",
};

interface ParamRow {
  readonly name: string;
  readonly type: string;
  readonly required: 'Yes' | 'No';
  readonly notes: string;
}

const METHOD_PARAMS: Readonly<Record<string, readonly ParamRow[]>> = {
  createSyncClient: [
    { name: 'config', type: 'SyncClientConfig<TCollections>', required: 'Yes', notes: 'Scoped storage, transport, collections, and optional plugins.' },
  ],
  'client.collection': [
    { name: 'name', type: "TCollections[number]['name']", required: 'Yes', notes: 'Name matching a registered collection definition.' },
  ],
  'client.collection.get': [
    { name: 'id', type: 'string', required: 'Yes', notes: 'Record identifier within the collection.' },
  ],
  'client.collection.list': [
    { name: 'options', type: 'CollectionQueryOptions', required: 'No', notes: 'Supports filter, limit, offset, and includeDeleted.' },
  ],
  'client.collection.create': [
    { name: 'input', type: 'TRecord', required: 'Yes', notes: 'Validated against the Zod collection schema before atomic commit.' },
    { name: 'options', type: 'MutationOptions', required: 'No', notes: 'Optional abort signal or metadata.' },
  ],
  'client.collection.update': [
    { name: 'id', type: 'string', required: 'Yes', notes: 'Existing record identifier.' },
    { name: 'changes', type: "Partial<Omit<TRecord, 'id'>>", required: 'Yes', notes: 'Merged with the current record revision and re-validated.' },
    { name: 'options', type: 'MutationOptions', required: 'No', notes: 'Optional abort signal or metadata.' },
  ],
  'client.collection.remove': [
    { name: 'id', type: 'string', required: 'Yes', notes: 'Marks the record deleted via tombstone and enqueues deletion.' },
    { name: 'options', type: 'MutationOptions', required: 'No', notes: 'Optional abort signal or metadata.' },
  ],
  'client.collection.subscribe': [
    { name: 'listener', type: "(event: SdkEventMap['operation']) => void", required: 'Yes', notes: 'Receives operation lifecycle events; returns unsubscribe function.' },
  ],
  'client.getPendingOperations': [
    { name: 'options', type: '{ limit?: number; offset?: number }', required: 'No', notes: 'Limit 1..500 (default 500), non-negative offset.' },
  ],
  'client.sync': [
    { name: 'options', type: '{ signal?: AbortSignal }', required: 'No', notes: 'Optional cancellation signal for the sync cycle.' },
  ],
  'client.push': [
    { name: 'options', type: '{ signal?: AbortSignal }', required: 'No', notes: 'Optional cancellation signal for the push batch.' },
  ],
  'client.pull': [
    { name: 'options', type: '{ signal?: AbortSignal }', required: 'No', notes: 'Optional cancellation signal for incremental pulls.' },
  ],
  'client.subscribe': [
    { name: 'event', type: 'SdkEventType', required: 'Yes', notes: "'status' | 'operation' | 'change' | 'conflict' | 'error'." },
    { name: 'listener', type: 'SdkEventListener<T>', required: 'Yes', notes: 'Called synchronously in registration order; errors are isolated.' },
  ],
  'client.conflicts.get': [
    { name: 'conflictId', type: 'string', required: 'Yes', notes: 'Identifier returned by conflicts.list() or conflict event.' },
  ],
  'client.conflicts.resolve': [
    { name: 'input', type: '{ conflictId: string; resolvedData: Record<string, unknown> }', required: 'Yes', notes: 'Validated against schema; rejects already-resolved conflicts.' },
  ],
  'client.consistency.createManifest': [
    { name: 'collectionName', type: "TCollections[number]['name']", required: 'Yes', notes: 'Builds SHA-256 digest over up to 10,000 records and tombstones.' },
  ],
};

function methodErrors(name: string): readonly SdkErrorCode[] {
  if (name === 'createSyncClient') return ['CONFIGURATION_INVALID', 'PLUGIN_INITIALIZATION_FAILED'];
  if (name === 'client.initialize') {
    return [
      'CLIENT_DISPOSED',
      'STORAGE_UNAVAILABLE',
      'STORAGE_CAPABILITY_MISSING',
      'STORAGE_INTEGRITY_FAILURE',
      'PLUGIN_INITIALIZATION_FAILED',
    ];
  }
  if (name.endsWith('.subscribe')) return [];
  if (name === 'client.collection') return ['VALIDATION_FAILED'];
  if (/getStatus|getDiagnostics|dispose/.test(name)) return ['STORAGE_UNAVAILABLE'];
  const base: SdkErrorCode[] = ['CLIENT_DISPOSED', 'CLIENT_NOT_INITIALIZED'];
  if (/pull|push|sync/.test(name)) {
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
  }
  if (/create|update|remove|resolve/.test(name)) {
    base.push(
      'VALIDATION_FAILED',
      'REVISION_CONFLICT',
      'RESOURCE_LIMIT_EXCEEDED',
      'OPERATION_CANCELLED',
      'AUTHORIZATION_DENIED',
      'OUTCOME_UNKNOWN',
      'STORAGE_CAPABILITY_MISSING',
    );
  }
  if (name.includes('list')) base.push('RESOURCE_LIMIT_EXCEEDED');
  return base;
}

function lifecycleRequirement(name: string): string {
  if (/initialize|createSyncClient|subscribe|getStatus|getDiagnostics|dispose|^client\.collection$/.test(name)) {
    return 'Available before initialization (disposed clients reject storage/sync calls).';
  }
  if (/sync|pull|push/.test(name)) {
    return 'Requires initialized ready, running, paused, stopped, or degraded state with a configured transport.';
  }
  return 'Requires initialized client (initialize() must complete first).';
}

function methodAnchor(name: string): string {
  return 'api-' + name.replaceAll('.', '-');
}

function CopyAnchorButton({ id, name }: { readonly id: string; readonly name: string }) {
  const { copy, status } = useCopyToClipboard();
  const label = status === 'copied' ? 'Link copied' : `Copy link to ${name}`;

  return (
    <Tooltip content={status === 'copied' ? 'Copied' : 'Copy link'}>
      <button
        type="button"
        aria-label={label}
        onClick={() => {
          const url = `${window.location.origin}${window.location.pathname}#${id}`;
          void copy(url);
        }}
        className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
      >
        <Icon name={status === 'copied' ? 'check' : 'copy'} size={13} />
      </button>
    </Tooltip>
  );
}

/**
 * Source-driven Client API reference generated directly from `SDK_METHOD_REGISTRY`
 * (populated by `packages/sdk/generate.mjs` via the TypeScript compiler API).
 */
export function ClientApiReference() {
  const [params, setParams] = useSearchParams();
  const [category, setCategory] = useState<string>('all');
  const query = params.get('q') ?? '';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SDK_METHOD_REGISTRY.filter((m) => {
      const cat = classifyMethod(m.name);
      if (category !== 'all' && cat !== category) return false;
      if (!q) return true;
      const errMatch = methodErrors(m.name).some((e) => e.toLowerCase().includes(q));
      return (
        m.name.toLowerCase().includes(q) ||
        m.description.toLowerCase().includes(q) ||
        m.signature.toLowerCase().includes(q) ||
        cat.toLowerCase().includes(q) ||
        errMatch
      );
    });
  }, [query, category]);

  const grouped = useMemo(() => {
    const map = new Map<ApiCategory, SdkMethodMeta[]>();
    for (const m of filtered) {
      const cat = classifyMethod(m.name);
      const list = map.get(cat) ?? [];
      list.push(m);
      map.set(cat, list);
    }
    return CATEGORY_ORDER.filter((c) => map.has(c)).map((c) => ({
      category: c,
      methods: map.get(c) ?? [],
    }));
  }, [filtered]);

  return (
    <div id="methods" className="min-w-0 space-y-6">
      <DocsContent>
        <p>
          Reference for creating, configuring, and operating a <InlineCode>@synclab/sdk</InlineCode>{' '}
          client. All {SDK_METHOD_REGISTRY.length} signatures below are generated directly from{' '}
          <InlineCode>packages/sdk/src/client.ts</InlineCode>.
        </p>
      </DocsContent>

      {/* Compact single-row responsive filter toolbar */}
      <div className="space-y-2">
        <div className="grid min-w-0 gap-2 sm:grid-cols-[minmax(0,1fr)_14rem]">
          <Input
            aria-label="Find a method"
            placeholder="Search methods, types, or error codes"
            value={query}
            onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
          />
          <Select
            aria-label="API category"
            value={category}
            onValueChange={setCategory}
            options={[
              { value: 'all', label: 'All categories' },
              ...CATEGORY_ORDER.map((c) => ({ value: c, label: c })),
            ]}
          />
        </div>
        <div className="flex flex-nowrap items-center justify-between gap-2 text-xs text-[var(--foreground-muted)]">
          <span className="font-mono tabular-nums">
            Showing {filtered.length} of {SDK_METHOD_REGISTRY.length} methods
          </span>
          {(query || category !== 'all') && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setCategory('all');
                setParams({}, { replace: true });
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {!grouped.length && (
        <p role="status" className="sdk-note">
          No methods match your filter. Try a shorter query or clear filters.
        </p>
      )}

      {grouped.map(({ category: cat, methods }) => (
        <section key={cat} className="min-w-0 space-y-6">
          <h2 className="border-b border-[var(--border)] pb-2 text-base font-bold tracking-tight text-[var(--foreground)]">
            {cat}
          </h2>

          <div className="divide-y divide-[var(--border)]">
            {methods.map((m) => {
              const anchor = methodAnchor(m.name);
              const methodParams = METHOD_PARAMS[m.name] ?? [];
              const errs = methodErrors(m.name);
              const example = USAGE_EXAMPLES[m.name] ?? `await ${m.name}();`;

              return (
                <article
                  key={m.name}
                  id={anchor}
                  className="min-w-0 scroll-mt-6 space-y-3 py-5 first:pt-1"
                >
                  <div className="flex flex-nowrap items-center justify-between gap-2">
                    <h3 className="min-w-0 truncate font-mono text-sm font-bold text-[var(--foreground)] sm:text-base">
                      {m.name}()
                    </h3>
                    <CopyAnchorButton id={anchor} name={m.name} />
                  </div>

                  <p className="text-sm leading-relaxed text-[var(--foreground-secondary)]">
                    {m.description}
                  </p>

                  <CodeBlock
                    language="ts"
                    filename="signature.ts"
                    code={m.signature}
                    showLineNumbers={false}
                    defaultWrap
                  />

                  {methodParams.length > 0 && (
                    <div className="min-w-0 space-y-1.5">
                      <p className="text-xs font-semibold text-[var(--foreground)]">Parameters</p>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Name</TableHead>
                            <TableHead>Type</TableHead>
                            <TableHead>Required</TableHead>
                            <TableHead>Description</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {methodParams.map((p) => (
                            <TableRow key={p.name}>
                              <TableCell className="font-mono text-xs font-semibold whitespace-nowrap">
                                {p.name}
                              </TableCell>
                              <TableCell className="font-mono text-xs whitespace-normal">
                                {p.type}
                              </TableCell>
                              <TableCell className="text-xs whitespace-nowrap">{p.required}</TableCell>
                              <TableCell className="text-xs whitespace-normal">{p.notes}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  )}

                  <CodeBlock
                    language="ts"
                    filename="example.ts"
                    code={example}
                    showLineNumbers={false}
                    defaultWrap
                  />

                  <div className="space-y-1 text-xs leading-relaxed text-[var(--foreground-muted)]">
                    <p>
                      <span className="font-semibold text-[var(--foreground)]">Lifecycle: </span>
                      {lifecycleRequirement(m.name)}
                    </p>
                    {errs.length > 0 && (
                      <p className="break-words">
                        <span className="font-semibold text-[var(--foreground)]">Errors: </span>
                        {errs.map((code, idx) => (
                          <span key={code}>
                            {idx > 0 ? ' · ' : ''}
                            <Link
                              to={'/sdk/errors?q=' + code}
                              className="font-mono text-[var(--foreground-secondary)] underline decoration-[var(--border-strong)] underline-offset-2 hover:text-[var(--foreground)]"
                            >
                              {code}
                            </Link>
                          </span>
                        ))}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}

      <DocsContent>
        <p>
          See <Link to="/sdk/configuration">Configuration &amp; contracts</Link> for{' '}
          <InlineCode>SyncClientConfig</InlineCode> and adapter interfaces, or{' '}
          <Link to="/sdk/examples">Integration examples</Link> for complete application setups.
        </p>
      </DocsContent>
    </div>
  );
}
