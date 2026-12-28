# Authorization Audit Checklist

- [ ] Central deny-by-default authorization service used across all protected endpoints.
- [ ] Never trusts client-provided user IDs, roles, ownership, or workspace IDs.
- [ ] Never derives privileges from `user_metadata` or email domains.
- [ ] Admins blocked from granting ownership or escalating their own role.
- [ ] Guest mode strictly isolated from private workspaces and privileged endpoints.
- [ ] Mass assignment prevented via strict Zod schemas and immutable DB column triggers.
- [ ] Negative tests cover 401, 403, BOLA/IDOR, BFLA, and cross-user attempts.
