# Application Shell

Applies to `apps/web/src/layouts/application-shell/ApplicationShell.tsx` and `packages/ui/src/components/layout/Sidebar.tsx`.

- **Header & Sidebar Header:** Near-black `--sidebar` (`#0c0c0e` dark), aligned `52px` (`h-[3.25rem]`) with matching bottom hairline border (`#27272a` dark).
- **Footers:** Aligned `40px` (`h-10`) bottom status bar and sidebar footer (`0.1.0-alpha.1` compact badge + `Shortcuts` button, single-line `whitespace-nowrap`).
- **Header Right Cluster:** Equal `36px` (`h-9`) height, `36px` radius (`rounded-[2.25rem]`), `--border` hairline across Search, `ThemeSwitcher` dropdown (`Auto`/`Light`/`Dark`), Help `(i)`, and Account/Guest trigger.
- **Sidebar Rows (`ex-app-shell-row`):** `12px` (`--radius-lg`) radius, `px-3 py-2`, zinc active surface (`--sidebar-accent`), inset left-edge **blue** (`--interactive-outline`) active indicator (hidden in collapsed `60px` icon rail).
- **Resize Rail:** Sibling outside `<aside>` (so `<aside>` keeps `overflow-hidden` during width collapse), slim `2px` seam highlight with centered Hugeicons dotted grip (`gripVertical`), instant tracking while dragging (`data-resizing="true"`).
- **Workspace Switcher & Account Dropdowns:** Card-style `24px` outer radius, `p-2`, `16px` concentric inset header box with subtle right-edge dot-grid shading, `36px` primary Sign in CTA with semantic `signIn` icon.
- **Scroll Ownership:** Stationary header/sidebar, independently scrollable main content, sidebar nav, and inspector panels (`min-w-0`, `min-h-0`).
- **Mobile Sheet:** `w-[min(17.5rem,84vw)] md:hidden` with smooth enter/exit transitions and `matchMedia('(min-width: 768px)')` auto-close on desktop resize.
