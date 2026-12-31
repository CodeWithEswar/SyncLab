# SyncLab — Hero Animation Audit Checklist

- [ ] Central hero tile renders the actual `SyncLabMark` / `HeroBrandMark` cleanly with zero distortion or overlap.
- [ ] Radial network geometry is generated deterministically from a fixed seed (`80–140` edges desktop, reduced density mobile).
- [ ] Animation cycles smoothly through Connected → Partition → Pending → Recovery → Convergence and is clearly labeled illustrative.
- [ ] `prefers-reduced-motion` renders a static polished fallback and stops animation timers.
- [ ] `IntersectionObserver` and `document.visibilitychange` pause timers when off-screen or hidden.
- [ ] Decorative SVG geometry is hidden from the accessibility tree (single `role="img"` container with clear `aria-label`).
- [ ] Optional pointer proximity highlight is bounded and skipped on touch/coarse pointers and reduced-motion.
- [ ] Hero reserves explicit container aspect/dimensions to prevent CLS.
- [ ] Zero Three.js/WebGL/React Flow/Monaco/SQLite bundles loaded on the initial hero view.
