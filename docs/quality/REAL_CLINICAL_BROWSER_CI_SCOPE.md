# MEDICURIA real clinical browser CI — coverage and limitations

The existing `.github/workflows/real-clinical-screens.yml` was previously scoped exclusively to the development branch `work/real-clinical-screens-first-slice-2026-11-05` and used Node 22. It now executes on changes to relevant main/PR patient/triage/clinical/workstation source and the browser test itself under Node 26.

The runtime builds the actual Next production app (no live hospital OIDC or patient-cell configuration), starts it in a disposable GitHub runner, and runs `tests/real_clinical_screen_browser.mjs`: 19 named screens × 3 responsive viewports = 57 expected viewport cases; 11 expected API checks; M31 and M23 absent-upstream fail-closed behavior, no premature clinical mutation controls, and screenshot/result artifact upload.

**Scope limitations:** the workflow does not prove real clinician sign-in, care quality, medication decisions, downstream hospital-cell integration, authoritative audit persistence, human factors review, accessibility certification, mobile applications or clinic production approval. A green run is a current-commit engineering verification of the listed synthetic browser cases only. Report exact run SHA, conclusions and artifact link; never mark all 261 screens accepted because 19 passed.

## React-type isolation in the monorepo
The web app's `@types/react` is 19.3.0; Expo 54 mobile apps require React 19.1.x and root `@types/react` 19.1.0. Browser CI initially exposed strict-TypeScript JSX errors mixing two ReactNode definitions. Web's tsconfig now resolves `react`, `react/jsx-runtime` and `react/jsx-dev-runtime` to its own matching web type declarations, without changing mobile React versions. This must pass strict TypeScript, Next production build and real Playwright before merging. It is an engineering compatibility fix, not clinical certification.
