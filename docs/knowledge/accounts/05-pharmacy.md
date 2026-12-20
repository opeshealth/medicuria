# Pharmacy: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/5-pharmacy.html` (lines 636 to 1138, 1394 to 1529, and the stock request part from line 447), its screen list `5-pharmacy.INTEGRATION.md`, and the code in the working folder on 20 December 2026. **Status:** the drawing decides; the text says what is built. Built means the code is written. It was read, not tested.

## Who and why

Three roles. The job: check each prescription, prepare it, have it checked when needed, hand it to the right person, and keep the stock correct.

| Role | Sees in the drawing |
|---|---|
| Pharmacist | Dashboard, Prescription Queue, Dispensing, Patient Medications, Drug Information, Inventory, Reports, Medication Review, Counselling, Drug Interactions, Stock & Expiry, Returns & Waste |
| Head of pharmacy | The same, plus Procurement, Users & Roles, Settings, and purchase costs and supplier payments |
| Dispensing technician | Dashboard, Prescription Queue, Dispensing, Patient Medications, Drug Information, Inventory, Counselling, Stock & Expiry. No approving, recall, write-off or review |

Built: the two pharmacist menus. The technician (R12) has no drawn menu yet.

## The prescription, from doctor to patient

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Prescribe | Doctor | An authorised prescription with a quantity appears in the queue, urgent first | To verify | Pharmacy |
| 2. Verify | Pharmacist or technician | Allergy and interactions are shown. The earliest expiry batch is proposed. Quantity and preparation check | Ready to hand over, or Awaiting second check for a controlled medicine | Second person, or the hand-over |
| 3. Second check | A different person | Right patient, medicine, dose and expiry | Ready to hand over | Pharmacy counter |
| 4. Hand over | Pharmacy | Who receives (patient, relative, ward nurse), identity check, witness if controlled, instructions explained. The label prints, stock falls | Handed over | Patient or ward nurse; charge to the cashier |
| 5. Reconcile | A different person | Closes the supply | Reconciled | |

Side steps, open until the hand-over:

| Action | Rule | Next state |
|---|---|---|
| Give part only | A reason: low stock, patient asked, doctor changed it, allergy | Same path, listed under Not fully given |
| Change medicine | Two different medicines and a reason; another person approves | Substitution Proposed, then Approved or Rejected |
| Put on hold | A reason of 3 letters or more | On hold; Remove hold returns it to To verify |
| Ask the doctor | A question of 3 letters or more | Same state |
| Release reserved stock | A reason | To verify, stock back on the shelf |
| Doctor asks to stop | It cannot be handed over. Pharmacy writes what was done | On hold, stock released, doctor told |

**Built, step by step.** The service uses its own states: Reserved, Release requested, Prepared, Release pending, Authorised or Denied, Handed over, Reconciled, Reservation released. The release is decided by the medication service, which checks the order and the safety data again. The screen turns these states into the drawn words (`drawn/data.ts:44`). To prepare means Reserved.

## Rules from the drawing

- Quantities are whole numbers, not above what was asked or what is in stock: "Quantities must be whole numbers, not above what was asked or what is in stock."
- A line that matches an allergy is held. The others may be given.
- An interaction must be ticked as reviewed: "Review the interaction first."
- Giving less needs a reason: "Choose why the full quantity is not given."
- Expired, quarantined and recalled batches are never offered.
- A controlled medicine needs a second check and a witness at the hand-over.
- Payment never blocks dispensing. The charge goes to the cashier.
- Only the doctor authorises, stops or cancels a prescription.
- Nobody approves their own work: "Another person approves".

## Problems (Exceptions)

Kinds: Stop requested, Stock discrepancy, Unconfirmed handover, Outcome unknown.

| From | Who | Action | To |
|---|---|---|---|
| Open | Pharmacist | Proposes an outcome (Handed over, Not handed over, No effect on stock) with evidence of 3 to 1000 letters | Proposed |
| Proposed | A different person | Confirms | Resolved |

