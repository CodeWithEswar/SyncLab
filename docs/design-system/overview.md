# SyncLab Design System Overview (Graphite 01)

`@synclab/ui` is the single shared component and design-token system for SyncLab. All future screens, studios, inspectors, and developer tools must consume `@synclab/ui` rather than inventing independent styles or competing component libraries.

## Documentation Index

- [Brand identity & logo](./brand.md)
- [Color tokens & contrast](./color-tokens.md)
- [Typography (Geist Sans & Mono)](./typography.md)
- [Spacing, heights & layout tokens](./spacing.md)
- [Component inventory & APIs](./components.md)
- [Responsive layout patterns](./responsive-layouts.md)
- [Motion system](./motion.md)
- [Accessibility (WCAG 2.2 AA target)](./accessibility.md)
- [Contribution guide](./contribution-guide.md)

## Quick Usage

```css
/* apps/web/src/styles.css */
@import 'tailwindcss';
@source '../../../packages/ui/src';
@import '@synclab/ui/styles.css';
```

Wrap the root application with `ThemeProvider`, `MotionProvider`, `TooltipProvider`, and `ToastProvider` once.

## Component Laboratory

In local development (`pnpm dev`), open `/dev/design-system` to inspect all 22 interactive component sections. The laboratory is dynamically imported solely when `import.meta.env.DEV` is `true` and is statically excluded from production builds.

## Known Limitations

- Automated jsdom `axe-core` tests disable visual `color-contrast` computation; live browser contrast and screen-reader verification remain recommended before public releases.
- Monaco Editor integration is deferred until an actual code-editing phase requires it.
