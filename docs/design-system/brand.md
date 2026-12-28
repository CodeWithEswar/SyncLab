# Brand Identity

- **Product:** SyncLab
- **Wordmark:** `synclab.`
- **Tagline:** _Break the network. Trust the data._

## Logo System

The geometric mark depicts three independent replica nodes converging into a central synchronization hub inside a restrained rounded square frame.

Exported from `@synclab/ui` (and `@synclab/ui/brand`):

- `<SyncLabMark size variant label />` — compact geometric icon (legible down to 16px)
- `<SyncLabWordmark variant />` — typographic `synclab.` wordmark
- `<SyncLabLogo size variant compact />` — horizontal lockup (or compact mark mode)

Variants: `default`, `monochrome`, `light`, `dark`.

Static SVG assets in `apps/web/public/`:

- `favicon.svg` (32×32)
- `icon.svg` (128×128)

Do not duplicate raw brand SVG markup inside feature screens; always import from `@synclab/ui`.
