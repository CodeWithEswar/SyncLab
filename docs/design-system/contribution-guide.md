# Design System Contribution Guide

1. Reuse existing `@synclab/ui` components and CSS custom properties before introducing new ones.
2. Import Hugeicons individually from `@hugeicons/core-free-icons/<IconName>` and register in `packages/ui/src/icons/index.tsx`.
3. Never use `dangerouslySetInnerHTML`, emojis as production UI icons, raw hardcoded hex values in feature screens, or server-only imports in `packages/ui`.
4. Ensure every new interactive component ships with keyboard support, accessible labels, reduced-motion safety, Vitest tests, and a demonstration inside `apps/web/src/dev/DesignSystemLab.tsx`.
5. Run `pnpm -r build`, `pnpm -r typecheck`, `pnpm -r lint`, `pnpm -r test`, `pnpm check:boundaries`, and `pnpm format:check` before opening a PR or committing.
