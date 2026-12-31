# Component Governance

Reuse `@synclab/ui` (shadcn/ui + Radix primitives). Never re-implement primitives inside feature pages.

## Button

- **Primary:** `--primary` fill, `--primary-foreground` text, `36px` radius (`--radius-button`), clear action label.
- **Outline:** Transparent background, functional blue border (`--interactive-outline`), accessible blue foreground (`--interactive-foreground`), `36px` radius. Neutral card/header buttons override explicitly with zinc/hairline borders.
- **Compact / Icon-only / Ghost / Destructive / Link:** Explicit variants preserving dimensions during `loading` state and preventing duplicate submissions.
- **Dense toolbars / table controls:** Use explicit compact variants (`8px`–`12px`) rather than oversized marketing padding.

## Badges

- Compact engineering status badges via `Badge`: `sm`/`compact` (`4px` radius, `18px` min-height), `md`/`default` (`6px` radius, `22px` min-height), `lg` (`8px` radius, `26px` min-height). Marketing announcement pills opt in via `pill`.
- See [`badge-system.md`](./badge-system.md) for all 14 semantic variants.

## Form Controls

- Standard height `40px` (`--control-lg`), `36px` radius where matching Expo form language; compact `32px`/`36px` inside dense engineering toolbars.
- Near-black input surface in dark mode, `--control-border` (`#3f3f46`), blue focus outline (`--interactive-outline` / `--ring`), semantic red invalid state.
- Always pair inputs with visible `<FieldLabel>` and accessible error associations.

## Cards, Tables & Overlays

- Standard/marketing/auth/modal cards: `24px` (`--radius-xxl`) radius with neutral zinc border (`#27272a` dark, `#e5e7eb` light).
- Dense engineering panels: flat hairline panels (`12px` or `16px`) avoiding unnecessary nested cards (`UI-025`).
- Tables: zinc-900 header, hairline row separators, medium semantic badges, `tabular-nums`, independent horizontal scrolling.
- Dialogs: `24px` radius, `scrollbar-premium`, circular close button, focus return, Escape dismissal.
- Dropdowns: `12px` standard menus (`24px` card-style dropdowns with `16px` concentric inner items where paired with `36px` CTA), `modal={false}` by default.
