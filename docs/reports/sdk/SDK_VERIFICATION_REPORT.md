# SyncLab SDK — Verification & Evidence Report

All fresh checks below were executed directly on **2027-01-02** in Windows PowerShell (`main` @ `ae203fa2079d9b2894cfc4f630b4f65f74efbfc8`, Node `v24.18.0`, pnpm `12.23.0`, TypeScript `5.9.3`). Raw sanitized logs are saved under [`./evidence/`](./evidence/).

## 1. Freshly Executed Verification Ledger (2027-01-02)

| Check / Command | Status | Exit | Duration | Evidence / Details |
| :--- | :---: | :---: | :---: | :--- |
| `pnpm --filter @synclab/sdk --filter @synclab/react --filter @synclab/cli build` | **PASS** | `0` | 8.92s | [`evidence/sdk-build.log`](./evidence/sdk-build.log) — ran `generate.mjs` + `tsc -p tsconfig.build.json` across all 3 packages |
| `pnpm --filter @synclab/sdk --filter @synclab/react --filter @synclab/cli typecheck` | **PASS** | `0` | 6.04s | [`evidence/sdk-typecheck.log`](./evidence/sdk-typecheck.log) — strict TS `5.9.3`, zero errors |
| `pnpm --filter @synclab/sdk --filter @synclab/react --filter @synclab/cli lint` | **PASS** | `0` | 6.56s | [`evidence/sdk-lint.log`](./evidence/sdk-lint.log) — 0 errors; 1 warning (`react-refresh/only-export-components` in `packages/react/src/provider.tsx:118`) |
| `pnpm --filter @synclab/sdk --filter @synclab/react --filter @synclab/cli test` | **PASS** | `0` | 10.56s | [`evidence/sdk-test.log`](./evidence/sdk-test.log) — **30/30 passed**: SDK `19/19` (4 files), React `5/5` (1 file, 2 `act(...)` stderr warnings), CLI `6/6` (1 file incl. child binary) |
| `pnpm exec node scripts/verify-sdk-consumer.mjs` | **PASS** | `0` | 13.07s | [`evidence/sdk-consumer.log`](./evidence/sdk-consumer.log) — packed 9 workspace tarballs (`sdk`: 50 files), zero `workspace:` refs, all exports verified, isolated install + `NodeNext` compile + all 5 ESM entries + React SSR + SQLite reopen + CLI `init sdk-demo --template node` |
| `pnpm --filter @synclab/web exec vitest run sdk` | **PASS** | `0` | 29.61s | [`evidence/web-sdk-tests.log`](./evidence/web-sdk-tests.log) — `sdk-explorer.test.tsx` `1/1` passed (incl. `axe-core`; 1 non-failing jsdom canvas stderr note) |
| `pnpm check:exports` | **PASS** | `0` | 1.60s | [`evidence/check-exports.log`](./evidence/check-exports.log) — 1,014 source files across 12 packages, 0 violations |
| `pnpm check:boundaries` | **PASS** | `0` | 0.69s | [`evidence/check-boundaries.log`](./evidence/check-boundaries.log) — 15 workspace packages, 0 violations |
| `pnpm check:security` | **PASS** | `0` | 0.44s | [`evidence/check-security.log`](./evidence/check-security.log) — 867 src files, 69 SQL tables w/ RLS, 38 migrations, 180 dist assets, 0 errors |
| `pnpm check:docs` (pre-report baseline) | **PASS** | `0` | 5.20s | [`evidence/check-docs.log`](./evidence/check-docs.log) — 342 markdown files, 375 internal links, 0 errors (re-run after adding this report suite) |
| `node packages/sdk/measure.mjs` | **PASS** | `0` | 43.22s | [`evidence/sdk-measure.log`](./evidence/sdk-measure.log) — see [SDK_BENCHMARK_REPORT.md](./SDK_BENCHMARK_REPORT.md) |
| Live Supabase read-only RLS query (`npx supabase db query --remote --read-only`) | **PASS** | `0` | <5s | [`evidence/supabase-rls-readonly.json`](./evidence/supabase-rls-readonly.json) — `69/69` `public` tables with `rowsecurity = true`, `tables_without_rls: null` |

## 2. Prior-Run Evidence Referenced (Not Re-Executed in This Pass)

These results come verbatim from [`docs/phases/phase-31-sdk-readiness.md`](../../phases/phase-31-sdk-readiness.md) (reviewed 2027-01-02 earlier on the same commit) and were **not** re-run here to avoid hosted writes or long redundant builds:

