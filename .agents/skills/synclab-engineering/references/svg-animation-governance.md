# SVG Animation Governance

- Derive system-state geometry from SyncLab's existing `ReplicaStack` / `SyncLabMark` isometric perspective (`COS30 = 0.866`, `SIN30 = 0.5`).
- Use CSS custom properties (`--surface`, `--surface-elevated`, `--border-strong`, `--foreground`, semantic status tokens) so illustrations adapt automatically to Graphite Dark and Light modes.
- Generate unique gradient/clip/mask IDs per instance via React `useId()`.
- Animate only compositor-friendly `transform` and `opacity` (plus restrained stroke dashes).
- Disable animations under `prefers-reduced-motion: reduce`, `:root[data-motion="reduce"]`, and `[data-playing="false"]`.
- Maintain zero external resource URLs, zero embedded scripts, and static fallback SVGs under `packages/ui/src/illustrations/system-states/svg/`.
- Mark decorative SVGs `aria-hidden="true"`; provide `role="img"` and `aria-label` only when conveying unique meaning.
