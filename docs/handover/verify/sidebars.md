# Drawn sidebars: drawing vs role-nav.json (18 December 2026)

Method: for every row of each drawing's INTEGRATION.md "Roles and menus" table, `apps/web/lib/app-shell/role-nav.json` `drawn` was searched for the closest menu (same labels, Jaccard match; `@` aliases followed). Labels and order compared in English; badge counts such as "(3)" ignored. Drawing 22 has no menu table.

Status: **OK** = same items in the same order. **OK-extra** = only Stock requests extra (handover asked for it) or a drawn badge number. **ARTEFACT** = a label with a comma split by the table parser, or a French/state row of the nurse table. **OPEN** = the drawing's role has no drawn menu of its own in role-nav.json (the closest match is another role's menu, which the shell filters per permission) or items differ; needs a profile/job mapping decision.

Not checked by this pass: icons, French labels, targets. Top bars: only pharmacy R11 and laboratory R15 have drawn top bars; their search text matches the drawings.

| Drawing | Role | role-nav profile (closest) | Status | Drawing only | role-nav only |
|---|---|---|---|---|---|
| 1-cashier-billing-finance | Cashier | R25 | OK-extra |  | stock requests |
| 1-cashier-billing-finance | Billing officer | R26 | OK-extra |  | stock requests |
| 1-cashier-billing-finance | Finance manager | JOB-FINANCEMANAGER | OK-extra |  | stock requests |
| 10-emergency | Emergency reception | R05 | OPEN |  | shift handover |
| 10-emergency | Triage nurse | R05 | OK |  |  |
| 10-emergency | Emergency nurse | R04 | OPEN | stock requests |  |
| 10-emergency | Emergency doctor | R04 | OK |  |  |
| 10-emergency | Charge nurse | R04 | OPEN | new arrival, stock requests, reports and registers, emergency settings |  |
| 10-emergency | Medical director | R04 | OPEN | reports and registers, emergency settings | resuscitation, observation beds, shift handover |
| 11-payroll | Payroll officer | R32 | OK |  |  |
| 11-payroll | Accountant | R32 | OK |  |  |
| 11-payroll | Hospital director | R32D | OK |  |  |
| 11-payroll | HR manager | R32H | OK |  |  |
| 11-payroll | Staff member | R32S | OK |  |  |
| 12-director | Hospital director | R38 | OK |  |  |
| 12-director | Acting director | R38A | OK |  |  |
| 12-director | Deputy director (second signature) | R38D | OK |  |  |
| 13-theatre | Theatre nurse | R22 | OK |  |  |
| 13-theatre | Surgeon | R20 | OK |  |  |
| 13-theatre | Anaesthetist | R21 | OK |  |  |
| 13-theatre | Recovery nurse | R21 | OPEN |  | readiness, theatre settings |
| 13-theatre | Sterilisation technician | R22 | OPEN | sterilisers | theatre schedule, readiness, recovery, anaesthesia chart |
| 13-theatre | Ward manager | R20B | OK |  |  |
| 14-wards-maternity | Ward nurse | R07 | OPEN | tests, imaging and blood | nurse assignments, discharges, registers and reports, ward settings, tests, imaging and blood, newborn records |
| 14-wards-maternity | Ward manager | R07 | ARTEFACT | tests, imaging and blood | tests, imaging and blood |
| 14-wards-maternity | Ward doctor | R03 | ARTEFACT | tests, imaging and blood | tests, imaging and blood |
| 14-wards-maternity | Midwife | R57 | ARTEFACT | tests, imaging and blood | tests, imaging and blood |
| 14-wards-maternity | Admissions clerk | R10 | OK |  |  |
| 15-administration-it | System administrator | R39 | OPEN |  | module competency |
| 15-administration-it | Security and privacy officer | R41 | OPEN | retention, holds and disposal | retention, holds and disposal, data erasure requests |
| 15-administration-it | Clinical content lead | R40 | OK |  |  |
| 15-administration-it | IT engineer | R44 | OK |  |  |
| 15-administration-it | Hospital director | R18P | OPEN | configuration changes, access reviews, audit evidence exports, retention, holds and disposal, recovery, it incidents | portal invitations, family access, installer |
| 16-blood-bank-mortuary | Blood bank technician | R23 | OK |  |  |
| 16-blood-bank-mortuary | Nurse | R23 | OPEN | bedside verification, transfusion monitoring | donors and collection, unit intake and screening, blood unit inventory, compatibility and reservation, issue and return, discard register |
| 16-blood-bank-mortuary | Blood bank lead | R23 | OPEN | settings | blood requests, issue and return |
| 16-blood-bank-mortuary | Mortuary attendant | R36 | OK |  |  |
| 16-blood-bank-mortuary | Hospital director | R36 | OPEN | transfusion reactions, settings | mortuary intake, storage and custody transfer, handover record |
| 17-insurance-referrals-transport | Insurance officer | R27 | OK |  |  |
| 17-insurance-referrals-transport | Hospital director | R27 | OPEN |  | eligibility, authorisation requests, authorisation tracking, submission and answers |
| 17-insurance-referrals-transport | Doctor | R24 | OPEN | authorisation requests | transition handover, transport requests |
| 17-insurance-referrals-transport | Referral coordinator | R24 | OK |  |  |
| 17-insurance-referrals-transport | Transport dispatcher | R33 | OPEN |  | trip costs |
| 17-insurance-referrals-transport | Ambulance crew | R49 | OPEN |  | trip costs |
| 18-support-services-clinics | Dietitian | R34 | OPEN |  | meal substitutions, kitchen incidents |
| 18-support-services-clinics | Kitchen lead | R35 | OPEN |  | meal substitutions, kitchen incidents |
| 18-support-services-clinics | Nurse | R02 | OPEN | patients and diets, diet orders, meal delivery, work orders |  |
| 18-support-services-clinics | Biomedical technician | R30 | OK |  |  |
| 18-support-services-clinics | Specialist doctor | R02 | OK |  |  |
| 18-support-services-clinics | Department head | R30 | OPEN | hospital operations, clinical analytics, report exports, settings | maintenance records |
| 18-support-services-clinics | Hospital director | R38S | OPEN | return to service or retirement, settings | indicators, report schedules, reporting areas, data needing attention, report archive, report forms |
| 18-support-services-clinics | Statistician | R38S | OPEN |  | indicators, report schedules |
| 19-health-programmes | Clinician | R52 | OK |  |  |
| 19-health-programmes | Surveillance officer | R51 | ARTEFACT | outcome, death and referral link | outcome, death and referral link |
| 19-health-programmes | Community agent | R51C | OK |  |  |
| 19-health-programmes | Coverage officer | R53 | OK |  |  |
| 19-health-programmes | Finance officer | R54 | OPEN | charges, invoices and claims | charges, invoices and claims, cover tariffs |
| 19-health-programmes | Programme lead | R55L | OK |  |  |
| 19-health-programmes | Hospital director | R55 | OPEN |  | cover tariffs |
| 2-doctor | Single role | R01 | OK-extra | results inbox 7 | results inbox |
| 20-patient-portal-staff-phone | Patient | R18P | OPEN | my care, my health record, book an appointment, my appointments, messages to the care team, my bills, preferences and corrections | portal invitations, installer, settings |
| 20-patient-portal-staff-phone | Family proxy | R09 | OPEN | my care, my health record, my appointments, messages to the care team, my bills | doctor and room availability, waiting list and moves, possible duplicate patients |
| 20-patient-portal-staff-phone | Staff member | R18S | OK |  |  |
| 20-patient-portal-staff-phone | Self check-in and public screens | R18K | OK |  |  |
| 20-patient-portal-staff-phone | Administrator | R18P | OK |  |  |
| 21-records-corrections | Medical records officer | R37 | OK |  |  |
| 21-records-corrections | Doctor | R37 | OPEN | allergy status correction, medication reassessment | possible duplicate patients, merge approval and history, document archive and print |
| 21-records-corrections | Nurse | R09 | OPEN | observations to verify, observation correction, administration correction, allergy status correction | doctor and room availability, waiting list and moves, possible duplicate patients |
| 21-records-corrections | Appointments clerk | R09 | OK |  |  |
| 21-records-corrections | Storekeeper | R09 | OPEN | stock transfer between stores, return to store or supplier | doctor and room availability, waiting list and moves, possible duplicate patients |
| 21-records-corrections | Administrator | R37 | OPEN | doctor and room availability, settings | possible duplicate patients, document workbench, signature and amendment |
| 3-nurse | Normal | R06 | OK-extra |  | stock requests |
| 3-nurse | Loading | R06 | ARTEFACT | mon travail, file de triage, signes vitaux, prescriptions médicales, prélèvements, hospitalisés, tournée des médicaments, tour de salle, documents cliniques, ma journée, tâches, transmissions, équipe et planning, rapports, aide | my work, triage queue, vital signs, doctor's orders, samples, inpatients, medication round, ward round, clinical documents, my workday, tasks, handover, team & roster, reports, stock requests, help |
| 3-nurse | Error | R06 | OK-extra |  | stock requests |
| 3-nurse | Offline | R06 | ARTEFACT | mon travail, file de triage, signes vitaux, prescriptions médicales, prélèvements, hospitalisés, tournée des médicaments, tour de salle, documents cliniques, ma journée, tâches, transmissions, équipe et planning, rapports, aide | my work, triage queue, vital signs, doctor's orders, samples, inpatients, medication round, ward round, clinical documents, my workday, tasks, handover, team & roster, reports, stock requests, help |
| 3-nurse | Signed out | R06 | OK-extra |  | stock requests |
| 3-nurse | Not allowed | R06 | ARTEFACT | mon travail, file de triage, signes vitaux, prescriptions médicales, prélèvements, hospitalisés, tournée des médicaments, tour de salle, documents cliniques, ma journée, tâches, transmissions, équipe et planning, rapports, aide | my work, triage queue, vital signs, doctor's orders, samples, inpatients, medication round, ward round, clinical documents, my workday, tasks, handover, team & roster, reports, stock requests, help |
| 4-reception | Single role | R08 | OK |  |  |
| 5-pharmacy | Pharmacist | R11 | OPEN | prescription queue 12 | prescription queue, procurement, users & roles, settings, stock requests |
| 5-pharmacy | Head of pharmacy | R11 | OK-extra | prescription queue 12 | prescription queue, stock requests |
| 5-pharmacy | Dispensing technician | R11 | OPEN | prescription queue 12 | prescription queue, procurement, reports, medication review, drug interactions, returns & waste, users & roles, settings, stock requests |
| 6-laboratory | Lab technician | R15 | OPEN | menu, analyser results, sent out tests | settings, stock requests |
| 6-laboratory | Lab supervisor | R15 | OPEN | menu, analyser results, sent out tests | stock requests |
| 7-stock-office | Storekeeper | R29 | OPEN |  | supplier returns |
| 7-stock-office | Stores manager | R29 | OPEN | approval queue, reorder, purchase requisitions, purchase orders, supplier categories, stock ledger, period close, three-way match, ward consumption, supplier statements, stock and accounts, settings | picking queue, supplier returns, donations |
| 7-stock-office | Procurement officer | R28 | OPEN |  | supplier returns, contracts |
| 7-stock-office | Department requester | R29D | OK |  |  |
| 7-stock-office | Auditor / approver | R29A | OPEN | approval queue, period close, loans and consignment, quality complaints, store inspections, issue notes, count reconciliation, issued vs received, three-way match, ward consumption, controlled register, supplier statements, stock and accounts, batch trace, suppliers | approvals |
| 8-imaging | Imaging reception | JOB-RADIOLOGIST-2 | OPEN | new order | approvals, screening review, scanning queue, reporting queue, verification queue, critical findings, rooms and machines, maintenance and qc, radiation dose log, staff dose badges, contrast and consumables, repeat and reject, studies and images, audit trail, settings, stock requests |
| 8-imaging | Radiographer | R18 | OK-extra |  | stock requests |
| 8-imaging | Sonographer | R17 | OK-extra |  | stock requests |
| 8-imaging | Radiologist | R19 | OK-extra |  | stock requests |
| 8-imaging | Head of imaging | JOB-RADIOLOGIST-2 | OK-extra |  | stock requests |
| 8-imaging | Ordering doctor (preview) | R32S | OPEN | new order, my imaging results | payslips, pay questions, notifications |
| 9-hr | HR officer | R31 | OK |  |  |
| 9-hr | HR manager | R31 | OK |  |  |
| 9-hr | Department head (Nursing) | R31 | OK |  |  |
| 9-hr | Staff self-service | R58 | OK |  |  |
| 9-hr | Payroll officer | R31 | OPEN |  | conduct and relations, health and safety |
| 9-hr | Occupational health | R31OH | OK |  |  |
| 9-hr | Director | R31 | OK |  |  |

