# Phase 26 Threat Model — Conflict Inspector & Visual Merge Studio

Covers threats `TM-189`–`TM-196` (`INS-001`–`INS-031`).

| ID       | Threat                                         | Severity | Mitigation                                                                                                              | Verification                                    |
| :------- | :--------------------------------------------- | :------- | :---------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------- |
| `TM-189` | Cross-tenant conflict inspection               | P0       | Workspace membership check + 404 concealment on `/conflicts` API routes (`INS-027`)                                     | `apps/api/src/__tests__/conflicts.test.ts`      |
| `TM-190` | Stale resolution overwriting newer commit      | P0       | `validatePreviewPreconditions()` rejects `v12 != v13` while preserving draft (`INS-014`, `015`)                         | `inspector.test.ts`, `conflict-studio.test.tsx` |
| `TM-191` | Missing base guessed as authoritative state    | P1       | Discriminated `EvidenceSnapshot` marks missing base explicitly as `partial` (`INS-003`, `004`)                          | `inspector.test.ts`                             |
| `TM-192` | Generic merge bypassing ledger/inventory rules | P0       | `validatePreviewPreconditions` & `planBulkConflictResolution` block `financial-ledger` & `inventory` (`INS-024`, `025`) | `inspector.test.ts`                             |
| `TM-193` | Unbounded Myers diff hanging main thread       | P1       | `maxLines: 2,000` & `maxEditDistance: 1,000` caps with explicit `truncated: true` (`INS-028`)                           | `text-diff.test.ts`                             |
| `TM-194` | Unauthorized or overlapping bulk resolution    | P1       | Independent per-conflict eligibility + record-overlap check in `planBulkConflictResolution` (`INS-022`)                 | `inspector.test.ts`, `conflicts.test.ts`        |
| `TM-195` | XSS through diffed untrusted text              | P0       | React escapes all rendered diff lines and cell values; zero `dangerouslySetInnerHTML`                                   | `VisualMergePanel.tsx`                          |
| `TM-196` | Redacted field treated as deleted              | P1       | Explicit `classification: 'redacted'` preserves distinction from deletion (`INS-027`)                                   | `inspector.ts`                                  |
