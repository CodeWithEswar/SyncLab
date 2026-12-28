# Color Tokens & Semantic Contrast

Graphite uses monochrome black/zinc surfaces with restrained semantic colors reserved strictly for actual system states. All tokens live in `packages/ui/src/styles/tokens.css` (and typed mirrors in `@synclab/ui/tokens`).

## Dark Theme (Default)

| Token                    | Value     | Role                                                           |
| :----------------------- | :-------- | :------------------------------------------------------------- |
| `--background`           | `#09090b` | Page canvas                                                    |
| `--sidebar`              | `#111113` | Secondary rails & panel headers                                |
| `--surface`              | `#18181b` | Cards, panels, dialogs                                         |
| `--surface-elevated`     | `#27272a` | Active tabs, elevated controls                                 |
| `--surface-hover`        | `#202024` | Interactive hover surface                                      |
| `--border`               | `#27272a` | Subtle structural divider                                      |
| `--border-strong`        | `#3f3f46` | Control borders & emphasis                                     |
| `--foreground`           | `#fafafa` | Primary ink                                                    |
| `--foreground-secondary` | `#d4d4d8` | Body copy                                                      |
| `--foreground-muted`     | `#a1a1aa` | Secondary labels                                               |
| `--foreground-subtle`    | `#8f8f99` | Tuned from `#71717a` to meet WCAG AA contrast on dark surfaces |

## Light Theme

Enabled via `[data-theme="light"]`, using identical semantic token names (`--background: #fafafa`, `--surface: #ffffff`, `--foreground: #09090b`, `--foreground-subtle: #62626c`).

## Semantic & Sync States

- Semantic families: `success`, `warning`, `danger`, `information`, `neutral`, `conflict` — each provides base, `-foreground`, `-bg`, and `-border` tokens.
- Synchronization state mappings (`SYNC_STATE_META`) cover all 13 states: `connected`, `disconnected`, `idle`, `synchronizing`, `pending`, `acknowledged`, `conflict`, `retrying`, `recovering`, `failed`, `paused`, `converged`, `diverged`.
