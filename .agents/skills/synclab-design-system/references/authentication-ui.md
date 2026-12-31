# Authentication UI

- **Layout:** Centered single card (not split-screen), `max-w-[27rem]` (`~432px`), `24px` (`--radius-xxl`) radius, `p-5 sm:p-8` padding.
- **Brand:** Existing SyncLab monochrome logo tile, Inter headings (`Welcome to SyncLab`), concise `text-balance` subtitle.
- **Actions:** Full-width `36px`-radius (`rounded-[2.25rem]`) buttons — **Continue with Google** (semantic `--card`, `--foreground`, `--border-strong`, official multi-color Google “G” mark preserved) and **Continue as guest** (matching tokens and `terminal` icon). `>= 48px` (`min-h-12`) height.
- **Privacy Note:** Concentric `16px` (`--radius-xl`) inset box on `--sidebar` surface with `shield` icon and `text-pretty` description.
- **Background Extension (SyncLab-specific, `UI-030`):** Restrained animated technical grid and original SVG convergence nodes honoring `prefers-reduced-motion` and `:root[data-motion='reduce']`.
- **Header & Footer:** `< Back to website`, compact dropdown `ThemeSwitcher`, and `Documentation · Help & support` footer with comfortable vertical breathing room on `320px+` mobile screens.
- **Security:** Preserve Google OAuth PKCE, safe `returnTo` validation (`sanitizeReturnPath`), guest isolation, and session restoration states.
