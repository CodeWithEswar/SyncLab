# Supabase Security Standards

- **API keys:** Use publishable keys (`VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_PUBLISHABLE_KEY`) for client/user-scoped access. Keep `SUPABASE_SECRET_KEY` (or legacy `service_role`) strictly server-side behind explicit authorization wrappers.
- **Never use `user_metadata` in authorization/RLS** — it is user-editable. Use database tables or `app_metadata`.
- **Never use deprecated `auth.role()`** — always specify `TO authenticated` / `TO anon` with an ownership predicate (`(select auth.uid()) = id`). `TO authenticated` alone is BOLA/IDOR.
- **UPDATE policies** require a `SELECT` policy plus both `USING` and `WITH CHECK`.
- **Views:** Use `WITH (security_invoker = true)` on Postgres 15+.
- **`SECURITY DEFINER`:** Avoid unless strictly required (e.g., auth trigger). Place in a **non-exposed schema** (e.g., `private`), set `SET search_path = ''`, and `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated`.
- **Realtime & Storage:** Never expose private workspace data on public Realtime channels or public Storage buckets. Storage upsert requires `INSERT` + `SELECT` + `UPDATE`.
