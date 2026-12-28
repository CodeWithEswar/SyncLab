# Resource Ownership, Invitations, Transactions & Destructive Operations

## Ownership Invariants
- Ownership is represented **solely** by the active `owner` membership row (creator metadata is historical only).
- Enforce at most one active `owner` per workspace via a partial unique index.
- Block owner removal/demotion without dedicated atomic ownership transfer (former owner → `admin`).

## Invitation Security
- Generate tokens with ≥256 bits of CSPRNG randomness (`crypto.randomBytes(32)`).
- Store **SHA-256 token hash only**; never log or audit raw tokens.
- Default expiry: 72 hours. Bind to normalized verified email. Block owner invitations.
- Strip `?token=` from browser URLs via `history.replaceState` immediately on load.
- If no email provider is configured, use an explicit copy-link workflow — never display fake "Email sent" feedback.

## Transaction & Concurrency Safety
- Execute workspace provisioning, ownership transfer, invitation acceptance, and role mutations inside database transactions with row locking (`FOR UPDATE`) to prevent TOCTOU races, duplicate owners, or duplicate memberships.

## Destructive Operation Safety
- Verify identity, authorization, lifecycle state, and consequences server-side; require explicit UI confirmation (`AlertDialog`); prevent duplicate submissions; record audit events; never promise unimplemented recovery windows.
