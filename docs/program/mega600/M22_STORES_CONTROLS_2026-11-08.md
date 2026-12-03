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

## Returned goods quarantine (V144, 2026-12-02)

Engineering evidence only, author-run, synthetic data, not independently reviewed. All requirement statuses stay unverified.

**Fault.** `StockLedger` added a RETURN to on-hand with no hold. The later custody record (DAMAGED, REVIEW_REQUIRED) changed no balance, so the goods could be reserved and issued. Reported as P1 by the platform audit (PR #517, `hospital.md`), reproduced on `main` `e28df8f7`: the new test found 2 units available where 0 are allowed.

**Rule now.** Reference practice: WHO good storage and distribution practices for medical products (WHO Technical Report Series 1025, Annex 7), returned goods. M22 holds no medication; the same practice is applied to general stock.

| Step | Behaviour |
|---|---|
| RETURN | Needs the same trusted return evidence as before. The whole quantity goes to `held` (quarantine) whatever its condition. Available = on hand - reserved - held |
| Inspection | `POST /movements/{id}/custody` (`m22:return`). Closed condition list gains `RECALLED`. Releases nothing, even for SERVICEABLE |
| Decision | `POST /returns/{movementId}/disposition` (`m22:adjust`), by a person who neither posted the return nor inspected it, with reference and narrative. RESTOCK, DISPOSE or RETURN_TO_SUPPLIER. One ledger row, audit event and outbox event; replay-safe |
| RESTOCK limits | Only SERVICEABLE, or QUARANTINE_REVIEW when the decision concludes that review. Refused for DAMAGED, EXPIRED, RECALLED, OPENED_OR_USED and for an expired lot |
| Other paths | RESERVE, ISSUE, transfer, count adjustments and the reorder report cannot use held stock |
| Database | CHECK `reserved <= on_hand - held`; a RETURN without a hold, a held total that differs from the open holds, a self-decision or an unfit restock is refused even for direct SQL by the runtime role. `stock_return_holds` has FORCE RLS |

**Existing data.** Returns recorded as unfit or never inspected are held up to the unreserved quantity in their lot and bin, after deducting approved DAMAGED / EXPIRED_WRITE_OFF decreases made later. On-hand and the journal do not change. Units already reserved, moved to another bin or issued before V144 cannot be held automatically. `returns-review` shows `heldQuantity` below `quantity` for them and stores staff must check the shelf. Rehearsed as a non-superuser, non-BYPASSRLS owner.

**Tests** (commit `1d8583013b31aecbd6ea59c103606121dd7636e6`, Windows 10, JDK 25.0.5, PostgreSQL 18.6, restricted runtime role): `mvn clean verify` in `services/operations-core`, 386 tests, 0 failures, 0 errors, 0 skipped (StockControlPgTest 21, StockLedgerTest 5). `StockControlPgTest` gains 6 tests and `StockLedgerTest` 1.

**Limits.** One condition and one decision per return row: post a mixed return as separate returns. Recall of a whole lot still on the shelf is not covered. A supplier return here does not create the M21 supplier return record. The browser flow was not run. New French text awaits native review.

## Facility settings (3 December 2026)

Values that a hospital chooses are now settings of the facility, edited in M22-S01 under Hospital settings (operations-core V200). Reading uses `GET /api/v1/operations/M22/facility-settings`; changing uses `POST /api/v1/operations/M22/facility-settings/{key}` and needs `m22:configure`, the current version and a reason. No saved value means the default below, which is the value that was fixed in code. The next request uses a change. The previous value, reason and person are kept in a permanent history in the same transaction.

- `expiry_warning_days`: 30 (0 to 3650). Basis: Value fixed before in the expiry report; usual 30-day first warning.
- `adjustment_reasons`: DAMAGED, EXPIRED_WRITE_OFF, LOST, FOUND, DATA_CORRECTION, COUNT_VARIANCE (must keep COUNT_VARIANCE). Basis: Value fixed in code before this change; unchanged until an administrator saves another one.

The operations audit and outbox tables need a work item, so the setting history table is the audit record, as for the M21 policy and the M37 settings.

Evidence: PostgreSQL 18.6 with the restricted runtime logins, full service test runs with 0 failures and 0 skipped: operations-core 465, reliability-core 31, offline-sync-core 44, integration-management-core 49. Web type check clean; tests/facility_settings_web.test.mjs 8 of 8. Author-run, synthetic data, not independently reviewed. Rendered browser check not run. New French text is unreviewed. Full inventory: docs/program/handoffs/audit-2026-12-02/HARDCODED_VALUES.md.
