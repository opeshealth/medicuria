# Ward manager and ward nurse home: refused lists — findings and change, 2026-12-05

Scope: `/workforce/ward-manager` and `/workforce/nurse` (component `apps/web/components/dashboards/nurse/NurseDashboard.tsx`,
rules `apps/web/lib/dashboards/nurse.mjs`). Nothing was built, rendered or run against the stack. `deploy/` and `services/` were not edited.

## 1. Cause of each refusal

Every refusal is a missing permission on the account. No route is missing, no module gate is off (a closed M09/M10 gate answers
503 `module_not_authorized`, which the home shows as "not switched on", not as "your role cannot view").

Ward manager account (`wardmanager`, `$WARDMGR`): `deploy/synthetic/init/secrets.sh:396-403` gives
`bed:read,bed:manage,facility:view` and no patients. With pilot roles on (`deploy/synthetic/init/pilot-roles.catalog:17`) it also gets
`encounter.read,encounter.worklist,encounter.assign,encounter.transfer.accept,encounter.admission.approve,bed:assign` and the clinician's
patient list. It has no nursing, medication, observation or M37 permission in either case.

| Read | Answer | Permission needed | Where it is checked | Has it? |
| --- | --- | --- | --- | --- |
| `/api/nursing/proxy/my-tasks`, `/tasks-to-verify`, `/wards/<id>/tasks` | 403 | `nursing_task:read` (ward list also `bed:read`) | `services/clinical-core/.../nursing/NursingTaskJdbc.java:231` via `NursingDb.java:44` (`permission_denied`), mapped to 403 in `NursingHttpHandler.java:65` | No (has `bed:read`) |
| `/api/nursing/proxy/my-handovers` | 403 | `nursing_handover:read` | `NursingHandoverJdbc.java:134` | No |
| `/api/dose-administration/proxy/worklist` | 404 | `medication:read` | Web side first: `apps/web/lib/dose-administration/dose-administration-bff.mjs:31` (`cap:"medication:read"`), refused in `apps/web/lib/clinical-cell.mjs:125` | No |
| `/api/clinical/observation-governance/alerts` | 404 | `observation:alert_read` | Web side first: `apps/web/lib/observation-governance.mjs:175`, refused in `clinical-cell.mjs:125`; service check `ObservationAlertJdbc.java:75` | No |

Why 404 and not 403 for the last two: these two routes go through the shared clinical admission (`clinical-cell.mjs:84-125`). When the
session lacks the route's permission it answers `404 not_found` on purpose, so that a caller cannot tell a forbidden route from a missing
one. The request never reaches clinical-core. It is not a feature flag, not an undeployed route, not an unconfigured policy and not an
unknown id. The nursing proxy is different: it forwards the call and passes the service's own 403 through
(`apps/web/app/api/nursing/proxy/[...segments]/route.ts:56`).

Ward board notice "Some columns could not be read: Tasks, Doses, Alerts": same three refusals (my tasks, doses, observation alerts). Correct as shown.

Ward nurse account (`wardnurse`, `$WARDNURSE`, `secrets.sh:437`): has `observation.read` and `observation.write` but not
`observation:alert_read`, so the alert list answers 404 by the same rule. "On-duty alerts waiting": the account has no `m37:inbox` on the
operations audience (`secrets.sh:292` gives the clinical audience only; `secrets.sh:580-581` grant `m37:inbox` only to the clinician and
the platform administrator). Whether the home refused this before calling (module M37 not available to the session) or the service
answered 403 was not observed.

## 2. Decision per card

v2.4 role profile R07, Nursing supervisor (`MEDICURIA_FABLE_Master_UIUX_Design_v2.4.md:3780-3811`): the home is to show "capacity,
staffing, overdue tasks, handovers and care plan reviews", with "unresolved safety tasks, overdue doses, transfers; occupancy with
denominator" as indicators, and "no implied broad authority". So the five cards belong on this home; the gap is in the account.

| Card | Decision | Why |
| --- | --- | --- |
| Doses overdue | (i) provisioning gap | R07 lists overdue doses and the Medication exceptions group (M09-S01/S04/S05) |
| Nursing tasks overdue | (i) provisioning gap | R07 lists overdue tasks and Task coverage (M10) |
| Handovers to acknowledge | (i) provisioning gap | R07 lists unacknowledged handover as an exception |
| Observation alerts open | (i) provisioning gap, for ward manager and ward nurse | Unresolved safety items on the ward; the service keeps this list facility-wide so whoever is on duty sees it (`ObservationAlertJdbc.java:73`) |
| On-duty alerts waiting | (i) provisioning gap, plus an M37 role route | Only staff with `m37:inbox` have an inbox; no role is addressable until a route is activated in M37-S03 |

Also done under (ii), because R07 asks for "occupancy with denominator" and the ward manager can read it today: the charge view now shows
three figures for the chosen ward — Beds occupied (n of beds in service), Beds free, Beds out of service — taken as-is from the existing
`/api/beds/proxy/occupancy` read. No new endpoint, no computed value. Admissions, transfers and discharges stay in their existing panel.

## 3. Permissions the hospital's role setup must grant (NOT applied)

Ward manager / charge nurse, to read the home:
- clinical: `nursing_task:read`, `nursing_handover:read`, `medication:read`, `observation:alert_read`
- operations: `m37:inbox`
- The dose list covers only patients in the account's care scope, so the account needs a patient scope (pilot roles give it the clinician's).
- For the hospital to decide, as duties require (not needed to read the home): `nursing_plan:read`, `nursing_task:assign`,
  `nursing_task:escalate`, `nursing_handover:acknowledge`, `observation.read`, `observation:alert_acknowledge`, `observation:alert_act`,
  `observation:alert_escalate`.

