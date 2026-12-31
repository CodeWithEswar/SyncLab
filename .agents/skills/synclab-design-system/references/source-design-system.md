---
version: alpha
name: Expo Design System
description: "Expo is a React Native platform brand whose surface reads as clean-room developer confidence: near-white canvas washed in a soft ice-blue atmospheric gradient, a single near-black ink as the only chromatic anchor, and Inter as the sole typeface at every scale. The hero headline tracks aggressively negative at -3px and weighs in at 700 — heavy enough to communicate authority without resorting to a decorative typeface. CTAs are distinctively rounded at 36px — neither a pill nor a rectangle, but a confident large-radius button that reads as approachable and modern. Cards sit at 24px radius with a two-stop soft shadow that lifts them just barely off the canvas. The atmospheric ice-blue gradient behind the hero is the entire decorative system: there are no gradients on buttons, no accent splashes, no illustrative fills. The brand is surgical — one ink, one background, one font, one gradient backdrop."
colors:
  primary: "#1c2024"
  on-primary: "#ffffff"
  ink: "#1c2024"
  body: "#60646c"
  mute: "#8b8d98"
  hairline: "#e5e7eb"
  canvas: "#ffffff"
  canvas-soft: "#f8f9fa"
  canvas-blue-wash: "#eef2f7"
  link: "#1c2024"
  success: "#30a46c"
  success-soft: "#d6f0e0"
  error: "#e5484d"
  error-soft: "#fce8e8"
  warning: "#f76b15"
  warning-soft: "#ffe8d6"
  new-badge-bg: "#f0fdf4"
  new-badge-text: "#16a34a"
  on-dark: "#ffffff"
  dark-surface: "#1c2024"
typography:
  display-xl:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 64px
    fontWeight: 700
    lineHeight: 70.4px
    letterSpacing: -3px
  display-lg:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 48px
    fontWeight: 700
    lineHeight: 57.6px
    letterSpacing: -2px
  display-md:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38.4px
    letterSpacing: -1px
  display-sm:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 24px
    fontWeight: 700
    lineHeight: 28.8px
    letterSpacing: -0.5px
  body-lg:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 18px
    fontWeight: 400
    lineHeight: 25.2px
  body-md:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 16px
    fontWeight: 400
    lineHeight: 22.4px
  body-md-strong:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22.4px
  body-sm:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 14px
    fontWeight: 400
    lineHeight: 19.6px
  body-sm-strong:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 14px
    fontWeight: 700
    lineHeight: 19.6px
  caption:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 12px
    fontWeight: 400
    lineHeight: 19.2px
  caption-strong:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 12px
    fontWeight: 700
    lineHeight: 19.2px
  code:
    fontFamily: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace
    fontSize: 13px
    fontWeight: 400
    lineHeight: 20px
  button-md:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 14px
    fontWeight: 700
    lineHeight: 19.6px
  button-lg:
    fontFamily: Inter, -apple-system, system-ui, sans-serif
    fontSize: 16px
    fontWeight: 700
    lineHeight: 22.4px
rounded:
  none: 0px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  card: 24px
  button: 36px
  pill: 24px
  full: 9999px
spacing:
  xxs: 4px
  xs: 8px
  sm: 12px
  md: 16px
  lg: 24px
  xl: 32px
  2xl: 40px
  3xl: 48px
  4xl: 96px
  5xl: 144px
