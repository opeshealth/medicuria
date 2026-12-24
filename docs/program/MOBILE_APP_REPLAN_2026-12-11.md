# Staff phone app: re-plan by job (2026-12-11)

> **Older document.** Parts of it are wrong now. For the phone apps, read [01-architecture.md](../spec/01-architecture.md).

## Basis

- **What exists:** the phone menus in `apps/workforce-mobile/src/shell/routes.ts` and the screens built up to PR #610.
- **The jobs:** the 37 approved jobs in `deploy/synthetic/init/job-accounts.catalog`.
- **"Should have":** the web app's features for each job, filtered to work done on the move. This means work done at the bedside, in the corridor, at the gate or on call. Long configuration forms, payroll runs, finance closing and report design stay on the desk computer.
- **What this plan is not:** a clinical sign-off. None of the items below has been run on a phone.

## The biggest gap: jobs vs app roles

The phone knows 12 roles: doctor, nurse, ward nurse, lab, radiologist, sonographer, paediatrician, obstetrician, pharmacist, cashier, security and admin. The hospital has 37 jobs.

- **25 jobs have no matching phone role.** They get only the common items: alerts, emergency status, shifts, gate attendance and offline sync. They also get any screen their permissions happen to open.
- **The fix:** build the menu from the person's permissions, not from a fixed role. The menu would show every screen whose permissions the person holds. The role would then only choose the home screen and the order of items. This matches the 12-10 decision that dashboards merge per job and hide what the viewer cannot access.

## Shared by every job (common items)

| Have | Should have | Missing |
|---|---|---|
| Alerts, emergency status, casualty board (by permission), emergency access (opens the web page), shifts (today only), gate attendance, offline sync, profile, manual | My leave requests and balance; my payslips (read only); my upcoming roster; my training and certifications; colleague directory with call button; secure staff messaging | Upcoming roster: there is no HR route. Leave: the routes exist (`hr/me/leave`, `hr/me/leave-requests`) but there is no phone screen. Payslips: needs a route check. Certifications: placeholder only. Directory: `hr/staff-directory` exists but has no screen. Messaging: no service. |

## Clinical jobs

### Doctor, Specialist doctor (app role: doctor)

| Have | Should have | Missing |
|---|---|---|
| My queue, consultation (notes, diagnoses, orders, prescribe with allergy and interaction checks, admit, discharge), clinic day (arrive, seen, no-show, move), my results, referrals (act on existing ones), theatre today, antenatal, wards, ward patients, transfusion review, allergies, medicine orders (hold, stop, cancel), clinical notes (write, review, sign, amend) | Ward round list with quick notes; discharge summary sign-off; sick note and medical certificate; death certificate; patient search by name or record number; on-call handover; critical results pushed to the phone; request a consult from another specialty | Create a referral (needs the server to compute the note fingerprint). Patient search (the server matches exact name and date of birth only). Ward round list, death certificate and medical certificate (not checked; web routes need confirming). Reviewer picker for notes (currently a typed staff ID). |

### Paediatrician, Obstetrician (app roles exist)

| Have | Should have | Missing |
|---|---|---|
| Queue, my results, wards, ward patients (obstetrician also has antenatal) | Everything a doctor has. Paediatrics: growth charts and immunisation. Obstetrics: partograph, delivery record and caesarean section | **Clinic day, referrals, theatre and transfusion are missing from their menus.** Only the doctor list has them, so this is a one-line fix. Growth and immunisation have no server function. Partograph and delivery need a check of what the web has. |

### Surgeon, Anaesthetist (no app role)

| Have | Should have | Missing |
|---|---|---|
| Only what their permissions open. Theatre today shows if the token carries `m14:read`. | Theatre list, pre-op readiness, safety checklist, anaesthetic record (vitals and drugs during the operation), post-op orders, operative note | Phone role or permission-based menu. Operative summary signing (needs the hospital signing key; stays on a workstation). Anaesthetic record (not checked on the server). Creating an emergency theatre case (`m14:book`/`m14:schedule` not on the phone). |

### Nurse, Triage nurse (app role: nurse)

| Have | Should have | Missing |
|---|---|---|
| Triage worklist, walk-in, room balance, vitals with TEWS (one step), allergies record, casualty recording | Triage re-assessment timers; escalation call to doctor; patient search; queue display control | Patient search (see doctor). Escalation call: no service. |

### Nurse (ward), Ward manager, Theatre nurse

| Have | Should have | Missing |
|---|---|---|
| Ward nurse: doses due with five-rights checks, witness inbox, my tasks, handover, wards, ward patients, bed board with bed moves, transfusion bedside checks, notes, vital-sign correction, allergies | Ward manager: staffing for the shift, bed requests from the emergency unit, approve leave and swaps, incident report. Theatre nurse: theatre list, checklist, instrument and swab counts. All ward staff: fluid balance chart, wound and pressure-area care, fall-risk scoring | **Ward manager and theatre nurse have no phone role.** Ward manager approvals (leave, rosters): routes exist under HR, no phone screen. Swab and instrument counts, fluid balance, wound care: need a check of what the web and server have. Incident reporting: needs a check. |

### Laboratory scientist, Laboratory manager, Blood bank scientist

