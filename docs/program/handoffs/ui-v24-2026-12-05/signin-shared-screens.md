# Sign-in and shared staff screens (G-S01..G-S12) against UI/UX v2.4

Date: 5 December 2026. Worktree `Medicuria-int`. Nothing committed, built or deployed. Wording and style only; no auth flow, request, cookie, permission check or data sent changed.

## Files changed
- `apps/web/app/login/login-fit.module.css`: account-chooser rows use 8px corners (were 6px).
- `apps/web/app/workforce/clinical/HelpAndSafeNavigation.tsx` (G-S11, G-S12): kept the other worker's topic removal. Topic summaries, intro and not-found text rewritten in plain EN/FR (no "404", "hospital-cell", "662 template codes", "unintegrated interface", "infer"). Not-found text now says the page does not exist and points home.
- `apps/web/app/workforce/clinical/StaffPreferences.tsx` (G-S06): removed the "Medicuria" eyebrow (one title); breadcrumb says "My workday / Ma journée"; privacy note says "passwords" instead of "authentication tokens".
- `apps/web/app/workforce/clinical/SharedOps001Workspace.tsx` (G-S01/02/04/05/07/08/09): summaries and notes rewritten without OIDC, MFA, IdP, canonical UUID, hospital cell, backend, privilege, revocation jargon. G-S02 title is "Two-step sign-in and account recovery".

Kept for tests: "Verified staff sign-in" / "Connexion du personnel vérifiée" heading, "Search support topics", "Feature unavailable or retired", "Personal settings & accessibility", "Save preferences", all data-* attributes, `data-demo-role`, forms and actions on the login page, G-S07 revocation texts.

## Tests
- `node --test tests/ops001_ui_source.test.cjs tests/login_workspace_ui.test.mjs tests/platform_shell_layout.test.mjs`: cannot run here (need typescript / node_modules; `npm` not found). Not verified.
- No browser check at 1440/1024/375/320.

## Faults left
- Login page shows the Medicuria product logo and tagline; the hospital name/logo from settings (`apps/web/lib/m29/facility-settings.ts`) is not available before sign-in, so it is not shown. Needs a public read of the facility profile.
- Login primary button on the navy panel is white (inverted primary), not navy: `apps/web/app/login/login-fit.module.css:16`.
- G-S06/G-S11/G-S12 panels use 12px corners from shared `clinical-read.css:40` and `settings.css:5` (panels, allowed); `clinical-read.css` is shared with clinical screens and was not touched.
- G-S01 heading still says "Verified staff sign-in" because `tests/platform_shell_layout.test.mjs:52` asserts it.
- G-S03 and G-S10 are rendered by other components not reviewed here.
