# Topology Studio refinement

Local implementation and verification. Full project acceptance remains open.

## Audit and decisions

The original fixed 460px canvas lost 320px to an empty inspector. Fit ran before reliable sizing. Manual mode gave unsaved nodes the same origin, drag previews were ignored, and history omitted the algorithm. Public API reachability and realtime were hardcoded and the database inherited HTTP health.

React Flow 13.1.0 now uses fixed 230 × 112 cards, explicit endpoint geometry, measured container bounds and a contextual resizable inspector or Sheet. Graphite controls, Hugeicons, DeviceArtwork, Select, Popover, menus, Tooltip, Dialog and Table reuse the existing shell and theme tokens. See the [controls and guarantees](../architecture/network-topology-engine.md).

**P2 resolved.** During dragging, automatic edge panning shifted the viewport. Replacing controlled nodes without retaining dimensions and handle bounds caused the wires to disappear in 39 of 63 sampled frames. DragSurface now isolates preview positions, preserves the other nodes, disables automatic pan and commits grouped positions at drag end. A repeat Chromium run saw all three paths in all 89 frames, 40 distinct moving path geometries, one viewport transform and zero backward jumps. This is a local regression check, not a frame-rate benchmark.

## Evidence and ownership

The project registry supplies identity, device profile, runtime, transport, ledger and lab queue. The inspector reads push duration, conflict count from the last push, collection, cursor and inventory comparison. The bounded console consumes registry lifecycle events and current-generation lab runs. Recent history is capped at 150, with pause, clear and drop counts. The inspector links to related studios. Independent scenario, benchmark, dataset and conflict studio results have no new joined stream. Public probes remain distinct from lab runs. No animation claims a public request.

The layout GET returns an empty list and POST returns 503. The SQL policy is workspace-oriented. No database writes or migrations were added. Browser preferences are versioned, validated and keyed by account, workspace and project. They provide no cross-browser sync or concurrent editing guarantee. The existing device registry and permissions remain the operational boundary. Local isolation uses the runtime manager and existing local activity and checkpoint paths. Notification review found no new authoritative event. No canvas interaction creates a backend audit event or notification.

## Verification

| Gate                              | Result         | Evidence                                                                                                                                                                                                                                                                    |
| --------------------------------- | -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local quality checks              | PASS           | Targeted Prettier and package ESLint checks, web typecheck, UI/core/algorithm builds and web production build passed. Vite emitted bundle size, circular export and annotation warnings.                                                                                    |
| Targeted Vitest                   | PASS           | Algorithms 3, core 3, Fastify topology 1, SQLite topology 1, web playground 1 including axe with color contrast excluded. Used pnpm exec vitest run with topology filters in each package. jsdom required an SVG text measurement stub and reported missing canvas context. |
| Browser drag                      | PASS           | Run node scripts/check-topology-drag.cjs with playwright-core available to Node, Chromium via CHROMIUM_PATH and a guest Vite server on 127.0.0.1 port 5198. Also exercised inspector, undo, redo, expanded mode and Escape.                                                 |
| Responsive smoke                  | PASS           | Guest Chromium document width matched 320, 360, 375, 390, 430, 768, 1024, 1280, 1440, 1920 and 2560. Drag coordinates matched after reload. Narrow layouts prioritize readability with Fit all available.                                                                   |
| Live integration and RLS          | BLOCKED        | No authenticated test project used. Local monitoring requests from the test origin failed CORS. Live monitoring, revocation, concurrent storage, remote notifications and the full multi-studio workflow remain unverified.                                                 |
| Complete visual and device matrix | BLOCKED        | Dark desktop and narrow viewport sampled. Physical gestures, light/system themes, all sidebar combinations and large graph performance remain unverified.                                                                                                                   |
| Schema migration                  | NOT APPLICABLE | No schema changes.                                                                                                                                                                                                                                                          |

[Desktop](./topology-desktop.png) · [After dragging](./topology-wires.png) · [Mobile with restored manual layout](./topology-mobile.png)
