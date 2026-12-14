# Medicuria stock, stores and inventory audit

Audit date 13 December 2026. Read-only code reading of `D:\Medicuria`. Nothing was run, not tested in a browser, and the demo and live systems were not checked. The working tree had uncommitted web edits (another writer), so line numbers may move.

State key: **works** = backend and screen present in code; **backend only**; **screen only**; **partial**; **missing**.

## Path keys
- `OPS` = `services/operations-core/src/main/java/org/medicuria/operations`
- `WEB` = `apps/web`
- `PH` = `services/pharmacy-core/src/main/java/org/medicuria/pharmacy`
- `SCP` = `WEB/components/StoresControlPanel.tsx`
- `OW` = `WEB/components/OperationsWorkbench.tsx`

## 0. Findings that shape the design

1. **Wards and departments cannot request stock.** The only request record is M22 `STOCK_REQUEST`, and only stores-type accounts hold `m22:create` (`services/identity/db/hospital_role_profiles_v2.sql:64-67`; pilot catalog adds storekeeper and pharmtech).
2. **A request is not connected to the ledger.** One title, SKU, quantity and free-text requester. `FULFIL_REQUEST` only demands a typed `issueRef` and moves no stock (`OPS/domain/ModuleCatalog.java:68`, `OperationalRules.java:21`). There is no reject step, only cancel.
3. **Procurement is not connected to stores.** PO lines are free-text descriptions (`ProcurementService.java` `LineInput`), with no item code. A goods receipt (GRN) does not create stock. The storekeeper must receive again in M22.
4. **Receiving and releasing in M22 need two-person "evidence".** Receipt and return need `stock_receipt`/`stock_return` evidence tied to the item's current version (`OPS/OperationsStore.java:374-389`), so each receipt needs a new request and a new issue. First release needs `stock_qc` (`ModuleCatalog.java:63`). The production role profiles grant no `m22:evidence_*`.
5. **Purchase orders cannot be issued without a budget row, and no application path creates one.** `ProcurementGuards.onOrder` fails with `budget_not_provisioned`; the only inserts into `procurement_budgets` found are in tests.
6. **Production roles for procurement are absent.** No `m21:*` permission is in `services/identity/db/*.sql`. It exists only in synthetic and pilot catalogs. `m22:reorder` likewise (`deploy/synthetic/init/pilot-roles.catalog`). Pharmacy stock permissions are also absent from the seeded profiles.
7. **No cost or value anywhere in stock.** No unit cost on items, lots or movements; no valuation, COGS or inventory journal.

## 1. General stores (M22)

Screens (`registers/canonical-screens.json`): `/workforce/stores/stores-inventory` (S01), `stores-receipt` (S02), `stock-request-and-issue` (S03), `stock-transfer-and-return` (S04), `stock-count-and-adjustment` (S05), and record page `/workforce/stores/items/[itemId]`. All are the generic `OW` plus `SCP` (`OW:908`), not purpose-built screens. BFF allow-list: `WEB/app/api/operations/proxy/[...segments]/route.ts:13-16,102-121`. Contract: `contracts/openapi/medicuria-operations-m22-stores-v1.json` (no response schemas). Backend paths below are under `/api/v1/operations`.