components:
  nav-bar:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    height: 60px
    padding: "{spacing.xs} {spacing.xl}"
  nav-link:
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    padding: "{spacing.xs} {spacing.sm}"
  nav-cta-login:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    borderColor: "{colors.hairline}"
    typography: "{typography.button-md}"
    rounded: "{rounded.button}"
    padding: "{spacing.xs} {spacing.md}"
  nav-cta-signup:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button-md}"
    rounded: "{rounded.button}"
    padding: "{spacing.xs} {spacing.md}"
  nav-github-count:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    padding: "{spacing.xs} {spacing.sm}"
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    typography: "{typography.button-lg}"
    rounded: "{rounded.button}"
    padding: "{spacing.md} {spacing.xl}"
  button-secondary:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    borderColor: "{colors.hairline}"
    typography: "{typography.button-lg}"
    rounded: "{rounded.button}"
    padding: "{spacing.md} {spacing.xl}"
  hero-band:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.display-xl}"
    padding: "{spacing.5xl} {spacing.lg}"
  hero-announcement-badge:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.full}"
    padding: "{spacing.xxs} {spacing.sm}"
    borderColor: "{colors.hairline}"
  hero-announcement-new-chip:
    backgroundColor: "{colors.new-badge-bg}"
    textColor: "{colors.new-badge-text}"
    typography: "{typography.caption-strong}"
    rounded: "{rounded.full}"
    padding: "{spacing.xxs} {spacing.xs}"
  card-marketing:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
    rounded: "{rounded.card}"
    padding: "{spacing.lg}"
    shadow: 0px 3px 6px rgba(0,0,0,0.08), 0px 2px 4px rgba(0,0,0,0.07)
  card-feature:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.body-md}"
    rounded: "{rounded.card}"
    padding: "{spacing.xl}"
    shadow: 0px 3px 6px rgba(0,0,0,0.08), 0px 2px 4px rgba(0,0,0,0.07)
  card-dark:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.on-dark}"
    typography: "{typography.body-md}"
    rounded: "{rounded.card}"
    padding: "{spacing.xl}"
  code-block:
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.on-dark}"
    typography: "{typography.code}"
    rounded: "{rounded.card}"
    padding: "{spacing.lg}"
  form-input:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    borderColor: "{colors.hairline}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.button}"
    padding: "{spacing.xs} {spacing.md}"
    height: 40px
  badge-new:
    backgroundColor: "{colors.new-badge-bg}"
    textColor: "{colors.new-badge-text}"
    typography: "{typography.caption-strong}"
    rounded: "{rounded.full}"
    padding: "{spacing.xxs} {spacing.xs}"
  link-inline:
    textColor: "{colors.link}"
    typography: "{typography.body-md}"
  enterprise-callout:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.body}"
    typography: "{typography.body-sm}"
    padding: "{spacing.md} 0"
  footer:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.body}"
    typography: "{typography.body-sm}"
    padding: "{spacing.4xl} {spacing.xl}"
  showcase-band:
    backgroundColor: "{colors.canvas-soft}"
    textColor: "{colors.ink}"
    typography: "{typography.display-md}"
    padding: "{spacing.4xl} {spacing.lg}"
  feature-section:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.display-md}"
    padding: "{spacing.4xl} {spacing.lg}"
  ex-pricing-tier:
    description: Default pricing tier card. Canvas surface with hairline border and card-level shadow.
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    borderColor: "{colors.hairline}"
    rounded: "{rounded.card}"
    padding: "{spacing.xl}"
  ex-pricing-tier-featured:
    description: Featured tier — polarity-flipped to dark-surface with on-dark text.
    backgroundColor: "{colors.dark-surface}"
    textColor: "{colors.on-dark}"
    rounded: "{rounded.card}"
    padding: "{spacing.xl}"
  ex-product-selector:
    description: Feature summary card — canvas-soft surface for what-is-included lists.
    backgroundColor: "{colors.canvas-soft}"
    rounded: "{rounded.card}"
    padding: "{spacing.lg}"
  ex-cart-drawer:
    description: Subscription summary panel — line items per add-on.
    backgroundColor: "{colors.canvas}"
    rounded: "{rounded.card}"
    padding: "{spacing.lg}"
    item-divider: "{colors.hairline}"
  ex-app-shell-row:
    description: Sidebar nav row. Active state uses primary ink as left-edge indicator.
    backgroundColor: "{colors.canvas}"
    activeIndicator: "{colors.primary}"
    rounded: "{rounded.md}"
    padding: "{spacing.xs} {spacing.sm}"
  ex-data-table-cell:
    description: Data table chrome. Header uses caption-strong; body uses body-sm.
    headerBackground: "{colors.canvas-soft}"
    headerTypography: "{typography.caption-strong}"
    bodyTypography: "{typography.body-sm}"
    cellPadding: "{spacing.xs} {spacing.md}"
    rowBorder: "{colors.hairline}"
  ex-auth-form-card:
    description: Sign-in / sign-up card. card-marketing chrome with form-input primitives inside.
    backgroundColor: "{colors.canvas}"
    rounded: "{rounded.card}"
    padding: "{spacing.xl}"
  ex-modal-card:
    description: Modal dialog surface — card-feature chrome with elevated shadow.
    backgroundColor: "{colors.canvas}"
    rounded: "{rounded.card}"
    padding: "{spacing.xl}"
  ex-empty-state-card:
    description: Empty-state illustration frame. Generous padding on canvas-soft.
    backgroundColor: "{colors.canvas-soft}"
    rounded: "{rounded.card}"
    padding: "{spacing.3xl}"
    captionTypography: "{typography.body-md}"
  ex-toast:
    description: Toast notification surface — card-marketing shape with soft shadow.
    backgroundColor: "{colors.canvas}"
    rounded: "{rounded.card}"
    padding: "{spacing.xs} {spacing.md}"
    typography: "{typography.body-sm}"
