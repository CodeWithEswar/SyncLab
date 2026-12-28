# Architecture Audit Checklist

- [ ] Package boundaries match `docs/architecture/` and approved stack.
- [ ] `protocol`, `algorithms`, and `core` have zero dependencies on React, Fastify, or Supabase SDKs.
- [ ] No circular dependencies across packages or modules.
- [ ] No deep internal imports across package boundaries (public exports only).
- [ ] Business logic stays outside React components and thin Fastify route handlers.
- [ ] No server-only modules or drivers leak into browser bundles (`apps/web`, `packages/ui`).
- [ ] No speculative empty packages, fake services, or duplicate implementations introduced.
- [ ] Consequential decisions recorded as ADRs.
- [ ] Backward compatibility preserved (or breaking changes documented).
