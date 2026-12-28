# Session Security Audit Checklist

- [ ] Single shared Supabase client and single authoritative `AuthProvider`.
- [ ] No tokens copied into Zustand or arbitrary `localStorage` entries.
- [ ] No competing custom refresh schedulers.
- [ ] Session storage model documented honestly (no false HttpOnly claims for SPA sessions).
- [ ] Sign-out / account switch cancels requests, clears user caches, and isolates prior account state.
- [ ] Token expiry and revocation limitations documented accurately.
