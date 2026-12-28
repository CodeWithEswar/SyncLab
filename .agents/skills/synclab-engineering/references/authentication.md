# Authentication Standards

- **Provider:** Supabase Auth with **Google OAuth** using **PKCE** (`flowType: 'pkce'`).
- Do **not** implement custom password authentication, custom JWT cryptography, or unapproved social providers without an ADR and explicit approval.
- **OAuth callback safety:** Validate `returnTo` paths against same-origin relative path allowlists (reject `//`, external URLs, `javascript:`, control chars). Strip `code` / `state` / `error` params from the URL after processing. Guard against duplicate callback execution (Strict Mode / refresh).
- **Least OAuth scope:** Request only standard OpenID/profile identity scopes required by SyncLab.
- **Branding:** Follow Google's official button branding guidelines; do not alter the Google "G" mark into an unofficial monochrome variant when Google rules require standard colors.
- **Honest states:** Distinguish `initializing`, `unauthenticated`, `authenticating`, `authenticated`, `refreshing`, `signing-out`, `session-expired`, and `error`. Never report mocked OAuth tests as real Google sign-in verification.
