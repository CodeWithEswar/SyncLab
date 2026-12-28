# Motion System

- Wrapped globally in `<MotionProvider>` (`<MotionConfig reducedMotion="user">`).
- CSS fallback media query (`@media (prefers-reduced-motion: reduce)`) flattens animation and transition durations.
- Prefer CSS transitions for simple hover/focus states; reserve Framer Motion for meaningful entrances, toasts, drawers, and layout state transitions.
- Duration tokens: `instant (0ms)`, `fast (100ms)`, `normal (160ms)`, `medium (220ms)`, `slow (320ms)`.
- Reusable variants exported from `@synclab/ui/motion`: `fade`, `subtleEntrance`, `panelExpansion`, `dialog`, `drawer`, `toast`, `listItem`.
