# Morning report: overnight 18–19 December 2026

## Where things stand
- **Live** (app.medicuria.com): release `9b1fd509a`, deployed at 02:57. Backed up first (`/opt/medicuria/backups/pre-9b1fd509a-202612190239`: full database dump and secrets). 31 services up, 0 unhealthy. A real doctor sign-in from outside works; the drawn home loads with real counts and the hospital name.
- **Demo** (medicuria.hospital:13443): the same code. The payroll database change was applied after a backup (`D:\MedicuriaBackups\hr-before-V505-*.dump`). Sign-in was checked as Pharmacist.
- **Merged tonight:**
  - [#677](https://github.com/opeshealth/medicuria/pull/677): wiring, backend reads, visual pass round 2
  - [#678](https://github.com/opeshealth/medicuria/pull/678): demo permission scopes
  - [#679](https://github.com/opeshealth/medicuria/pull/679): demo importer fixes
  - Earlier: #674, #675 and #676. All of them are now on live too.

## What was built tonight
**Drawn screens connected to services that already existed** (the drawn UI is unchanged):
- **Doctor:** stock requests, triage answers in the queue, handovers sent and their history, shift-swap requests, leave, investigations awaiting results, the Waiting tab of the results inbox, inpatient diagnoses, signing keys.
- **Wards:** transfers awaiting, discharges to authorise, vital-sign alerts, ward handovers.
- **Emergency:** outcomes to confirm, today's admitted, discharged, transferred and died figures, identities still to complete.
- **HR:** 17 staff lists, the expiring contracts and licences card, and the staff file's roster, pay, bank account and sign-in account link.
- **Notifications:** inbox and delivery choices on five more workspaces.
- **Pharmacy:** supplier profile, medicine names (the "Medicine name unavailable" bug is fixed), rules in words.
- **Stock office:** barcodes, figures, losses, stock card, report charts.
- **Lab:** test prices, analyser results waiting for review, sample types in words.

**New backend:** all read-only except the payroll and arrival changes.
- Seven HR lists.
- Pending analyser results.
- Appointments now return their time and service, so reception's When and Service columns fill.
- **Payroll employer contributions:** rates come from the approved rules, and net pay is unchanged.
- **Ambulance:** now accepted as an arrival channel.
- **Emergency arrivals:** the patient's language is optional and stored as "not recorded". It is never taken from the staff member's screen language, which was a data error found tonight.

**Hospital settings:** pay day (28th), cut-off day (20th), 13th month (off), HR expiry warning (90 days), currency shown as FCFA, the cash notes and coins list. The support phone in Help comes from the hospital profile.

**Visual pass, round 2 (measured against the drawings):**
- nurse, reception, emergency: 16 screens fixed
- payroll and director: 36 of 38 screens
- theatre: 37 of 42 screens

## Demo data (your 500-patient set)
- Imported on the **demo only**, through the services (no direct database writes). Result: **498 patients registered** (all read back), **137 visits opened**, **90 allergies recorded**, 1,630 triage steps done. 294 triage journeys stopped at `payment_not_cleared`: the hospital's rule that the registration fee is paid before triage, which the service enforces. The next run uses `BILLING=1` (after `add-billing-clients.sh`) to pay the fee through the cashier service, and the rest follows. A rerun is safe: it replays and never duplicates. Receipt and discrepancy report: `deploy/synthetic/import` run output (`receipt-v4.json`, `discrepancy-v4.json`).
- Two patients were left out because their sex is recorded as "unknown" or "other", which Medicuria doesn't allow.
- Left out on purpose, each with its reason in the receipt:
  - past visits: replaying them would show them as today's
  - appointments
  - lab orders, until the test-name map is supplied
  - prescriptions, which need the medicine list map
- Nothing was put on live.

## Test results
- **Web type check:** clean.
- **Node tests:** 2,483 of 2,518 pass. Of the 31 failures:
  - 15 need a PostgreSQL test database that isn't running here.
  - 16 already failed on main; the list is below.
- **Java:** every changed service compiled and built in its image (clinical, HR and payroll, scheduling, operations). Building the HR image found one test compile error, which is fixed.
- **Checks:** facility settings pass (261), the hard-coded-value check passes, job menus pass, acceptance notes pass.

## Decisions needed from you
1. **Doctor booking:** the Doctor job may not book appointments or follow-ups, so those drawn forms are refused. Should doctors book directly (common in Cameroon), or does reception book?
2. **Director overview:** the director's drawn screens show money, budget, suppliers, stock, leave, the audit log and emergency access. The director's account may read none of these, so they stay "Not connected". Should the director get a read-only overview permission?
3. **Reception language box:** when a patient's language is "not recorded", the correction form starts on French, so any correction saves French. I propose an empty "choose" option that must be picked. This is a screen change.
4. **Digit grouping:** "5 000" is now the same for every hospital. Should it be a per-hospital setting?
5. **Still open from before:**
   - shrink-to-fit on small screens
   - theatre nurse holding anaesthesia permissions (reverted)
   - the director's approvals inbox (architecture: which service owns it)
   - billing officer tiles (2 against 4 drawn)
   - the Doctor job's Incidents permission and the Nurse job's Clinical documents permission
   - drawn inpatient pages for the ward manager
6. **Security finding:** three printout previews put the document's HTML straight into the page (billing preview, billing print preview, reception workflows). Fixing it changes how the "On screen" view looks. Recommended: a sandboxed frame, the way the other previews already work.

## Still not connected (needs new backend), by area
- **Doctor:** reason and phone on follow-ups, a to-do list in handovers, reminders on tasks, messaging colleagues, an activity feed, order search, doctor blood requests, the referral direction (sent or received).
- **Emergency:** resuscitation record, observation beds, emergency shift handover, deaths register list, arrival mode on the queue.
- **Wards:** list of finished stays (the "Left" card and the print list).
- **Maternity:** gravida, para, due date and the rest.
- **Theatre:** sterilisation (CSSD), sets, implants, registers.
- **HR:** about 70 lists not built yet (vacancies, training, appraisals, payslips, CNPS and the rest), and the payslip preview's identity, employer and signature parts.
- **Health programmes:** about 20 pages.
- **Imaging:** measurements and uploads.
- **Portal:** care, family and notices.
- **Lab:** send-outs and outside laboratories.
- **Notifications:** message type, so messages can be sorted by kind.

The contract drafts for most of these are already in `docs/drawings/contracts-needed/`.

## Older failing tests (on main before tonight)
- Control heights between 24 and 43 px in 13 drawn rules (the test doesn't allow the 32 px row controls that AGENTS.md permits).
- Offline chip shrinks to a dot on phones.
- Shell navigation style rule.
- One account in several jobs (shared helper accounts, done on purpose).
- About 15 plain-word pages still to add to the readable-address list.
- Three profile values that no settings section can save yet.
- Workforce home routing tests that still expect the old dashboards.
