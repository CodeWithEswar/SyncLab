# ADR-0013: Motion Architecture with Reduced-Motion Enforcement

- **Status:** Accepted
- **Date:** 2026-12-28
- **Deciders:** SyncLab Engineering
- **Scope:** `packages/ui/src/foundations/motion/`, `MotionProvider`

## Context

Motion should communicate state transitions without slowing down technical workflows or triggering vestibular discomfort.

## Decision

Use CSS transitions for simple hover/focus interactions and **Framer Motion** presets solely for meaningful state entrances, toasts, drawers, and dialogs. Wrap the app globally in `<MotionConfig reducedMotion="user">` alongside a CSS `@media (prefers-reduced-motion: reduce)` safeguard.

## Alternatives Considered

1. **Framer Motion on every element:** Unnecessary bundle and rendering overhead.
2. **No motion system:** Abrupt toast/drawer appearances and inconsistent timings across phases.

## Consequences & Trade-Offs

- **Positive:** Consistent timing/easing tokens and automatic OS reduced-motion respect.
- **Negative / Risks:** Adds Framer Motion to client bundle (tracked in Phase 02 build metrics).

## Verification Plan

Verified in `MotionProvider` usage, `tokens.css` reduced-motion media rule, and bundle measurement.
