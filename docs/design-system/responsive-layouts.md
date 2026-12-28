# Responsive Layouts

Layout primitives enforce `min-width: 0` across flex and grid children so nested technical identifiers, JSON, and tables never cause unintended page-level horizontal overflow across `320px`, `375px`, `390px`, `768px`, `1024px`, `1280px`, `1440px`, and `1920px`.

- Use `ResponsiveGrid` (`repeat(auto-fit, minmax(min(width, 100%), 1fr))`) for fluid cards and forms.
- Use `SplitLayout` for main + side inspector views (collapses cleanly below `lg`).
- Wrap wide tables and code blocks in `Table` / `ScrollContainer` / `CodeBlock` so they scroll independently.
- `html, body` use `overflow-x: clip` (preserving sticky headers while preventing accidental horizontal scrollbars).
