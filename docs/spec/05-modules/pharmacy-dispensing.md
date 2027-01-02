# Pharmacy dispensing

**Stage: 3 Checked.** The pharmacist finds the signed prescription in the queue, reserves a batch, sees whether it is paid, hands it over with a label, and the stock goes down.  
**Next step to the following stage:** every medicine on the shelf has its dispensing rule and its counted stock, and a pharmacist of the hospital serves an invented patient on the demo without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** no. The pharmacy opens after the laboratory; from day one its queue is opened once to see that a prescription arrives.

It runs only when its Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)). All modules: [module table](README.md). Step by step: [workflow page](../../workflows/07-prescription-payment-and-pharmacy.md).

## What it is for

Shows prescriptions in the pharmacy queue, reserves stock, dispenses and hands over, and keeps batch and expiry traceable.

## Who uses it

- Pharmacists and pharmacy technicians.
- Jobs with its pages in their menu: Pharmacist, Pharmacy technician.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The pharmacy deals with patients who are not admitted (owner, 28 December 2026): outpatients, emergency patients who are not in a bed, and the medicines to take home at discharge. A prescription written for a patient in a bed is given from the stock of the department and does not come to the queue, while the hospital rule `workflowRules.medication.ward_orders_from_department_stock` is on (the default; see medication prescribing). With the rule off, and for ward orders written before that day, the queue also holds admitted patients, who never wait for payment.
- The prescription arrives by itself, paid or not. The queue reads itself again every 30 seconds and shows the payment beside each prescription.
- Above the queue stand the prescriptions that did not arrive, with the reason and "Send again", and those without a quantity. One without a quantity leaves this list after 7 days.
- A note stands there when the last check is longer ago than the hospital's limit (`MEDICURIA_HAND_OFF_LATE_MINUTES`, 15 minutes): the pharmacist telephones the doctors and tells the administrator.
- The pharmacist checks it, prepares it and releases it.
- One screen for a plain prescription (owner, 28 December 2026): "Dispense" opens every medicine of the patient that still waits, each with the dose in plain words ("1 morning, 1 evening, for 5 days") above the words as written, the quantity, the batch to take and the stock. "Dispense" gives one line, "Dispense all" gives them all; the preparation checks, who receives, the identity check and the instructions are answered once for the patient. Written, not yet seen in the browser.
- A line keeps the step-by-step form ("Step by step") when anything is open for it: an allergy on record or not read, an interaction that was found, a controlled medicine, a second person, a witness, a change of medicine, a missing payment, a question to the doctor, stock from two batches. The rule is in `apps/web/lib/pharmacy/dispense-sheet.mjs`.
- An outpatient pays before the medicine is handed over (`m13.dispensing.medicinesWaitForPayment`, on). Admitted, emergency and urgent prescriptions never wait. Another case goes on with a written reason. When billing does not answer, the medicine is given and marked so.
- A part supply leaves the rest owed. A medicine given in error is recorded as such.
- A controlled medicine needs a second person before release and a witness at handover.
- A controlled medicine is destroyed only in front of a witness, who neither wrote nor approved the removal and types their own staff ID and PIN. This is never a setting. It covers expiry, damage, a return that is not put back, and any reason the service does not know as harmless (a count, a loss, a correction, a return to the supplier). A stock count cannot be used instead.
- Returns wait in quarantine. Counts and corrections keep their reason.
- A recalled batch stays held and cannot be released.
- Medicine lists are never deleted; an administrator changes their status.
- Opening stock of medicines from Excel (owner, 28 December 2026; written 2 January 2027): the pharmacist downloads a workbook that already holds one line for each approved medicine of the hospital, types the batch, the expiry date, the quantity, the unit cost and the location of what is on the shelf, and uploads it. The check writes nothing and shows the lines with an error first. A medicine that is not on the approved list is an error line ("add it to the medicines list first"); a medicine is never created or removed from a file. Lines left empty are not loaded.
- A file without an error is sent in and waits for a leader the hospital picked (`m13.openingStock.approvers`, head pharmacist as shipped). When it is applied, every line becomes a batch and an approved receipt (reason `OPENING_STOCK`) in the pharmacy's own stock register, asked by the person who sent the file and approved by the person who applied it, all in one transaction with one audit record. The same file is applied once.
- The person who sent a file applies it alone only where the hospital lets one person approve stock changes (`m13.secondPerson.stock` off) and the file holds no controlled medicine. A file with a controlled medicine always needs the second person: its lines stand in the controlled register with both names.
- Sale without a prescription (owner, 2 January 2027; written, not compiled or checked): a pharmacist marks a medicine as "sold without a prescription", with a reason. A controlled medicine can never be marked or sold this way. A person who is not a patient then buys it at the counter: the pharmacy writes the sale (name and phone optional), billing makes the bill, the cashier takes the money and the pharmacy hands the medicine over. Only then does the stock go down, from the batch that expires first.
- A counter sale takes whole quantities only, from batches in date and not in quarantine, and counts what other open sales hold. It makes no reservation against prescriptions: a prescription goes first, and a sale that can no longer be filled is given back at the cashier. A sale nobody paid ends by itself after the hospital's delay, when somebody next opens the counter sales. It is cancelled with a reason before hand-over.
- After the hand-over a whole line or a part of it can come back within the days the hospital allows, with a reason. It goes to quarantine, never to the shelf. The cashier gives the money back with the refund of the bill; the pharmacy neither makes nor asks for that refund.
- A sale ends only after its bill is cancelled at billing. Where the hospital wants a second person for that cancellation, the sale stays open, holds its stock and can still be paid until the bill is cancelled; the next read then closes it. Billing is asked at every hand-over: nothing leaves the pharmacy on a cancelled bill or while billing does not answer.
- If the answer of billing is lost, pressing again or reading the sale repairs it; the sale's own number keeps it to one bill.
- If the reply to a release is lost, the medicine is not given twice: the case goes to reconciliation.

