# Colors and Themes

- Use the single existing `ThemeProvider` (`packages/ui/src/providers/ThemeProvider.tsx`) supporting `light`, `dark`, and `system` (`Auto`).
- **Light theme (Expo reference):** `#ffffff` canvas, `#f8f9fa` soft canvas, `#eef2f7` ice-blue hero wash, `#1c2024` single primary ink/CTA/dark surface, `#60646c` body copy, `#e5e7eb` hairline, `#2563eb` functional blue focus/outline, `#eff6ff` selected tint.
- **Dark theme (Phase 40-R8 zinc & black):** `#09090b` canvas, `#0c0c0e` sidebar/top nav, `#18181b` card/popover, `#27272a` elevated/border, `#3f3f46` strong border/input, `#fafafa` foreground/primary, `#a1a1aa` muted copy, `#94949e` AA subtle copy, `#71717a` placeholder/decorative, `#3b82f6` interactive outline, `#60a5fa` focus ring, `#172554` selected surface.
- **Semantic status colors** must always include a text label (never color alone):
  - Success: `#4ade80` / `#052e16` dark (`#166534` / `#f0fdf4` light)
  - Warning: `#fbbf24` / `#29200e` dark (`#9a3f07` / `#fff7ed` light)
  - Danger / Error: `#f87171` / `#2a1215` dark (`#b91c1c` / `#fef2f2` light)
  - Info / Selected: `#93c5fd` / `#172554` dark (`#1d4ed8` / `#eff6ff` light)
  - New / Announcement chip: `#f0fdf4` / `#16a34a` (reserved for announcement/new signals only)
- **Inline links:** `#1c2024` in light mode with hover underline; `#93c5fd` in dark mode for clear contrast.
- **No decorative splashes:** Avoid gradients on buttons, neon glows, or unrelated accent colors.
