# System State Audit Checklist

- [ ] Every async flow provides loading, empty, success, and error handling (`STATE-001`).
- [ ] Error states use neutral Graphite surfaces without oversized red containers.
- [ ] Operational states (`404`, `403`, `offline`, `503`, `429`, `empty`) are distinct from render errors (`STATE-002`).
- [ ] Illustrations reuse `SystemStateIllustration` with unique `useId()` IDs (`STATE-006`).
- [ ] All states adapt cleanly to Graphite Dark, Light, and System themes (`STATE-019`).
- [ ] Mobile layouts (`320px–2560px`) wrap actions cleanly without clipping (`STATE-018`).
- [ ] Reduced-motion disables non-essential animations (`STATE-007`).
