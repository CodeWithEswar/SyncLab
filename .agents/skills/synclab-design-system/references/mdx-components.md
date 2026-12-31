# MDX & Documentation Components

- Reuse `@synclab/ui` primitives: `Alert`, `Badge`, `Button`, `CodeBlock`, `InlineCode`, `Panel`, `Table`, `Tabs`, `Select`, `Sheet`, `Kbd`, `Tooltip`.
- Never execute arbitrary user-uploaded MDX or dynamic `eval` in documentation pages.
- Derive SDK methods, React hooks, error codes, and algorithm demos from live workspace packages (`@synclab/sdk`, `@synclab/react`, `@synclab/algorithms`).
- Only show **Copy page** Markdown output stripped of imports, secrets, and private metadata.
- Hide unavailable actions rather than rendering broken placeholder buttons.
