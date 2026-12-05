# v2.4 quick actions added to the doctor, office and diagnostics homes (2026-12-05)

Scope: quick-action links only. No request, permission check or data read was changed. A quick action grants nothing: the screen it opens checks access again.
Status: source edited in the `Medicuria-int` worktree, not committed, not built, not seen on screen. This is not acceptance evidence.

## How the row works now

- One row, at most five actions, the first one navy. The role's v2.4 actions come first in the spec's order, then the actions the home already had.
- The home is chosen by work area, not by role, so "role" below means the role that `role-nav.json` puts on that work area.
- Gate, unchanged in each dashboard:
  - Doctor and office: an action shows only when the status of its screen's own module is "available" or "check", and the screen is in the catalogue.
  - Diagnostics: the home itself only appears when its module may be opened; every action added there is a screen of that same module.
- No dashboard has a "more" disclosure, so actions beyond five are listed here instead of being shown.

## Added, per role

### Doctor home
| Work area (role) | Added, in row order | Row when everything may be opened |
| --- | --- | --- |
| Triage (R05 triage officer) | Emergency intake; Start assessment; Reassess | those three, New note, New order |
| Theatre (R20 surgeon) | Open surgical case; Review readiness; Record operation | those three, New note, New order |
| Referrals (R24 referral coordinator) | Open pending referral; Prepare referral; Review handover | those three, New note, New order |
| Specialty clinics (R02 specialist) | Review result | Review result, New note, New order, Find patient, Handover |
| Consultation and prescribing (R01 general practitioner) | none | unchanged: New note, New order, Find patient, Handover |

### Office home
| Work area (role) | Added | Row when everything may be opened |
| --- | --- | --- |
| Patients (R08 receptionist) | Confirm arrival | Find a patient, Register a new patient, Confirm arrival, Book an appointment, Find slot |
| Appointments (R09 appointment officer) | Find slot; Review waitlist | Book an appointment, Find slot, Review waitlist, Confirm arrival, Register a new patient |
| Billing (R26 accountant) | Review unreconciled transactions; Review denials and settlements; Run a report | those three, Take a payment, Review and issue invoices |
| Insurance (R27 insurance officer) | Check eligibility; Review denials and settlements | Check eligibility, Prepare a claim, Review denials and settlements, Request a prior authorisation, Take a payment |
| HR (R31 HR officer) | Open staff profile | Open staff profile, Open the staff roster, Review attendance and leave, Open an employment record |
| Procurement (R28) | Review approval; Open purchase order | Raise a requisition, Review approval, Open purchase order, Issue stock, Receive stock |
| Stores (R29 storekeeper) | Count stock | Receive stock, Issue stock, Count stock, Raise a requisition, Open work orders |
| Maintenance (R30 biomedical engineer) | Record maintenance; Review service return | Open work orders, Record maintenance, Review service return, Issue stock, Receive stock |
| Management (R38 hospital director) | Inspect clinical indicators | Operations dashboard, Inspect clinical indicators, Run a report, Open the bed board, Financial analytics |
| Facility settings (R39 administrator, R61 approver) | Open facility configuration; Open service catalogue | Open facility configuration, Configuration publication, Open service catalogue, Incident workspace, Backups and verification |
| Access (R43 security administrator) | Review access request; Onboard account; Review sessions | those three, Access reviews, Incident workspace |
| Fleet (R47 platform administrator) | Review service health; Open release qualification | Review service health, Open release qualification, Incident workspace, Open release plan, Backups and verification |
| Reliability (R45 infrastructure administrator) | Open release plan | Incident workspace, Backups and verification, Open release plan, Review service health, Access reviews |

### Diagnostics home
| Home (role) | Added | Row |
| --- | --- | --- |
| Pharmacy (R11 pharmacist) | Prepare dispensing | Open the dispensing queue, Prepare dispensing, Review a clinical release, Review dispensing exceptions, Check medicine stock |
| Laboratory (R15 technician) | Enter results; Review specimen | Open the bench worklist, Enter results, Review specimen, Acknowledge critical results, See laboratory orders |
| Imaging (R18 radiographer, R19 radiologist) | Review screening; Open study | Open the acquisition worklist, Review screening, Open study, Write a report, Verify reports |
| Blood bank (R23) | none: all three spec actions were already there | unchanged |

## Left out, with the reason

