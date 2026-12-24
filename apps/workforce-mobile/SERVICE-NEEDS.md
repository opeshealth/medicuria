# What the hospital's services must add for the workforce app

Written 2026-12-23. Every line was read in the service source and tried against pretend answers, not on the real system.
The app shows a plain reason on each button named here; no button pretends to work.

## First, because they touch every job
1. **Staying signed in.** The sign-in service gives phones 15 minutes and no renewal (`Issuer.java`, near line 516). Staff sign in again every 15 minutes and the check-in kiosk cannot be left to the public. Needed: a renewal grant for the workforce client, ended by sign-out, by a disabled account and by the hospital's session setting; and a kiosk device account.
2. **Issuer name.** Tokens carry the issuer name of the sign-in service. If it differs from the address staff use, set `EXPO_PUBLIC_MEDICURIA_ISSUER_ALIASES` in the build.
3. **Accounts and sessions through the phone gateway.** The gateway does not serve the identity service: account list, new account, reset PIN, disable, sessions, access requests.
4. **Notifications on the phone.** Registering a device for push needs a service, and a Firebase file in the build.
5. **HR header.** The gateway drops the HR token header, so stock request units of a department are not seen.
6. **Rights.** No page was tried with a real job's rights. A refusal is shown in words, but which jobs are refused what is unknown.
7. **Correcting intake measures** waits for a second person in the service. The owner's rule is that a doctor does not wait: it should be a setting, off by default.

## Reception, kiosk, records, security

### No service at all (page | button | what is needed)
- w-sec-gate | Check a gate pass, Vehicle at the gate, Print gate register | hr: a gate register, e.g. POST/GET hr/gate/passes {passNumber, kind, result, note}, hr/gate/vehicles {plate, driver, reason, direction}
- w-sec-rounds | Record a patrol round, Keys out or back, Lost and found, Print patrol log | hr: POST/GET hr/security/rounds {area, time, inOrder, note}, /keys {key, person, direction}, /found-items {item, place, handedTo}
- w-rec-release | Release a copy, Move a paper file, Print copies register, Print file movements | operations: POST/GET for copy releases {patientId, askedBy, proof, what} and file movements {patientId, to, takenBy, direction}
- w-rec-release | Print merge register | clinical: GET list of decided merges {kept, merged, decidedBy, decidedAt}; merge-queue lists pending ones only
- w-rec-documents | File a document | GET/POST operations/documents exists (owner, subject); not wired: the phone form has no file picker. Shared-base item: DrawnForm `file` field
- w-rec-documents | Ask the author to sign | operations M31: a reminder to the author {itemId, message}. No service state for the "To file" tab
- w-scan-staff-badges | Enter the staff ID by hand | hr/gate/punch needs a scan and a proof from the managed handset; a typed ID needs {staffNumber, reason, faceChecked}
- w-waiting-room-screen | Play in English / French | no voice on the phone
- kiosk ticket | Urgent help | a call-for-help endpoint for a kiosk {deviceId}. src/kiosk/api.ts (config, lookup, tickets) still has no service

### Kiosk: decide before public use
- The kiosk page works with the STAFF session open on the tablet and the desk's arrivals service. The session's account needs consultation:arrival, patient:search, patient:read (and m02 rights for appointments). A real kiosk device account would be safer. The page bar still shows Back and Home, so the public can leave the page; app/kiosk.tsx has the PIN lock but no service.
- The "I agree" answer stops the send when it is No, but a Yes is not stored anywhere.
- "How to pay" pointed to w-kio, which is not in the drawing data; the page shows one line instead.

### Service exists, but drops an answer
- arrivals Add walk-in | Sex: no field on an arrival, so not asked. Reason: kept only when the hospital has an active TEXT question whose words mention reason/problem; otherwise the message says it was not kept
- arrivals, appointments | Identity checked with: identify and arrive have no field. The person must answer, and the field says it is not kept
- arrivals Remove | reception-queue REMOVE takes a code only: the note is kept only for someone not in the queue yet; "Wrong queue" goes as OTHER
- arrivals Emergency: skip payment | works only before identity is confirmed (identify). For someone already at the cashier: POST triage/consultation-arrivals/{id}/pay-later {expectedRevision, reason}
- Call patient | Room: the service calls to the point's own door, so no room is asked
- register | not stored, so not asked: next of kin name and relationship, photo, Health ID, both agreements, pays by. Insurance goes as identifier INSURANCE_CARD (insurer + member number)
- w-check-in-points | Close point: the reason has no field. Poster and door card need the QR image, which a phone document cannot draw
- w-visitors, w-visitor-check | badge returned/lost has no field; the person visited is stored as words in patientRef (64 characters)
- w-record-corrections | no request/approve queue: a correction is applied at once by POST clinical/patients/{id}/demographics (needs patient:correct). DIFFERS FROM THE DRAWING. Address and phone are not offered: no way to replace an attribute was wired. Proof seen has no field
- w-duplicate-records | "Not the same person" works only on a merge already requested; for a plain pair: POST clinical/patients/duplicate-pairs/decision {first, second, reason}. Merge reasons are a proof + number, not free text; Approve sends SAME_PERSON_CONFIRMED
- w-sec-rounds Report an incident | sent to the patient-safety incidents: Aggression as VIOLENCE_OR_ABUSE, the rest as OTHER with the kind at the start of the text; no photo

### Not certain, check on the demo
- "Open full profile" is shown as "on the hospital computer" at reception and records: w-patient360 is not among those desks' pages in spec.generated.json
- M31 document list: the contract does not list patientRef (the web reads it as optional), so a patient name may not appear
- w-gate-roll: every department needs m24:on_duty_read + roster read; otherwise the person sees only their own department. staff-figures is audited at each read
- w-clinical-documents: clinical desks see only the notes they wrote themselves (scope=mine); records sees the M31 archive
- Which rights each job really holds (security: incident:report, gate and visitor rights; reception: patient:attribute-write, scheduling) was not checked against the role catalogue

## Nurse, ward, emergency, theatre

### Buttons with no service (shown as not possible yet, or left on "done on the hospital computer")
- w-medication-round, "Ask pharmacy": no message to the pharmacy was found. Needs e.g. clinical `POST clinical/nursing/pharmacy-questions` {commandId, patientId, orderId?, note}.
- Printed papers with no phone data source: w-medication-round "Print controlled drug register"; w-ward-beds "Theatre list" and "Death record"; w-waiting-casualties "Wristband label", "Transfer note", "Resuscitation record"; w-er-mass "Print incident report"; w-theatre-list "Consent form", "Operation and anaesthesia record", "Pre-theatre checklist"; w-anaesthesia-records "Operation and anaesthesia record".

