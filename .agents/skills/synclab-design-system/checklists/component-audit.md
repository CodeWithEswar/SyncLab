# Component Audit Checklist

- [ ] Reuses Radix / shadcn/ui primitive from `@synclab/ui`.
- [ ] Exported cleanly from `packages/ui/src/index.ts` (passes `pnpm check:exports`).
- [ ] Explicit, strictly typed props (no `any` or unsafe casts).
- [ ] Complete state matrix: default, hover, active, focus-visible, disabled, loading, invalid/error.
- [ ] Dimensions preserved during loading states; duplicate submissions blocked.
- [ ] Works cleanly in both light and dark themes with WCAG 2.2 AA contrast.
- [ ] Concentric border radii respected on nested containers/items.
- [ ] Unit tests and `axe-core` checks included where interactive.
