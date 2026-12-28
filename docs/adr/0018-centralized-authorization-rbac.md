# ADR-0018: Centralized Deny-by-Default Authorization (`@synclab/permissions`)

- **Status:** Accepted
- **Date:** 2026-12-28
- **Scope:** `packages/permissions`, `apps/api`, `apps/web`

## Context

Authentication confirms identity only. Every resource mutation and read across future phases must reuse one consistent, testable authorization policy.

## Decision

Create a framework-independent `@synclab/permissions` package exporting workspace roles (`owner`, `admin`, `editor`, `viewer`), permission namespaces, `evaluateAuthorization()` (deny by default; blocks admin escalation to `owner`), and `sanitizeReturnPath()`. Wrap it on the server with `AuthorizationService` emitting structured security events on denial.
