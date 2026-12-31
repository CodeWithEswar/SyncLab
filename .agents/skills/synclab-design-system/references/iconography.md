# Iconography

- **Library:** Exclusively `@hugeicons/react` + `@hugeicons/core-free-icons` via centralized tree-shaken registry `packages/ui/src/icons/index.tsx` (`Icon`). Never mix competing icon libraries.
- **Size Scale:**
  - Inline metadata: `14px`
  - Compact controls / dropdown rows / inputs: `16px`
  - Sidebar navigation: `18px`–`20px` (or `15px`–`16px` in compact rails)
  - Standard actions: `20px`
  - Feature illustrations: `24px+`
- **Semantic Mapping:**
  - Sign in: `signIn` (`Login01Icon`) — never `shield`
  - Sign out: `signOut` (`Logout01Icon`) — never `arrowLeft`
  - Auto theme: `themeAuto` (`MoonEclipseIcon`)
  - Resize grip: `gripVertical` (`DragDropVerticalIcon`)
  - Overview: `dashboard`, Workspaces: `layers`, Devices: `device`, Security: `shield`, Settings: `settings`, Conflicts: `conflict`, Recovery: `recovery`, Time Machine: `replay`, Benchmarks: `speed`.
- **Accessibility:** Decorative icons paired with text stay `aria-hidden="true"`. Standalone icon-only buttons require explicit `aria-label`.
