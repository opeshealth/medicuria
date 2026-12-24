# Workforce app: connection to Medicuria (checklist, 2026-12-10)

## The blocker
Phones can only get Medicuria tokens for three services: offline sync, HR (attendance, workday, profile, gate badge) and the patient portal
(`deploy/synthetic/init/secrets.sh`, issuer `exchange()`; `docs/deployment/MOBILE_APPS_LIVE_CONFIGURATION.md` line 40 forbids clinical and
operations audiences for mobile). Every clinical, lab, pharmacy, billing, ward and admin function is reachable only through the web BFF, which
works with a browser cookie, not a phone. Choosing how a phone reaches them is an owner/architecture decision:
- A. A mobile gateway (server-side token exchange for the phone's signed-in session, same permission checks as the web BFF). Recommended.
- B. Allow the staff mobile client the clinical/operations audiences at the issuer. Contradicts the current security rule.

## Reachable today (direct)
Sign-in (OIDC PKCE + staff ID PIN pages), attendance (gate poster scan), my workday/shifts, my profile, colleague badge check.

## Exists in Medicuria, needs the gateway and an adapter
Triage worklist, intake, vitals (OBSERVATION_RECORD command), walk-in (consultation arrivals), rooms/consult points, doctor queue start/complete,
consultation notes and diagnoses, lab orders/collect/result/verify/release, prescribing (M08 order + authorize), pharmacy queue and dispense
(multi-step), stock, cashier invoices/payments/shifts, claims, wards/census/bed board, ward observations, MAR (check, witness, administer),
handover, notifications (M37 inbox), timetable (rosters), reports (M28), admin: staff, departments, consult points, wards/beds, price list,
lab config, insurers, questionnaires, settings, backups, audit, privacy requests, patient merge.
Lab (M11), pharmacy (M13), billing (M19) and insurance (M20) also return 503 until enabled for the facility (Issue #71 gates stay).

## No Medicuria backend yet (must be built)
Visitor passes and gate check-in/out, blocklist; access-card redeem; mass-casualty incidents and emergency banner; push-token registration;
app version gate; staff certification exams; TEWS preview; doctor presence/duty toggle; visit types; go-live checklist; kiosk devices and
test-print; invoice defer; per-user performance; bulk lab-test import; bed delete; 2FA/password admin (left to identity provider).

## Demo accounts
The live server (app.medicuria.com) runs the synthetic stack with demo personas on; the synthetic staff mobile client exists there
(`medicuria-synthetic-staff-mobile`, issuer `https://app.medicuria.com/oidc`). The app's role buttons can sign in through the issuer's persona
page with `login_hint` (Doctor=clinician, Nurse=wardnurse, Triage nurse=triagenurse, Pharmacist, Lab technician=labtech, Cashier/billing,
IT admin=itadmin, and the rest in deploy/synthetic/PERSONAS.md).

## Screen wiring status (2026-12-10, branch claude/workforce-mobile-gateway)
Every screen API now goes through the gateway (`src/medicuria/gateway.ts`). Where Medicuria has no matching function the call throws
`notYet('<plain words>')` and the screen shows its normal error state; nothing returns invented or empty-looking data.

Wired to Medicuria:
- Doctor queue, rooms, transfer (REMOVE + re-queue), start consultation: clinical `triage/consultation-queue`, `triage/consultation-points` (`src/staff/api.ts`).
- Consult visit header: queue row + `triage/consultation-queue/{entryId}/triage`; departments and rooms from consultation points (`src/doctor/api.ts`).
- Triage nurse worklist (read only): `triage/facility-queue?view=AWAITING_PRIORITY` (`src/triage/api.ts`).
- Lab board read, verify, release: `clinical/lab/*` (`src/orders/api.ts`). Pharmacy queue and stock read: `pharmacy/queue`, `pharmacy/stock`.
- Wards occupancy and handovers (`src/ward/api.ts`); timetable from `hr/rosters`; my shifts, profile and workday from `hr/me/*`;
  notifications from operations `connectors/M37/inbox` (`src/profile/api.ts`); admin consultation-point list and my attendance (`src/doctor/adminApi.ts`).

`notYet` (no verified Medicuria contract for the phone yet):
- Triage: saving vitals (Medicuria needs first look, call, begin assessment, one command per sign, SpO2 with room air/oxygen), red-flag
  acknowledgement (board hidden), patient search, walk-in, visit types. TEWS preview is the device calculation only.
- Doctor: notes, diagnoses/ICD search, lab test catalogue and ordering (governed catalogue ships empty), prescribing, finishing a
  consultation with disposition, chart, results, presence/seat, intake correction.
- Lab collection and result entry (need identity check, label read-back, analyte catalogue); imaging board; pharmacy dispensing
  (reserve, release, preparation checks, handover) and low-stock (no reorder level).
- Admin: staff accounts, passwords, departments, consultation-point create/update, wards/beds, formulary, prices, lab tests, insurers,
  kiosks, backups, audit feed, data requests, patient merge, outbox, badges, questionnaires, settings, go-live, reports, staff ID check,
  phone check-in/out (attendance is recorded at the gate); overview and disease figures; mass-casualty incidents.

Known gaps and owner decisions:
- Patient names: Medicuria queue, lab and ward rows carry no name. The name exists only in the audited read
  `triage/consultation-patients/{entryId}`. Rows show queue number, age and sex (triage rows show arrival time). Whether to make that audited
  read per row is the owner's decision; it is not done.
- Pharmacy rows show no paid/not-paid mark: the Medicuria pharmacy queue carries no payment state (shown as unknown).
- Timetable on-duty, late and missed figures show "—": rosters carry no attendance.
- Pharmacy stock items are keyed by product code; list ids are display keys only.
- Lab, pharmacy, billing and insurance may answer 503 until enabled (Issue #71 gates); the app shows the error, it does not bypass it.
- Verified only by `npx tsc --noEmit -p .` and `npx expo export --platform android`; no run on a device against the gateway yet.