### Drawn answers the service cannot keep (left out of the form)
- Tell the doctor: "Doctor" and "How told". `POST clinical/nursing/doctor-reports` chooses the doctor itself. Needs doctorId?, toldBy? IN_PERSON|PHONE|MESSAGE.
- w-room-balance: "Reason". `POST triage/consultation-queue` has no reason field.
- vitals: "New confusion". Triage AVPU takes A, V, P, U only; it is written in the assessment's text. Needs C, as the ward observations have.
- w-er-mass: "Call in off-duty staff". Nothing calls staff in.
- w-er-observation: readings are kept as text in one OBS_REVIEW event (as on the web), not as measurements. "Next review time" is a choice of 15 min to 4 h (dueMinutes).
- w-ward-beds: "Condition". Not in the admission request.
- w-samples "Collect again": "Time". Reject has no time field.
- w-th-booking: "Anaesthesia" goes into resourceNeeds as words; no field of its own.
- w-anaesthesia-records: readings go in as one chart NOTE. A structured RECORD needs the hospital's MONITORING_FIELD codes; there is no fixed code for pulse, pressure, SpO₂.
- px-nr: the drawn "Seen" mark and free comment have no service (ward checks give due times only).
- w-resuscitation "Decide", w-er-patients "Leaving": theatre is stored as outcome ADMITTED with "Theatre" in the note; there is no theatre outcome.

### Things to look at
- Triage stations: the phone cannot read the hospital's stations (web setting only, apps/web/lib/triage-stations.mjs). An ARRIVED patient is queued to the case's station, else another waiting patient's, else the web's default station. Needs `GET triage/stations`.
- Search by number: phone, birth date, old file number and the first 8 signs of the record work. No search by OHN Health ID was found.
- "Send to cashier" (nurse walk-in) opens the app's walk-in screen. Whether the visit fee then reaches the cashier depends on hospital settings; not checked.
- Tabs with sample figures in their name ("Pills 5", "Injections 6") in spec.generated.json: the medicine worklist has no form (pill, injection, drip), so rows are not tagged and these tabs do not show. Needs `route` or `form` on `GET clinical/medication-administration-worklist`.
- Theatre surgeon choice sends the staff directory's userRef; the directory cannot be filtered to surgeons.
- The ward pages read every ward the person may see; there is no "my ward" on the phone.
- Collect sample: the drawing has no label number, but the service refuses without it, so the field was added. The nurse also needs lab:specimen to prepare tubes and collect.
- src/drawn/wire/ward uses helpers of src/drawn/wire/doctor/common.ts (names, patient choices, refusal words): keep those exports.

## Doctor, paediatrics, obstetrics, maternity, programmes

### Not possible from a phone yet (the page says why)
| Page | Button | Service | What is needed |
|---|---|---|---|
| w-orders-prescriptions | Procedure or theatre request | operations M14 | `POST operations/M14/theatre-requests` accepts only source EMERGENCY or MATERNITY. Needs a DOCTOR source: patientRef, procedure, side, priority, note |
| w-obs-risk | Book a caesarean (planned) | operations M14 | Same, plus wished date, time, consent signed, blood available. In labour, "Labour decision: Caesarean" does call theatre |
| w-orders-prescriptions | Answer pharmacy | pharmacy | No route found to read or answer a pharmacy question: needs order id, answer text |
| w-medication-round | Ask pharmacy | pharmacy | No route found: medicine, patient, message |
| w-in-theatre-now (theatre) | Send to the ward | operations M14 | No route found: ward, person handed over to |
| w-mat-admissions | Assign staff to beds | clinical | Not found on the bed routes: staff, beds, shift |
| w-ped-sick | Weight-based dose | none, on purpose | The app calculates no dose. Dose checks run when prescribing |
| w-ped-growth | Record a vaccine | programmes | Only the malaria vaccine register exists. Needs patientRef, vaccine, dose, batch, expiry, date, reaction |
| w-vaccination-sessions | Record a child, Close the session | programmes | No session record (place, date, doses opened/wasted, fridge temperature). The page lists malaria vaccine doses and can add one |
| w-labour-ward | Postnatal check | | Needs a birth, so the button sends people to "Births", where it works |

Papers not wired: discharge letter, death record, consent form, operation/anaesthesia record, pre-theatre checklist, transfusion record, prescription and medication chart (from the diet page), controlled drug register, ultrasound report, wristband label, maternity ward round sheet, growth record, child vaccination card, maternity admission register.

### Works, but not exactly as drawn
- **New imaging order, Prescribe a medicine** (orders page) open the doctor's queue. Each safety question of an examination needs its own answer, which these forms cannot show per examination; the consultation screen asks them one by one. A ward patient with no queue entry therefore cannot get either order on the phone. Needs: the consultation panels opened by patient + visit instead of queue entry.
- **Sick child assessment, Growth and nutrition, Guardian and consent, Family planning**, and labour decisions other than caesarean: no service of their own. Written as a **draft note** in the patient's open visit; refused in plain words when there is no open visit. Weight and height are therefore text, not measures.
- **Ward round notes** are saved as drafts; the doctor signs them in the visit. The app never signs for anyone.
- **Correct intake answers** corrects measured vital signs only (not the answers given in words), and the service asks another person to verify it. This is the one step here that waits for a second person: make it a hospital setting if it should not.
- **Discharge**: the service may leave the bed step to a second person or the cashier; the app says the discharge is signed and the bed not free yet.
- **Confirm death**: the service needs manner of death and the name of a colleague present, and uses its own time; the drawn date field is gone.
- **Move to another bed**: the service keeps only two reasons, so free text became a choice.
- **Book follow-up**: no reminder type (Phone/SMS) in `POST scheduling/follow-ups`. "Record follow-up" writes the note in the visit because the follow-up has no note field.
- **Register birth**: no field for the father or second parent. The name is saved through the newborn confirmation, which the hospital may reserve for a second person.
- **Birth, pregnancy, transfusion reaction**: fields the service requires were added (born alive, placenta, HIV test, severity, onset...).
- **Report a reaction** sends the category "not yet known"; the reviewing doctor sets it.
- **Submit report**: the service counts the cases itself, so cases and deaths are not typed.
- **Record the outcome**: "Still ill" is not an outcome in the service; the case stays open.
- **Trace a missed patient**: telephone only. Enrolment has no next visit until treatment has started, and no phone button takes a patient from enrolled to "in treatment" (needs `assessments` then `start-treatment`).
- **Community visit** counts are kept in the text of the visit: the register has no number fields.
- **Record a round / stop / bed / theatre steps**: Sign in, Time out, Sign out, bedside blood checks and giving medicines open the app's existing screens, which hold the checks and the witness.

### To check on the real system
- Patient choice = my open visits + the 100 last registered. Older patients cannot be chosen: a search inside the chooser is needed (shared DrawnForm).
- Where names may not be read, a short reference is shown.
- w-mat-admissions recognises maternity wards by their name (matern, obst, labour, post-natal, travail, accouch). A ward type from the service would be safer: this is a guess.
- `purposeCode` ROUTINE_REVIEW (programme visits) and `reasonCode` PARENTS_CONFIRMED (newborn name) are codes chosen here; the services accept any well-formed code.
- The diet form lists the food allergies already on record as excluded; a newly typed allergy goes to the kitchen as an instruction only, not into the allergy record.
- Permissions: nothing here was tried with a real job's rights.

### HAZ-04
Already right in `src/consult/orders.ts`: without the doctor's tick the prescription stays a draft and nothing is authorised. Two tests now hold it. No change made in `src/consult`.

## Laboratory, imaging, blood bank

Paths are the services' own; `clinical/lab` = /api/v1/clinical/lab, `imaging` = /api/v1/imaging, `M15` = /api/v1/operations/M15.
Everything below was read in the Java source and tried against pretend answers only.

