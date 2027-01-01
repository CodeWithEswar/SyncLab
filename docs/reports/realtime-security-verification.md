# Realtime Security & Isolation Verification (`RT-12`)

## Verified Controls

1. **RLS enforced on every published table:** Verified read-only against live Supabase (`hjsiyzrakjhedsnewjjy`):
   - `notifications`: `recipient_user_id = auth.uid()`
   - `workspace_invitations`, `workspace_audit_events`: `owner` / `admin` only
   - `operation_receipts`: `owner` / `admin` / `editor` only
   - `workspaces`, `workspace_members`, `projects`, `collections`, `devices`, `records`, `change_log`, `sync_checkpoints`, `sync_conflicts`, `simulation_sessions`, `simulation_runs`, `project_settings`, `workspace_settings`: workspace members only
   - `status_checks`: **excluded** from `supabase_realtime`
2. **Cross-tab credential isolation:** `parseCrossTabMessage()` rejects messages containing any forbidden secret/token key (`token`, `accessToken`, `access_token`, `refreshToken`, `authorization`, `cookie`, `secret`, `password`, `serviceRoleKey`, `apiKey`), mismatched `accountId`, or self-origin loops.
3. **Sign-out / account-switch teardown:** `AuthProvider.tsx` broadcasts token-free `auth.session.changed` on sign-out; `RealtimeHub` tears down all channels and clears `QueryClient`.
4. **Repository security gate:** `pnpm check:security` — **PASS** (`629` src files, `67` SQL tables w/ RLS, `34` migrations, `159` dist assets, `0` errors).
5. **No service-role key exposure:** Browser uses only `VITE_SUPABASE_URL` + `VITE_SUPABASE_PUBLISHABLE_KEY` via shared `getSupabaseBrowserClient(config)`.
6. **Simulation isolation:** `simulation_sessions` and `simulation_runs` always carry `executionScope: 'simulation'` and never trigger sync wake-ups or mutate authoritative project records.
