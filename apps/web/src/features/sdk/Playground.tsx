import { Link } from 'react-router';
import { useEffect, useRef, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  CodeBlock,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  Icon,
  Input,
  Select,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  useCopyToClipboard,
} from '@synclab/ui';
import { detectBrowserStorageCapabilities } from '@synclab/sqlite-adapter';
import { TerminalRows } from '../playground/ExecutionTerminalPanel';
import { initial, line, localLab, type Action, type Lab, type Line } from './lab';
import { SdkInspectorOverlay } from './SdkInspectorOverlay';
import { workerLab } from './workerLab';

export function Copy({ text, label }: { text: string; label: string }) {
  const { copy, status } = useCopyToClipboard();
  const [busy, set] = useState(false);
  return (
    <Button
      size="sm"
      variant="ghost"
      aria-label={status === 'copied' ? 'Copied' : status === 'error' ? 'Copy failed' : label}
      disabled={!text}
      loading={busy}
      loadingText="Copying…"
      className="shrink-0"
      onClick={async () => {
        set(true);
        await copy(text);
        set(false);
      }}
    >
      <Icon name="copy" size={14} />
      <span className="hidden sm:inline">
        {status === 'copied' ? 'Copied' : status === 'error' ? 'Copy failed' : label}
      </span>
    </Button>
  );
}
export function Console({ events, clear }: { events: Line[]; clear: () => void }) {
  const [query, setQuery] = useState('');
  const [severity, setSeverity] = useState('all');
  const filtered = events.filter(
    (e) =>
      (severity === 'all' || e.severity === severity) &&
      (e.phase + ' ' + e.message).toLowerCase().includes(query.toLowerCase()),
  );
  const output = useRef<HTMLDivElement>(null);
  const last = filtered.at(-1)?.eventId;
  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight;
  }, [last]);
  return (
    <section id="console" className="space-y-3">
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <h2 className="sdk-heading min-w-0 truncate">
          <Icon name="terminal" size={18} className="shrink-0" />
          <span className="truncate">Execution console</span>
        </h2>
        <div className="flex shrink-0 items-center gap-0.5">
          <Copy
            label="Copy"
            text={filtered
              .map((e) => [e.timestamp, e.severity, e.phase, e.message].join(' '))
              .join('\n')}
          />
          <Button
            variant="ghost"
            size="sm"
            className="shrink-0"
            disabled={!events.length}
            onClick={clear}
          >
            Clear
          </Button>
        </div>
      </div>
      <div className="sdk-console-filters">
        <Input
          aria-label="Search events"
          placeholder="Filter events or operation IDs"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Select
          aria-label="Severity"
          options={['all', 'info', 'success', 'warning', 'error'].map((value) => ({
            value,
            label: value === 'all' ? 'All levels' : value,
          }))}
          value={severity}
          onValueChange={setSeverity}
        />
      </div>
      <div
        ref={output}
        role="log"
        aria-label="SDK events, UTC"
        tabIndex={0}
        className="sdk-output scrollbar-premium"
      >
        <TerminalRows events={filtered} />
        {!filtered.length && 'No matching events.'}
      </div>
    </section>
  );
}
const progress = {
  initialize: 'Initializing…',
  start: 'Starting…',
  sync: 'Syncing…',
  create: 'Creating…',
  pause: 'Pausing…',
  stop: 'Stopping…',
  dispose: 'Disposing…',
  reset: 'Resetting…',
  online: 'Reconnecting…',
  offline: 'Disconnecting…',
  update: 'Updating…',
  remove: 'Removing…',
};
type Command = Action['name'] | 'reset';
export function useLab() {
  const lab = useRef<Lab | null>(null);
  const [view, set] = useState(initial);
  const [mode, select] = useState('memory');
  const [busy, mark] = useState<Command | null>(null);
  const [opfs, enable] = useState(false);
  const locked = useRef(false);
  const [detail, inspect] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    void detectBrowserStorageCapabilities()
      .then((c) => {
        if (live) enable(c.opfs && c.webLocks && typeof Worker !== 'undefined');
      })
      .catch(() => enable(false));
    return () => {
      live = false;
      const previous = lab.current;
      lab.current = null;
      void previous
        ?.close()
        .catch(() => window.reportError?.(new Error('Could not close SDK laboratory.')));
    };
  }, []);
  async function run(name: Command, id?: string) {
    if (locked.current) return;
    locked.current = true;
    mark(name);
    try {
      if (name === 'reset') {
        await lab.current?.close();
        lab.current = null;
        set(initial());
        inspect(null);
        return;
      }
      const current = lab.current ?? (mode === 'memory' ? localLab() : workerLab());
      lab.current = current;
      const result = await current.run({ name, ...(id ? { id } : {}) });
      if (current !== lab.current) return;
      if (
        mode === 'opfs' &&
        name === 'initialize' &&
        result.error?.startsWith('STORAGE_UNAVAILABLE')
      ) {
        result.error =
          'STORAGE_UNAVAILABLE · Close other tabs using this lab and retry. If your browser cannot open SQLite, reset the lab and choose Browser · Memory. Memory edits are temporary.';
      }
      set((prev) => ({ ...result, events: [...prev.events, ...result.events].slice(-150) }));
      if (!result.error && (name === 'update' || name === 'remove')) inspect(null);
    } catch {
      set((prev) => ({
        ...prev,
        error: 'Laboratory unavailable. Reset the client and check browser storage.',
        events: [
          ...prev.events,
          line('error', 'Action interrupted. Inspect local state before retrying.', 'error'),
        ].slice(-150),
      }));
    } finally {
      mark(null);
      locked.current = false;
    }
  }
  return {
    view,
    mode,
    select,
    opfs,
    busy,
    run,
    detail,
    inspect,
    clear: () => set((prev) => ({ ...prev, events: [] })),
  };
}
type Session = ReturnType<typeof useLab>;
export function Playground({ session: s }: { session: Session }) {
  const { view: v, mode, busy, run, inspect, detail } = s;
  const { lifecycle: state, online, records, operations } = v;
  const durable = mode === 'opfs';
  const ready = ['ready', 'running', 'stopped', 'paused'].includes(state);
  const running = state === 'running';
  const canSync = running && online && !durable;
  const synced = operations.filter((o) => o.status === 'acknowledged').length;
  const active = records.filter((r) => !r.deleted).length;
  const selected = records.find((r) => r === detail);
  const primary: Command = ready ? 'start' : state === 'disposed' ? 'reset' : 'initialize';
  const pending = operations.length - synced;
  const next: [string, string, string] =
    state === 'disposed'
      ? [
          'Reset the client',
          'Start a new session to try again.',
          '// Create a fresh client after disposal.',
        ]
      : !ready
        ? [
            'Open local storage',
            durable
              ? 'Initialize the worker to reopen this browser’s local database.'
              : 'Initialize the client to create a temporary record store in this tab.',
            'await client.initialize()',
          ]
        : !running && !durable
          ? [
              'Start the client',
              'Start syncing, then go offline to try a local write.',
              'await client.start()',
            ]
          : pending && !durable
            ? online
              ? [
                  'Send queued changes',
                  'Sync records to receive mock acknowledgements. Check the outbox for each result.',
                  'const result = await client.sync()\n// Check result.acknowledgedCount',
                ]
              : [
                  'Reconnect to sync',
                  'Your edit is still queued. Reconnect, then select Sync records.',
                  'const { pendingCount } = await client.getStatus()',
                ]
            : [
                'Create a local task',
                durable
                  ? 'Create a record, reload, then reopen SQLite to see it again.'
                  : !online
                    ? 'Create a record while offline. Your write will stay in the outbox until you reconnect.'
                    : synced
                      ? 'Open a record below to edit it, or create another task.'
                      : 'Try Go offline, then Create record. Watch the pending count change.',
                "await client.collection('tasks').create({\n  id: crypto.randomUUID(),\n  title: 'Draft', completed: false\n})",
              ];
  const menuBusy = busy === 'dispose' || busy === 'stop' || busy === 'reset';
  const button = (
    cmd: Command,
    label: string,
    disabled = false,
    variant: 'primary' | 'secondary' | 'ghost' = 'secondary',
    id?: string,
  ) => (
    <Button
      size="sm"
      variant={variant}
      disabled={!!busy || disabled}
      loading={busy === cmd}
      loadingText={progress[cmd]}
      onClick={() => void run(cmd, id)}
    >
      {label}
    </Button>
  );
  return (
    <>
      <section id="playground" className="space-y-3">
        <div className="sdk-row">
          <h2 className="sdk-heading">Lifecycle playground</h2>
          <Select
            aria-label="Runtime and storage"
            value={mode}
            disabled={state !== 'created' || !!busy || !!v.error}
            onValueChange={s.select}
            options={[
              { value: 'memory', label: 'Browser · Memory' },
              { value: 'opfs', label: 'Worker · SQLite OPFS', disabled: !s.opfs },
              { value: 'server', label: 'Connected project unavailable', disabled: true },
            ]}
          />
        </div>
        <Card className="sdk-panel">
          <div className="sdk-workbench">
            <div className="flex flex-nowrap items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                <Badge tone={online && !durable ? 'success' : 'neutral'} dot className="shrink-0">
                  {durable ? 'Local only' : online ? 'Online' : 'Offline'}
                </Badge>
                <Badge tone="info" className="shrink-0">
                  {state}
                </Badge>
              </div>
              <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
                {ready && !durable && (
                  <Button
                    size="compact"
                    variant="icon"
                    aria-label={online ? 'Go offline' : 'Reconnect'}
                    title={online ? 'Go offline' : 'Reconnect'}
                    disabled={!!busy || !ready}
                    loading={busy === (online ? 'offline' : 'online')}
                    onClick={() => void run(online ? 'offline' : 'online')}
                    className="size-8 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] sm:w-auto sm:gap-1.5 sm:px-2.5 sm:text-xs"
                  >
                    <Icon name={online ? 'networkOff' : 'network'} size={15} />
                    <span className="hidden sm:inline">
                      {online ? 'Go offline' : 'Reconnect'}
                    </span>
                  </Button>
                )}
                <div className={v.error ? 'hidden sm:flex' : 'sdk-secondary'}>
                  {ready && button('dispose', 'Dispose', false, 'ghost')}
                  {(ready || v.error) && button('reset', 'Reset', false, 'ghost')}
                </div>
                {(ready || v.error) && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="icon"
                        size="compact"
                        aria-label="More lifecycle actions"
                        loading={menuBusy}
                        disabled={!!busy}
                        className="size-8 min-h-0 shrink-0 rounded-full p-0 text-[var(--foreground-muted)] hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)]"
                      >
                        <Icon name="more" size={18} />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        disabled={!ready || state === 'stopped'}
                        onSelect={() => void run('stop')}
                      >
                        Stop client
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled={!ready} onSelect={() => void run('dispose')}>
                        Dispose client
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={state === 'created' && !v.error}
                        onSelect={() => void run('reset')}
                      >
                        Reset client
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>
            <dl className="sdk-metrics">
              {[
                ['Local records', active],
                ['Pending', operations.length - synced],
                ['Synced', synced],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="sdk-actions">
              {running
                ? button('pause', 'Pause')
                : button(
                    primary,
                    primary === 'start'
                      ? 'Start / Resume'
                      : primary === 'reset'
                        ? 'Reset'
                        : 'Initialize',
                    false,
                    'primary',
                  )}
              {ready &&
                button(
                  'create',
                  'Create record',
                  !ready || operations.length >= 100,
                  running && !(pending && canSync) ? 'primary' : 'secondary',
                )}
              {running &&
                !durable &&
                button(
                  'sync',
                  'Sync records',
                  !canSync,
                  pending && canSync ? 'primary' : 'secondary',
                )}
            </div>
            <p className="sdk-note" role="status">
              {v.error ??
                (durable
                  ? 'Local SQLite only. Browser eviction can erase this data.'
                  : 'Memory only. Sync uses mock receipts. Reset clears this session.')}
            </p>
            {operations.length >= 100 && (
              <p className="sdk-note">The laboratory is limited to 100 operations.</p>
            )}
          </div>
          <div className="sdk-guide">
            <h3>{next[0]}</h3>
            <p>{next[1]}</p>
            <CodeBlock language="ts" code={next[2]} />
            <Link className="sdk-example-link" to="/sdk/quick-start#first">
              View full example <Icon name="arrowRight" size={14} />
            </Link>
          </div>
        </Card>
      </section>
      <section id="inspect" className="min-w-0 space-y-2">
        <h2 className="sdk-heading">Inspect data</h2>
        <Tabs defaultValue="records">
          <div className="scrollbar-none max-w-full overflow-x-auto">
            <TabsList aria-label="Inspect SDK" variant="compact" className="flex-nowrap">
              <TabsTrigger value="records" className="shrink-0 whitespace-nowrap">
                Records ({records.length})
              </TabsTrigger>
              <TabsTrigger value="outbox" className="shrink-0 whitespace-nowrap">
                Outbox ({operations.length})
              </TabsTrigger>
              <TabsTrigger value="events" className="shrink-0 whitespace-nowrap">
                Events
              </TabsTrigger>
            </TabsList>
          </div>
          <TabsContent value="records">
            <Inspector
              rows={records}
              inspect={inspect}
              label={(r) => r.title + ' · v' + r.revision + (r.completed ? ' · Done' : '')}
              empty="Create a record to inspect its local revision."
            />
          </TabsContent>
          <TabsContent value="outbox">
            <Inspector
              rows={operations}
              inspect={inspect}
              label={(o) => o.opType + ' · ' + o.operationId.slice(0, 8) + ' · ' + o.status}
              empty="No operations in the outbox."
            />
          </TabsContent>
          <TabsContent value="events">
            <Inspector
              rows={v.events}
              inspect={inspect}
              label={(e) => e.phase + ' · ' + e.message}
              empty="No retained events."
            />
          </TabsContent>
        </Tabs>
      </section>
      <Console events={v.events} clear={s.clear} />
      <SdkInspectorOverlay
        open={detail !== null}
        onOpenChange={(open) => {
          if (!open && !busy) inspect(null);
        }}
        title={selected ? 'Record details' : 'Event and operation details'}
        dialogClassName="w-[min(40rem,calc(100%-2rem))] max-h-[85dvh]"
      >
        <div className="space-y-3">
          <CodeBlock code={JSON.stringify(detail, null, 2)} language="json" maxHeight={300} />
          {selected && !selected.deleted && (
            <div className="flex gap-2">
              {button(
                'update',
                selected.completed ? 'Reopen task' : 'Complete task',
                operations.length >= 100,
                'primary',
                selected.id,
              )}
              {button(
                'remove',
                'Remove record',
                operations.length >= 100,
                'secondary',
                selected.id,
              )}
            </div>
          )}
          {v.error && <p role="alert">{v.error}</p>}
        </div>
      </SdkInspectorOverlay>
    </>
  );
}
function Inspector<T>({
  rows,
  label,
  inspect,
  empty,
}: {
  rows: readonly T[];
  label: (row: T) => string;
  inspect: (row: T) => void;
  empty: string;
}) {
  return rows.length ? (
    <div className="scrollbar-premium grid max-h-48 gap-1 overflow-y-auto">
      {rows.map((row, i) => (
        <Button
          key={i}
          variant="ghost"
          className="w-full min-w-0 justify-between gap-2 text-left font-mono"
          size="sm"
          onClick={() => inspect(row)}
        >
          <span className="min-w-0 truncate">{label(row)}</span>
          <Icon name="arrowRight" size={14} className="shrink-0" />
        </Button>
      ))}
    </div>
  ) : (
    <p className="sdk-note">{empty}</p>
  );
}