### Buttons that cannot send yet
| Page | Button | What is needed |
|---|---|---|
| lab w-worklist | Register a sample | Nothing: a sample is made when the request is accepted (POST clinical/lab/orders/{id}/accept). The button says so. |
| lab w-reagents-inventory | Record use | operations M22: an "issue without reservation" for a laboratory, fields itemId, lot, bin, quantity, commandId |
| lab w-team-tasks | Ask to swap a shift | HR: a shift-swap request with shift, colleague, reason |
| pharmacist w-settings | list, Ask to change a setting | A facility-settings read for the pharmacy (operations facility-settings does not serve it); a "setting request" (key, wish, reason) |
| radiologist w-scanning | Attach images | imaging: file upload for a request (requestId, source, file) |
| radiologist w-scanning | Register an order | imaging requests need the patient's visit; the doctor orders in the visit |
| radiologist w-results-release | Send to cashier | imaging or billing: requestId, cover (self pay, insurance, employer) |
| radiologist w-results-release | Ask for a price change | POST imaging/price-requests exists, but needs a chargeCode; no readable list of charges with names for this desk |
| radiologist w-results-release | Print tariff list | the same list of charges |
| radiologist w-radiation-dose-log | Add a dose | The dose is written once, with the examination. A later correction needs its own command |
| sonographer w-scanning-queue | Record probe cleaning, Print cleaning log | imaging: probe, cleanedAfter, method, done; and a list |
| sonographer w-so-report | Print report draft | page button without a record; each line prints its own report instead |
| bloodbank w-donors-and-units | Call a donor | M15 donors: a contact note (donorId, note). The telephone number is shown on the donor |
| biomedical w-equipment | Work order, Record calibration, Retire | M23: calibration record (result, certificate, next due); retiring needs disposal data and a second person |
| lab, radiologist, sonographer | Open full profile | the drawing gives these desks no patient profile page |

### Drawn answers the services have no place for
- lab `result`: comment. lab `w-equipment`: day of maintenance (kept in the note).
- sonographer `w-maintenance-and-qc`, Log maintenance: no place in the drawing to say that the machine goes back into service (the form has the date and the work done only). The service takes `returnToService` on POST imaging/maintenance/{id}/update when the entry closes; the phone does not send it, so a machine marked out of service or for careful use keeps that mark after "Log maintenance".
- lab `w-test-catalog` and `w-settings`: "propose/ask" is written as a laboratory task; the service has no request for it, and a technician without the right to give tasks is refused.
- `w-scanning` / `w-arrival-queue`: left/right side (one confirmation "examination and side"), chaperone offered, note of the scan. Preparation is joined to the protocol (120 letters).
- `w-critical-findings`: value read back (ticked, not stored). The doctor confirms the finding.
- `w-badges`: the service requires a badge number and the year's total; both are asked for.
- `w-so-report`: attached images; measurements are written into the findings text.
- `w-donors-and-units`: the service makes the donor code; weight is kept in the health answers.
- `w-bb-units`: temperature on arrival. `w-bb-safety`: name of the witness (the person ticks that a witness signs the printed register), weight and blood pressure at the eligibility decision.
- `w-results-release`: tabs Paid / Not paid / Insurance: imaging rows do not say how they are paid.
- `w-donors-and-units`: "Low" stock level is not given by M15.

### Needs a person or another page
- Booking: the appointment itself is made at reception with the patient's identity check; this page joins it to the examination. The desk needs scheduling rights to see, move or cancel it.
- "Cancel appointment" cancels the examination too: imaging has no "release the booking only".
- Screening tests beyond HIV, hepatitis B, hepatitis C and syphilis: if a hospital requires another one, approval is refused as incomplete.
- Imaging reports are refused until the hospital has an active report template for the kind of image.
- When a desk may not read patient names, lines show "Patient 1A2B3C4D".

## Pharmacy

### Opens the working screen on purpose
- Dispense, Prepare, Second check, Hand over: `/(staff)/pharmacy` or `/(staff)/pharmacy/{order}`. A witnessed hand-over still goes to the pharmacy computer. `src/pharmacy/*` not touched.

### Not possible from the phone
- Medicine label (dispense, w-prescription-queue twice, w-counselling): service `pharmacy`, `GET pharmacy/queue` and `GET pharmacy/dispenses/{id}` do not give the directions (dose, how often, how long). Needed: a `directions` field. For the same reason the Prescription preview shows medicine and quantity only and points to the signed prescription.

### Drawn fields the service does not keep, or that work differently
- Receive delivery, Register a batch: Unit cost is not kept; Supplier is kept on the receipt only. Unit, place and reason are asked because the service needs them. Reasons come from `GET pharmacy/config/MOVEMENT_REASONS`; if the hospital has set none, the form cannot be sent.
- Record destruction: `POST pharmacy/movements` (ADJUST_OUT) has no witness field. The witness is the second person who approves the line (Approve button on the same page).
- Count this batch, Stock count: the service counts a medicine in a place as a whole. Offered only when that is one batch; otherwise the person is sent to the computer before anything starts.
- Record counselling: the service requires that the patient explained it back; the person must tick it. The language goes into the note.
- Report an exception: `POST pharmacy/exceptions` files everything as a stock discrepancy, with the drawn choice in the text. Needs the exception right.
- Stock by category: the drawn tabs carry sample counts and categories; the page shows one list instead.

### Uncertain
- "Expires soon" is 90 days, the same constant as the web page; it is not a hospital setting yet.
- Medicine list: at most 1 200 entries are read (12 pages of 100). Beyond that a medicine shows a short code.
- "No advice found" for two medicines is never worded as safe.

## Cashier, billing, finance, insurance

### Not possible from the phone (the page says why)
All services below are `operations`, path under `api/v1/operations/M19/billing/` unless named.
- w-my-shift, Denomination count sheet: no field for notes and coins on `POST shifts/{id}/close` (needs denominations[{value,count}]).
- w-my-shift, Cash book; Exit pass; Interim bill; Deposit receipt; Reprint a receipt; Petty cash voucher; Exemption certificate; Insurer remittance: official numbered copies come from `POST print/...` as HTML. The phone has no viewer for HTML answers. Needed: a viewer, or JSON of the numbered copy.
- w-my-shift and w-bank-reconciliation, deposit slip: follows `POST ledger/transfers` (from, to, amount, reference); not a drawn phone form.
- w-receipts-refunds, Cancel receipt: no such service, on purpose. Refund with "lower the bill" is offered instead.
- w-check-a-document, camera or picture: `FormField` has no camera or file field.
- w-price-list, quotation and proforma (5 buttons): no service takes a free quotation (patient, service, quantity, price).
- w-patient-accounts, Ask for a deposit: no request service; `POST folios/{id}/deposits` records money received.
- w-ledger-entries, Post entry: `POST ledger/journals` posts at once; there is no draft entry.
- File fields (scan of a bill, bank statement, insurer documents) are left out everywhere, for the same reason as the camera.

### Drawn fields the services do not keep (left out of the form)
- Open shift: Till. "Float counted" is a tick on the phone only, not kept.
- Part payment: Balance due date (use Defer payment, `POST accounts/{id}/coverages`).
- Open account: Kind and Payer. Charge ward days: From, To, Ward rate (the service counts days itself).
- Add a charge: Department. New invoice: Charges from, Note. Raise invoice: Service, Quantity, Discount (it gathers posted charges).
- Match lines: Book balance (worked out by the service); lines cannot be ticked one by one on the phone.
- Ask to close a month: the service closes at once and for good; the form says so.
- New payer: Valid until, Permission needed for (`POST insurance/payers/{id}/rules`, computer only).
- New claim: "Insurer pays (%)". The register needs visit number, diagnosis code and services instead: these are asked.
- Record cover: "Permission needed" is a separate request on the Authorisations page.
- Start trip, End trip: open `/(staff)/transport`. No kilometres field on a trip (`operations/M25`).