| Capability | Backend | Screen | State |
|---|---|---|---|
| Stock item register | `GET/POST /M22/items` (`OPS/OperationsApi.java:27,37`) | OW S01-S03 | partial: fields are title, class, SKU, lot, bin, unit, quantity (`OW:58-62`); no item master |
| Categories | closed list of 5: general supplies, housekeeping, linen, stationery, maintenance spares (`OPS/domain/StockClassGuard.java`; `WEB/lib/stores-stock-classes.json`) | OW | works, but hardcoded |
| Medication and clinical consumable refusal | `StockClassGuard` (syringes, dressings, IV, gas, sterile, vaccine) | review queue on S01 | works; these items then have no stock home |
| Balances by lot and bin | `GET /M22/items/{id}/balances` (`OperationsApi.java:62`) | OW:875-884 | works (per item only) |
| Receive, reserve, issue, release, return | `POST /M22/items/{id}/movements` (`OperationsApi.java:67`, `OperationsStore.java:391`) | OW:885-900 | partial: typed lot, bin and reference; evidence needed (finding 4); issue only after reserve |
| Quarantine release (inspection) | item transition `RELEASE` | OW | partial (evidence); status is per item, so later lots are not quarantined |
| Lot expiry and supplier ref | `POST /M22/stores/items/{id}/lots` (`StockControlApi.java:23`) | SCP S01 | works; set once, optional, separate from receipt |
| Expired lot blocked | `OperationsStore.java:419-425`; `StockControlService.java:69` | n/a | works |
| FEFO lot suggestion | none | none | missing |
| Reorder point, quantity, max | `.../reorder-level` (`:27`), `GET /reports/reorder` (`:31`) | SCP S01 | works; does not raise a requisition |
| Expiry report | `GET /reports/expiry` (`:35`), setting `expiry_warning_days` = 30 | SCP S01 | works |
| Stock count | `POST /integrations/M22/stock-counts/{item}` and `/{count}/review` (`OperationsIntegrationApi.java:28,33`), `GET /stores/stock-counts` | SCP S05 | partial: one item, lot and bin at a time; no count sheet or cycle plan; counter sees the system |
| Adjustment, write-off | `/items/{id}/adjustments`, `/stock-counts/{id}/adjustment`, `/adjustments/{id}/decision` (`StockControlApi.java:41-53`) | SCP S05 offers count-based only | works for count variance; direct (damage, expiry write-off) adjustment is **backend only** |
| Bin-to-bin transfer | `POST /items/{id}/transfers` (`:64`) | SCP S04 | works inside one facility store; no inter-store or ward transfer with acknowledgement |
| Return quarantine and disposition (restock, dispose, to supplier) | `/movements/{id}/custody` (`:77`), `/returns/{id}/disposition` (`:81`), `/reports/returns-review` | SCP S04 | works; maker-checker hardcoded |
| Issue note | `GET /issue-notes/{ref}` (`:68`) | SCP S03, browser print | works; destination unit is free text |
| Lot trace / recall | `GET /lots/{lot}/trace` (`:72`) | none found | **backend only**; no recall notice or hold action |
| Stock ledger / stock card | table `stock_movements`; only via lot trace | none | missing as a screen |
| Barcode lookup | `GET /connectors/M22/barcode-stock` (`OperationsConnectorApi.java:34`) | not found in stores panels | backend only |
| Custody | `stock_custody_records` | SCP S03/S04 | works |
| Controlled items | refused from M22 | n/a | pharmacy only |
| Mobile | `apps/workforce-mobile/app/(staff)/stores.tsx` | requests, balances, counts, M21 approve and receive | partial |

## 2. Procurement and suppliers (M21)

Screens `/workforce/procurement/…` (S01 requisitions, S02 editor, S03 approval, S04 purchase order, S05 receipt and matching, S06 suppliers): OW with `ProcurementPanel.tsx`, `ProcurementExtPanel.tsx`, `ProcurementGovernancePanel.tsx` (`OW:842-907`). Paths under `/api/v1/operations/M21/procurement`.

| Capability | Backend | State |
|---|---|---|
| Requisition: draft, submit, approve/reject, order, receive, match, close | `ModuleCatalog.java:52-60`; lines `ProcurementApi.java:26` | works; one approval level, no value bands; ORDER blocked by finding 5 |
| Supplier directory, qualify, suspend, requalify | M21 `SUPPLIER` items; documents `ProcurementExtApi.java:48-52`; contracts `ProcurementGovernanceApi.java:37-41` | works (needs `m21:qualify`) |
| Quotations, comparison, conflict of interest, minimum-quote policy | `ProcurementExtApi.java:18-32`; `ProcurementGovernanceApi.java:18-33` | works; no RFQ issue document or bid request to suppliers |
| GRN with accepted/damaged/short/rejected, partial receipts | `ProcurementApi.java:32` | works; RECEIVE then closes the order to further receipts once transitioned |
| Supplier invoice and three-way match | `ProcurementApi.java:38`; `ProcurementGuards.onMatch` | works; one invoice per order, exact match only, no tolerance, tax, discount or freight |
| Return to supplier | `ProcurementExtApi.java:38-42` | works as a record; no stock decrement or credit note |
| PO and GRN print data | `ProcurementApi.java:44,48` | works; marked unapproved, not valid as original |
| Reports: orders by state, spend by supplier, budgets, supplier performance | `ProcurementExtApi.java:58`; `ProcurementGovernanceApi.java:47,51` | works |
| Budget provisioning | none | missing |
| Finance posting and payment | export queue `OperationsConnectorApi.java:24-29`; reads say `externalFinance: NOT_CONNECTED_FAIL_CLOSED` | export only; no accounts payable or M19 journal |
| Code lists (urgency, department, delivery, payment terms) | `ProcurementCodeApi.java:18-28` | works; ship empty, needed before order |

