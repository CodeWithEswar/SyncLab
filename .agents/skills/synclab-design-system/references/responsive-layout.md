# Responsive Layout

Verify layouts at: `320px`, `375px`, `390px`, `430px`, `768px`, `1024px`, `1280px`, `1440px`, `1920px`, `2560px`, plus mobile landscape, short heights (`<= 640px`), and `200%` browser zoom.

- **Mobile Drawers:** Always close automatically via `matchMedia` when resizing past the desktop breakpoint (`768px` for `Sidebar`, `1024px` for `PublicHeader` & `WorkspaceLayout`) and hide portaled overlay/content at desktop widths to prevent stuck scroll locks or focus traps.
- **No Horizontal Overflow:** Never let tables, code blocks, or long strings widen the page; give containers `min-w-0` and independent `overflow-x-auto`.
- **Wrapping:** Use `flex-wrap`, `text-balance` on short subtitles, `text-pretty` on notes, and `whitespace-nowrap` on compact badges/shortcuts that must stay single-line.
- **Touch Targets:** Keep primary mobile actions `>= 44px` (`min-h-11` / `min-h-12`).
