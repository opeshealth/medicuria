# UI v2.4 restyle — handover, 5 December 2026 (session switch)

Read this first, then the per-dashboard notes beside it (`nurse-dashboard.md`, `office-dashboard.md`, `diagnostics-dashboard.md`).

## Where things are
- Work folder: `C:\Users\Flex Network\Medicuria-int`, branch `claude/decisions-integration`. It is NOT rebased onto the newest main; main also has PR 533 (specifications + `CLAUDE_CONTINUE.md`).
- GitHub main (`opeshealth/medicuria`) already has, verified on the installed stack: the new shell top bar and full-height menu, the doctor "My work" page, removal of demo wording on sign-in, and the health-programmes home crash fix (commit `7fb46b84`).
- This commit is UNVERIFIED work saved in a hurry, pushed only to `backup/claude-ui-v24-2026-12-05`. Do not merge it to main before it builds and is checked on screen.

## In this commit (not yet built or seen on screen)
1. Role-specific sidebar menu: `apps/web/lib/app-shell/role-nav.json` (generated from v2.4 `role_profiles[].navigation_groups`; the work-area to role table inside it is my own choice and needs review) and `apps/web/components/app-shell/AppShell.tsx`. Shown after the browser reads the last role home from sessionStorage; server render keeps the work-area menu. Menus grant nothing.
2. Nurse home restyle (agent): `components/dashboards/nurse/*`, `lib/dashboards/nurse.mjs`.
3. Office and diagnostics home restyle (agent): `components/dashboards/office/*`, `components/dashboards/diagnostics/*`, `lib/dashboards/office.mjs|.d.mts`, `lib/dashboards/diagnostics.mjs`. The diagnostics quick actions are new wording by the agent and need a read by department staff.

## Next steps, in order
1. A web build was started when this was written (`bash deploy/synthetic/upgrade.sh web`, env in the session notes; log `/tmp/upgrade-build-web.log`). Check whether it compiled. If TypeScript failed, fix and rebuild. Only one build at a time.
2. Check on screen: sign in as doctor, nurse, ward-manager, receptionist, accountant, hr-manager, stores, pharmacist, lab-technician, radiographer; home page in EN and FR; role menu links open. The scratch scripts `shots.mjs` and `roles.mjs` (headless Chrome) were in the session scratchpad and may be gone; they are short to rewrite.
3. Run the React tests where node_modules exist (they cannot run on this machine): `tests/nurse_dashboard.test.mjs`, `tests/office_dashboards.test.mjs`, `tests/dashboards_diagnostics.test.mjs`, `tests/doctor_dashboard.test.mjs`, `tests/unified_workspace_navigation.test.mjs`, `tests/unified_workspace_home.test.mjs`, `tests/login_workspace_ui.test.mjs`.
4. When it passes: cherry-pick onto the newest main in a clean worktree and push `HEAD:main` with `[skip ci]`. Never force-push.
5. `docs/engineering/verification/UIUX-PRESENTATION-2026-12-05/source-sha256.json` lists hashes of dashboard sources and is now out of date for the changed files.

## Live installation state
- Hospital profile version 2: Padre Pio Hospital, Akwa Nord, Douala; phone +237 233 40 80 55; seal city Douala-CM. Set through the M29 settings API.
- Ward and bed names in the live clinical database were renamed by SQL (no "DEMO"/"SYNTHETIC" prefix); the seed `deploy/synthetic/init/seed-demo-clinical.sql` was changed to match.
- All patients, staff, wards and the medicine-dose policy are still fictional. The owner chose "only remove demo wording": no data was deleted. Screens now show a real hospital name over fictional records.
- Signed-in check of 23 roles (EN/FR homes + menu links) passed on the build before this commit, after the programmes fix.

## Not done
- Remaining 50+ role homes and the 261 screens against v2.4; lock screen; bell/notification entry and profile menu in the top bar; "Attend next patient" (the spec keeps it gated until an atomic claim exists).
- Specialty workspaces: blocked on approved clinical definitions and owner interfaces (Issue #71); nothing invented.
- Native 200% zoom and device/assistive-technology checks.
- Owner's 200 GB Microsoft SQL Server patient database: not started. Needs the schema only (no rows) first; must go to the owner's server, never this stack.
- Clean-up list (worktrees `Medicuria-preview`, `Medicuria-push`, 96 local branches, about 30 GB of Docker cache): nothing deleted; show the list before deleting.

## Update, same day, after the build finished
- The web build of this work COMPILED and is live on the installed stack. Signed in as doctor, nurse, receptionist, accountant, pharmacist and lab technician: homes load in EN and FR, no page errors, no failed requests, role menu links open. Screenshots: `shots/`. Steps 1 and 2 above are done for those six roles; ward-manager, hr-manager, stores, radiographer and the rest still need a look. The React tests (step 3) are still not run.
- Found, not fixed: the top bar shows "Facility not in session" for nurse, receptionist and pharmacist. `GET /api/operations/proxy/M29/facility-profile` answers 403 `service_access_denied` for those roles, so they get no hospital name on screen or on printouts (`apps/web/lib/facility-profile.ts`, `apps/web/lib/m29/facility-settings.ts`). `FacilityProfileService.current` is meant for any admitted staff member; the refusal is at the operations proxy/admission layer. Fix the access, then change the fallback label in `AppShell.tsx` (`t.noFacility`).
- Found, not fixed: the nurse home still shows the "Change workspace" chooser and a second "Your workspace" title above "My work" (the nurse home is not treated as a single-dashboard page in `ModuleHome.tsx`; see the `dash` flag).

## Update 2 (2026-12-05, evening) — saved because the weekly usage limit was reached

This commit adds, and the demo at https://medicuria.hospital:13443 runs:
- Top bar: notification bell and profile menu (see `top-bar.md`).
- Generic role home restyled to the "My work" pattern (see `generic-role-home.md`).
- Nurse home is one page (no second title or chooser): `ModuleHome.tsx` `dash` flag.
- Top bar shows the work area name alone when the hospital name cannot be read.

Checked: web build compiled (this is the only TypeScript check). Source tests 17 pass.
On-screen check after this build: 8 of 23 roles only (accountant, auditor, dietitian, doctor,
driver, facilities, facility-admin, facility-approver), EN and FR, 0 page errors, 0 failed requests.
I did not look at the screenshots of this build.

Not done:
- The other 15 roles are not checked on this build. Run `roles.mjs` in batches of 8.
- Nobody has looked at the new top bar, profile menu or generic home on screen, at any width.
- React render tests cannot run here (no node_modules). Browser tests listed in `generic-role-home.md` not run.
- Hospital name still refused (403) for nurse, reception and pharmacist: a design decision is needed
  (`services/operations-core` FacilityProfileApi / ModuleGrants, `apps/web/lib/facility-profile.ts`).
- Remaining dashboards and screens are not restyled yet. Specialty workspaces stay blocked on Issue #71.
