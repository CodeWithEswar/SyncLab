# SyncLab — Public Header Audit Checklist

- [ ] Header height is `64px–72px` (`h-16`) aligned to the same `max-w-[1480px]` container grid as the hero.
- [ ] Brand mark reuses actual `SyncLabLogo` / `SyncLabMark` from `@synclab/ui`.
- [ ] Compact editorial dropdowns for **Product**, **Solutions**, and **Developers** plus direct **Docs** link — no oversized pill wrapper or cluttered cards.
- [ ] Every dropdown item uses a unique, semantically matched Hugeicon, title, and concise one-line description.
- [ ] GitHub link uses `github` mark + external arrow and displays **zero** fabricated star counts.
- [ ] Authentication-aware actions avoid flashing `Sign in` while `status === 'initializing'`.
- [ ] Non-modal dropdowns (`modal={false}`) never set `data-scroll-locked` on `document.body`.
- [ ] Mobile navigation uses accessible `Sheet` with collapsible groups, actual auth actions, auto-close on navigation, and touch-friendly targets.
- [ ] Header transitions subtly from hero-integrated to solid surface + hairline border on scroll.
- [ ] Zero console errors, clipped items, or horizontal overflow across `320px–2560px`.
