# Privacy & Data Minimization Standards

- Collect only identity fields strictly required by SyncLab (`display_name`, `avatar_url`, immutable `id`, timestamps). Do not duplicate email addresses or provider tokens into application tables unnecessarily.
- Do not request contacts, calendar, files, or unrelated Google OAuth scopes.
- Keep guest mode local-only with clear retention notices and zero silent migration into authenticated accounts.
- Never log personal data, tokens, authorization codes, passwords, or complete request bodies in security events.
- Document data ownership, retention policies, and account-deletion considerations honestly. Never claim formal GDPR, SOC 2, or ISO 27001 certification.
