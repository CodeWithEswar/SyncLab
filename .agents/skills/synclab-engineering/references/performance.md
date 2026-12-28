# Performance Engineering Standards

## Core Principles

- **Measure before optimizing.** Never fabricate benchmarks, latency numbers, bundle sizes, or memory metrics.
- Document benchmark hardware, Node/browser version, dataset size, methodology, and before/after comparisons.

## Browser & React Performance

- Keep the main UI thread responsive; offload heavy simulations, checksums, and SQLite WASM operations to Web Workers.
- Virtualize large tables, event logs, and operation lists.
- Avoid unnecessary React rerenders via selective Zustand subscriptions, stable references where measured, and keeping derived state out of `useEffect`.
- Lazy-load heavy studios (React Flow, Monaco Editor, Recharts views) and monitor production bundle size.
- Clean up simulation timers, workers, and observers; check for memory growth across repeated experiments.

## Sync, Network & Backend Performance

- Batch compatible mutations/events; use bounded concurrency and explicit backpressure.
- Cap all queues, buffers, and caches — never allow unbounded memory growth.
- Support cancellation (`AbortSignal`) for superseded or abandoned operations.
- Prefer incremental checkpoint-based sync and Realtime wake-up hints over aggressive polling.