## Screens

| Screen | Address |
|---|---|
| Prescription Queue | `/workforce/pharmacy/dispensing-queue` |
| Dispensing | `/workforce/pharmacy/dispensing-workbench` |
| Medication Review | `/workforce/pharmacy/clinical-release-review` |
| Counselling | `/workforce/pharmacy/dispensing-handover` |
| Dispensing, problems | `/workforce/pharmacy/dispensing-exceptions` |
| Stock & Expiry | `/workforce/pharmacy/medication-stock-and-expiry` |
| Returns & Waste | `/workforce/pharmacy/medication-receipt-return-and-adjustment` |
| Opening stock of medicines from Excel | `/workforce/pharmacy/opening-stock` |
| Counter sale | `/workforce/pharmacy/counter-sales` |

Other pages in the menus: Inventory, Request medicines from the store, Request other items from the store, Reports, Settings. The two store pages carry the same words in every pharmacy menu, on the page and in the drawing (2 January 2027; before, they were called Procurement and Stock requests).

## Settings

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m13.counselling.blocksHandover` | Counselling must be done before the hand-over | off | on a page |
| `m13.counselling.requiredFor` | Patients put on the Counselling page when stock is reserved | `["NEW_MEDICINE", "CONTROLLED"]` | on a page |
| `m13.dispensing.medicinesWaitForPayment` | Medicines wait for payment: an outpatient pays before the medicine is handed over | on | on a page |
| `m13.dispensing.notSuppliedReasons` | Reasons for not supplying a prescription | `["BOUGHT_OUTSIDE", "NO_MONEY", "PATIENT_REFUSED", "OUT_OF...` | on a page |
| `m13.dispensing.partialReasonRequired` | Giving less than ordered needs a reason | on | on a page |
| `m13.dispensing.partialReasons` | Reasons allowed for giving less than ordered | `["LOW_STOCK", "PATIENT_ASKED_PART", "DOCTOR_CHANGED", "AL...` | on a page |
| `m13.dispensing.quarantinePlaces` | Places that may receive expired or recalled stock | `["QUARANTINE"]` | on a page |
| `m13.dispensing.recipientNameRequired` | Name of the person who collects the medicine | `CONTROLLED` | on a page |
| `m13.dispensing.returnDefault` | A medicine brought back by a patient | `DESTROY` | on a page |
| `m13.dispensing.secondCheckScope` | Medicines that need a second person before release | `["CONTROLLED"]` | on a page |
| `m13.dispensing.substitutionSecondPerson` | A change of medicine needs a second person | `NOT_APPROVED_SUBSTITUTE` | on a page |
| `m13.dispensing.technicianMayDispense` | Pharmacy technicians may dispense ordinary medicines | on | on a page |
| `m13.facilityTimeZone` | Pharmacy time zone | follows the hospital's | on a page |
| `m13.governedConfig` | Controlled medicine rules, reasons and checks | none (the hospital enters it) | on a page |
| `m13.handover.witnessJobs` | Jobs that may witness a controlled medicine at the pharmacy | anaesthetist, doctor, nurse, pharmacist, specialist doctor, surgeon, theatre nurse, triage nurse, ward manager | on a page |
| `m13.queue.prescriptionGroupMinutes` | Minutes apart medicines of one patient may arrive and share a prescription number | `60` | on a page |
| `m13.secondPerson.stock` | A second person approves stock changes | on | on a page |
| `m13.secondPerson.settings` | A second person approves rules and lists of reasons | on | on a page |
| `m13.secondPerson.problems` | A second person closes problems and supplies | on | on a page |
| `m13.secondPerson.supplier` | A second person approves claims to a supplier | on | on a page |
| `m13.secondPerson.reference` | A second person approves the facts of a medicine | on | on a page |
| `m13.stock.expiryWarningDays` | Days before expiry when a medicine is shown as expiring soon | `90` | on a page |
| `m13.openingStock.approvers` | Leaders who may apply an opening stock file of medicines | head pharmacist | on a page |
| `m13.openingStock.maxRows` | Most filled lines in one opening stock file | `5000` | on a page |
| `m13.openingStock.maxFileKb` | Largest opening stock file, in kilobytes | `2048` | on a page |
| `m13.openingStock.expiredAllowed` | An opening stock file may hold expired batches | off | on a page |
| `m13.openingStock.sameLineOnce` | A batch and place is loaded from an opening stock file only once | on | on a page |
| `m13.secondPerson.stockJobs` | Jobs that may be the second person for stock changes | empty: whoever holds the approving right | on a page |
| `m13.secondPerson.settingsJobs` | The same for rules and lists | empty | on a page |
| `m13.secondPerson.problemsJobs` | The same for problems and open supplies | empty | on a page |
| `m13.secondPerson.supplierJobs` | The same for claims to a supplier | empty | on a page |
| `m13.secondPerson.referenceJobs` | The same for the facts of a medicine | empty | on a page |
| `m13.counterSale.on` | The pharmacy sells medicines without a prescription | on | on a page |
| `m13.counterSale.sellers` | Jobs that sell | head pharmacist, pharmacist, pharmacy technician | on a page |
| `m13.counterSale.markers` | Jobs that mark medicines | head pharmacist, pharmacist | on a page |
| `m13.counterSale.markSecondPerson` | A mark needs a second person | off | on a page |
| `m13.counterSale.payFirst` | Payment before hand-over | on | on a page |
| `m13.counterSale.maxQuantity` | Most of one medicine in a sale | `10` | on a page |
| `m13.counterSale.nameRequired` | The customer's name is needed | off | on a page |
| `m13.counterSale.expiryHours` | Hours before an unpaid sale ends | `24` | on a page |
| `m13.counterSale.returnsOn` | The pharmacy takes back what it sold at the counter | on | on a page |
| `m13.counterSale.returnDays` | Days in which a sale may come back | `7` | on a page |
| `m13.counterSale.returnJobs` | Jobs that take a sale back | empty: the jobs that sell | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: pharmacy-core. Contract: 6 files, 124 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (49, in the database of pharmacy-core, schema `medicuria_pharmacy`): every table.
- Sends: own outbox, read by nobody yet.
- Receives: medication orders and stops from M08 (worker m13-feed-relay); payment state asked from M19; release asked from M08. A refused prescription is reported to M08, once per refusal, and its prescriber gets a message (needs the connection `MEDICURIA_M13_REFUSALS_*`).
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Prescriptions, changes and stops come from prescribing (M08).
- Billing (M19) charges the medicine once, when the prescription reaches the pharmacy, and says whether it is paid.
- New stock comes from stores (M22) and procurement (M21).

## Done when

- [ ] A prescription the doctor signs appears in the queue by itself, with the right name, medicine and quantity.
- [ ] An unpaid outpatient's medicine is held; after the cashier takes the money the page shows "Paid" and it can be handed over.
- [ ] A medicine for an admitted or emergency patient is handed over without waiting for payment.
- [ ] The printed label shows the patient, the medicine and how to take it, on the pharmacy's own printer.
- [ ] The stock of the batch is lower by exactly what was given.
- [ ] A controlled medicine cannot be handed over without the second person and the witness.
- [ ] A receptionist who tries to dispense is refused.
- [ ] The same work is done once in French.

## Not built or not proven

- **Medicines received by departments: written, not checked** (2 January 2027, V1588). The stock of the pharmacy goes down by what a department confirmed, once, from the batch that expires first, and comes back to quarantine or to a count when it is sent back. What is not certain (not enough stock, unknown name, other unit) waits as "to be settled" for a pharmacist and a second person; a controlled medicine always does. Receipts confirmed before this version are not taken from the stock: a count puts that right.
- Destruction certificate (2 January 2027): written, not opened in a browser. Returns and waste prints it for a medicine approved to be destroyed. It names who wrote, who approved and the recorded witness; without one it says "Witness not recorded".
- Witness of a destruction (V1589, 2 January 2027): written, not compiled, not run on PostgreSQL, not seen in a browser. The witness, the proof of their PIN and the time are kept on the stock movement, and the service and the database refuse an approval without them. Destructions approved before V1589 keep no witness. The controlled register and the daily list used to print the approver as the witness; they now show both, each in its own column.
- Opening stock of medicines from Excel, written 2 January 2027 (pharmacy V1583, `MedicineOpeningService`, page `/workforce/pharmacy/opening-stock`): its tests with a real database pass (2 January 2027), with a file of 5,000 lines; the page was not opened in a browser and the template was not opened in Excel (its structure was checked by a script). Known limits: the unit cost is kept on the file's lines only, in the hospital's currency, because the pharmacy's stock register holds no cost; the unit of a medicine is typed by staff when the pharmacy has no batch of it yet (units are never guessed); staff names do not print on the list of an applied file, only the job.
- 28 December 2026, written and not yet checked on the demo: ward orders supplied from department stock are left out of the queue (V1640 of clinical-core; the feed relay notes them as left out, `DEPARTMENT_STOCK_ORDER`). The step "Taken from the ward stock" of the nurse (pharmacy stock places, `ward_stock_uses`) stays for orders the pharmacy holds; it is not offered for an order the department supplies.
- Controlled medicines of ward orders still come to the queue (clinical V1641), unless the hospital switches `workflowRules.medication.ward_controlled_from_department_stock` on.
- Each medicine needs a control rule (controlled or not, largest quantity). Without one it stands in the queue but cannot be reserved. The first-day clinical set-up page lists the medicines without a rule.
- The hospital's lists of preparation checks and recipient checks must be in force, or preparing and handing over are refused.
- Paying first needs a price for each medicine. Without one the hand-over waits.
- Written after the code audit of 28 December 2026 and not yet checked on the demo: “Dispense all” prints every label in one print job; a prescription held for payment is not offered as the next one; the medicine of a change is found by typing; the dispensing report of yesterday or another day (`GET reports/summary/day/{day}`, Java not compiled); the hand-overs file in the language of the page.
- Written 2 January 2027, not compiled, not run and not seen in a browser: the jobs of the second person (`m13.secondPerson.*Jobs`, pharmacy V1585), any job of the catalogue as approver of an opening stock file, the built-in reason `OPENING_STOCK` for such a file (V1584, no list has to be changed), and the sale without a prescription (V1586, `CounterSaleService`). A picked job comes from the sign-in token (`medicuria_jobs`); without it the service derives the job from the person's rights, as before. A picked person still needs one right in the pharmacy to get a pharmacy session, and `pharmacy.read` to see the list of problems.
- Counter sale, the pages (2 January 2027): written, not opened in a browser. A medicine is marked in Drug Information ("Without a prescription"); the sale is made, handed over, cancelled and its slip printed at `/workforce/pharmacy/counter-sales`. The list of Drug Information shows which medicines are marked. The search looks in every sale and is sent as a body, so that no name or phone stands in an address. Returns (V1586) and the check that an opening stock file does not load a batch and place twice (V1587) are written, not compiled or run.
- Counter sale, known limits: the batch that came back is not asked for, so a return is booked on the batches that were given, the one that expires last first; with payment first switched off, a cancellation and a hand-over in the same second can leave a handed-over sale without a bill; a counter sale is not counted in the statistics line "consumption", only in the closing stock; each marked medicine needs a price in billing, or the sale is refused with the names of the medicines without one.
- Automatic tests use invented data; they are not hospital approval.

## For developers

| Item | Values |
|---|---|
| Module ID | M13 |
| File stem | pharmacy-dispensing |
| Who holds which job, asked before a pick of jobs is saved, and the copy of the picks (not set: not asked, a warning in the log) | `MEDICURIA_M13_STAFF_IDENTITY_DB_URL`, `_DB_USER`, `_DB_PASSWORD`, `_CELL_ID` |
| Issue #71 gate | `MEDICURIA_M13_ENABLED` and `MEDICURIA_M13_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m13-pharmacy-admin-requests-v1.yaml`, `medicuria-m13-pharmacy-counter-sales-v1.yaml`, `medicuria-m13-pharmacy-medicine-reference-v1.yaml`, `medicuria-m13-pharmacy-order-deliveries-v1.yaml`, `medicuria-m13-pharmacy-supplier-follow-up-v1.yaml`, `medicuria-m13-pharmacy-v1.json` |