### Uncertain
- Insurance pages use the drawn registers (`insurance/registers/*`). Amounts of an insurer's answer are kept only in the note of the step, not as money in the accounts.
- "Send claim" is three steps: check, approval by a second person, mark as sent. Nothing is sent to an insurer automatically.
- Names of cashiers and requesters are not shown: the answers hold only ids.
- Patients are found by typing full name, phone or short record number; several matches are refused with a message, there is no picker.
- Preview documents are built from the live records; they are not the official numbered prints.

## Stock, buying, kitchen, biomedical

### Buttons that say "not possible" (page | button | what is needed)
- w-kits | Assemble a kit | operations: POST M22/stores/office/kits/{kitId}/assemble {quantity, commandId}
- w-budgets | Ask for more budget | operations: POST M21/procurement/forms/budget-requests {costCentre, currency, amountMinor, reason, commandId}
- w-purchase-orders | Send order | POST M21/procurement/forms/orders/{itemId}/dispatches {channel EMAIL/BY_HAND, sentOn, commandId}
- w-quotations New quotation request, w-buy-follow Ask for quotes | POST M21/procurement/forms/requisitions/{itemId}/quotation-requests {supplierIds[], replyBefore, commandId}
- w-transfers | Approve and send | a transfer leaves when recorded; a REQUESTED state and POST M22/stores/office/transfers/{id}/approve would be needed
- finance w-supplier-statements | Expense voucher | belongs to one payment, not to a supplier account
- Papers printed from a record, not from the page button: w-stk-ledger stock card (from Items); w-quotations three previews (from a purchase); w-buy-follow quote request and purchase order (from Quotations / the order)
- w-issued-vs-received goods received note, w-supplier-categories supplier statement | no such paper for that record

### Decisions the service cannot record (the form stops the person and says so)
- w-invoice-matching, w-three-way-match | "Query the supplier" | POST M21/procurement/forms/orders/{itemId}/query {note, commandId}

### Drawn fields the service does not keep (left out or replaced)
- Undo pick: reason. Recall close: outcome. Adjustment approval: note. Use first: note. Supplier credit: amount. Statement: difference explanation. Items: restricted area.
- Loan return and transfer receipt: whole quantity only, so the person ticks it; a partial quantity cannot be sent.
- Ward top up: M22/stores/office/par-levels/request-below-par asks for everything missing in that cupboard; no quantity per article.
- Meal delivery: one tray at a time; no group count. Plan a meal: menu, and portions (counted by the service). Close the list: trays counted, late changes.
- Maintenance plan: "Done by". Mark unsafe: free text and "Replacement needed" (a reason from the hospital list is sent). Return to service: what was done, second person's name.
- Plan a count: "Counted by" and "Checked by" are typed names; the service keeps text only.
- Photo and file fields (damaged stock, product problem, quotation, test sheet): no file picker in the shared form.
- Quotation "Valid until" is set by the service from the hospital setting.

### Things to know before use
- Witness lists come from M22/stores/office/forms/staff-options, whose label is the grant's source reference, perhaps not a readable name. A name is needed there.
- Closing a work order, commissioning and returning to service need a test report number that the server checks against evidence issued elsewhere by another person. No phone page issues that evidence, so these three may be refused on a real system.
- Creating a purchase order needs a budget for the cost centre and the hospital's purchase codes; otherwise the service refuses and the phone shows that refusal.
- "Close the list" sends the batch release, which the service accepts only BEFORE the cut-off time.
- "Approve or refuse order" shows on every open undecided order, whether or not the hospital requires it.
- Maintenance lists read the 100 most recently changed M23 records (service limit); purchase requisitions likewise.
- Tray labels: batch lines have no patient reference, so the allergy is printed only when name, ward and bed match exactly one diet card; otherwise "Not recorded: ask the ward". Adding patientRef to GET nutrition/batches/{id} lines would fix this.
- Goods receipt sends one order line per receipt. A second article of the same delivery needs its own receipt number (the form explains -2, -3).

## Administration, human resources, payroll, director

### Not possible from a phone yet (the page says why)
| Page | Button | Service | What is needed |
|---|---|---|---|
| w-accounts | whole page; New account, Change job, Reset PIN, Disable, Enable account | identity | Not reachable through the phone gateway. Needs an account list and those commands there |
| w-sessions-and-access | list, End this session | identity | Same: session list and end-session command |
| w-adm-access | Grant or refuse access, Change what a job can do, Review an emergency access, Print accounts list, Print emergency access register | identity | Same. `operations/admin-registers/{register}/steps` only records steps; it grants nothing |
| w-hr-access | Ask for access | identity | Same |
| w-adm-privacy | Privacy request or incident | privacy | `POST /privacy/cases` needs a patient `subjectRef` (UUID): needs a patient chooser on this page, or a lookup by hospital number |
| w-adm-system | Enrol a device, Block a lost device, Settle a conflict | platform/offline | Only a register of steps was found; no command that really enrols or blocks |
| w-audit-search | Search the audit trail | audit | `GET /audit/events` takes only limit and offset: needs person, record number, from, to. The latest 50 are listed |
| w-expiring-certificates | Send reminder | hr / messages | hr `staff-records` kind `reminders` only records; nothing reaches the person |
| w-hr-contracts | New contract | hr | `POST /hr/staff/{id}/contracts` needs employerCode, countryCode, currency, payBasis, positionId: needs a read of the hospital's defaults |
| w-hr-leave | Adjust a balance | hr | No adjustment endpoint: needs staffId, leaveType, days, reason |
| w-bank-files | Release payslips | hr | No such step: staff see payslips once the run is approved |
| w-pay-changes | Add overtime | hr | Overtime lives on a roster shift (`POST /hr/rosters/{id}/shifts`, overtime=true, draft roster) |
| w-pay-changes | Account change | hr | Full account number is typed on the computer only; approval works here |
| w-pay-structures | Propose new rates | hr | Rates are a whole rule set, not one value |
| w-hospital-today | Add a note | operations | No endpoint for a director's note on a figure |

### Drawn fields the services do not take
- Files (CV, training certificate, receipt, evidence): not uploaded; the form says where the paper goes.
- Announcement "until", scope of the acting director: no field. The form warns that the scope is not limited.
- "Answer by" (discipline) and "Items to return" (exit) are added to the text. "Declared to CNPS" is a later step by another person.
- Record a certificate renews one already on the record; human resources cannot add a new one for someone else.
- Privacy decision: `POST /privacy/cases/{id}/close` takes a code, and `approve` must be true, so a refusal is kept only in the reason (`REFUSED_...`). A real outcome field is needed.
- w-facility-setup changes only the reliability service's whole-number settings; the others stay on the working screen.
- Overtime can be allowed here, not refused (service has no refusal).

