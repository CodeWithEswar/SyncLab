---
name: synclab-review-performance
description: >-
  Reviews SyncLab browser rendering, Web Worker offloading, bundle size, queue/cache
  bounds, concurrency, memory growth, and sync efficiency using synclab-engineering
  performance standards.
---

# SyncLab — Performance Review Workflow

1. Load [`performance.md`](../synclab-engineering/references/performance.md) and [`performance-audit.md`](../synclab-engineering/checklists/performance-audit.md).
2. Measure current baseline before proposing optimizations; document environment, hardware, and methodology.
3. Inspect main-thread blocking, virtualization, rerenders, lazy loading, bounded queues/concurrency, cancellation, cleanup, and memory retention.
4. Report measured findings (P0–P4) using [`audit-report.md`](../synclab-engineering/templates/audit-report.md) without fabricating metrics.
