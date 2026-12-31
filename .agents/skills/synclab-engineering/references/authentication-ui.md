# Authentication UI

Read DESIGN.md, authentication.md and session-security.md before changing the sign-in flow. Use AuthLayout and the public UI barrel for both login and callback. Keep the Google mark intact, preserve the action dimensions during submission and explain guest isolation. Put only public help and documentation links in the footer.

The shared AuthProvider owns the PKCE exchange and session events. Redirect only after authentication, validate destinations through sanitizeReturnPath and use getRouteAccessPolicy for guest links. Display safe categories instead of raw callback errors. Check the actual provider allowlist separately from local tests.
