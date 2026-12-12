# OPES Triage workflows (triage.opesware.com)

**Source:** the public site, FAQ, one article, the in-app user manual and the demo (sample data), read on 12 December 2026. **Status: reference only.** It is not a Medicuria requirement until the owner says so, and it is not clinical approval.

## 1. What it is

OPES Triage, "Triage by Opesware": hospital triage and live patient queues, in English and French, on the web and an Android app (version 1.0.0, built 23 October 2026). Sold as a monthly service or a one-time on-premise licence.

## 2. Patient journey

1. **Check in** on the website, app, kiosk, with an access card at the gate, or by staff walk-in. No account is needed. The patient picks a visit type and optionally a clinic, and ticks any danger sign.
2. **Ticket.** A number by visit type (for example G-014) and a private page showing the place in the queue and the room, live. A waiting-room screen shows numbers and rooms without names.
3. **Pay.** Routine patients pay before the next step (nurse, laboratory, vaccination or pharmacy). Emergencies are "pay later".
4. **Nurse** records vitals and routes the patient.
5. **Doctor** consults, prescribes, charges and closes the visit.
6. **Follow-on:** pharmacy, laboratory, imaging, admission or referral. Results, medicines and visits appear in the app.

States in the manual: self-registered → awaiting vitals → awaiting consultation → in consultation → completed.

**Danger signs** (any one makes an emergency ticket): chest pain, difficulty breathing, severe bleeding, loss of consciousness, severe injury, stroke signs.

### Check-in by consult-point QR (confirmed by the owner, 12 December 2026)

Patients are **not obliged to create an account**.

1. An administrator creates a consult point and generates its QR code.
2. The patient scans the code and enters their information.
3. The patient is added to the queue automatically.
4. Staff see the patient and call them to have vitals taken.

This is the owner's description; it was not run during the reading above.

## 3. Triage rules

- Triage Early Warning Score (TEWS) from vitals by age band, then South African Triage Scale (SATS) discriminators; WHO ETAT emergency signs for children.
- Final priority is the most urgent of the patient's answers, the calculated colour and the nurse's choice. Triage can only raise priority.
- Published SATS target times: red immediately, orange 10 minutes, yellow 60, green 240. Overdue patients raise an alert; yellow and green are flagged for re-triage after a configurable interval.
- The product states that each hospital's clinicians must review and sign off the rules before go-live.

## 4. By role

**Nurse (triage worklist).** Ordered by acuity, then arrival; filtered by visit type. Actions: new walk-in, scan access card, record vitals, add charge. Vitals form: temperature, blood pressure, SpO2, pulse, weight, height, respiratory rate, mobility, AVPU, trauma, SATS clinical sign, priority, department, complaint or notes, and a reason when a required vital is missing. One button: **Save & route**.

**Walk-in.** Find the patient (name, phone, medical ID or OpesCare Health ID), else quick registration (name, sex; phone, date of birth or age optional), visit type, department, complaint, danger signs, issue ticket.

**Doctor (consult queue).** Shows the doctor's rooms and in-seat status ("Stepping out" may move waiting patients to a colleague). Current consultation first, then waiting patients. The consultation is one page: vitals, note saved automatically (complaint, history, examination, assessment, ICD-10 diagnoses, plan, advice, follow-up date), prescriptions, charges, printed documents (visit summary, imaging request, consents, certificates). **Start consultation**, choose an outcome, **Sign note & complete**. Prescriptions are signed and go straight to the pharmacy; children's doses are weight-checked. Also: bed board, ward patients, referrals out, reports.

**Pharmacy.** Prescription queue, emergencies first then oldest; medicines are handed over once the bill is paid, waived or deferred. Statuses: to dispense, issued, partially dispensed, dispensed, cancelled. Stock, low stock and near expiry.

**Cashier.** Invoice built automatically (department consultation or review fee, folder fee on first visit, price-list services). Full balance by cash, mobile money, card or insurance, with a reference for anything but cash. Receipt, debtors, shift close and report. Only an administrator waives or voids, with a reason.

**Gate.** Visitor passes, check in and out, on-site headcount, blocked list, patient access cards (printed QR cards with a check digit; lost cards are voided).

**Ward.** Admission requests, bed occupancy and housekeeping; admitted patients with latest observations, TEWS and doses due in the next hour.

**Major incidents.** Declare, register and triage casualties, reunite families, stand down.

**Administrator.** Quick start: departments, staff, consult points (rooms with QR posters), settings. Also rota and clinic sessions, price list, insurance payers and claims, wards and beds, lab catalogue, visit types, bulk import, messaging, kiosks and printers, access security, reports, disease alerts, DHIS2, feedback and complaints, audit log, data requests, API documents, webhooks. Settings include facility identity, hours, time zone, currency, review window, tax and trade numbers, seal and the OpesCare connection.

## 5. Connections

OpesCare (Health ID lookup and verification, record access, vitals written over FHIR R4 only with verified ID, consent and access grant), HL7 FHIR, DHIS2, OpenAPI. If OpesCare is unreachable, triage keeps working.

## 6. Limits and inconsistencies seen

- Offline: a banner and cached ticket page only; recording needs the connection. Medicuria's target is offline or hybrid.
- The in-app manual is wrong where it says patients create an account to check in: no account is required (owner, 12 December 2026). The manual needs correcting.
- A test entry, "QA MVSRXHKJ TYPE", shows as a visit type on the public check-in page.

## 7. Not checked

No record was created or saved, so no action was tested from end to end. Signed in only as nurse, doctor and administrator; pharmacy, cashier, gate and ward screens were viewed as administrator. Laboratory, imaging, echography, paediatric and antenatal screens, the Android app and the source code were not examined.
