# SyncLab — Technical Data Rendering Reference

Standards for `TerminalBlock`, `DiffBlock`, `JsonViewer`, and `ApiRequestBlock` (`CODE-010`–`CODE-015`, `CODE-017`).

- **Terminal blocks:** Sanitize ANSI/CSI escape sequences before rendering. Display commands, stdout, stderr, exit status, and duration distinctly. Copy command and copy output are separate actions. Clearly badge illustrative sessions.
- **Diff blocks:** Provide unified and split views with original/modified line numbers, explicit `+`/`−` accessible indicators, change counts (`+N −M`), and separate Copy Original / Copy Modified actions. Bound maximum diff input size cleanly.
- **JSON inspector:** Render expandable trees with search, collapsed counts, safe `Expand all`/`Collapse all` caps, JSON Pointer (`RFC 6901`) paths, and distinct `null`, `missing`, and `[REDACTED]` indicators. Preserve big-integer strings verbatim without unsafe numeric coercion.
- **API request/response blocks:** Redact `authorization`, `cookie`, `set-cookie`, `token`, `secret`, `password`, and `apikey` fields by default unless explicitly authorized and non-sensitive.
