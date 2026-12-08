# Hidden UI audit, December 2026

Date: 2026-12-07. Scope: apps/web on main, uncommitted working tree. Question: is there any screen or component that has been built (or pulled from GitHub) but that nobody can reach?

Guard added: `tests/hidden_ui_reachability.test.mjs`. It fails when a catalogue screen falls through to the "not switched on" notice (and names any component that already mentions that screen), or when a staff screen is in no role menu and has no named parent screen that links to it.

## 1a. Catalogue screens that render the "not switched on" notice

The 270 catalogue screens match the 270 register screens one for one. The dispatch in `apps/web/app/workforce/clinical/[screenId]/page.tsx` was traced for every id:

| How it is rendered | Screens |
|---|---|
| Whole-module workbench (M02, M07–M16, M18–M20, M32–M37 and others) | 117 |
| Mapped by id (sets, `sourceScreenComponents`, `extendedScreens`, single checks) | 83 |
| Specialty package screens (`packageScreen`) | 24 |
| Operations workbench catalogue (M21, M22, M23, M25, M29-S02/S03, M31-S01) | 24 |
| Operational subset (needs a row in `registers/operational-screen-progress-v0.1.json`; all present) | 17 |
| Mortuary workbench (M27) | 5 |
| **Total** | **270** |

**Result: no catalogue screen reaches `UnintegratedScreen` today.** The two statistician screens found earlier (M28-S22 areas, M28-S27 report forms) are now mapped. Each module workbench was also checked: every screen id of its module appears in its own component or library code, so no workbench is handed an id it does not handle.

## 1b. Orphan pages and unused components

All 114 `page.tsx` files under `apps/web/app` were checked against the catalogue routes, the module homes, the redirects in `next.config.ts` and `proxy.ts`, and every link in the code.

- **No real page is unreachable.** The pages that nothing links to fall into two groups, and both are expected:
  - **Old addresses that only redirect** (about 70), e.g. `/workforce/hr/*`, `/workforce/analytics/*`, `/workforce/content/*`, `/workforce/offline/*`, `/workforce/fleet/fleet`, `/workforce/access-admin/[screen]`, `/workforce/blood-bank/[screen]`, `/workforce/insurance/[screen]`, `/workforce/operations/[module]/[screen]`, `/workforce/patients/new`, `/patient`. Each one redirects a saved bookmark to the canonical screen. Keep them; do not link to them.
  - **Shadowed duplicates**: the canonical rewrite runs first, so the page file never renders. These are `/workforce/statistics/{dashboard,areas,attention,reports,archive,patient-records,report-forms}`, `/workforce/fleet/configuration` and `/workforce/reliability/posture`. They render the same components as M28-S21…S27, M39-S06 and M40-S07, so nothing is lost. They could be removed later; this audit does not delete anything.
- `/ui/catalog/*` and `/ui/printables/*` are the internal UI and printables catalogue. They are linked from the document pages. They are a design reference, not working screens.
- **Components**: an import-graph walk from every route entry (page, layout, route, proxy, instrumentation) reaches all 263 `.tsx` files under `apps/web/components`. **No component is unused.** The only files reachable solely through the UI catalogue or a shadowed page are the catalogue's own preview files (`app/ui/catalog/*`, `app/ui/printables/*`).

## 1c. Work pulled since 2026-11-20

`git log --since=2026-11-20 --name-only --diff-filter=A` lists 424 `.tsx` files added under `apps/web/app` and `apps/web/components` across 831 commits. 400 still exist; the other 24 were later removed or renamed (the `fin/mal/sur/uhc` programme pages became readable names, and `CanonicalRouteDirectory` and `MortuaryDirectory` were removed). Of the 400:

- None is unreachable from a route.
- 22 are reachable only through the UI catalogue or a shadowed page. These are the `app/ui/catalog` and `app/ui/printables` preview files and the 9 shadowed pages listed in 1b. All of them are expected.

The newly pulled screens that **were** hidden were hidden at the role-menu level (see 1d), not in the code.

## 1d. Role menus

The sidebar shows only the ids in `role-nav.json` for the signed-in role. Before this change, 49 catalogue screens were in no role's menu:

| Screens | Why they were not in a menu | Action |
|---|---|---|
| G-S01, S02, S03, S05, S07, S08, S09, S10, S12 | The shell itself shows these: sign-in, recovery, session lock, refusal, search, not found | None: by design |
| M18-S01…S09 (except S07) | Patient portal screens (`/portal/...`), with their own patient navigation | None: by design |
| **M17-P01…P08 S01/S02/S03** (24 specialty package screens) | **Hidden.** Built (`SpecialtyPackageScreen` calls the live specialty-core API: episodes, assessments, follow-ups; it fails closed when the package is off). Nothing linked to them. | Added an R02 "Specialty clinics / Consultations de spécialité" group with the 8 assessment screens. Each package screen already links its treatment and follow-up stages. |
| **M39-S06 System settings** | **Hidden.** Real (`fleet/Configuration` → cell-lifecycle-core `cells/{id}/configs`, approve, reject and roll back). | Added to R47 "Hospital systems" |
| **M40-S07 Backup rules and status** | **Hidden.** Real (`reliability/Posture` → reliability-core `backup-posture`, `backup-policies`, `posture-alarms`). | Added to R45 "Reliability & backups" and R47 "Reliability and recovery" |
| **M14-S04 Anaesthesia assessment and record** | **Hidden.** Real (`M14Workbench` screen M14-S04, surgery BFF, fails closed). | Added to R20 "Preoperative review" |
| **M04-S03 Admission assessment** | Reachable only through a link on the encounter worklist (M04-S01), which the admissions-area role R07 does not have in its menu | Added to R07 "Ward board" |
| **M04-S07 Discharge authorization** | Reachable only through the discharge journey strip | Added to R01 "Follow-ups", next to discharge planning (M04-S06) |
| M07-S04, M07-S05 | One allergy entry's history or correction. Opened from the allergy summary with an entry already chosen (`go("M07-S04")`, `go("M07-S05")` in `AllergyWorkbench`). | None: contextual, linked from the parent screen (the test checks the link) |
| M28-S26 Records behind a figure | Opened from a figure (`recordsHref` in `statistics/FigureTable`) | None: contextual (the test checks the link) |

No role menu points at an unknown id, and every role is used by a work area.

## Not made reachable

Nothing turned up that is a mock or demo-only prototype, calls a service that does not exist, or shows invented data, so nothing had to be held back. All the screens wired in above read and write through existing BFF proxies and Java services, and each fails closed when its module is off.

## Open points (outside this change)

- The 9 shadowed page files duplicate canonical screens and never render. Removing them is a separate, owner-approved clean-up.
- Specialty clinics: the R02 group lists all 8 installed packages (`INSTALLED_SPECIALTY_CODES`). A package the hospital has not activated shows the screen's own "not active at this hospital" message. Filtering the menu by the hospital's active packages would need a shell change in `AppShell.tsx`.
- Health programme pages (`/workforce/programmes/*`) are reached through the single Health programmes link, the role dashboard cards and each area's own page list. Malaria is linked only from the surveillance workspace. This area was not changed.
