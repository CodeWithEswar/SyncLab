# Frontend Engineering & Graphite Design System

## Visual Standards (Graphite)

- Monochrome black and zinc surfaces with restrained semantic colors reserved for actual system states (success, warning, error, info, conflict).
- Typography: **Geist Sans** for UI text, **Geist Mono** for technical values, IDs, timestamps, and code.
- Consistent spacing, radii, elevation, and clear visual hierarchy.
- Subtle motion communicating state transitions only; respect `prefers-reduced-motion`.
- Avoid excessive gradients, glowing borders, decorative glass effects, generic AI dashboard clutter, oversized headings, redundant badges, excessive card nesting, and emojis as production interface icons (use **Hugeicons**).

## Component Architecture

- Reuse shared design tokens and existing `@synclab/ui` components before creating new ones (see [docs/design-system/overview.md](../../../../docs/design-system/overview.md)). Never build competing visual systems outside `@synclab/ui`.
- Keep domain and synchronization logic outside presentation components.
- Use composition and controlled interfaces; handle loading, empty, error, disabled, and success states completely.
- Communicate why disabled controls are unavailable. Prevent duplicate submissions and duplicate navigation.
- Never ship inert buttons, fake stats, or simulated interactions disguised as live functionality.

## Responsive Design

- Support mobile, tablet, laptop, and desktop viewports deliberately (do not merely shrink desktop layouts).
- Use flexible grid/flex layouts with `min-width: 0` on flex/grid children to prevent page-level horizontal overflow.
- Allow wide tables, logs, and code editors (Monaco) to scroll independently inside bounded containers.
- Adapt toolbars and action groups without excessive wrapping; use drawers or responsive panels where appropriate.

## Interaction & State Management

- Keyboard navigation, visible focus states, `Escape` dismissal for overlays, focus restoration on dialog close, no overlapping dialogs, confirmation for destructive actions, and actionable error messages.
- Optimistic updates only when rollback is deterministic and reliable.
- **Zustand** for appropriate shared client state (use selective subscriptions).
- **TanStack Query** for remote server state.
- Local component state for transient UI concerns.
- Never duplicate authoritative server data across stores or misuse `useEffect` for derived state.
- Ensure React Strict Mode double-invocation does not duplicate engines, listeners, or workers.
