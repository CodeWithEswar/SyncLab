# Backend & Fastify Engineering Standards

## API Architecture

- Use **Fastify** with explicit route schemas for `params`, `querystring`, `body`, and `response`.
- Separate application construction (`buildApp`) from process startup (`startServer`) so routes can be tested cleanly via `fastify.inject()`.
- Keep route handlers thin: validate at the boundary, delegate to domain services, map results to explicit response DTOs.
- Define API versioning before exposing stable public interfaces.

## Validation, Auth & Authorization

- Validate server environment variables at startup with Zod; fail fast with sanitized, actionable error messages.
- Authenticate identity on the server for all protected routes; validate tokens against the trusted authority (Supabase Auth).
- Authorize access to every protected resource; never trust client-provided workspace ownership or role claims.

## Operational Controls

- **Error handling:** Use a centralized error handler producing a consistent JSON error contract without leaking stack traces, SQL errors, or internal topology.
- **Observability:** Structured logging with request correlation IDs (`x-request-id`), redacting secrets and tokens.
- **Safety limits:** Enforce explicit body/request size limits, CORS allowlists, security headers, rate limits, concurrency controls, and request timeouts/cancellation.
- **Bounds & pagination:** Never run unbounded queries or return unbounded payloads; paginate large collections.
- **Lifecycle:** Provide `GET /health` (liveness) and `GET /ready` (accurate dependency readiness — never claim DB readiness before a DB connection is initialized). Implement graceful shutdown on `SIGINT`/`SIGTERM`.
