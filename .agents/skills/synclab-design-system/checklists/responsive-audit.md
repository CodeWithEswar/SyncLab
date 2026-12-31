# Responsive Audit Checklist

- [ ] Verified widths: `320px`, `375px`, `390px`, `430px`, `768px`, `1024px`, `1280px`, `1440px`, `1920px`, `2560px`.
- [ ] Verified short viewport heights (`<= 640px`) and mobile landscape.
- [ ] Verified `200%` browser zoom without clipping or overlap.
- [ ] Mobile drawers auto-close via `matchMedia` when resizing past desktop breakpoint.
- [ ] Tables and code blocks scroll horizontally inside their own container (`min-w-0`).
- [ ] Touch targets on mobile are `>= 44px`.
- [ ] No orphan word wraps (`text-balance` / `text-pretty`) or awkward button wrapping (`whitespace-nowrap` on compact pills).
