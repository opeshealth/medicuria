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
