# Frontend Audit Checklist

- [ ] Follows Graphite design system (monochrome black/zinc, Geist Sans/Mono, restrained semantic colors).
- [ ] No emojis as production UI icons (Hugeicons used), no excessive gradients/glows/card clutter.
- [ ] Shared tokens and reusable components used; no business logic inside view components.
- [ ] Loading, empty, error, disabled, and success states implemented with actionable messages.
- [ ] No inert buttons, fake stats, duplicate submissions, or unnecessary `useEffect` derived state.
- [ ] Responsive across mobile, tablet, laptop, and desktop with `min-width: 0` and no page-level overflow.
- [ ] Tables, logs, and editors scroll independently inside bounded containers.
- [ ] Keyboard navigation, visible focus, `Escape` dismissal, focus restoration, and reduced-motion verified.
- [ ] Sufficient contrast, semantic HTML, accessible names, non-color state cues, and chart/canvas alternatives.
- [ ] React Strict Mode causes no duplicate engines, listeners, or workers.
- [ ] Selective Zustand subscriptions; remote state managed by TanStack Query without duplicating authority.
