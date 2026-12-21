# Stock office: how the work flows

**Source:** the working rules inside the approved drawing `docs/drawings/7-stock-office.html` (script lines 615 to 1541, plus the supplier, item and batch pages at 1796 to 1887), the screen and form list in `7-stock-office.INTEGRATION.md`, and the code on the branch `dashboards/nurse-cashier`, read on 20 December 2026. **Status:** the drawing decides; the notes say what is built, different or missing. Built means the code is written. Everything here was read, not tested.

## Who and why

The job: departments get what they need, from the batch that expires first, and every unit is accounted for. Five roles share the account.

| Role | Does |
|---|---|
| Storekeeper | Picks, issues, receives deliveries, transfers, inspects returns, counts, records temperatures and destruction |
| Stores manager | Approves requests, inspects deliveries, approves counts, adjustments and disposals, keeps items, stores and rules |
| Procurement officer | Requisitions, quotations, orders, invoice matching, suppliers, contracts |
| Department requester | Asks, follows, confirms receipt, counts the ward cupboard, returns stock |
| Auditor / approver (director) | Approves large orders and write-offs, sets budgets, signs reconciliations and the month close |

The drawing assumes that stock issued to a department is counted as used. Ward cupboards are followed against par levels and are not in the stock value. Dispensing to patients stays with the pharmacy.

## The main flow: a department request

| Step | Who acts | What happens | Next state | Handed to |
|---|---|---|---|---|
| 1. Ask | Department | Adds items, a kit, or what is below par, with a date and a reason. May be marked urgent. Maintenance may add a work order number, theatre a case, the kitchen a meal count | Draft, or sent | |
| 2. Head approves | Head of department | Only when the setting is on; never the requester | Submitted | Stores manager |
| 3. Approve | Stores manager | Approves, reduces or replaces each line, or rejects with a reason. If the approval setting is off, step 1 goes straight to Approved | Approved or Rejected | Storekeeper |
| 4. Pick | Storekeeper | The batch that expires first is offered. Undo is possible | Picked | |
| 5. Issue | Storekeeper | Name of the carrier. Stock leaves the store and an issue note is made | Issued | Department |
| 6. Confirm receipt | Department | Counts each line. The ward cupboard goes up | Received, or Part received | |
| 7. Back-order | Storekeeper or manager | A new approved request is made for what was not issued | Approved | Picking queue |
| Before picking | Department | Cancel with a reason (drawn for Draft and Submitted) | Cancelled | |

**Rules from the drawing**
- Nobody approves or rejects their own request.
- The needed-by date cannot be in the past, and at least one item is needed.
- Approved cannot be more than asked. A reduced or replaced line needs a reason.
- Expired, quarantined and recalled stock is never offered. Stock already picked for another request is not free.
- Another batch than the first to expire needs a written reason.
- Received cannot be more than issued. If anything is short, a note is needed and an enquiry is opened under Adjustments.
- Controlled medicine needs a pharmacist witness at issue. Cold items leave in a cool box, with the time out.
- Urgent requests are listed first.

**Built:** steps 1 to 6, on the server, with stock reserved at picking and moved at issue (`StockRequestService.java`).

**Built, but different from the drawing**
- A short pick gives the state Part issued on the same request, and the store picks the rest on that request. No second request is made.
- A receipt always ends as Received, also when it is short; the reason is kept on the request.
- No substitute item, no choice of another batch than those suggested, no work order, case or meal field, no cool box or witness at issue.
- Cancel is also allowed after approval, until picking.

## Urgent or after-hours issue

Drawn: department, item, quantity, who collected it and the reason. Stock leaves at once, a request marked urgent is created as Issued, and the stores manager regularises it later. Controlled medicines are refused.

Built: two forms. The one on the Request queue really moves stock but creates no request. The one on Issue notes only saves a form that waits for a second person; no stock moves.

## Ward cupboards and returns

| Flow | Steps and states | Built |
|---|---|---|
| Par level | Stores manager sets the level. The department counts its cupboard. Below par is offered as a request | Yes. A confirmed receipt does not raise the cupboard figure |
| Return | Department sends back unused or faulty stock with a reason: Waiting inspection. Another person decides: Restocked or Quarantine | The department form only saves a record. The inspection works on returns recorded as stock movements |

A cold item that was not kept cold is never restocked. A batch that is no longer usable can only go to quarantine.

## Transfers, loans and donations

| Flow | States | Rules |
|---|---|---|
| Transfer between stores | In transit, Received | A person other than the sender accepts it and chooses the bin. Controlled medicines do not move. Cold items only go to a cold place |
| Loan or consignment (we lend, we borrow, consignment) | Waiting approval, Open, Returned; Overdue is shown | Due date after today. Another person approves, then stock moves. Settling a return moves it back |
| Donation | Received into quarantine, then released by another person | Donor, declared value and restriction are kept. Expired goods are refused. Less than one year of life needs a reason |

Built: a transfer is dispatched and received. A loan and a donation are recorded and decided by a second person, but the service moves no stock for either.

## Buying

