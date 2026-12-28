# Testing Audit Checklist

- [ ] Applicable test layers executed (unit, integration, property-based, E2E, chaos, regression).
- [ ] Exact commands and real test results recorded (no unexecuted tests marked passed).
- [ ] Skipped tests listed with justification; mocked tests distinguished from real integration tests.
- [ ] No deleted failing tests or weakened assertions used to force passing results.
- [ ] Deterministic fixtures and seeded randomness used; test data isolated.
- [ ] Negative/authorization/error-path tests included alongside happy paths.
- [ ] No destructive tests run against production environments.
- [ ] New confirmed bugs have regression tests where practical.