### Home page (all jobs)
| Page | Drawn | Service | What exists | What is needed |
|---|---|---|---|---|
| home | "Doctors now" (in the room, stepped out, back about 10:45) and "My status" for doctors | clinical | none | read the doctors on duty with room, state and expected return; set my own state with one key per change |
| home | Hours owed beside "My attendance" | HR | the attendance page only | the same figure in `hr/me/workday` |
| home | The large banner with charts | all | none | parked by the owner on 17 December 2026: do not build before the owner accepts the design |

### Attendance of all staff
- Own page: the drawn filters "Paul Essomba" and "Alice Ngo" never show. "Owe hours", "Late" and "Absent" for the whole hospital are not available: needs a monthly read per person with hours owed, late, absent. They show per person after opening one.
- Attendance answers carry the family name only, so two people can look alike; the staff number is shown.
- Above 1000 clock records in a month only the latest are counted; the page says so.

- `w-scan-staff-badges` is reception's: its drawn filters also hold "Paul Essomba" and "Alice Ngo". Rows with those tags, or tags at all, may show them. Not checked or changed here.

### Uncertain
- Figures use the default time zone (Africa/Douala); the hospital's live setting is only available inside a hook.
- Whether each desk's real job holds the permissions: `overview` for an administrator (statistics), private contact details and payslips for human resources.
- Payslip lines use the hospital's own rule codes; codes outside the known list are shown as readable words, not a translated name.

## Pages every job has

### No service, or a service that lacks something
| Page | Button | Service | Call | What is missing |
|---|---|---|---|---|
| w-my-leave | Request leave | HR | POST hr/me/leave-requests | a `reason` field (said on the form) |
| w-attendance | Offer to make up hours | HR | none | POST: date, from, to, note |
| w-attendance, cert | Proof file / File | HR | hr/me/requests, hr/me/credentials | file upload (said on the form) |
| w-gate-code | New code | HR | none | a renewing personal code; the hospital uses the reverse (phone scans the gate) and the page says so |
| w-gate-attendance | Enter the staff ID by hand | HR | not wired here | staff ID, reason, face checked |
| w-tasks | Stop repeating (department task) | clinical | POST nursing/department-tasks/{id}/stop-repeating | a `reason` (ward tasks keep it as a comment) |
| w-tasks | New task | clinical | GET nursing/policies | English/French name of the task kind: only a code exists, shown as words |
| w-tasks | Nursing care plan | clinical | nursing/care-plans/{id} | a task carries no plan; prints from the patient |
| w-handover, w-reports, w-report-a-fault | Shift nursing report | clinical | none found for the phone | a shift report |
| w-casualty-board | Update casualty | operations | POST M29/casualties/{id}/commands TRIAGE | a `reason` field (said on the form) |
| w-emergency-status | Declare: Mass casualty | operations | POST M29/emergency-status | drawing has no kind; sent as kind OTHER |
| w-report-a-fault | Report a fault | operations M23 | needs m23:create | care staff do not hold it, so it is filed as an EQUIPMENT_FAILURE incident; maintenance is NOT told (said on the form) |
| w-stock-requests | New request | operations M22 | GET stores/request-units | department units need the HR token header the mobile gateway drops; only people an administrator added see a unit |
| w-stock-requests | Confirm receipt | operations M22 | POST .../receipt | the phone form takes one short item; several short items: hospital computer |
| w-messages | New message, Reply | operations M37 | POST connectors/M37/compose | m37:create was found only on some care jobs in the pilot roles; others get a clear refusal |
| w-patients | Release a copy | clinical | not wired | who asks, collector, authority, what is given |
| w-patients | Vaccination card; Open full profile (4 desks have no w-patient360 page) | - | - | shown as "on the hospital computer" |
| w-reports | Send as PDF, management/imaging/daily cash report, registers | analytics | none for the phone | file export |
| perf | Ask for a review meeting | HR | none | what to discuss |
| w-staff-directory | HR buttons | HR | HR staff records | done by HR; hr desk group may wire them on its own page |
| w-emergency-access | Open a record | - | opens the existing emergency-access screen | - |
| w-offline-sync | record documents; w-team-roster Duty roster; w-casualty-board wristband, transfer, resuscitation; w-my-shifts cash documents | - | - | not wired |
| w-print-documents | most papers | - | - | names the reason; patient card, registration, consent, incident and handover open their page |

### Safe assumptions to check on the real system
- Leave type names: ANNUAL, SICK, MATERNITY... have words; a hospital's own code is shown as words made from the code.
- Handover note to a named person uses `toRole: COLLEAGUE` as label; the service addresses by `toUserId`.
- My work report (doctors) sends `zone=Africa/Douala`; it should follow the hospital's zone setting.
- "Mark as read", "Withdraw it" and "Send now" are forms without fields.

## Found on 23 December 2026

| Service | What is missing or wrong |
|---|---|
| operations M22 | Expired or quarantined batches: only quarantine places accept them; short-dated deliveries need a reason and an approver |
| operations | `OperationsErrors` answers 403 for business refusals, so the phone cannot tell "no right" from "not allowed now" |
| pharmacy | Approving a transfer has no phone page |
| HR | `hr/visitors/passes` leaves out visitors who are inside after their time ended |
| clinical | `clinical/lab/orders/status/COLLECTED` leaves out partly collected orders |
| clinical | A dose "not given" is refused when the phone's clock runs ahead of the hospital's |
| clinical | Room changes are not repeated safely by key; the facility queue leaves out ASSIGNED cases (handover); whether a doctor is at a desk is not told |
| notifications | Announcement groups are a setting, but no service returns them |
| laboratory | Log maintenance does not put a machine back into service: the drawn form has no place for it |
| phone, stock count | The count page shows the expected number (it is not a blind count) |

