# SyncLab — Responsive Design Governance

- Validate widths from `320px` through `2560px`, plus short laptop heights and landscape mobile.
- Marketing prose & cards cap at `1200px` (`max-w-[1200px]`; `1480px` permitted for the 3-column editorial hero shell).
- Protected workspace (`ApplicationShell`) uses full viewport width with independent content scrolling — never restricted to `1200px`.
- Mobile uses dedicated single-column editorial stacking (never scaled-down desktop layouts), hamburger `Sheet` navigation, and `min-w-0` / `overflow-x-clip` bounds.
- Scrollbars use thin responsive arrow-free Graphite styling (`packages/ui/src/styles/scrollbars.css`: `6px` desktop / `4px` mobile & touch).