## 3. Pharmacy stock (M13, separate from M22 and M21)

Screens `/workforce/pharmacy/medication-stock-and-expiry` (S06), `medication-receipt-return-and-adjustment` (S07); `WEB/components/pharmacy/PharmacyWorkbench.tsx`, `PharmacyStockPages.tsx`. M13 is gated (`WEB/lib/pharmacy/proxy-policy.ts:42-44`).

- **Works:** batches with expiry (`PH/Api.java:107`); receipt, return, adjust with second-person decision (`:119,:121`; `StockService.java:75-117`); balances (`:105`, capped 500); batch ledger; FEFO at dispensing (`DispenseService.java:143-145`); quarantine, release, batch recall (`:111-115`); witness for controlled drugs; expiry and out-of-stock lists.
- **Screen only:** stock count, transfer between stores, return to supplier, "Request from stores", recalled-patient trace, several print buttons.
- **Missing:** controlled drugs register, min/max and reorder, supplier/PO link, price/cost/valuation, pack conversion, ward stock or imprest.
- **Misleading:** pharmacy "low stock" (web home and mobile) reads the M22 reorder report, which never holds medicines (`WEB/lib/dashboards/diagnostics.mjs:31-32,112`; `apps/workforce-mobile/src/g6/api.ts:413-419`).
- Formulary stock-list upload (`services/clinical-content-core/.../StockListService.java`, `/workforce/clinical-content/formulary-editor`) imports names only, no quantities, lots or prices. It is not an opening-stock import.

## 4. Laboratory, blood bank and other departments

- **Laboratory reagents, consumables, QC lots:** missing entirely. The lab home panel says "Not available" (`WEB/components/dashboards/diagnostics/DiagnosticsDashboard.tsx:681`).
- **Blood bank (M15, gated):** `OPS/blood/BloodApi.java`; `/workforce/blood-bank/…`, mobile screens. Intake, expiry, approved storage locations, quarantine, discard, reserve, issue, return and slips work. Missing: temperature monitoring, donor/unit batch recall, supplier ordering, ward blood order record.
- **Maintenance spares:** usage recorded on work orders with `stockDecremented:false` (`OPS/MaintenanceService.java:517-541`); no stock link.
- **Assets:** M23 asset register exists separately; it is not stock and has no link from receipt to asset.
- **Theatre, imaging, nutrition/kitchen, mortuary, fleet fuel:** no stock or request feature found.
- **Billing:** pharmacy handovers become patient charges when M19 capture and tariffs are configured (`OPS/billing/ChargeCaptureWorker.java:43-44`). No stock cost posting; no charge for blood units; no reversal on return.

## 5. Departments that request stock

| Department | Today | Wants from |
|---|---|---|
| Stores staff themselves | can raise `STOCK_REQUEST` | general stores |
| Wards, emergency, outpatients, maternity | cannot | stores (linen, stationery), pharmacy/clinical stores (consumables, floor stock) |
| Theatre, anaesthesia | cannot | pharmacy, sterile consumables, implants, gases |
| Pharmacy | cannot from its own screen (dead button); pilot pharmtech can raise M22 request or M21 requisition | medical stores, suppliers |
| Laboratory | cannot | reagents, consumables |
| Imaging | cannot | contrast, film, consumables |
| Blood bank | cannot | bags, reagents |
| Maintenance, housekeeping, kitchen, transport, mortuary, administration | cannot | spares, cleaning, food, fuel, supplies |

## 6. Roles and permissions

