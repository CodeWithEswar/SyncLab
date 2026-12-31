# Code Blocks & Technical Surfaces

- Reuse `@synclab/ui` code components backed by Shiki (`CodeBlock`, `CodeTabs`, `CodeWorkspace`, `DiffBlock`, `JsonViewer`, `TerminalBlock`, `ApiRequestBlock`, lazy Monaco `CodeEditor`).
- Surface: near-black `--surface-dark` / `#1c2024` technical surface (dark syntax default in both themes, optional explicit light syntax).
- Typography: JetBrains Mono / system monospace, `13px`, `20px` line height, `tabular-nums`.
- Radius: `24px` (`--radius-xxl`) for standalone marketing code blocks; compact embedded variants (`12px`–`16px`) inside dense studios.
- Include language icon, filename header, safe copy action, optional line numbers, highlighted lines, and independent horizontal scrolling.
- Render safely via JSX tokens — never `dangerouslySetInnerHTML` with untrusted content.
