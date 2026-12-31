# Typography

- **Primary Sans:** `Inter Variable`, `Inter`, `-apple-system`, `system-ui`, `sans-serif`.
- **Technical / Code:** `JetBrains Mono Variable`, `JetBrains Mono`, `ui-monospace`, `SFMono-Regular`, `Menlo`, `Monaco`, `Consolas`, `monospace`.
- **Weights:** `700` for display headings, strong emphasis, and CTAs; `400` for body copy, navigation links, and captions. Avoid arbitrary intermediate weights (`500`, `600`, `800`) on new display headings.
- **Numerals:** Apply `tabular-nums` on every engineering metric, timestamp, badge count, latency value, and table numeric column.
- **Case:** Sentence-case for all headlines; uppercase only for small metadata labels (`11px`–`12px` with subtle tracking).

## Scale

| Token | Desktop Size | Weight | Line Height | Tracking | Responsive Guidance |
| :--- | :--- | :---: | :---: | :---: | :--- |
| `display-xl` | `64px` | `700` | `70.4px` | `-3px` | `clamp(2.25rem, 6vw, 4rem)` |
| `display-lg` | `48px` | `700` | `57.6px` | `-2px` | `clamp(1.875rem, 4.5vw, 3rem)` |
| `display-md` | `32px` | `700` | `38.4px` | `-1px` | `clamp(1.5rem, 3vw, 2rem)` |
| `display-sm` | `24px` | `700` | `28.8px` | `-0.5px` | `1.25rem`–`1.5rem` |
| `body-lg` | `18px` | `400` | `25.2px` | `0` | Lead copy |
| `body-md` | `16px` | `400` | `22.4px` | `0` | Default paragraph |
| `body-sm` | `14px` | `400` | `19.6px` | `0` | Nav links, table cells, compact copy |
| `caption` | `12px` | `400` | `19.2px` | `0` | Metadata, fine print |
| `code` | `13px` | `400` | `20px` | `0` | Code blocks & inline snippets |
| `button-md` / `button-lg` | `14px` / `16px` | `700` | `19.6px` / `22.4px` | `0` | Never wrap awkwardly |