- M22 profiles: `STORES_CLERK` (read, create, receive, issue, transfer, count, reserve, return), `STORES_APPROVER` (read, approve, release, adjust). Neither has reorder or evidence permissions.
- Job cards: Storekeeper and department head, Procurement officer and colleague (`WEB/lib/job-cards.json`, menus in `WEB/lib/app-shell/job-nav.json`). Storekeeper menu: M22 S01-S05 and M21 S05. Specs also name Finance manager.
- M21 permissions: `read, create, submit, approve, order, receive, match, close, qualify, configure`, split in synthetic accounts across officer, approver, buyer, qualifier, billing.
- Separation of duties is enforced in code and database (requester/approver, receiver/matcher, maker/checker).

## 7. Settings

Registered: `m21.procurementPolicy`, `m21.codeSets`, `m22.reorderLevels`, `expiry_warning_days`, `adjustment_reasons`, `return_reasons`, `supplier_document_kinds` (`registers/facility-settings.json`, `facility-settings.d/unhardcode.json`). Editable on S01 via `ModuleSettingsPanel` (`OW:909`).

Hardcoded and should be settings: stock classes; return conditions and outcomes (`SCP`); units (free text); second-approval rules (`workflowRules.stock.*`, `workflowRules.procurement.purchase_approval`, named in `docs/spec/05-modules` as still hardcoded); budgets.

## 8. Printed documents

Data-bound: stock issue note, PO (P15), GRN (P16), pharmacy dispense label and restock list, blood slips. Catalogue templates with no data binding found: DOC-M21-01 requisition, -02 RFQ, -03 quotation comparison, -05 contract, -06 exception, -07 supplier due diligence; DOC-M22-02 issue requisition, -03 transfer acknowledgement, -04 count sheet, -05 expiry and recall report, -06 return and disposal, -07 temperature log.

## 9. Gap list against a good hospital stores system

**Foundation**
1. One item master for stores, pharmacy, lab and consumables: code, bilingual name, category tree, stock/asset/service type, barcode, hazard, cold-chain and controlled flags.
2. Units and pack conversion (purchase, stock, issue units).
3. Multiple named stores (main, pharmacy, lab, theatre, ward cupboards) with structured bin locations.
4. A decision on where clinical consumables live (currently refused by M22, not modelled in M13).
5. Opening-balance import.

**Requests and issue**
6. Multi-line requisition from any department: draft, submit, approve, pick (FEFO), issue, receive by ward, partial fill, back-order, substitution, reject with reason.
7. Ward par levels and imprest top-up; urgent/after-hours issue; theatre kits and bundles.

**Buying**
8. Requisition suggested from min/max and consumption; consolidated requisitions; RFQ sent to suppliers.
9. PO lines linked to items; one GRN that creates stock with lot, expiry, bin and cost.
10. Invoice match per line with tolerance, tax, freight, multiple invoices, credit notes, payables and payment.
11. Budget setup screen; framework contracts and price lists; lead times.

**Control**
12. Stock card per item; movement ledger with running balance.
13. Stock take: freeze or snapshot, count sheets, blind count, cycle schedule, variance value, approval.
14. Write-off and disposal workflow with certificate; direct damage/expiry adjustment screen.
15. Recall: find lot, hold, list receiving units, record recovery.
16. Cold chain: temperature log, excursions, quarantine.
17. Donations and programme stock (source, funder, restrictions, donated value); consignment; loans and borrowing.
18. Barcode or QR receiving and issue; offline working.

**Money and reporting**
19. Valuation (weighted average or FIFO), stock value by store, cost-centre consumption, journal posting.
20. Reports: consumption, ABC/VEN, slow and dead stock, days out of stock, fill rate, expiry losses, supplier performance on lead time and quality (a basic supplier report exists).

**Workspace**
21. A stock-office home with queues (requests to fill, deliveries due, receipts to inspect, low and expiring stock, adjustments to approve) using `table.list-rows` and worded row actions, in place of the generic record workbench.

## Limits
Code reading only. Deployed role assignments, demo behaviour and whether each screen renders correctly were not checked. "Missing" and "not found" rest on keyword searches. The pharmacy, lab, blood, ward and mobile sections come from a sub-agent's code search.
