# SyncLab — Brand Animation Reference (`HeroNetworkGraphic`)

Design and performance guidelines for the animated SyncLab Convergence Network.

## Signature States (Illustrative Sequence)

1. **Connected:** Restrained neutral radial connections with occasional synchronized packet pulses.
2. **Partition / Interruption:** A deterministic subset of edges transitions to subtle dashed/muted lines.
3. **Pending Operations:** Amber indicators mark isolated replicas holding local outbox changes.
4. **Recovery:** Reconnecting edges smoothly restore solid stroke opacity.
5. **Convergence:** Brief emerald pulse along the ring/core indicates illustrative reconciliation.

## Implementation Standards

- **Always label as illustrative:** Distinguish storytelling animation from live telemetry (never fake live cloud sync status).
- **Seeded geometry:** Use a deterministic PRNG (`mulberry32` or equivalent fixed seed) so node coordinates never jitter across renders.
- **SVG-first:** Use inline SVG with CSS `opacity`/`transform` transitions. Do not introduce Three.js/WebGL for decorative brand art.
- **Visibility-aware:** Pause interval/phase timers via `IntersectionObserver` and `document.visibilitychange`.
- **Accessibility:** Mark decorative network paths/nodes `aria-hidden="true"` inside a single `role="img"` wrapper with a concise `aria-label` so screen readers do not traverse 100+ SVG elements.
- **Pointer enhancement:** Optional subtle proximity highlight on desktop pointer devices only; disabled on touch and reduced-motion.
