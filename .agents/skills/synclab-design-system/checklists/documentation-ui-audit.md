# Documentation UI Audit Checklist

- [ ] `/docs` mounts inside `DocsLayout`, completely independent of `ApplicationShell` (`DOCUI-001`).
- [ ] Public documentation requires no authentication and initializes no private workspace runtime (`DOCUI-002`, `DOCUI-015`).
- [ ] Desktop header (`60px`), left nav (`280px`), and right TOC (`248px`) stay stationary while article scrolls independently (`DOCUI-003`, `DOCUI-004`).
- [ ] Right TOC `IntersectionObserver` uses the article scroll container as `root` (`DOCUI-005`).
- [ ] **Back to top** and heading anchor links scroll the article container, not `window`.
- [ ] Legacy `/w/:workspaceSlug/p/:projectSlug/docs` redirects cleanly to `/docs` (`DOCUI-014`).
- [ ] Search dialog (`Ctrl+K`) searches only public docs content and supports keyboard nav + Escape.
- [ ] Mobile `Sheet` auto-closes at `1024px` (`DOCUI-013`).
- [ ] Badges/buttons/search/select are `9999px`; menus/panels/code blocks are `16px`; dialogs are `24px`; inline code/`Kbd` are `6px`.
- [ ] `axe-core` reports zero semantic violations on `/docs` and article pages.
- [ ] Zero fabricated package versions, public install claims, or broken links.
