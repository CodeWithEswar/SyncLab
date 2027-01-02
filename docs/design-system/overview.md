# SyncLab Design System Overview (Graphite 01)

`@synclab/ui` is the single shared component and design-token system for SyncLab. All future screens, studios, inspectors, and developer tools must consume `@synclab/ui` rather than inventing independent styles or competing component libraries.

## Documentation Index

- [Brand identity & logo](./brand.md)
- [Color tokens & contrast](./color-tokens.md)
- [Typography](./typography.md)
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

## Design System portal

In local development, open `/dev/design-system` for the Design System. Browse foundations, search for a prop or token, and use Preview and Code to compare local examples. The portal uses the standalone documentation layout outside the application shell. Its articles and source inventory load only in development. Run `pnpm check:docs` to audit coverage.

## Known Limitations

- Automated jsdom `axe-core` tests disable visual `color-contrast` computation; live browser contrast and screen-reader verification remain recommended before public releases.
- Monaco Editor integration is deferred until an actual code-editing phase requires it.
