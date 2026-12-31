# SyncLab — Icon Governance

- Use `@hugeicons/react` + `@hugeicons/core-free-icons` strictly through the centralized tree-shaken registry in [`packages/ui/src/icons/index.tsx`](../../../../packages/ui/src/icons/index.tsx).
- Never use emojis as navigation icons, never mix icon libraries, and verify exports exist before adding new mappings.
- Consistent stroke width (`1.75`), `16–20px` navigation/feature icons, `13–14px` chevrons/external arrows.
- Decorative icons omit `label` (`aria-hidden="true"`); icon-only buttons require explicit `aria-label`.
