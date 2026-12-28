# Implementation Checklist

- [ ] Existing code and shared configs reused before creating replacements.
- [ ] Changes stay strictly within the current phase scope and non-goals.
- [ ] Strict TypeScript passes without `any`, unsafe casts, or disabled checks.
- [ ] External inputs and environment variables validated at trust boundaries.
- [ ] Discriminated unions and exhaustive handling used for lifecycle/error states.
- [ ] Errors preserve causes, avoid swallowing exceptions, and never leak internals.
- [ ] Resources (timers, listeners, subscriptions, workers, abort controllers) cleaned up.
- [ ] UI components implement loading, error, empty, disabled, and success states (when applicable).
- [ ] Automated tests added alongside implementation.
- [ ] Documentation updated to reflect actual implemented behavior.
- [ ] No hardcoded secrets, credentials, fake metrics, or disguised placeholders added.
