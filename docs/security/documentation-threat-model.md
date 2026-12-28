# Developer Documentation Security Threat Model

- **Phase:** 35 — Developer Documentation
- **Master Threat Register:** [threat-model.md](./threat-model.md) (`TM-261`–`TM-268`)

| ID       | Threat                                    | Severity | Control                                                                                                    | Verification           |
| :------- | :---------------------------------------- | :------: | :--------------------------------------------------------------------------------------------------------- | :--------------------- |
| `TM-261` | Untrusted MDX / XSS execution             |    P0    | Zero MDX compilation or `dangerouslySetInnerHTML`; escaped React text only (`DOC-017`)                     | `DocsPortalPage.tsx`   |
| `TM-262` | Secrets committed in docs or examples     |    P0    | `scripts/check-docs.mjs` scans all checked markdown files against secret regexes (`DOC-016`)               | `pnpm check:docs`      |
| `TM-263` | Fabricated API / hook documentation drift |    P1    | `/docs` imports live `SDK_METHOD_REGISTRY`, `REACT_HOOK_REGISTRY`, and `SDK_ERROR_CODES` (`DOC-001`–`003`) | `docs-portal.test.tsx` |
| `TM-264` | Private tenant data in docs search        |    P0    | Static client-side filter over public registries only (`DOC-022`)                                          | `DocsPortalPage.tsx`   |
| `TM-265` | Fabricated security reporting email       |    P1    | `SECURITY.md` explicitly notes missing contact email as a pre-release blocker (`DOC-008`)                  | `SECURITY.md`          |
| `TM-266` | Misleading exactly-once or CRDT claims    |    P1    | Guarantees & Limits tab documents at-least-once delivery, retention, and non-CRDT Notes (`DOC-011`–`015`)  | `docs-portal.test.tsx` |
| `TM-267` | Broken internal documentation links       |    P2    | `scripts/check-docs.mjs` fails CI on any missing relative target (`DOC-028`)                               | `pnpm check:docs`      |
| `TM-268` | Unapproved license or public deploy       |    P1    | `README.md` reserves rights pending owner license choice; zero deployment (`DOC-029`)                      | `README.md`            |