## Found on 23 December by running every job against the demonstration hospital
| Service | Need |
|---|---|
| mobile gateway | `apps/web/lib/mobile-gateway.mjs:76` passes a comma of the query on as `%2C`; clinical reads the raw query and answers 400. Hits every list: `clinical/patients/names?ids=a,b`, `clinical/nursing/ward-checks?encounters=a,b`. Repair: `new URL(request.url).search.replace(/%2C/gi, ',')`. Until then the app asks names one by one (src/medicuria/gateway.ts) |
| sign-in | The phone's session lasts 15 minutes and cannot be renewed (Issuer.java: only the web server may renew). The app asks for the account PIN again; a renewal for the phone client would spare staff that |
| clinical | Triage red flag (`ESCALATION_RAISED`) is refused (404) to a nurse by the demonstration build; the source allows it with `triage:assess`. Patient safety: bring this version to the hospital |
| clinical | `triage/emergency-intake` (POLICE, PRIVATE_VEHICLE, OTHER), `encounters/worklist?inpatient=true`, V1224 (emergency with a written reason) and the reception queue of 90d9c8013 are in the source, not in the demonstration build |
| clinical | `lab_analyzers` has no UPDATE policy: fault, maintenance and return of an analyser answer 404. New migration with a tenant and facility policy |
| clinical | No outbox policy for `imaging.arrival_screened`, `imaging.arrival_screening_reviewed`, `imaging.price_change_requested`: always 403. Afterwards set `ARRIVAL_ANSWERS_KEPT` in wire/lab/imaging.ts |
| clinical | A blood request without recorded consent is refused to the doctor (`transfusion_consent_required`). Owner's rule: the doctor does not wait for consent. Make it a setting, off by default |
| clinical | Booking for a patient one registered oneself answers `second_person_required`: a hospital with one receptionist cannot book. Make it a setting |
| blood bank | No storage, screening or compatibility rules at installation and no job may write them (`m15:policy_propose`, `m15:policy_approve`): blood stops at the approval of a unit |
| blood bank | The job may not read patient names (no clinical account): the bench sees a reference instead of a name. Risk of mixing up patients |
| rights | Nobody holds `m24:visitor_issue`, `m24:visitor_block` (visitor passes), `patient:correct` (verified record), `m24:confidential_read`, `m19:payer_share`, `m19:payer`. The insurance officer lacks `m20:auth_record`; the medical director has no figures |
| operations M22 | Closing a recall always fails: settings `recall_answers_required_to_close` and `recall_close_releases_stock` (StockOfficeService.closeRecall) are not registered |
| operations M21 | Goods receipt held for inspection answers 503 on the demonstration build: `m22_check_return_held()` of V524; V1294 repairs it |
| operations M21, M23 | "Delivery is complete" and equipment repairs need evidence only the records officers may issue (`trusted_evidence_required`) |
| operations M19 | Supplier bills cannot be approved until the account SUPPLIER_PAYABLE is mapped (system-accounts): give it a default at installation |
| operations M22 | `stores/request-units` needs the HR token of the caller, as the web proxy sends |
| pharmacy | An authorised prescription did not reach the pharmacy queue of the demonstration (relay m13-feed-relay is stopped there); `POST pharmacy/counts` answers 503 there |
| hr, privacy | `hr/staff/{id}/work`, `/pay-file` and `privacy/care-consents` answer 404 on the demonstration build; no route to adjust a leave balance |
| demonstration | audit, analytics, nutrition, portal and offline services are stopped there: their pages could not be proven |
| operations M22 | On the demonstration build a ward nurse and a doctor get 403 on stock requests, although the job catalogue gives them `m22:request`: apply the catalogue to the operations grants |
| clinical | Birth and postnatal check: the demonstration build refuses fields of the current source (`bornAt`, `lastBaby`, blood loss, blood pressure, pulse) with 400 |
| rights | Demonstration jobs lag behind `pilot-roles.catalog`: the doctor lacks `note.single_sign`, `encounter.admission.approve`, `bed:assign`, `adt:outcome:confirm`; ward manager and reception lack the ward privilege to give a bed. After the refresh run tools/job-rights.py again |
| rights | The midwife lacks `nursing_task:perform` (Call the doctor) and the reading of patient names; so does the programme lead (names) |
| hospital data | Offered imaging examinations, the ICD-10 list, theatre rooms, and doctors assigned to consultation points must be entered, else doctors see an empty queue |
| clinical | After normal triage the reception queue of the demonstration build is empty, so no Call button; the source handles it (`COALESCE(q.entry_id, a.entry_id)`). A patient moved to another point stays "Waiting" there, also in the current source (`e.queued_at >= a.recorded_at`) |
| clinical | The written reason of an emergency answers 503 on the demonstration build; "Send to the queue again" answers 404 there |
| rights | `m24:visitor_issue` is in pilot-roles.catalog for reception, gate and HR, but not in the running grants: every visitor action answers 403 |
| clinical | Self check-in answers 503 `self_check_in_not_configured` until the hospital sets it up |
| operations M23 | Repairs stop on the phone at `trusted_evidence_required` (record the tests, close, verify, back in use): records officers issue the proof, and the phone has no page for it. Choose who issues it (setting) |
| nutrition | A tray given to the patient cannot be recorded as returned (`Domain.TrayStatus`: DELIVERED does not lead to RETURNED) |
| operations M19 | The demonstration build refuses "lower the bill" with a refund (400 `unknown_field`) and the reversal of an unposted charge; both are in the source |
| hr-payroll | PAY AT RISK: approving an early contract renewal marks the current contract SUPERSEDED at once (`StaffService.decideContract`) and `PayrollService.calculate` reads only ACTIVE contracts: the person drops out of the pay run until the renewal starts |
| clinical | Director "Close after review" of an incident answers 403: the guard of V1120 reads `incident_reports ... FOR SHARE`, which needs the UPDATE right the runtime role does not have (R514). New migration without FOR SHARE (cause read in the source, not in a log) |
| operations M19 | `GET ledger/journals` does not return the label people type, so entries cannot be recognised |
| pharmacy | `POST pharmacy/transfers` answers 409 `integrity_violation` for a valid body on the demonstration; cause not found. `Edit item profile` has no replay of the same key (409 `stale_version`) |
| operations M21 | "Delivery is complete": the proof is issued by two records officers and the phone has no page for it |
| clinical | PATIENT SAFETY: because `lab_analyzers` has no UPDATE policy, a failed control never marks the analyser: the hospital's "stop on failed control" has no effect. The app shows the failure but cannot block use |
| clinical imaging | PATIENT SAFETY: the second call about a critical finding is always refused (409): `ImagingJdbc.recordCriticalAttempt` writes its outbox event with revision 1 each time and the unique index allows one. After "No answer", a later "Reached" cannot be recorded |
| clinical imaging | Each version of a critical report opens another alert, and the alert of a returned report stays open (one finding had 4 alerts) |
| clinical lab | `POST sendouts/{id}/return` is in the source, 404 on the demonstration build; an accepted request cannot be returned to the doctor |
| rights | No job can put a patient in a bed (`ward_privilege_required`, also the ward manager): all ward lists stay empty and 13 ward actions stop |
| rights | `nursing_task:write` (ward checks) is in pilot-roles.catalog, not in the running grants; `nursing_task:cancel` is given to no job; the ward manager lacks `nursing_policy:read` |
| hospital data | Published duty shifts are needed for doctor's orders, Mark done and swaps; theatre procedures and rooms for bookings and anaesthesia |
| clinical | `POST triage/consultation-arrivals/{id}/identify` with EMERGENCY answered 503 every time on the demonstration |
| clinical | `clinical/patients/names?ids=` with several ids answers 400 (the app then asks one by one); `QUEUE_CALL` answers 409 `payment_not_cleared` for 1 to 2 minutes after triage |
| rights / data | `triage/acuity-policy` 403 for a triage nurse; the imaging offer is empty on the demonstration, so the consultation page has no examination to choose |
| clinical | PATIENT SAFETY: the obstetrician's `POST nursing/doctor-reports` (WARD_CONCERN) is accepted but no doctor test account showed it after 8 minutes; the midwife is refused (403, `nursing_task:perform`) |
| rights | PATIENT SAFETY: the midwife gets 403 on patient names and sees only "Patient, ref. ..." on her lists |
| clinical | The demonstration build is older than the source: Record the birth, Postnatal check and Postnatal review answer 400; `noteIndex` is sorted by id, not by time |

## Rights, offices

Asked on the demonstration on 24 December at 02:28, reading only, every page opened even when the app hides it. "Right" is read in the source for hr and governance; with a * it is what the app's page is built on (not looked up in the service). HIDDEN = the app does not show the page to this job.

