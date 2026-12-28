# SyncLab — Protected Routing & Overlay Layout Stability Audit

- [ ] Every route in `APP_ROUTES` has an explicit `access` policy (`public`, `guest-or-authenticated`, `authenticated`, `workspace-member`, `permission-restricted`).
- [ ] `ProtectedRoute` waits for `status === 'initializing'` / `'signing-out'` before redirecting.
- [ ] `SignInPage` redirects already-authenticated users to their validated `returnTo` path (no login loop).
- [ ] `SignInPage` shows a contextual feature label derived from trusted route metadata (never untrusted URL strings).
- [ ] `sanitizeReturnPath` blocks external, protocol-relative, backslash, and callback-loop URLs.
- [ ] `packages/ui/src/styles/scrollbars.css` is imported once via `packages/ui/src/styles/index.css` with dark + light theme tokens and `forced-colors` respect.
- [ ] `DropdownMenu` defaults to `modal={false}` to prevent `react-remove-scroll` body compensation shifts while preserving keyboard nav & Escape dismissal.
- [ ] Zero prohibited `body[data-scroll-locked] { ... !important }` CSS hacks exist.
- [ ] `Dialog`, `AlertDialog`, and `Sheet` preserve full modal trapping and backdrop behavior.
- [ ] Build, typecheck, lint, `check:gates`, format check, and unit/accessibility tests pass.
