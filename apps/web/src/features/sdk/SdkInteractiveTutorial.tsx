import { useEffect, useRef, useState } from 'react';
import {
  createSyncClient,
  defineCollection,
  toSdkError,
  type SdkLifecycleState,
  type SyncClient,
  type TransportPushOutcome,
} from '@synclab/sdk';
import { createInMemoryStorageAdapter, createMockTransportAdapter } from '@synclab/sdk/testing';
import {
  Button,
  CodeBlock,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  cn,
} from '@synclab/ui';
import { z } from 'zod';
import { CopyIconButton } from './SdkCommandBlock';

const tutorialSchema = defineCollection({
  name: 'tasks',
  schema: z.object({ id: z.string(), title: z.string(), completed: z.boolean() }),
  schemaVersion: 1,
  conflictPolicy: 'manual',
});

interface StepMeta {
  readonly title: string;
  readonly actionLabel: string;
  readonly loadingText: string;
  readonly code: string;
  readonly expected: string;
}

interface StepResult {
  readonly status: 'success' | 'error';
  readonly text: string;
}

const STEPS: readonly StepMeta[] = [
  {
    title: 'Initialize local storage',
    actionLabel: 'Initialize client',
    loadingText: 'Initializing…',
    code: `const client = createSyncClient({
  workspaceId: 'tutorial-ws',
  projectId: 'tutorial-proj',
  replicaId: 'browser-tab-1',
  storage: createInMemoryStorageAdapter(),
  transport: createMockTransportAdapter(),
  collections: [tasks],
});
await client.initialize();`,
    expected: 'lifecycle = "ready" · memory storage',
  },
  {
    title: 'Start the client',
    actionLabel: 'Start client',
    loadingText: 'Starting…',
    code: `await client.start();`,
    expected: 'lifecycle = "running"',
  },
  {
    title: 'Create your first record',
    actionLabel: 'Create task',
    loadingText: 'Creating…',
    code: `await client.collection('tasks').create({
  id: 'task-1',
  title: 'Learn SyncLab SDK',
  completed: false,
});`,
    expected: '1 record · revision 1 · 1 pending operation',
  },
  {
    title: 'Query local data',
    actionLabel: 'Query tasks',
    loadingText: 'Querying…',
    code: `const rows = await client.collection('tasks').list();`,
    expected: '1 task returned from local storage',
  },
  {
    title: 'Pause for offline editing',
    actionLabel: 'Go offline & edit',
    loadingText: 'Saving…',
    code: `client.pause();
await client.collection('tasks').update('task-1', { completed: true });`,
    expected: 'lifecycle = "paused" · revision 2 · 2 pending operations',
  },
  {
    title: 'Inspect the outbox queue',
    actionLabel: 'Inspect outbox',
    loadingText: 'Inspecting…',
    code: `const pending = await client.getPendingOperations();`,
    expected: '2 pending_sync operations (create + update)',
  },
  {
    title: 'Resume and synchronize',
    actionLabel: 'Resume & sync',
    loadingText: 'Syncing…',
    code: `await client.resume();
const summary = await client.sync();`,
    expected: '2 acknowledged · 0 pending · checkpoint advances',
  },
  {
    title: 'Dispose cleanly',
    actionLabel: 'Dispose client',
    loadingText: 'Disposing…',
    code: `await client.dispose();`,
    expected: 'lifecycle = "disposed"',
  },
];

/**
 * Compact step-by-step interactive example backed by a real @synclab/sdk client
 * using isolated non-durable memory storage and mock transport receipts.
 */
