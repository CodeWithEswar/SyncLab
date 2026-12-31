# Documentation Navigation

- Single source of truth: `apps/web/src/features/docs/docs-registry.ts`.
- Desktop left sidebar: fully rounded search trigger (`Ctrl K`), soft-square (`12px`) section switcher icons (`Home`, `Guides`, `SDK`, `API`, `CLI`, `Examples`), fully rounded version selector (`Current` only — no fabricated release versions), collapsible category tree with blue left-edge active indicator, compact verified footer links.
- Mobile: accessible `Sheet` (`w-[min(18.5rem,86vw)] lg:hidden`) auto-closing via `matchMedia('(min-width: 1024px)')`.
- Prev/Next article footer links are derived directly from `DOCS_ARTICLES` order.