- R01 "Resume consultation": the spec says attend and resume need an atomic owner binding on the server first. "Attend next patient" stays out for the same reason.
- R02 "Open next episode" and "New assessment": specialty workspaces are blocked on approved clinical definitions (Issue #71), and "next" needs the server to pick the episode; a plain link to the list would promise more than it does.
- R61 "Inspect settings evidence": same screen as R39 "Open facility configuration"; one screen is offered once, under the R39 name.
- R26 "Review claim settlement" and R27 "Review denial": same screen; shown once as "Review denials and settlements".
- Roles with no home on these three dashboards (nothing to add to): R03, R04, R10, R12, R13, R14, R16, R17, R21, R22, R25 cashier ("Find invoice", "Reprint receipt"), R32, and the rest of the matrix marked "no home".
- Existing spec-named wording was not renamed (for example "Handover" stays, the spec says "Review assigned handover").

## Pushed out of the row by the five-action limit (still in the definitions, not shown)

- Imaging: "See imaging requests" (the request list keeps its own "Open" link).
- Doctor triage, theatre and referral homes: "Find patient" and "Handover" (the referral home shows its own "Review handover").
- Office: on each shared home, the other work areas' actions beyond the fifth, for example "Review waitlist" on the patients home, "Request a prior authorisation" and "Prepare a claim" on the billing home, "Access reviews" and "Configuration publication" on some system administration homes.

## Changes a reviewer should know about

- The first (navy) action changed on several office homes because the role's spec order now leads: patients home "Find a patient" (was "Register a new patient"), appointments "Book an appointment", billing "Review unreconciled transactions" (was "Take a payment"), insurance "Check eligibility", HR "Open staff profile", procurement "Raise a requisition", stores "Receive stock", maintenance "Open work orders", management "Operations dashboard" (was "Open the bed board"), facility settings "Open facility configuration", access "Review access request", fleet "Review service health".
- The billing home follows the accountant's list. A cashier using the same home now finds "Take a payment" fourth, not first. The home cannot tell the two roles apart.
- The spec says the platform administrator (R47) should have a separate technical home; the fleet home here only gained links.
- Several spec actions open a detail screen with nothing selected ("Confirm arrival" opens appointment detail, "Enter results" opens result entry, "Open study" opens the study viewer). What those screens show without a selection was not checked.

## Files changed

- `apps/web/lib/dashboards/doctor.mjs`, `doctor.d.mts`: `AREA_QUICK_ACTIONS`, `QUICK_ACTION_LIMIT`, `quickActions(statuses, workArea)`, ten labels in English and French.
- `apps/web/components/dashboards/doctor/DoctorDashboard.tsx`: passes the work area; icons for the new actions (icons already imported).
- `apps/web/lib/dashboards/office.mjs`, `office.d.mts`: new actions and a `lead` order per work area on each board, `ACTION_LIMIT`, `officeActions(board, statuses, workArea)`.
- `apps/web/components/dashboards/office/OfficeDashboard.tsx`: uses `officeActions`, takes an optional `workArea`.
- `apps/web/lib/dashboards/diagnostics.mjs`, `diagnostics.d.mts`: five new screen targets, five labels in both languages, `ACTION_LIMIT`.
- `apps/web/components/dashboards/diagnostics/DiagnosticsDashboard.tsx`: row cut at five.
- `tests/doctor_dashboard.test.mjs`, `tests/office_dashboards.test.mjs`, `tests/dashboards_diagnostics.test.mjs`: new assertions; none removed or loosened.
- No CSS file changed.

## Checked here

- `node --check` passes on the three `.mjs` files and the three test files.
- An inline node script on the real modules and `catalog.json`: every new screen is in the catalogue; every row above is what the functions return; a module that may not be opened adds no action; English and French have the same action keys; the row values written into the new test assertions match the script's output.

## Not verified

- The three test files do not start on this machine: `Cannot find module 'react'` (no node_modules). The new render assertions have never run.
- No TypeScript check and no web build; the `.tsx` and `.d.mts` edits were only re-read.
- Nothing seen on screen, in either language, at any width. Five buttons in the row were not checked on a phone.
- The French wording is the spec's; nobody from the departments has read it.
- `docs/engineering/verification/UIUX-PRESENTATION-2026-12-05/source-sha256.json` is now further out of date for these files.