| Job | Page | Request | Answer | Right |
|---|---|---|---|---|
| Medical director | home | GET hr/hr/advances | 403 permission_denied | m24 PAYROLL_READ |
| Medical director | home | GET hr/hr/periods | 403 permission_denied | m24 PAYROLL_READ |
| Medical director | home | GET hr/hr/runs | 403 permission_denied | m24 PAYROLL_READ |
| Medical director | home | GET hr/hr/rosters | 403 permission_denied | see service |
| Medical director | home | GET hr/hr/final-settlements | 403 permission_denied | m24 PAYROLL_READ |
| Medical director | home | GET hr/hr/declarations | 403 permission_denied | m24 PAYROLL_READ |
| Medical director | home | GET hr/hr/payment-account-changes | 403 permission_denied | m24 COMP_READ |
| Medical director | home | GET reliability/reliability/incidents | 403 service_access_denied | account at the reliability service * |
| Medical director | home | GET hr/hr/staff-records | 403 permission_denied | m24 STAFF_READ |
| Medical director | home | GET hr/hr/part-month-pay | 403 permission_denied | m24 PAYROLL_READ |
| Medical director | home | GET hr/hr/pay-grades | 403 permission_denied | m24 PAYROLL_READ |
| Medical director | home | GET operations/operations/governance/account-entries | 403 capability_denied | gov:read |
| Medical director | home | GET operations/operations/governance/actions | 403 capability_denied | gov:read |
| Medical director | HIDDEN w-hospital-today | GET operations/operations/statistics/finance | 403 grant_denied | statistics:read, ops:statistics_read * |
| Medical director | HIDDEN w-hospital-today | GET operations/operations/statistics/surgery | 403 grant_denied | statistics:read, ops:statistics_read * |
| Medical director | HIDDEN w-hospital-today | GET clinical/clinical/statistics/triage | 403 permission_denied | statistics:read, ops:statistics_read * |
| Medical director | HIDDEN w-hospital-today | GET clinical/clinical/statistics/outpatient | 403 permission_denied | statistics:read, ops:statistics_read * |
| Medical director | HIDDEN w-hospital-today | GET clinical/clinical/statistics/inpatient | 403 permission_denied | statistics:read, ops:statistics_read * |
| Medical director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/worklists/discount-requests | 403 grant_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Medical director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/deposit-refunds | 403 grant_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Medical director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/worklists/correction-requests | 404 Not Found | route missing on the demo build |
| Medical director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/worklists/coverage-requests | 403 grant_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Medical director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/refunds | 403 grant_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Medical director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/worklists/cancellation-requests | 403 grant_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Medical director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/config/currencies | 403 grant_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Medical director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/expenses | 403 grant_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Medical director | HIDDEN w-reports | GET analytics/analytics/reports | 403 service_access_denied | account at the analytics service, m28:report_read * |
| Medical director | HIDDEN w-budgets | GET analytics/analytics/runs | 403 service_access_denied | account at the analytics service, m28:report_read * |
| Medical director | HIDDEN w-budgets | GET operations/operations/M22/stores/office/forms/departments | 403 capability_denied | m21:read * |
| Medical director | HIDDEN w-budgets | GET operations/operations/M21/procurement/office/budgets | 403 capability_denied | m21:read * |
| Medical director | HIDDEN w-incidents | GET clinical/clinical/incidents | 403 permission_denied | incident:read, incident:report, incident:read_unit * |
| Medical director | HIDDEN w-messages | GET operations/operations/connectors/M37/inbox | 403 capability_denied | m37:inbox, m37:acknowledge * |
| Medical director | w-my-shifts | GET hr/hr/staff/{id}/work | 404 Not Found | route missing on the demo build |
| Medical director | w-gate-roll | GET hr/hr/staff-figures | 403 permission_denied | m24:on_duty_read |
| Medical director | HIDDEN w-dir-money | GET operations/operations/governance/money-summary | 403 capability_denied | gov:read, m19:read, ops:statistics_read * |
| Medical director | HIDDEN w-dir-activity | GET clinical/clinical/statistics/laboratory | 403 permission_denied | statistics:read, ops:statistics_read * |
| Medical director | HIDDEN w-dir-activity | GET clinical/clinical/statistics/imaging | 403 permission_denied | statistics:read, ops:statistics_read * |
| Medical director | HIDDEN w-dir-activity | GET clinical/clinical/statistics/mortality | 403 permission_denied | statistics:read, ops:statistics_read * |
| Medical director | HIDDEN w-dir-activity | GET clinical/clinical/statistics/maternity | 403 permission_denied | statistics:read, ops:statistics_read * |
| Medical director | HIDDEN w-dir-staff | GET hr/hr/on-duty/now | 403 permission_denied | m24:on_duty_read |
| Medical director | HIDDEN w-dir-announce | GET operations/operations/governance/announcements | 403 capability_denied | gov:read |
| Medical director | HIDDEN w-dir-announce | GET operations/operations/governance/delegations | 403 capability_denied | gov:read |
| Medical director | HIDDEN w-attendance-all | GET hr/hr/attendance | 403 permission_denied | m24:attendance_read, m24:attendance_review * |
| Hospital director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/worklists/discount-requests | 403 capability_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Hospital director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/worklists/coverage-requests | 403 capability_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Hospital director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/refunds | 403 capability_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Hospital director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/worklists/correction-requests | 404 Not Found | route missing on the demo build |
| Hospital director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/deposit-refunds | 403 capability_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Hospital director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/worklists/cancellation-requests | 403 capability_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Hospital director | HIDDEN w-director-approvals | GET operations/operations/M19/billing/expenses | 403 capability_denied | m19:refund_approve, m19:discount_approve, m19:coverage_approve * |
| Hospital director | w-reports | GET operations/operations/M19/billing/config/currencies | 403 capability_denied | m28:report_read+service:analytics * |
| Hospital director | w-my-shifts | GET hr/hr/staff/{id}/work | 404 Not Found | route missing on the demo build |
| Hospital director | HIDDEN w-patient360 | GET clinical/clinical/patients | 403 permission_denied | patient:read * |
| Hospital director | HIDDEN w-attendance-all | GET hr/hr/attendance | 403 permission_denied | m24:attendance_read, m24:attendance_review * |
| Payroll officer | home | GET hr/hr/attendance | 403 permission_denied | see service |
| Payroll officer | w-staff-records | GET hr/hr/staff/{id}/pay-file | 404 Not Found | route missing on the demo build |
| Payroll officer | HIDDEN w-reports | GET analytics/analytics/reports | 403 service_access_denied | account at the analytics service, m28:report_read * |
| Payroll officer | HIDDEN w-help | GET analytics/analytics/runs | 403 service_access_denied | account at the analytics service, m28:report_read * |
| Payroll officer | HIDDEN w-help | GET reliability/reliability/support-requests/mine | 403 service_access_denied | account at the reliability service * |
| Payroll officer | HIDDEN w-tasks | GET clinical/clinical/nursing/my-department-tasks | 403 service_access_denied | service:clinical * |
| Payroll officer | HIDDEN w-messages | GET operations/operations/connectors/M37/inbox | 403 grant_denied | m37:inbox, m37:acknowledge * |
| Payroll officer | HIDDEN w-stock-requests | GET operations/operations/M22/stores/requests | 403 grant_denied | m22:request * |
| Payroll officer | HIDDEN w-stock-requests | GET operations/operations/M22/stores/request-catalogue | 403 grant_denied | m22:request * |
| Payroll officer | HIDDEN w-stock-requests | GET operations/operations/M22/stores/request-units | 403 grant_denied | m22:request * |
| Payroll officer | HIDDEN w-casualty-board | GET operations/operations/M29/casualties | 403 grant_denied | m29:emergency_declare, m29:emergency_start, m29:casualty_read, m29:casualty_record * |
| Payroll officer | w-my-shifts | GET hr/hr/staff/{id}/work | 404 Not Found | route missing on the demo build |
| Payroll officer | HIDDEN w-patient360 | GET clinical/clinical/patients | 403 service_access_denied | patient:read * |

