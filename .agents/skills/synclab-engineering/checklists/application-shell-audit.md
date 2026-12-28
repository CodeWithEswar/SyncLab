# SyncLab — Application Shell Audit Checklist (`SHELL-001`–`SHELL-015`)

- [ ] Browser document does not scroll inside the workspace shell; `<main>` and `<SidebarContent>` scroll independently.
- [ ] Sidebar header, sidebar footer, top toolbar, and status bar remain stationary.
- [ ] Navigation groups are categorized and collapsible, persisted in preferences, and auto-expand the active route's group.
- [ ] Each navigation item uses a semantically unique Hugeicons glyph (no generic refresh/database/shield repetition).
- [ ] Single centralized Command Palette (`Ctrl/Cmd+K`) — no duplicate search buttons in sidebar or Overview header.
- [ ] Dynamic breadcrumbs show category and route labels cleanly with `aria-current="page"` on the active leaf.
- [ ] Cards and responsive grids wrap cleanly with `min-w-0` and `whitespace-normal` (zero text bleeding across neighboring cards).
- [ ] Overview displays real `useAuth()` state, honest local engine status, and honest API reachability — zero stale `Phase 03` / `Phase 04` / `Not implemented yet` labels.
- [ ] Mobile Sheet navigation, collapsed icon rail tooltips, `axe-core`, build, typecheck, lint, and tests all pass.
