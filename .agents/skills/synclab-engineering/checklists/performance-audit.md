# Performance Audit Checklist

- [ ] Measurements collected on stated environment/methodology (no fabricated numbers).
- [ ] Heavy simulation, checksum, and SQLite WASM work kept off the main UI thread.
- [ ] Large lists, logs, and tables virtualized where applicable.
- [ ] Bounded concurrency, batching, and queue/cache size caps enforced.
- [ ] Cancellation (`AbortSignal`) and resource cleanup verified across repeated runs.
- [ ] No excessive polling; incremental checkpoint-based sync used where applicable.
- [ ] Heavy UI studios lazy-loaded; bundle sizes monitored when production UI exists.
- [ ] React rerenders and memory growth reviewed for affected workflows.
