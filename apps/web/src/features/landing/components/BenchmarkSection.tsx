import { useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '@synclab/ui';

// Transactional node:sqlite microbenchmarks, docs/phases/phase-37-performance-engineering.md.
// Both charts use the same 25 ms scale. These are recorded results, not live measurements.
const workloads = [
  { label: 'Writes', title: '2,000 inserts', baseline: 14.35, cached: 4.39 },
  { label: 'Reads', title: '500 indexed reads', baseline: 21.41, cached: 16.76 },
] as const;

function TimingBar({
  label,
  ms,
  cached = false,
}: {
  readonly label: string;
  readonly ms: number;
  readonly cached?: boolean;
}) {
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-1 text-sm">
        <span>{label}</span>
        <span className="font-mono">{ms} ms</span>
      </div>
      <div className="overflow-hidden rounded-full bg-[var(--surface-elevated)]">
        <div
          aria-hidden="true"
          className="h-4 origin-left rounded-full motion-safe:transition-transform motion-safe:duration-500"
          style={{
            transform: `scaleX(${ms / 25})`,
            background: cached ? 'var(--success-foreground)' : 'var(--foreground-muted)',
          }}
        />
      </div>
    </div>
  );
}

export function BenchmarkSection() {
  const [sample, setSample] = useState<(typeof workloads)[number]>(workloads[0]);
  return (
    <section
      id="benchmarks"
      aria-labelledby="bench-title"
      className="sl-container sl-panel mb-16 grid items-center gap-10 px-5 py-12 sm:p-12 lg:grid-cols-[1.2fr_1fr] lg:gap-20 lg:p-16"
    >
      <div className="text-center lg:order-last lg:text-left">
        <h2 className="sl-title" id="bench-title">
          Less work for SQLite
        </h2>
        <p className="sl-description mx-auto max-w-sm lg:mx-0">
          Preparing a query once lets SQLite reuse it. Compare the time saved on reads and writes in
          our local benchmark.
        </p>
        <Link to="/performance" className="sl-link">
          View local benchmarks <Icon name="arrowRight" size={15} />
        </Link>
      </div>
      <div className="min-w-0">
        <div
          role="group"
          aria-label="SQLite workload"
          className="mb-7 flex w-fit gap-1 rounded-full bg-[var(--background)] p-1"
        >
          {workloads.map((item) => (
            <button
              type="button"
              className="rounded-full px-5 py-2 text-sm font-medium text-[var(--foreground-muted)] hover:text-[var(--foreground)] aria-pressed:bg-[var(--primary)] aria-pressed:text-[var(--primary-foreground)]"
              key={item.label}
              aria-pressed={sample === item}
              onClick={() => setSample(item)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div aria-live="polite" aria-atomic="true" className="space-y-6">
          <h3 className="sl-subtitle">{sample.title}</h3>
          <TimingBar label="Prepare each time" ms={sample.baseline} />
          <TimingBar label="Reuse statement" ms={sample.cached} cached />
        </div>
        <p className="mt-6 text-xs text-[var(--foreground-muted)]">
          Recorded on Node.js v24.18.0 · Lower is faster
        </p>
      </div>
    </section>
  );
}
