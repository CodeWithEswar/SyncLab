# SyncLab — Component Governance

- Reuse existing `@synclab/ui` (Radix + Tailwind + CVA) primitives exclusively — never introduce competing component libraries.
- Buttons & inputs: `8px` radius (`--radius-md`), pure black primary fill (`#000000`) in light theme.
- Cards & code blocks: `12px` radius (`--radius-lg`), `1px` hairline border (`--border` / `--border-strong`), single restrained hover shadow (`0 4px 12px rgb(0 0 0 / 0.04)`).
- Badges & avatars: pill radius (`--radius-pill`).
- Inline links: `--text-link` (`#0d74ce`) reserved strictly for inline body copy — never on CTAs.
- Overlays (`DropdownMenu`, `Popover`, `Select`): keep non-modal (`modal={false}`) where non-blocking to prevent shell/viewport shift (`SCROLL-003`).
- Code surfaces: Shiki (`CodeBlock`, `TerminalBlock`, `DiffBlock`, `JsonViewer`, `ApiRequestBlock`) in JetBrains Mono with `12px` radius; Monaco strictly lazy-loaded for editing.
