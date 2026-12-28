# SyncLab — Code Presentation Audit Checklist

- [ ] Read-only code uses centralized `@synclab/ui` Shiki highlighter (`createJavaScriptRegexEngine`, zero `dangerouslySetInnerHTML`).
- [ ] Both Graphite Dark (`#0d0d10`) and Graphite Light (`#f8f8fa`) syntax themes match `ThemeProvider`.
- [ ] Language aliases map cleanly to canonical IDs with plain-text fallback for unsupported/oversized files.
- [ ] Copy excludes visual line numbers and decorative diff markers while preserving exact original whitespace.
- [ ] Line highlighting, word highlighting, wrap toggle, download filename validation, collapsible long code, and expanded `Dialog` work cleanly.
- [ ] `TerminalBlock` strips ANSI escape sequences and separates Copy Command from Copy Output.
- [ ] `DiffBlock` provides unified/split views with non-color `+`/`−` indicators and Copy Original/Modified.
- [ ] `JsonViewer` enforces depth/node bounds, preserves large integer strings, supports search & JSON Pointer copy, and redacts sensitive keys.
- [ ] Code containers enforce `min-width: 0` with zero page-level horizontal overflow from `320px` to desktop.
- [ ] `axe-core`, security check (`check:security`), performance check (`check:perf`), and unit tests pass.
