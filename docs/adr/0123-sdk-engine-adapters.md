# ADR 0123 — SDK lifecycle and persistent replicas

Accepted for the private prerelease, 2027-01-02.

## Context and initial audit

The existing SDK had typed Zod collections, plugin ordering and a testing adapter. Its transport was disconnected from the core queue. Pull skipped application yet advanced the cursor, account changes reused the old database, and concurrent initialization could return early (P1). The runtime matrix asserted SQLite support without an SDK bridge. The CLI used version metadata and React used the SDK but provider-owned clients were disposed on Strict Mode effect replay. The README passed an unsupported adapter argument (P2).

## Decision and implementation plan

Keep the public client and temporary testing adapters. Add an explicit persistent entry point using the existing local mutation, queue, receipt, push and pull engines with SQLite repositories. Bind each instance to one account, workspace, project and device. Invalidate and close it on identity loss. Keep Node imports outside the root. Require atomic page application for nonempty legacy pulls. Reject unsupported capabilities explicitly.

Reuse DocsLayout and the shared UI for an isolated Explorer, keep project guards intact and keep laboratory events out of notifications. Exercise failure paths before exposing modes. Verify built exports and examples in a separate consumer, test isolated replicas and collect measured evidence. Production writes, publishing, new schemas and OS network changes are excluded.

## Alternatives and consequences

A parallel SDK table set would split transaction ownership and hide changes from existing inspectors. Direct SDK imports of UI or Fastify would break runtime isolation. The engine adapter adds an explicit integration boundary and requires registered collection identifiers and a compatible schema. Remote authorization and durable server verification remain independent release gates.

## Recovery decision

Use a short repeatable-read transaction per snapshot page. Bind continuation to the creator, project, workspace, stream, expiry and sequence. Reject the continuation with HTTP 409 if a new write changes the boundary. A subsequent pull can start over. This avoids holding a database transaction open across network calls. Busy projects can require a quiet interval to complete recovery. Keep staged data invisible until SQLite can activate the entire snapshot and checkpoint in one transaction.
