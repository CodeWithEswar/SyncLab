# Overlay and Scrollbar Architecture

- **Non-blocking menus:** `DropdownMenu` defaults to `modal={false}` so Radix/react-remove-scroll never locks `document.body` or shifts shell width.
- **Modal overlays:** Accessible focus trap, `Escape` dismissal, focus restoration, safe-area inset padding, internal body scroll (`overscroll-contain`).
- **Scrollbars:** Reuse centralized `scrollbar-premium` and `scrollbar-auto-hide` (`packages/ui/src/styles/scrollbars.css`) supporting Chromium/WebKit and Firefox. Dark thumb `#3f3f46` (zinc-700), hover `#52525b` (zinc-600), transparent track. Never leave chunky native scrollbars inside dark `24px` dialogs like `CommandPalette`.
- **Concentric nesting:** Outer radius − padding = inner radius (`24px` card with `p-2` `8px` → `16px` inner card/items).
