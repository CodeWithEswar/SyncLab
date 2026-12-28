# Row Level Security (RLS) Audit Checklist

- [ ] RLS enabled on every table in exposed schemas (`public`).
- [ ] Explicit `TO authenticated` / `TO anon` clauses used (no deprecated `auth.role()`).
- [ ] Every policy combines role clause with ownership/membership predicate (`(select auth.uid()) = ...`).
- [ ] `UPDATE` policies have matching `SELECT` policy plus both `USING` and `WITH CHECK`.
- [ ] No `user_metadata` claims used inside policies.
- [ ] Views use `WITH (security_invoker = true)`.
- [ ] `SECURITY DEFINER` helpers reside in non-exposed schema (`private`), set `search_path = ''`, and revoke `EXECUTE` from `PUBLIC`/`anon`/`authenticated`.
- [ ] RLS verified via non-privileged client paths (anonymous, User A, User B, cross-user update).