Drawn and not built: Retry stop. Built in the service but not on the drawn page: send the confirmation to the prescriber again. "Check for overdue releases" is a button. The timed check is a service job that needs the Release timing setting.

## Medication review, counselling, interactions

| Page | Flow |
|---|---|
| Medication Review | Waiting, then Done. Approve, Hold (reason) or Cancel order (reason); or Ask the doctor. Substitutions waiting for approval are on the same page |
| Counselling | Waiting, then Done. "Tick after the patient explained it back." A note is optional |
| Drug Interactions | Shows the interactions found in the waiting prescriptions, with Review prescription |
| Interaction list | One hospital list in versions: Draft, Active, Retired. Propose or retire a pair makes a new draft; another person approves the whole version. Without an active list, the check says Not configured |

Built: Cancel order releases only the reserved stock. The prescription itself stays active, because only the doctor cancels it.

## Stock

| Flow | States and rules |
|---|---|
| Register batch | Medicine, new batch number, expiry as MM/YYYY, unit. It starts with no stock |
| Receive delivery, Return, Adjustment in, Adjustment out | Proposed, then Approved or Rejected by another person. Stock changes only on approval |
| Batch | Active, Quarantined, Active again (a different person releases it), or Recalled (cannot be released or given) |
| Write off, Return to supplier | Proposed as an Adjustment out; another person approves |
| Move to use first | A mark; this batch is taken before the others |
| Move between stores | Drawn as not possible yet. Built: proposed, then approved by another person |
| Stock count | Counting (expected quantity hidden), Needs reasons, Waiting approval, Approved or Rejected. No difference closes the count in the drawing. Approval changes the stock |
| Expiry | Tabs Expired, 30, 60, 90 days and All, with the value at risk |
| Out of stock | Why (nothing left, only expired, recalled), who is waiting, substitute, request from stores |
| Request from stores | Waiting for stores, Approved, Received. The full page: Draft, Submitted, Approved, Picking, Issued or Part issued, Received; also Rejected or Cancelled |

**Count reasons:** count difference, damaged, expired write-off, lost, found, data correction. A note of 5 to 500 letters is needed. In the drawing, if stock moved since the count: "Stock changed since the count. Reject and count again." The service refuses only when too little unreserved stock is left. A count without a difference also waits for approval in the service.

## Record pages

- **Prescription:** patient, prescription, medicines, safety checks, payment and cover, timeline. All side steps start here.
- **Medicine:** overview, batches, stock by location, suppliers, orders and receipts, movements, dispensing, price, safety and documents.
- **Batch:** overview, location, supplier and receipt, movements, dispensing, price. Manage batch holds quarantine, release and recall.
- **Supplier:** business information, contacts, products, history, expected next, orders, returns and claims, documents. Balance, invoices and receipts are for the head only. Record a claim is not built.
- **Drug Information:** usual dose and caution must come from the hospital's approved reference. Built: proposed by one person, approved by another.
- **Users & Roles:** Ask the administrator for a change, with the staff member and the change.
- **My profile and Notifications** are shared by all accounts.

## Printed sheets

| Paper | Sheets |
|---|---|
| Label | Dispensing label, expiry shelf label |
| 80 mm | Patient instructions |
| A5 | Not fully given, dispensing problems, prescription sheet, medicine sheet |
| A4 | Restock list, daily dispensing report, controlled drugs register, stock movement report, expiry and recall list, stock count sheet, count variance report |
| Not in the drawn list of papers | Payment receipt and supplier sheet (not built), stock request sheet |

The fourteen sheets in the first four rows have code (`drawn/prints-data.ts`). The label says "Not yet handed over" when it is printed early. Reports also export a CSV file for today, 7 or 30 days.

## Who the pharmacy depends on

