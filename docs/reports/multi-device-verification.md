# Multi-Device & Multi-Tab Verification (`RT-11`)

## Executed Automated Tests

- `packages/permissions/src/realtime-events.test.ts` — **7/7 PASS** (`416ms`): table allowlist, `INSERT`/`UPDATE`/`DELETE` under `DEFAULT` replica identity, simulation scope tagging, `BigInt`-safe `change_log` sequence string preservation, cross-tab token/account/loop rejection, bounded TTL deduplication, bounded exponential backoff.
- `apps/web/src/__tests__/realtime-architecture.test.ts` — **5/5 PASS** (`78ms`):
  1. Query key isolation across users, workspaces, and projects.
  2. Targeted invalidation registry (no full-app refetches; `device.registered` does not invalidate `notifications`; `change_log` sets `wakesSync: true`).
  3. Ref-counted shared channels (`SUBSCRIBED` transitions state to `connected`; zero leaked channels on unmount).
  4. Multi-client simulation (Client A laptop, Client B mobile, Client C desktop reconnect reconciliation, Client D unauthorized isolated, duplicate event discarded, cross-tab `auth.session.changed` clears cache and drops channels).
  5. Burst coalescing via `@synclab/core` `RealtimeWakeupCoalescer` (`5` rapid `change_log` inserts coalesce to `1` wake-up).
- Regression suites passed: `project-overview.test.tsx` (`4/4`), `project-settings.test.tsx` (`4/4`), `device-studio.test.tsx` (`1/1` incl. `axe-core`).

## Real Bug Caught & Fixed During Testing

During the first test run, `acquireScope()` called `buildChannel()` **before** inserting the entry into `this.channels`, causing synchronous `SUBSCRIBED` status callbacks to exit early and leave state at `'connecting'`. Fixed by registering the `ManagedChannelEntry` prior to calling `buildChannel()` in `apps/web/src/lib/realtime/realtime-hub.ts`.

## Honest Live-Test Status

Migration `supabase/migrations/20270101010000_global_realtime_publication.sql` is **applied and verified live** on Supabase (`hjsiyzrakjhedsnewjjy`): all `17` authorized RLS-protected tables are published in `supabase_realtime` (`notifications` + `16` newly added tables), and `status_checks` remains excluded. Full two-browser live E2E mutation propagation verification against Supabase has not yet been executed in this session (unit/hub multi-client simulations and sibling-tab `BroadcastChannel` sync passed).