| Step | Who acts | What happens | State | Handed to |
|---|---|---|---|---|
| 1. Reorder | Procurement | Items at or below the reorder point, with a suggested quantity up to the maximum | | |
| 2. Requisition | Procurement | One item, or all that are low and not yet being bought | Submitted | Stores manager or director |
| 3. Approve | Another person | Refused when over the category budget | Approved or Rejected | Procurement |
| 4. Quotations | Procurement | At least two (setting), from approved suppliers, with a no-interest declaration | | |
| 5. Choose | Procurement | Reason, payment terms and tax. Fewer quotations need an emergency or single-source declaration. An order is made | Requisition Closed, order Waiting approval | Stores manager, or director above the limit |
| 6. Approve order | Manager or director | Never the maker. Refused over budget | Approved, Rejected or Cancelled | Procurement |
| 7. Send | Procurement | Mark as sent. Sending by email is drawn as "to be built" | Sent | Storekeeper |
| 8. Receive | Storekeeper | Accepted and rejected quantity, batch, expiry and bin for each line, against the delivery note | Part received or Received | Stores manager |
| 9. Inspect | Another person | Each line accepted or rejected | Released or Rejected | Shelf |
| 10. Match invoice | Procurement | Order, goods accepted and invoice agree within the tolerance; otherwise a credit note | Matched or Does not match | Finance |

**Rules at receipt:** whole packs only; never more than outstanding; batch and expiry for medicines, reagents and consumables; expired goods cannot be accepted; short-dated goods need a reason; cold items go to a cold place; the same delivery note is refused twice. A pharmacist decides at inspection for medicines and cold items.

**Built differently:** choosing a quotation records the choice only; the order itself is made on the older buying screen (link "Existing buying screen"). Orders have no Waiting approval or Sent state: they are born Ordered. The approval of an order is recorded beside it. Receipt is one line at a time, and the person who ordered cannot receive.

## Suppliers, contracts and budgets

- **Supplier:** registered as Pending, approved by another person after the documents are checked, then Approved. Suspension and reinstatement are asked for by one person and confirmed or refused by another. Only an approved supplier with valid documents can be ordered from. Built: suspension is one step.
- **Supplier category:** Active or Retired. It cannot be retired while suppliers use it.
- **Contract:** Running, Ending soon (60 days), Ended. It can be extended or ended with a reason.
- **Budget:** one per category and year, set by the director, never below what is spent and on order. Built: a budget belongs to a cost centre.
- **Return to supplier:** stock leaves, Waiting credit, then Credited with the credit note number.

## Control

| Flow | States | Rules |
|---|---|---|
| Stock count, cycle or full | To count, Waiting approval, Closed | Counters never see the system figure. Another person approves with a reason code, and stock is adjusted. A recount sends it back |
| Adjustment | Waiting, Approved or Rejected; Open for a short delivery | Damaged, lost, theft, found, data error, expired. Stock changes only on approval |
| Quarantine | Available, Quarantine, Available | Reason needed. Release by a person who did not receive the batch; pharmacist for medicines and cold items |
| Recall | Open until every department has answered | Every location of the batch is held. Each department that received it tells the quantity found |
| Disposal | Waiting approval, To destroy, Disposed | Held or expired stock only. A witness; a second witness and authority number for controlled or hazardous stock |
| Quality complaint | Open, Reported, Closed | The batch is held at once. Report to the authority, then a pharmacist decides: release or keep held |
| Store inspection | Passed or Action needed | Housekeeping, pest control, temperature mapping |
| Cold chain | In range or not | Out of range puts the batches of that unit in quarantine |
| Controlled balance check | Agrees or differs | Counted with a pharmacist |
| Reconciliation, eight kinds | Waiting, Difference, Reason recorded, Balanced | Prepared by one person when every difference has a reason, signed by another |
| Month close | Open, Waiting, Closed | The manager closes, the auditor signs. A closed month never changes |

The eight reconciliations: count, issued vs received, three-way match, ward consumption, controlled register, supplier statements, stock and accounts, batch trace.

**Built differently**
- A count is one line, not a sheet. It is recorded and reviewed on the older count screen; signing it does not change stock. A reviewed difference becomes an adjustment that a second person approves.
- The drawn forms Plan a count, Count, Supplier return, Credit note and Inspection failed only save a form. The real supplier return credit and the real intake decision are other buttons on the same pages.
- Quarantine and Recall are the same step on the server: both open a recall. The forms on Batches and expiry send no batch, so the server refuses them; the form on Recall and quarantine names the batch.
- Closing a recall or a quarantine puts the held stock back to usable.
- A complaint and a temperature out of range hold nothing by themselves. There is a separate panel to hold a batch after an excursion.

## Set-up and other pages

- **Items:** code, names in both languages, category, units and pack size, minimum, reorder point, maximum, storage, and marks for vital, cold, controlled, hazardous, sterile and asset. Minimum, reorder and maximum must be in order. A possible duplicate is refused. An item with stock cannot be deactivated. Levels per store and an opening balance (approved as an adjustment) are drawn.
- **Kits:** items and quantities; one step adds them to a request.
- **Stores and bins:** add a store or bin, change the keeper, move a batch to another bin.
- **Scan and Find:** barcode, item code or batch opens the record.
- **My work:** a queue for each role, and "Take next" opens the first record.
- **Stock ledger, Audit trail, Reports, Help:** read only.