export function SdkInteractiveTutorial({ compact = false }: { compact?: boolean }) {
  const clientRef = useRef<SyncClient<readonly [typeof tutorialSchema]> | null>(null);
  const runEpochRef = useRef(0);
  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const infoPinnedRef = useRef(false);
  const infoCloseTimerRef = useRef<number | null>(null);

  const [stepIndex, setStepIndex] = useState(0);
  const [completedIndex, setCompletedIndex] = useState(-1);
  const [lifecycle, setLifecycle] = useState<SdkLifecycleState>('created');
  const [stepResults, setStepResults] = useState<Readonly<Record<number, StepResult>>>({});
  const [busy, setBusy] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      runEpochRef.current += 1;
      inFlightRef.current = false;
      if (infoCloseTimerRef.current !== null) {
        window.clearTimeout(infoCloseTimerRef.current);
      }
      const c = clientRef.current;
      clientRef.current = null;
      void c?.dispose().catch(() => undefined);
    };
  }, []);

  const cancelInfoClose = () => {
    if (infoCloseTimerRef.current !== null) {
      window.clearTimeout(infoCloseTimerRef.current);
      infoCloseTimerRef.current = null;
    }
  };

  const scheduleInfoClose = () => {
    if (infoPinnedRef.current) return;
    cancelInfoClose();
    infoCloseTimerRef.current = window.setTimeout(() => {
      if (!infoPinnedRef.current && mountedRef.current) setInfoOpen(false);
    }, 140);
  };

  const handleInfoOpenChange = (next: boolean) => {
    cancelInfoClose();
    setInfoOpen(next);
    infoPinnedRef.current = next;
  };

  const ensureClient = () => {
    if (!clientRef.current) {
      const mock = createMockTransportAdapter();
      clientRef.current = createSyncClient({
        workspaceId: 'tutorial-ws',
        projectId: 'tutorial-proj',
        replicaId: 'browser-tab-1',
        collections: [tutorialSchema],
        storage: createInMemoryStorageAdapter(),
        transport: {
          ...mock,
          push: async (ops, ctx): Promise<readonly TransportPushOutcome[]> => mock.push(ops, ctx),
        },
      });
    }
    return clientRef.current;
  };

  const reset = async () => {
    const epoch = (runEpochRef.current += 1);
    inFlightRef.current = false;
    const prev = clientRef.current;
    clientRef.current = null;

    setStepIndex(0);
    setCompletedIndex(-1);
    setLifecycle('created');
    setStepResults({});
    setBusy(false);

    await prev?.dispose().catch(() => undefined);
    if (!mountedRef.current || epoch !== runEpochRef.current) return;
  };

  const executeStep = async (idx: number) => {
    if (inFlightRef.current || idx > completedIndex + 1 || completedIndex >= idx) return;
    const epoch = runEpochRef.current;
    inFlightRef.current = true;
    setBusy(true);

    try {
      const client = ensureClient();
      let text = '';

      switch (idx) {
        case 0:
          await client.initialize();
          text = JSON.stringify(
            { lifecycle: 'ready', storage: 'synclab-in-memory-non-durable' },
            null,
            2,
          );
          break;
        case 1:
          await client.start();
          text = JSON.stringify({ lifecycle: 'running' }, null, 2);
          break;
        case 2: {
          const res = await client.collection('tasks').create({
            id: 'task-1',
            title: 'Learn SyncLab SDK',
            completed: false,
          });
          const st = await client.getStatus();
          text = JSON.stringify(
            {
              recordId: res.recordId,
              revision: res.revision,
              pendingCount: st.pendingCount,
              status: res.status,
            },
            null,
            2,
          );
          break;
        }
        case 3: {
          const rows = await client.collection('tasks').list();
          text = JSON.stringify(
            rows.map((r) => ({ id: r.id, title: r.data['title'], revision: r.revision })),
            null,
            2,
          );
          break;
        }
        case 4: {
          client.pause();
          const res = await client.collection('tasks').update('task-1', { completed: true });
          const st = await client.getStatus();
          text = JSON.stringify(
            {
              lifecycle: st.lifecycle,
              recordId: res.recordId,
              revision: res.revision,
              pendingCount: st.pendingCount,
            },
            null,
            2,
          );
          break;
        }
        case 5: {
          const ops = await client.getPendingOperations();
          text = JSON.stringify(
            ops.map((o) => ({
              opType: o.opType,
              operationId: `${o.operationId.slice(0, 8)}…`,
              status: o.status,
              baseRevision: o.baseRevision,
              nextRevision: o.nextRevision,
            })),
            null,
            2,
          );
          break;
        }
        case 6: {
          await client.resume();
          const summary = await client.sync();
          const st = await client.getStatus();
          text = JSON.stringify(
            {
              acknowledgedCount: summary.acknowledgedCount,
              pendingCount: st.pendingCount,
              unknownCount: summary.unknownCount,
              conflictedCount: summary.conflictedCount,
              checkpoint: summary.checkpoint,
            },
            null,
            2,
          );
          break;
        }
        case 7:
          await client.dispose();
          text = JSON.stringify({ lifecycle: 'disposed' }, null, 2);
          break;
      }

      const st = await client.getStatus();
      if (!mountedRef.current || epoch !== runEpochRef.current) return;

      setLifecycle(st.lifecycle);
      setStepResults((prev) => ({ ...prev, [idx]: { status: 'success', text } }));
      setCompletedIndex((prev) => Math.max(prev, idx));
    } catch (err) {
      if (!mountedRef.current || epoch !== runEpochRef.current) return;
      const sdkErr = toSdkError(err);
      setStepResults((prev) => ({
        ...prev,
        [idx]: {
          status: 'error',
          text: `${sdkErr.code} · ${sdkErr.recommendedAction}`,
        },
      }));
    } finally {
      if (epoch === runEpochRef.current) {
        inFlightRef.current = false;
        if (mountedRef.current) setBusy(false);
      }
    }
  };

  const step = STEPS[stepIndex];
  if (!step) return null;

  const isDone = completedIndex >= stepIndex;
  const allDone = completedIndex === STEPS.length - 1;
  const currentResult = stepResults[stepIndex];
  const progressRatio = (completedIndex + 1) / STEPS.length;

  const statusText = busy
    ? 'Running…'
    : currentResult?.status === 'error'
      ? 'Error'
      : currentResult?.status === 'success' && isDone
        ? 'Completed'
        : 'Ready';

  const statusTone =
    currentResult?.status === 'error'
      ? 'text-[var(--danger-foreground)]'
      : currentResult?.status === 'success' && isDone
        ? 'text-[var(--success-foreground)]'
        : 'text-[var(--foreground-muted)]';

  return (
    <div
      className={cn(
        'min-w-0 max-w-full overflow-hidden rounded-[var(--radius-panel)] border border-[var(--border)] bg-[var(--card)]',
      )}
    >
      <div className="flex h-11 flex-nowrap items-center justify-between gap-2 px-4 sm:px-5">
        <span className="min-w-0 truncate text-xs font-medium text-[var(--foreground-muted)] tabular-nums">
          Step {stepIndex + 1} of {STEPS.length}
        </span>

        <div className="flex shrink-0 items-center gap-0.5">
          <Popover open={infoOpen} onOpenChange={handleInfoOpenChange} modal={false}>
            <PopoverTrigger asChild>
              <button
                type="button"
                aria-label="Sandbox information"
                onPointerEnter={(e) => {
                  if (e.pointerType === 'touch') return;
                  cancelInfoClose();
                  setInfoOpen(true);
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === 'touch') return;
                  scheduleInfoClose();
                }}
                onFocus={(e) => {
                  try {
                    if (e.currentTarget.matches(':focus-visible')) {
                      cancelInfoClose();
                      setInfoOpen(true);
                    }
                  } catch {
                    cancelInfoClose();
                    setInfoOpen(true);
                  }
                }}
                onBlur={scheduleInfoClose}
                onClick={(e) => {
                  if (infoOpen && !infoPinnedRef.current) {
                    e.preventDefault();
                    infoPinnedRef.current = true;
                    setInfoOpen(true);
                  }
                }}
                className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
              >
                <Icon name="info" size={15} />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" sideOffset={6} className="w-64 p-3">
              <div
                className="space-y-1 text-xs leading-relaxed"
                onPointerEnter={(e) => {
                  if (e.pointerType === 'touch') return;
                  cancelInfoClose();
                }}
                onPointerLeave={(e) => {
                  if (e.pointerType === 'touch') return;
                  scheduleInfoClose();
                }}
              >
                <p className="font-semibold text-[var(--foreground)]">Browser sandbox</p>
                <p className="text-[var(--foreground-muted)]">
                  This playground executes the SyncLab SDK using temporary memory storage and
                  simulated server receipts. Data is not persisted to SQLite or Supabase.
                </p>
              </div>
            </PopoverContent>
          </Popover>

          <Tooltip content="Reset playground">
            <button
              type="button"
              aria-label="Reset playground"
              onClick={() => void reset()}
              className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-button)] text-[var(--foreground-muted)] transition-colors hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
            >
              <Icon name="refresh" size={14} />
            </button>
          </Tooltip>
        </div>
      </div>

      <div
        role="progressbar"
        aria-label="Tutorial progress"
        aria-valuemin={0}
        aria-valuemax={STEPS.length}
        aria-valuenow={completedIndex + 1}
        className="h-0.5 w-full overflow-hidden bg-[var(--border)]"
      >
        <div
          className="h-full origin-left bg-[var(--interactive-outline)] motion-safe:transition-transform motion-safe:duration-200"
          style={{ transform: `scaleX(${Math.max(0, progressRatio)})` }}
        />
      </div>

      <div className={cn('space-y-4 p-4 sm:p-5', compact && 'space-y-3 p-3.5 sm:p-4')}>
        <h3 className="text-base font-bold tracking-tight text-[var(--foreground)] sm:text-lg">
          {step.title}
        </h3>

        <div className="relative min-w-0">
          <CodeBlock
            language="ts"
            code={step.code}
            compact
            allowCopy={false}
            className="[&_pre]:pr-11"
          />
          <CopyIconButton
            value={step.code}
            ariaLabel="Copy code"
            className="absolute top-2 right-2 z-10"
          />
        </div>

        <div className="space-y-1.5 border-t border-[var(--border)] pt-3">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--foreground)]">Output</span>
            <span className={cn('font-medium', statusTone)}>{statusText}</span>
          </div>

          {currentResult?.status === 'error' ? (
            <p
              role="alert"
              className="font-mono text-xs leading-relaxed text-[var(--danger-foreground)]"
            >
              {currentResult.text}
            </p>
          ) : currentResult?.status === 'success' && isDone ? (
            <pre className="scrollbar-premium m-0 overflow-x-auto font-mono text-xs leading-5 text-[var(--foreground)] whitespace-pre">
              {currentResult.text}
            </pre>
          ) : (
            <p className="text-xs text-[var(--foreground-muted)]">
              Run this step to inspect SDK output.
            </p>
          )}

          <p className="text-[11px] leading-snug text-[var(--foreground-muted)]">
            Expected: {step.expected}
          </p>
        </div>
      </div>

      <div className="flex flex-nowrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 py-3 sm:px-5">
        <Button
          size="sm"
          variant="ghost"
          disabled={stepIndex === 0 || busy}
          onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
        >
          <Icon name="arrowLeft" size={14} />
          Back
        </Button>

        {!isDone ? (
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            loadingText={step.loadingText}
            disabled={
              busy ||
              stepIndex > completedIndex + 1 ||
              (stepIndex === 7 && lifecycle === 'disposed')
            }
            onClick={() => void executeStep(stepIndex)}
          >
            {step.actionLabel}
          </Button>
        ) : stepIndex < STEPS.length - 1 ? (
          <Button
            size="sm"
            variant="primary"
            disabled={busy}
            onClick={() => setStepIndex((i) => Math.min(STEPS.length - 1, i + 1))}
          >
            Next step
            <Icon name="arrowRight" size={14} />
          </Button>
        ) : (
          <Button size="sm" variant="secondary" disabled aria-label="Tutorial complete">
            <Icon name="check" size={14} />
            {allDone ? 'Complete' : 'Done'}
          </Button>
        )}
      </div>
    </div>
  );
}