Ward nurse: clinical `observation:alert_read` (and `observation:alert_acknowledge` / `observation:alert_act` as duties require);
operations `m37:inbox`.

Where the local stack would add them:
- Ward manager clinical: `deploy/synthetic/init/secrets.sh:399` (`grant.5.capabilities=`), or the `wardmanager|clinical|care|` line at
  `deploy/synthetic/init/pilot-roles.catalog:17`.
- Ward nurse clinical: `deploy/synthetic/init/secrets.sh:437` (the `$WARDNURSE|P|` line).
- `m37:inbox`: persona lines `secrets.sh:272` (wardmanager) and `secrets.sh:292` (wardnurse) as `$CLIN=;$OPS=m37:inbox`, as line 271 does
  for the clinician, plus `$WARDMGR|m37:inbox` and `$WARDNURSE|m37:inbox` beside `secrets.sh:580-581`.
- Production: `deploy/production/CLINICAL_OPTIONAL_CONNECTIONS.md:62` already tells the hospital to give the observation alert permissions.

## 4. Presentation change

- A list refused for the role is left out of the top row. A list that failed, is loading, needs a new sign-in or is switched off always
  stays in the row with its message.
- If all five are refused, the row is one plain line: "Your role cannot view these lists. Ask the system administrator if this is wrong."
  / "Votre rôle ne permet pas de consulter ces listes. Adressez-vous à l’administrateur du système si c’est une erreur."
  (`data-nurse-locked`, inside the same `data-nurse-urgent` section, which then carries `data-locked` and sits at the bottom of the page).
- The tab panels and the side panels are unchanged: each still says "Your role cannot view this list" for its own list, so nothing is hidden entirely.
- The ward board notice about unread columns is unchanged.
- All existing ids, `data-*` attributes and strings are kept.

## Files changed

- `apps/web/lib/dashboards/nurse.mjs` — `urgentView`, `wardFigures`; text keys `deniedAll`, `wardFigures`, `bedsOccupied`, `bedsFree`, `bedsOut`, `ofBeds` (EN and FR)
- `apps/web/lib/dashboards/nurse.d.mts` — their types
- `apps/web/components/dashboards/nurse/NurseDashboard.tsx`
- `tests/nurse_dashboard.test.mjs` — two tests added, none changed

## Tests

- `node --test tests/nurse_dashboard.test.mjs`: cannot start here (`Cannot find module 'react'`, no node_modules). Not a pass.
- The assertions of the two new tests, and the EN/FR key parity check, were run inline with node against `nurse.mjs` and the component source: passed.
- `node --check` on `nurse.mjs` and the test file: passed.

## Not verified

- Type check, build and any render of the component; the new JSX was re-read only.
- The screen in a browser, in either language, for either account.
- That granting the permissions clears the refusals (not applied, stack not run).
- Why the nurse's on-duty list is refused before or at the service (see section 1).
- French wording of the new strings has not had human review.
- `docs/engineering/verification/UIUX-PRESENTATION-2026-12-05/source-sha256.json` hashes for these files are now out of date.
- A real 404 from a route that is truly missing would also read as "role cannot view" (existing rule in `readPhase`, not changed) and so would also be left out of the top row; its panel still shows the message.

## Gap pass (2026-12-05, nurse and ward manager homes)

Changed (only `apps/web/components/dashboards/nurse/*`, `apps/web/lib/dashboards/nurse.mjs`, `nurse.d.mts`, `tests/nurse_dashboard.test.mjs`):
- Tabs and side lists the role may not read are now left out, the same rule as the top row (`readableParts` in nurse.mjs). Only a `denied` read is left out; loading, failed, sign-in and switched-off reads stay visible. If every tab is refused, one plain line (`data-nurse-lists-locked`); if every side list is refused, one plain line (`data-nurse-panels-locked`). The selected tab falls back to the first shown tab. ADT is left out only when both its reads are refused.
- Quick actions follow v2.4 role profiles (`quickActionKeys`): ward nurse R06 = Ward board, Record vitals M06-S01, Open due dose M09-S01, Record task M10-S03, Handover M10-S04; nursing supervisor R07 (charge view) = Ward board, Review overdue tasks M10-S01, Review care plan M10-S05, Review handover M10-S04. All IDs exist in catalog.json; same gate as before (module status "available"). EN/FR labels from the spec. The spec has no separate "administering nurse" profile; R06 covers it.
- ADT tiles ("Admissions", "Discharges") no longer break inside words: flex tiles sized to content, min 8.5rem, wrap as whole tiles; labels use normal word wrapping. Quick action links no longer use `overflow-wrap:anywhere`.
- Tests: ward shortcut assertion changed from M10-S01 to M10-S03 (deliberate, spec R06); two new tests for quick actions and left-out parts.

Left as is: board note "Some columns could not be read" stays (a failed/refused join must stay visible); observation alerts refusal is provisioning, access unchanged; StatTile (kit) wrapping of the ward bed tiles not editable here.
Tests run: `node --check` on all changed JS/test files; new test bodies run with node inline against the real module (pass). Not run: full test file (needs react), web build, type check, browser at 1440/1024/375 (CSS reasoned only).