## Printed sheets

Stores requisition, pick list, issue note, transfer note, return note, purchase requisition, request for quotation, quotation comparison, purchase order, goods received note, stock card, count sheet, count variance report, stock adjustment, disposal certificate, recall notice, temperature log, expiry list, reorder list, stock valuation, consumption by department, stock on hand, stock movements, open orders, outstanding requisitions, donor report, controlled drug register, reconciliation report, supplier list, supplier statement. Drawn with a preview, A4 or 80 mm, headings in both languages, duplicate mark and CSV export.

## Who the stock office depends on

| Gives to | Gets from |
|---|---|
| All departments: goods and an issue note | All departments: requests, receipts, returns, cupboard counts, recall answers |
| Finance: matched invoices, the month's stores journal | Finance: account balance to compare |
| Suppliers: orders, returns | Suppliers: goods, invoices, credit notes, statements |
| Director: orders above the limit, sign-offs | Director: approvals, budgets |
| Pharmacy: supplies | Pharmacist: decision and witness for medicines, cold and controlled items |

**Requests really arrive.** Nurse, doctor, reception, laboratory, pharmacy, emergency and wards read the same request service as the stock office. Issued goods show there with Confirm receipt.

**Hand-offs that do not arrive in the code**

1. **Cashier.** The page lists older single-item records, while New request creates the new kind. A cashier never sees their own request, or a delivery to confirm, on that page.
2. **Who may ask.** The server accepts a request only from a member of a request unit. No screen adds members, although the refusal says to ask the stores manager.
3. **Urgent issue.** The message says the department must confirm. The department typed is never sent, and no request is made, so nothing reaches it.
4. **Part issued.** When the department confirms the first part, the request becomes Received and leaves the picking queue. The rest is lost.
5. **Short delivery.** No enquiry appears under Adjustments.
6. **Return from a department.** The saved form does not appear in the Returns list or the return queue.
7. **Requisition to approver.** The Approval queue does not list requisitions. A requisition raised from a Reorder row is a draft, with no Submit button on the drawn pages.
8. **Order to approver, and order to send.** Both home queues look for states that an order never has. Receiving opens at once, even when the order was refused.
9. **Planned count.** It does not appear in the storekeeper's count queue. A count waiting for approval can only be signed after a review on the older screen.
10. **Forms for a second person.** Prepared reconciliations, count entries and saved urgent issues wait for a signature, but no page lists them.
11. **Recall to department.** The department sees no question and cannot answer.
12. **Held stock to disposal.** Destruction counts only free stock, so a held batch is refused at the last step.
13. **Stores journal to finance.** It can be sent, but no finance screen imports it.

## Settings an administrator must choose

- **Requests:** head approval (off), office approval (on), receipt by another person than the issuer (on), and the unit used by Reception.
- **Request units and their members**, each a requester or a head.
- **Expiry and receipt:** warning days, minimum shelf life at receipt (drawn 180 days, registered 90), quarantine on receipt (on), one year for donations.
- **Cold chain:** 2 to 8 °C, freezer -20 °C.
- **Buying:** invoice tolerance 2 %, amount above which two signatures are needed (drawn as "director approves above"), days a contract counts as ending soon, one person or two on buying forms, supplier changes confirmed by a second person, days a quotation stays valid.
- **Counts:** days between counts for classes A, B and C, and the difference that needs a recount.
- **Reasons:** adjustments and ward consumption.
- **Finance:** the account numbers of the stores journal, and whether the month must be signed first.
- **One person or two** on stock office forms (two by default).

Two drawn rules are not saved by the Change rules form: the number of quotations, which is kept in the older procurement policy instead, and the stock value method (first expiry first, or weighted average).

## Built differently on purpose

- Medicines are refused in the stores module; they belong to the pharmacy stock. The drawing shows them here.
- A person never decides on their own record; the server checks it.
- Useful tools that are not drawn are built: stop movements during a count, count plan, use this batch first, supplier performance.

## Not built yet

- Drawn forms with no screen: department recall answer, reconciliation sign-off, release of one batch, opening balance, levels per store, deactivate an item.
- New item: the form edits an existing item, it does not create one.
- Short-dated goods: the server wants a second person's approval, and the receiving form has no field for it, so they are refused.
- Goods received list: the page has no read behind it; only the waiting orders and the quarantine list are filled.
- Several reconciliations compare other figures than drawn (ward consumption, controlled register, supplier statements, three-way match, stock and accounts).
- Stores manager and auditor menus miss drawn lines: request queue, issue notes, loans, suppliers, period close, quality complaints, store inspections and the reconciliations.
- Supplier balance and payments: the drawing itself marks payments "to be built".
- Many printed reports have no sheet yet, and sheets lack 80 mm, duplicate and CSV.
