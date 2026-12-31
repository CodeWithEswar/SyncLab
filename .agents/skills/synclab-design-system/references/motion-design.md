# Motion Design

- Animate only GPU-friendly `opacity` and `transform` (plus Radix `--radix-collapsible-content-height` on accordions and `width` on sidebar toggle with `transition-none` while dragging).
- **Durations (`tokens.css`):**
  - Immediate hover/feedback: `100ms` (`--duration-fast`)
  - Standard transitions: `160ms` (`--duration-normal`)
  - Overlays, drawer exit, accordions: `220ms` (`--duration-medium` / `--duration-overlay`)
  - Drawer enter / complex transitions: `320ms` (`--duration-slow` / `--duration-complex`)
  - Ambient auth background motion: `5s`–`10s`
- **Easing:** `--ease-enter: cubic-bezier(0.16, 1, 0.3, 1)`, `--ease-exit: cubic-bezier(0.4, 0, 1, 1)`, `--ease-standard: cubic-bezier(0.2, 0, 0, 1)`.
- Always respect `prefers-reduced-motion: reduce` and `:root[data-motion='reduce']`. Pause nonessential animations when hidden.
- Drawer/Sheet animations must cover both `[data-state='open']` and `[data-state='closed']`, including backdrop fade and `pointer-events: none` during exit.
