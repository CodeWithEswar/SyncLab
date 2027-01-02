# ADR 0122 • Design System articles

Accepted for the development web portal. The public documentation already provides a React MDX component map, navigation and article chrome. It has no file compiler. Use the approved official MDX Vite plugin for trusted repository articles and the same React components in both shells. Keep the public route independent of application state. Mount the existing development URL alongside public documentation in the standalone DocsLayout. Leave the application runtime, status bar and workspace navigation outside this route.

## Implementation plan

1. Derive public symbols, feature ownership, prop contracts and references from the current workspace. Reject missing exports, invalid article links and incomplete coverage. Keep compound parts with their parent.
2. Load the active article and its typed examples on demand. Use local state and deterministic fixtures. Describe runtime-bound screens at their usage sites without mounting another runtime. Preserve authentication, theme storage and notification boundaries.
3. Exercise navigation, search, deep links, keyboard and narrow layouts in both themes. Check MDX compilation, component tests, package boundaries and production exclusion.

The compiler adds development dependencies and the TypeScript audit costs time during development. This avoids another renderer, a manually maintained API mirror and any runtime evaluation of supplied markup. No changes to service contracts, databases or production visibility are in scope.