| Gives to | Received by the next person in the code? |
|---|---|
| Patient: medicine, label, instructions | Yes, recorded at the hand-over |
| Nurse: medicines ready for the round | Yes. The round shows Awaiting pharmacy until released. This part is being changed now |
| Cashier: the charge of each hand-over | Yes, by the charge capture job, once it is configured and the medicine has a price |
| Doctor: at the pharmacy, or given | Yes, in the consultation and on the prescription page |
| Doctor: stop dealt with | Yes, on the prescription page, once two people have settled it |
| Doctor: a question | **No.** No doctor screen reads it and nothing sends the answer back |
| Doctor or nurse: on hold, why, or a changed medicine | **No.** Seen only inside the pharmacy |
| Second person: prescription to check | Shown under Awaiting second check, but no rule was found that refuses the person who prepared it |
| Second person: substitution to approve | **Partly.** Not listed; each prescription must be opened |
| Stock office: a request for medicines | **No.** The stock office refuses medicines |
| Administrator: a change to a staff role | **No.** The request is listed only on the pharmacy's own page |
| Procurement: return to supplier or claim | **No.** The return only lowers pharmacy stock |

| Gets from | Received by the pharmacy? |
|---|---|
| Doctor: authorised prescription | Yes, with a quantity. A draft, or one without a quantity, never arrives |
| Doctor: stop before the release | **No warning.** The row leaves the queue; reserved stock is not freed |
| Doctor: stop after the release | Yes, but only under Exceptions. The queue row disappears |
| Doctor: allergies, dose, route, frequency | Yes, by reading the clinical record |
| Cashier: cover and payment | Yes, on the prescription page only. The dashboard cover chip is empty |
| Nurse: a question | As a message to one chosen person |
| Stock office: goods issued | **No.** Receiving a request does not add pharmacy stock; the batch and the delivery are entered by hand |

## Settings an administrator must choose

Nothing can be dispensed until the first three exist. Each is proposed by one person and approved by another.

| Setting | What it holds |
|---|---|
| Controlled medicines and limits | For each medicine: unit, highest quantity, witness needed or not |
| Preparation checks | The ticks needed before the second check |
| Recipient checks | Identity card, ward band, known relative |
| Stock movement reasons | Reasons for each type. A count difference also needs its own reason here |
| Release timing | When an unfinished hand-over becomes a problem, and when it is escalated |
| Giving less | Reason needed (on by default) and the reasons allowed |
| Statistics | Tracer list, loss reasons, waiting hours |
| Interaction list and drug reference | The hospital's approved content; both start empty |

Also: the hospital time zone, the medicine prices at the cashier, and the charge capture connection.

## Built differently, on purpose

- The second person is the one signed in, not a name picked from a list. A picked name proves nothing. The witness at the hand-over is still picked from the staff list.
- Every prescription goes through Awaiting second check, not only controlled medicines.
- One queue row is one medicine. The drawing has one row for each prescription with all its medicines.
- Stock alerts also show expired, out of stock, expiring and held batches.
- The row menu also has Patient History and Notes. Settings has Propose a change.
- An interaction marked Block on the hospital list stops the release. An unread check also stops it.

## Not built yet

- Dashboard: Dispense, Check and Hand over open other pages instead of the drawer. On the prescription page the same buttons lead to lists and lose the prescription.
- Allergy hold: the medicine is flagged, but the line can still be given.
- After a part supply, the prescription leaves the queue. The rest is seen only under Not fully given.
- Counselling: nothing creates the waiting list, and the service command that should do so looks broken (8 values for 9 columns).
- Given today stays empty: the list does not send the hand-over time.
- Low is never shown on the pharmacy stock pages: the stock list does not send a reorder level.
- Drawn as one drawer and not built that way: stop, reconcile, confirm outcome, write off, change medicine.
- Release of reserved stock and release from quarantine do not keep a reason.
- Counting by category (all, one shelf or one medicine work), value at risk, and medicine groups in reports.
- The scanner is a typed code. A camera or handheld scanner connection was not found.

The full comparison, with file and line for each point, is the pharmacy list of 20 December (259 differences, 184 marked to fix).