What I would give (industry standard; pay stays with those who decide on pay):
- Medical director: statistics:read, ops:statistics_read, incident:read, gov:read, m24:on_duty_read, m24:roster_read, m37:inbox. NOT the payroll, pay account and refund rights: the app then hides those pages and lines.
- Hospital director: m19:refund_approve, m19:discount_approve, m19:coverage_approve (the drawn Approvals page), m24:attendance_read.
- Payroll officer: m24:attendance_review or m24:attendance_read (the drawn Payroll exceptions page), m37:inbox, m22:request, an account at clinical for own tasks and at reliability for help.
- No job held m24:attendance_read or m24:confidential_read on the demo.

## From the look at every page, 24 December

- [agent 1] demo: the receptionist is refused (403) on GET hr/visitors/passes; pilot-roles.catalog line 498 gives registrar m24:visitor_read, m24:visitor_issue, so the demo (and perhaps live) has not received these rights yet: apply the catalogue
- M15 blood bank: a minimum number of units per blood group (setting) and a flag in the unit list, so the drawn tab "Low" of Donors and units can be filled.
- [agent 2] M14 sterilisation: the steriliser test takes only a result; the drawn field "Note" of "Record a test" cannot be stored, so the phone does not show it.
- [agent 9] hr attendance, rosters' shifts and adjustments lists send only family_name: add given_name, so that two people of one family can be told apart on the pay and attendance pages
- [agent 9] rights: no job holds m24:attendance_read, m24:overtime_authorize or m24:confidential_read; the payroll officer has no m24:attendance_review. "Payroll exceptions" (drawn on the payroll bar), "Staff attendance", approval of overtime and "Fitness or vaccination" are therefore hidden from everybody or from the drawn job
- [agent 9] rights: the medical director holds none of gov:read, statistics:read, hr rights, m24:roster_review: every page of the drawn director desk is refused; the hospital director holds no m19 approval right, so "Approvals" (refunds, discounts) is hidden
- [agent 9] operations DirectorGovernance: announcements and actions are only stored; deliver them to the staff concerned (alerts), then the phone can say so
- [agent 9] hr: no answer with hours owed, late and absent for the whole hospital: the drawn filters "Owe hours", "Late", "Absent" of Staff attendance cannot be offered
- [agent 9] hr: no reminder for an expiring certificate, no manual change of a leave balance; reliability: no device enrolment or offline conflicts for phones
- [agent 5] Midwife job has no nursing_task:perform, which POST clinical/nursing/doctor-reports asks: the drawn button "Call the doctor" in the labour ward stays hidden for the midwife. Give the midwife that right, or let maternity:write send a doctor report.
- [agent 5] Birth record has no field for "Oxytocin given after birth", and birth notification none for "Father or second parent, or not declared": both are drawn and cannot be kept.
- [agent 5] Nutrition tray delivery knows only WRISTBAND_SCAN and DUAL_VERBAL (two people). The drawn "Name and bed match" is one person's check and is sent as DUAL_VERBAL: add a NAME_AND_BED method.
- [agent 5] Pregnancy background keeps words only for a risk: a low-risk review has no place for its findings and plan (the phone writes them as a note in the open visit).
- [agent 5] Weekly surveillance line (register idsr) has no comment field, which is drawn. No vaccination sessions (open, record a child, close with waste and fridge temperature).
- [agent 3] demo: no job may give a bed, so inpatients, nursing round, medication round, witness and transfusion lists stay empty for ward nurse and ward manager; give the bed right to one job.
- [agent 3] transfusion observation takes only a code and a reference; the drawing records temperature and pulse at the start and during.
- [agent 3] no message from the ward to the pharmacy: "Ask pharmacy" (medication round) is drawn, hidden on the phone.
- [agent 4] nutrition-core OrderService.approve always refuses the prescriber (approver_must_be_independent): a doctor's own diet order waits for a second person; make it a hospital setting, default off.
- [agent 4] clinical: a corrected intake observation waits for another person to verify it (observation.request_verification); make it a setting, default none for a doctor.
- [agent 4] clinical death-confirmations always requires witnessName; make it a setting.
- [agent 4] The text "Laboratory sample rejected, a new sample is needed" (Messages) arrives in English only and is shown in English to a French reader; send both languages or a code.
- M19 billing (agent 8): list of reversed charges needed (GET billing/worklists/uninvoiced returns only CALCULATED and POSTED): the drawn tab "Reversed" on Charges can never have a row.
- M19 billing (agent 8): GET ledger/journals does not return the label written on a manual entry: the list can only say "Entry written by finance".
- M19 billing (agent 8): config ledger accounts have one name only (no French name): "Bank account" is shown in English in French.
- M23 maintenance (agent 8): the maintenance calendar does not say who did the work: the drawn column "By" of the maintenance record prints empty.
- [agent 3] demo: the ward nurse gets 403 on stock requests although job_roles_added_rights_v1.sql gives JOB_NURSE m22:request: apply that file on the demo. Correction to my first line: by the rights file the ward manager does hold bed:assign.
- [agent 7] R1399__m11_analyser_block_and_m12_outbox_runtime_scope.sql (already in the branch) must be on the server BEFORE this phone app: without it every arrival safety questionnaire is refused; the button is shown again now
- [agent 7] imaging worklists/requests: send paymentState and cover for VERIFIED examinations too (today only REQUESTED/SCHEDULED), so the drawn tabs Paid, Not paid, Insurance of "Release and payment" can be filled; the phone shows no such tab until then
- [agent 7] imaging worklists/requests: send arrivalScreening, as worklists/acquisition does, so "Arrivals and scanning" needs one read instead of two
- [agent 10] after the demo has the new rights: run deploy job-accounts, then apps/workforce-mobile/tools/job-rights.py with the generated personas.txt and roster.txt, so jobRights.generated.json follows (guard and ward manager incident:report/read, nurse nursing_task:write, patient:search). The two files hold secrets of the server: not read by an agent.
- [agent 10] staff directory sends job and department in English only: a French reader sees "Clinical staff · Clinical services".
- M21 purchasing (agent 8): the title of a purchase begins with the English word "Requisition: " (ProcurementFormsService line 621); the app takes it off, web and other readers still see it. A requisition whose order was cancelled stays ORDERED.
- [agent 9] hr: "Waiting for me" lists what waits for anybody; a job without the right to decide (HR officer) sees lines without a button. An answer "may decide" on each line would allow a true list
- [agent 9] reliability settings: the labels say "SEV1 incident" to "SEV4 incident"; the phone's words are "The hospital is stopped" to "Small problem"
- [agent 6] demo (and perhaps live): the blood bank scientist is refused (403 service_access_denied) on GET clinical/patients/names, so every blood request says "Patient 39FA261B" instead of the name. The right is in pilot-roles.catalog line 479 (bloodtech|clinical|care|patient:read) since f95feacbf, 24 December 01:41: load the role catalogue on the demo and on live with the next release, then check one blood request by eye.