---

## Overview

Expo is a developer platform — the page reads exactly the way the product behaves: straightforward, confident, and unadorned. The surface is near-pure white with a single atmospheric ice-blue gradient wash behind the hero that dissolves gently into the canvas below. That gradient — a soft sky-blue haze fading to white — is the only decorative element. There are no background shapes, no accent colour splashes, no illustrative fills of any kind. The decoration system starts and ends with one diffuse blue backdrop.

Inter carries the entire typographic system at every scale, from the 64px hero headline to 12px captions. The brand makes no distinction between a display face and a body face; the only axis of contrast is weight (700 for display, 400 for body) and size. Display sizes are tracked aggressively at -3px, which is the brand's single strongest stylistic signal — that negative tracking at 64px gives the hero a density that reads as engineering precision rather than editorial flair.

The shape language is defined by two radii: 36px for all buttons and interactive controls, and 24px for cards. The 36px button radius is distinctive — large enough to feel modern and approachable without collapsing into a full pill. It appears consistently on every CTA, from the hero's "Get started for free" to the nav's "Sign up." Cards sit at 24px with a two-stop shadow (8% and 7% black) that is soft enough to be invisible at a casual glance but present enough to establish hierarchy. The brand never uses hard shadows or heavy elevation.

The colour palette is minimal by design: near-black ink (`#1c2024`) on white canvas, with a secondary gray (`#60646c`) for supporting copy and a faint hairline gray for borders. The only departure from this duet is the green "What's new?" badge that appears in the hero announcement strip — a functional signal, not a brand accent.

## Colors

### Surface

- **Canvas** (`{colors.canvas}` — `#ffffff`): The default page and card surface. Every marketing band and card sits on pure white.
- **Canvas Soft** (`{colors.canvas-soft}` — `#f8f9fa`): A barely-perceptible off-white for inset regions, alternate bands, and table headers. Almost indistinguishable from canvas at a glance but adds structure.
- **Canvas Blue Wash** (`{colors.canvas-blue-wash}` — `#eef2f7`): The ice-blue atmospheric tint visible in the hero backdrop gradient. Used as a gradient stop, not a solid fill.

### Text

- **Ink** (`{colors.ink}` — `#1c2024`): The single primary text colour. Every heading, body paragraph, nav link, and button label on light surfaces. Also the CTA fill.
- **Body** (`{colors.body}` — `#60646c`): Secondary text — sub-headings, supporting copy beneath section headlines, footer column body.
- **Mute** (`{colors.mute}` — `#8b8d98`): Lowest-priority text — placeholder copy, fine-print captions, disabled states.
- **On Primary / On Dark** (`{colors.on-primary}` — `#ffffff`): All text that sits on the dark `{colors.primary}` CTA surface or dark cards.

### Interactive

- **Link** (`{colors.link}` — `#1c2024`): Inline links default to ink. Differentiated by context and underline behaviour rather than hue.

### Semantic

- **Success** (`{colors.success}` — `#30a46c`) / **Success Soft** (`#d6f0e0`)
- **New Badge BG** (`#f0fdf4`) / **New Badge Text** (`#16a34a`)
- **Error** (`{colors.error}` — `#e5484d`) / **Error Soft** (`#fce8e8`)
- **Warning** (`{colors.warning}` — `#f76b15`) / **Warning Soft** (`#ffe8d6`)

### Brand

- **Primary / Dark Surface** (`#1c2024`)
- **Hairline** (`#e5e7eb`)

## Do's and Don'ts

### Do

- Use `{rounded.button}` (36px) for every interactive control — buttons, CTAs, inputs.
- Use `{rounded.card}` (24px) for every card surface. Keep card and button radii distinct.
- Set hero headlines in `{typography.display-xl}` with `-3px` letter spacing.
- Treat the ice-blue atmospheric gradient as the hero's sole decorative element — hero scale only.
- Maintain the one-ink system: `{colors.primary}` (`#1c2024`) as CTA fill, primary text, and dark-band surface.
- Use weight `700` exclusively for display and button text; `400` exclusively for body.
- Reserve the green badge palette (`#f0fdf4` / `#16a34a`) for status / announcement signals only.

### Don't

- Don't use a pill shape (full border-radius) for buttons — use 36px.
- Don't introduce a distinct link-blue colour.
- Don't add accent colours beyond the one green status badge ceiling.
- Don't reduce the hero gradient to a flat fill or a single colour.
- Don't swap card radius (`24px`) and button radius (`36px`).
- Don't set display text at weight `500` or `600`.
- Don't apply heavy drop shadows — keep stacked soft offsets at 7–8% black opacity.
