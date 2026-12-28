# Security Event Auditing Standards

- Record structured application-observed events: auth verification failures, OAuth callback failures, authorization denials, profile updates, privileged action attempts, and rate-limit hits.
- Clearly distinguish **application-observed events** from **provider-owned auth logs** managed by Supabase.
- Include only minimal metadata: `eventType`, optional `actorId`, `requestId`, `outcome` (`success` | `denied` | `failure`), server-generated `occurredAt`, optional `resourceType`, `resourceId`.
- **Never log:** access/refresh tokens, OAuth codes, passwords, API keys, full request bodies, or sensitive profile payloads.
- Do not expose unrestricted audit logs to normal users or claim logs are tamper-proof unless cryptographically/immutably enforced.
