# M22 General stores - stores controls (Worker 8, 2026-11-08)

Engineering evidence only (synthetic fixtures, disposable PostgreSQL 18.6); no hospital acceptance implied. Medication stock is M13's and untouched.

## Audit result (what already existed, kept as is)
Lot/bin `stock_balances` + append-only `stock_movements` (V001, V003 replay uniqueness), RECEIVE/RESERVE/ISSUE/RELEASE/RETURN with trusted-evidence gates, `StockLedger` arithmetic, V011 count capture + independent review (never moved stock), barcode-stock connector, M22 item/request workflow, M22 screens in `OperationsWorkbench`.

## Genuine gaps found and closed (V025, `StockControlService`/`StockControlApi`, `StoresControlPanel`)
| Requirement | Gap | Now |
|---|---|---|
| Adjustment with reason + maker-checker | `ADJUST` was permanently refused; reviewed counts changed nothing | Reason-coded adjustment request (m22:count), independent approver (m22:adjust, must differ from requester and from the counter), applied atomically with an ADJUST ledger row; reviewed count -> exactly one adjustment; stale-version and reservation-breach denials |
| Transfer | none | Atomic bin-to-bin transfer (m22:transfer), two ledger legs, exactly-once per command, deadlock-free lock order |
| Expiry for non-medication stock | none | Set-once lot expiry; RESERVE/ISSUE/transfer of expired lots denied; expiry report (expired / expiring N days) |
| Reorder levels | none | Versioned reorder point/quantity/max; report counts only usable (unreserved, unexpired) stock |
| Batch/lot traceability | none | Lot trace: every movement of a lot across bins with transfer/adjustment links, plus current positions |
| Printable stock issue note | none | Issue note data built from the ledger (`/issue-notes/{ref}`) and printable view in M22-S03 with blank receiver signature |
| M22 screens | S05 count/adjust flow and S01 reports unreachable (BFF did not proxy them) | `StoresControlPanel` inside the existing M22-S01/S03/S04/S05 screens; BFF allow-list extended with exact regexes (shared-file edit) |

New tables (all FORCE RLS, +4: 47 -> 51): `stock_lots`, `stock_reorder_levels`, `stock_adjustments` (immutable-field + review guard trigger), `stock_transfers`. `stock_movements` gains `TRANSFER_OUT/IN`, `adjustment_id`, `transfer_id`, `direction` (journal remains SELECT+INSERT only).

## Tests
* `StockControlPgTest` (9) on PostgreSQL 18.6 as the NOBYPASSRLS runtime role: expiry/set-once lots, reorder versions and report, maker-checker adjustments, stale/breach/reject, count -> adjustment and counter denial, runtime-role immutability (UPDATE/DELETE denied), transfers incl. idempotency/collision/scope, 4-thread race on the source bin, issue note + lot trace + cross-facility IDOR.
* `tests/test_m22_stores_openapi_parity.py` (4): routes, bearer security, permissions, request DTO fields vs Java.

## Remaining
Count -> adjustment shortcut in UI lacks pickers (ids are pasted); no FR translation of table keys; no supplier/ERP posting (M21 owns); no barcode-driven transfer; no medication stock (M13). Browser smoke for the new panel not run.