| Check | Status | Notes |
| :--- | :---: | :--- |
| Full workspace tests (`pnpm test --concurrency=1 --continue`) | **PASS** (prior run) | `667/667` across 15 packages (Turbo reused 22/27 tasks; all 246 web tests ran) |
| Fastify + local PostgreSQL 17 (`sdk-sync.test.ts`, `SYNCLAB_TEST_PG_BIN`) | **PASS** (prior run) | 63.90s; crash/lease expiry recovery, expired cursor bootstrap, numeric sequence ordering across digit boundaries, 1,000-row load fixture |
| Hosted Supabase Auth, Realtime, tenant isolation (`verify-sdk-supabase.mjs --run-live`) | **PASS** (prior run) | Temporary password users, rotated refresh tokens, Realtime wakeups, revocation, HTTP 401 after logout, 12-op push in 32,924 ms (60s deadline), zero leftover test rows |
| Browser layout baseline (`verify-sdk-browser.mjs`) | **PASS** (prior run) | `336/336`: 8 SDK routes × 7 widths (`320`–`2560px`) × 2 themes × 3 engines (Chromium 159, Firefox 157, WebKit 26) |
| `pnpm audit --audit-level=high` | **PASS** (prior run) | 0 high/critical vulnerabilities reported at review time |
| `pnpm format:check` (whole workspace) | **FAIL** (prior run) | Exit 1; flagged 555 unrelated files outside scoped edits (scoped Prettier passed) |
| Full `@synclab/web` `tsc` | **FAIL** (pre-existing unrelated) | 5 unrelated errors in Chaos/Network Conditions files (`ChaosConfigSheet.tsx`, `ChaosStudioPage.tsx`, `NetworkConditionsStudioPage.tsx`); untouched |

## 3. Checks Honestly Marked `BLOCKED` or `NOT APPLICABLE`

| Check | Status | Exact Reason |
| :--- | :---: | :--- |
| Windows WebKit 26 durable OPFS | **BLOCKED** | Backend returned `NotSupportedError` on `createSyncAccessHandle`; memory lifecycle & explicit fallback passed |
| Node 22 / other Node versions | **BLOCKED** | `engines.node` declares `>=22.0.0`, but only Node `24.18.0` on Windows was executed |
| Physical mobile devices (iOS Safari / Android Chrome) | **BLOCKED** | No physical device lab run performed |
| Physical disk exhaustion & multi-day offline soak | **BLOCKED** | Only SQLite `PRAGMA max_page_count` simulation + fake 30-day clock jump executed (`storage-recovery.test.ts`) |
| Google OAuth hosted SDK flow | **BLOCKED** | Hosted verifier exercised email/password sessions only |
| Remote CI pipeline / npm publish / public deployment | **NOT APPLICABLE** | Package is `private: true`; no CI push, registry publish, or production deploy executed |

## 4. Security Verification Notes

- Zero secrets, tokens, or `.env` values are included in [`./evidence/`](./evidence/).
- `scripts/check-security.mjs` passed with 0 errors across 867 source files, 69 SQL tables, 38 migrations, and 180 dist assets.
- `SdkError` redaction is directly tested in [`packages/sdk/src/reliability.test.ts`](../../../packages/sdk/src/reliability.test.ts) (verifying `'private'` never appears in serialized `SdkError` or `toSdkError` JSON).
- **Operational reminder:** Any personal access token previously pasted in developer chat must be rotated/revoked immediately in Supabase Dashboard.

## 5. Static Hygiene Audit (`packages/sdk`, `packages/react`, `apps/cli`, `packages/sqlite-adapter`)

Case-insensitive pattern scan for `TODO|FIXME|HACK|XXX|Not implemented|Unsupported|placeholder|stub|as any|@ts-ignore|@ts-expect-error|\.skip\(|\.only\(` returned:

- **0** `TODO`, `FIXME`, `HACK`, `XXX`, `Not implemented`, `as any`, `@ts-ignore`, `@ts-expect-error`, `.skip(`, or `.only(`.
- Intentional matches only: `ENCRYPTED_PLACEHOLDER` constant in `sqlite-adapter/crypto`, `Unsupported shell` / `Unsupported CRDT` runtime guards, and `vi.stubGlobal('fetch', ...)` in `apps/cli/src/cli.test.ts`.