## Visual pass 18 Dec (SHELL)

Measured with shoot.mjs (computed styles). Drawing vs app, 1366 and 375 px, EN; sign-in also 768 px and FR.

| Item | 375 | 768 | 1366 | Measured (drawing vs app) and fix |
|---|---|---|---|---|
| Sidebar (9-hr vs HR manager, 14-wards vs Ward nurse) | OK | - | OK | width 254 vs 254; item 232x34 vs 232x34 (some 34.8); 14.5px/500, radius 6, bg rgb(7,54,86) all equal; icon 20px |
| Top bar desktop | - | - | OK | 68px high, white, padding 0 24px on both |
| Page area padding, drawings 7-21 | FIXED | FIXED | FIXED | drawing 18px 22px 40px (8-imaging 60px foot; phone 12px 10px 90px) vs app 8px 16px 20px 21px: now matched per drawing via `.main:has(.dw-N)`; drawings 1-6 keep 8px 16px 20px 21px |
| Phone menu bar (#mbar, drawings 1-21) | FIXED | FIXED | n/a | drawing: fixed foot bar, My work / first menu page / Menu, 56px buttons, current #14667F bold; app had none. Added `.mbar` in AppShell; the top-bar Menu button gives way to it at 900px and under; words 12px (drawing 10.5px, AGENTS minimum) |
| Phone top bar | OPEN | OPEN | n/a | drawing: one 58px row (seal, search, bell, initials); app: 116px (Menu/brand/language/avatar row + search row). Needs a top-bar rework; not done in this pass |
| Doctor home "Follow-ups (Today)" at 1366 | OK | OK | FIXED | the flex h2 split "Follow- ups" and "(Today )" into columns; now one inline run |
| HR home: "My work" active state at /workforce | - | - | OPEN | drawing: My work bold on rgb(20,102,127); app at /workforce: 500, transparent (home path resolution) |
| Sign-in anatomy figure | FIXED | FIXED | OK | canvas could stay blank after a resize (loop stopped under reduced motion, or rAF paused); a ResizeObserver now restarts the draw |
| Sign-in quick-access tabs | FIXED | FIXED | FIXED | 40px vs 44px (48px phone) AGENTS minimum: now var(--control-height) |
| Sign-in FR at 768 | OK | OK | - | no sideways scroll (-15), lang=fr, no unlabelled icon buttons |
