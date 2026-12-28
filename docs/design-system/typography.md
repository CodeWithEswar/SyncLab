# Typography

SyncLab bundles self-hosted variable fonts via npm so **zero third-party font requests** are needed and strict CSP (`font-src 'self'`) stays intact:

- **Geist Sans** (`@fontsource-variable/geist`) — navigation, headings, forms, dialogs, labels, prose.
- **Geist Mono** (`@fontsource-variable/geist-mono`) — device IDs, operation IDs, code, JSON, logs, timestamps, versions, protocols, metrics.

## Scale (`TYPOGRAPHY_SCALE`)

- Display: `clamp(2.25rem, 4vw, 3rem)`
- Page title: `clamp(1.625rem, 2.4vw, 2rem)`
- Section title: `clamp(1.125rem, 1.5vw, 1.375rem)`
- Card title: `0.9375rem` (15px)
- Body: `0.875rem` (14px)
- Label: `0.8125rem` (13px)
- Technical / Caption: `0.75rem` (12px)

Use `.tabular-nums` (`font-variant-numeric: tabular-nums`) on metrics, counters, timestamps, byte sizes, and durations.
