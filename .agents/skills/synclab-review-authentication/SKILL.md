---
name: synclab-review-authentication
description: >-
  Reviews SyncLab authentication architecture, Supabase Google OAuth PKCE flow,
  redirect validation, session lifecycle, and callback safety using
  synclab-engineering IAM standards.
---

# SyncLab — Authentication Review Workflow

1. Load [`authentication.md`](../synclab-engineering/references/authentication.md), [`session-security.md`](../synclab-engineering/references/session-security.md), [`authentication-audit.md`](../synclab-engineering/checklists/authentication-audit.md), and [`session-audit.md`](../synclab-engineering/checklists/session-audit.md).
2. Inspect Supabase client setup, `AuthProvider`, OAuth callback, `returnTo` validation, and Fastify token verification.
3. Confirm mocked vs live provider tests are reported honestly.
4. Classify findings P0–P4 using [`audit-report.md`](../synclab-engineering/templates/audit-report.md).