| Have | Should have | Missing |
|---|---|---|
| Lab board, collection with identity check and label read-back, receive, reject, results entry, verify, critical results, result and report amendment | Manager: turnaround alerts, QC failures, analyser status. Blood bank: crossmatch, issue and return of units, stock levels | **Laboratory manager and blood bank scientist have no phone role.** Blood bank issue and crossmatch: the server has M15 routes and the phone has only the bedside part. QC and analyser status: needs a check. |

### Radiologist, Radiographer (and sonographer)

| Have | Should have | Missing |
|---|---|---|
| Imaging board, book, acquire, report, verify, image viewer | Radiographer: worklist and acquisition only. Radiologist: urgent report queue, critical findings call | **Radiographer has no phone role** (sonographer exists, radiographer does not). Critical-finding acknowledgement: needs a check. |

### Pharmacist, Pharmacy technician

| Have | Should have | Missing |
|---|---|---|
| Pharmacy queue, dispense flow, stock, batch recall and quarantine | Technician: picking and stock counts only. Pharmacist: clinical review of new orders, interventions, controlled-drug register | **Pharmacy technician has no phone role.** Formulary editing (needs a terminology product id; desk task). Clinical review and interventions: needs a check of the M08 and M30 routes. |

### Dietitian, Kitchen staff (no app role)

| Have | Should have | Missing |
|---|---|---|
| Common items only | Dietitian: patient diet orders and assessments. Kitchen: meal list per ward with diet flags and allergies, delivery confirmation | No phone screens. The nutrition service is reachable through the gateway (`nutrition`), but no phone screen uses it. |

### Mortuary attendant (no app role)

| Have | Should have | Missing |
|---|---|---|
| Common items only | Body intake with identity check, storage location, release to family with ID check | No phone screens; needs a check of what the server has. |

## Patient-flow and support jobs

### Receptionist, Medical records officer (no app role)

| Have | Should have | Missing |
|---|---|---|
| Common items only | Receptionist: check-in, appointment booking and rescheduling, queue tickets. Records: chart retrieval requests, merge requests | **No phone role.** Rescheduling is built but hidden behind `m02:book`, which no phone role has by default. Patient registration on the phone is locked by design. |

### Cashier, Billing and insurance officer

| Have | Should have | Missing |
|---|---|---|
| Cashier: payments, discounts, claims and shift report, refunds, cash-up hand-over | Billing officer: claim status, payer replies, prior-authorisation checks | **Billing and insurance officer has no phone role.** Insurance settlement at the desk and invoice waiver have no server route. |

### Gate attendant, Driver / ambulance crew, Transport officer

| Have | Should have | Missing |
|---|---|---|
| Gate: gate, visitors (pass, blocked list, check-out), badge scan | Ambulance crew: incoming patient pre-alert, transfer jobs, vehicle checklist. Transport officer: trip requests and assignments | **Driver and transport officer have no phone role** and no phone screens. Visit access card redemption has no server. |

### Biomedical and facilities technician, Storekeeper, Procurement officer

| Have | Should have | Missing |
|---|---|---|
| Common items only | Technician: maintenance work orders, equipment faults by scan. Storekeeper: goods received, issues to wards, stock counts. Procurement: approve requests | **No phone roles.** These need a check of the operations-core maintenance, stores and procurement routes. |

## Management and administration jobs

### IT administrator, Access administrator

| Have | Should have | Missing |
|---|---|---|
| Overview, staff records with badges, sessions and access (opens the web page), verify staff ID, IT incidents, backups, reports, audit search, privacy requests, facility setup, merge request | Access admin: unlock accounts, revoke sessions, approve emergency-access reviews inside the app | **Access administrator has no phone role.** Sessions and unlocks are identity-service only, and the gateway does not reach identity. |

### Hospital director, Medical director, Finance manager, Statistician

| Have | Should have | Missing |
|---|---|---|
| Common items only | Live dashboard: bed occupancy, emergency load, theatre use, cash today, critical alerts. Approvals inbox (formulary, prices, settings). Mass-casualty declaration (director has it by permission). | **No phone roles** and no dashboard screen. Personal performance and key figures have no server function. |

### HR officer, Payroll officer, Privacy and audit officer

| Have | Should have | Missing |
|---|---|---|
| Common items only | HR: approve leave, staff lookup. Payroll: none on phone (desk job). Privacy: request queue, audit search | **No phone roles.** The screens already exist under admin (staff records, privacy, audit) but only the admin role sees them. |

## Proposed order of work

1. **Permission-based menu** (all 37 jobs get the screens their permissions open; role only picks the home screen). Biggest gain, small change. Add the missing items to the paediatrician and obstetrician lists at the same time.
2. **Self-service for everyone:** leave requests, staff directory with call button, upcoming roster (needs an HR route).
3. **Clinical gaps with server routes ready:** blood bank issue and crossmatch, ward manager approvals, dietitian and kitchen meal lists (nutrition service), reception check-in and booking.
4. **Gaps that need a server decision:** referral creation (server-side fingerprint), patient search by name, identity-service access through the gateway (sessions, unlocks, emergency access), director dashboard figures.
5. **Gaps that need a check of the web and server first:** death certificate, medical certificate, partograph and delivery, anaesthetic record, swab counts, fluid balance, mortuary, maintenance, stores, ambulance.

## Not on the phone by design

- Payroll runs.
- Finance closing.
- Report design.
- Long configuration forms: tariffs, lab test definitions, formulary products.
- Operative summary signing, which needs the hospital signing key.
- Patient registration, which is locked pending review.
