import { cn } from '@synclab/ui';

interface ScenarioStep {
  readonly step: string;
  readonly title: string;
  readonly detail: string;
}

const SCENARIO_STEPS: readonly ScenarioStep[] = [
  {
    step: '01',
    title: 'Initial state',
    detail: 'Device A and Device B hold the same synchronized task record at revision 1.',
  },
  {
    step: '02',
    title: 'Offline change',
    detail:
      'Device A loses connectivity and updates the title locally. The record and outbox entry commit atomically.',
  },
  {
    step: '03',
    title: 'Concurrent change',
    detail:
      'While Device A is offline, Device B remains connected and modifies the same field on the server.',
  },
  {
    step: '04',
    title: 'Reconnection',
    detail:
      'Device A reconnects and pushes its queued operation carrying its immutable operationId and request fingerprint.',
  },
  {
    step: '05',
    title: 'Conflict handling',
    detail:
      'The server detects the overlapping edit and applies the configured resolution policy — automatic merge only where supported, or explicit conflict recording.',
  },
  {
    step: '06',
    title: 'Reconciliation',
    detail:
      'Both replicas pull authoritative changes from the change log and advance their local checkpoints atomically.',
  },
  {
    step: '07',
    title: 'Verification',
    detail:
      'Inspect operation receipts, conflict history, and canonical state digests to confirm whether the replicas converged.',
  },
];

/**
 * Responsive numbered timeline illustrating an offline two-device edit scenario.
 * Uses CSS Grid rail alignment instead of negative offsets to prevent mobile clipping.
 */
export function IntroductionScenario() {
  return (
    <ol className="w-full min-w-0 list-none p-0">
      {SCENARIO_STEPS.map((item, idx) => {
        const isLast = idx === SCENARIO_STEPS.length - 1;
        return (
          <li
            key={item.step}
            className="grid w-full min-w-0 grid-cols-[1.5rem_minmax(0,1fr)] gap-3 sm:gap-4"
          >
            <div className="flex flex-col items-center">
              <span
                aria-hidden="true"
                className="grid size-6 shrink-0 place-items-center rounded-full border border-[var(--border-strong)] bg-[var(--card)] font-mono text-[0.6875rem] font-semibold text-[var(--foreground-muted)] tabular-nums"
              >
                {item.step}
              </span>
              {!isLast ? (
                <span aria-hidden="true" className="my-1 w-px flex-1 bg-[var(--border)]" />
              ) : null}
            </div>
            <div className={cn('min-w-0', !isLast && 'pb-5')}>
              <p className="text-sm leading-snug font-semibold text-[var(--foreground)] break-words">
                {item.title}
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--foreground-muted)] break-words">
                {item.detail}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
