# M13 Pharmacy dispensing and medication inventory - requirement-to-code map, M22 boundary, safe-test plan (addendum, Issue #71 gated)

**Status: docs only. No code, migration, API, screen, form, printable, capability string or migration number was created for M13, and no clinical behaviour is implemented or proposed as ready.** Extends `M13_EVIDENCE_DOSSIER_2026-11-07.md` and `registers/mega600/M13.json` (specification, screen/template inventory and the 3215-path history scan are not repeated). Worker 10 batch 2, based on `main` `ca59e1e86a5c20cad46faa068db1650ea446c88b` (2026-11-08). Implementation needs a written, module-specific authorisation under Issue #71 (and #92); nothing here is a clinical approval, and none of it is hospital, pharmacy-regulator or security acceptance.

## 1. Forensic recovery refresh on current main
The dossier scan (baseline `3eb2894`) found no dedicated M13 implementation. A fresh case-insensitive scan of current `main` for `pharmac`, `dispens`, `M13-`, `DOC-M13`, `controlled medic`, `cold-chain`, `formulary` (excluding `docs/authority`, `registers/mega600`, archives, build output) finds only the following. No file is an M13 service, migration, controller, contract, adapter or screen component.

| Location | What it is | M13 implementation? |
|---|---|---|
| `services/operations-core/.../domain/StockLedger.java` (header) | Comment: "M22 authoritative stock arithmetic, no floating quantities, no medication dispensing" | No. It states the M22 exclusion. |
| `services/operations-core/db/migration/V025__m22_lots_reorder_adjustments_transfers.sql`, `StockControlService.java` | Comments: "Non-medication stock only", "never touches medication stock (M13)" | No. Boundary statements, M22 code. |
| `services/operations-core/.../domain/ModuleCatalog.java` | M22 registered as "Non-medication Stores"; M13 is not a module in operations-core | No. |
| `services/operations-core/.../NotificationTemplates.java` | PHI-word redaction regex includes medication/dose | No. A privacy guard for M37 text. |
| `services/clinical-content-core/.../FormularyService.java`, `db/migration/V001__m30_clinical_content.sql`, `contracts/openapi/medicuria-m30-content-v1.yaml`, `apps/web/components/content/Formulary.tsx`, `apps/web/lib/content/*`, `tests/m30_content_frontend.test.mjs` | M30 formulary reference entries (draft/submitted/approved/withdrawn, independent approver, versioned). Header text: "never create, alter or dispense a prescription (ordering and dispensing stay with their own modules)" | No. Reference content M13 would consume read-only. |
| `apps/web/app/ui/printables/catalog-phm.json`, `print-profiles.ts` (kinds `dispense`, `compounding`, `prescription`, `mar`), `PrintLibraryClient.tsx`, `PrintablePreview.tsx` | Blank specimen templates and print layouts | No. Layout/field catalogue only. |
| `apps/web/app/ui/printables/issuance-gate.ts` (line ~54) | Kinds `prescription`, `mar`, `dispense` need `prescriptionSafetyVerified`; the gate then still returns blank-specimen / not allowed | No. Fail-closed gate that already refuses issuing a dispensing document. |
| `registers/hospital-document-template-catalog-v1.json` | DOC-M13-01..09, each `release.mode: SAMPLE_ONLY`, `clinical: DENIED`, `dataSource: NO_LIVE_DATA` | No. Catalogue. |
| `registers/screen-routes.json`, `canonical-screens.json`, `screen-status-matrix.json` | M13-S01..S07 at `/workforce/clinical/M13-S0x`, `route_registered_domain_adapter_missing`, commands disabled | No. Routes without a domain adapter. |
| `apps/web/app/workforce/clinical/[screenId]/page.tsx` | Generic canonical-screen host; no M13 component | No. |
| `registers/ui-specific-252-prototype-contracts.json`, `ui-cross-module-workflow-14.json` (W05) | Prototype contracts; W05 medication workflow M08 -> M13 -> M09 | No. Static contracts. |

Conclusion unchanged: no dedicated M13 implementation exists on main. Question carried forward for the integration lead: does any other repository, archive or chat checkpoint hold M13 source to recover and compare before authorisation? (Absence in this object database is not proof nothing was built elsewhere.)

## 2. Authority requirements being mapped (verbatim sources)
* Architecture v2.1 domain-service table and state-machine table: "Pharmacy/inventory - Stock, batches, expiry, reservations, dispensing - Independent service"; state machine "Requested, reserved, clinical release approved, dispensed/exception".
* Section 22.2 release/cancellation protocol: M08 owns clinical eligibility and release decisions; M13 owns stock and physical handover; reserve with unique `dispense_id` (reservation is not permission); request release; one-use ticket from core; consume-release immediately before handover as the serialization point; durable local record before physical action; lost response -> query by `dispense_id`, never a new ticket; handover confirmation with actor/time/quantity and idempotent consumption; crash between handover and confirmation -> human reconciliation exception, never automatic repeat dispensing; cancellation before consumption fails consumption, after consumption becomes stop-requested; unconsumed tickets expire while reservation release is a separate idempotent action; partial dispensing uses distinct dispense IDs with aggregate quantity checks.
* Section 22 API rows: `POST /medication-orders/{id}/release-tickets` (medication.release.request), `POST /release-tickets/{id}/consume` (medication.release.consume), `GET /dispense-decisions/{dispenseId}` (medication.release.read), `POST /dispenses/{id}/confirmations` (pharmacy.dispense); entity `ReleaseDecision (tenant_id, dispense_id) -> order`; hazard H03 duplicate dispense; H04 pharmacist approval; replay/recovery rules (replays and DB restore must never resend or repeat a dispense; egress quarantined).
* Canonical row M13: owner Pharmacy / service, wave A, invariant "reserve -> authorize release -> prepare -> hand over -> reconcile; batch/expiry and quantity traceable".
* UI/UX v1.1 M13 screens S01-S07, personas pharmacist and pharmacy stock officer, nav icon Package; "Medication safety interaction detail" labels: Stock reserved -> Release review pending -> Authorized for handover -> Handed over -> Reconciled; reservation never shown as authorization; missing consume response shows "Outcome unknown" with status lookup, not a new command; no claim that physical medication was recalled; administration has its own dose identity.

## 3. Requirement-to-existing-code map
"Reuse" names shared platform pieces an authorised M13 would build on; they are not M13 code. Status column is **gap (nothing built)** unless stated. Denominator: **0 of 24 requirements implemented; 24 mapped**.

| # | Requirement | Existing code to reuse | Test that would be needed | Status |
|---|---|---|---|---|
| 1 | Dispensing queue (S01): authorized prescriptions, priority, reservation/release status | Generic canonical-screen host; M08 order feed (not built) | Screen + BFF fail-closed tests | gap; depends on M08 |
| 2 | Medication product/formulation identity | M30 `FormularyService` approved entries (read-only consumer) | Consumer contract test; withdrawn entry blocks new reservation | gap |
| 3 | Stock model: product, batch, location, quantity on hand/reserved, expiry (S06) | Ledger *pattern* only from M22 `stock_balances` / append-only `stock_movements` (V001/V003/V025); M22 data and tables must NOT be reused (section 5) | Ledger arithmetic, no float, replay uniqueness, FORCE RLS on every table | gap |
| 4 | Atomic reservation by unique `dispense_id`; reservation is not authorization (S02) | M22 RESERVE idempotency pattern; command-id idempotency in `NoteActions`/`DiagnosisJdbc` | 4-thread race on one batch; duplicate `dispense_id`; reservation never yields authorized state | gap |
| 5 | Batch / expiry traceability; expired or quarantined batch cannot be reserved | M22 lot/expiry set-once pattern (V025) | Expired, recalled, quarantined batch denial | gap |
| 6 | Substitution approval (S02) | Maker-checker pattern (M01 merge, M22 adjustments) | Approver differs from requester; who may substitute is a pharmacy policy input | gap; policy input |
| 7 | Release request with order version, patient, reservation digest, quantity | Order version from M08; digest design is part of the M07/M08 contract | Stale-version 412; digest mismatch | gap; contract owned by M08/M07 |
| 8 | Clinical release review (S03): ticket expiry, current decision, consume | None. Ticket issue and consume are core-side (M08/M07) | Consume once; expired; cancelled-before-consume; lost response -> status query | gap; not M13-owned logic |
| 9 | Durable local record of decision before physical action; query by `dispense_id` | Outbox/inbox (V026/R006) | Crash-position tests; response-loss never re-issues | gap |
| 10 | Handover (S04): recipient check, quantity, instructions, confirmation with actor/time/quantity | `LongitudinalHttpHandler`-style signed-JWT admission and live grant | Wrong role, forged scope, replay of confirmation | gap |
| 11 | Handover idempotent; crash between handover and confirmation -> exception, never auto re-dispense | Outbox transactional pattern | Idempotent confirm; exception raised after timeout | gap; timeouts (60 s / 5 min) are "proposed defaults for clinical review", must be configured, not hard-coded |
| 12 | Exceptions (S05): unknown response, consumed ticket, handover evidence, stock discrepancy; reconciled outcome | M22 V011 count review pattern | Independent reviewer; no silent stock correction | gap |
| 13 | Stop-requested after consumption (cancellation/new safety fact) | M16 escalation + M37 notification pipeline | Notification delivered; UI text never claims recall | gap; depends on M07/M08 events |
| 14 | Partial dispensing with distinct IDs and aggregate quantity check | Same as #4 | Aggregate never exceeds authorized quantity | gap |
| 15 | Receipt, return, adjustment (S07) with reason and approval | M22 `StockControlService` adjustment maker-checker (pattern); M21 receipts for supply side | Reason-coded, independent approver, immutable ledger | gap |
| 16 | Inventory reconciliation (lifecycle end) | M22 count capture + review pattern | Count -> single adjustment | gap |
| 17 | Controlled medicine register (DOC-M13-06) | None. Which products are controlled, witness rules and retention are jurisdiction/regulator decisions | Cannot be test-designed until rules supplied | blocked: legislation |
| 18 | Cold-chain log (DOC-M13-08) and recall/quarantine notice (DOC-M13-09) | M25 telemetry (#214) and M23 asset holds (V030, #188) as possible inputs; M37 delivery | Excursion -> quarantine hold of affected batches | gap; excursion limits are product/pharmacist data, not invented |
| 19 | Printables DOC-M13-01..09 (validation sheet, dispensing record/release ticket, label, receipt, issue/transfer, controlled register, return/disposal, cold-chain log, recall notice) | `catalog-phm.json`, `print-profiles.ts`, `issuance-gate.ts` (denies), catalogue entries `SAMPLE_ONLY` | Preview/pagination/EN-FR tests; issuance stays denied until `prescriptionSafetyVerified` is real | gap; label media/barcode printer not validated, no guessed label sizes |
| 20 | Identity, tenant/cell/facility isolation from verified identity only; RLS; audit; read audit | M01 identity, `ScopedDbTransaction`, R-overlay pattern (R005/R045/R046), V004 read audit, FORCE RLS runtime role | IDOR, forged headers/fields, cross-facility | gap |
| 21 | Roles: pharmacist, pharmacy stock officer; capabilities `pharmacy.dispense`, `medication.release.*` | `ClinicalAccessPolicy` pattern; M33 privileges | Wrong-role denial; separation of reserve vs release vs confirm | gap; privilege codes and credentialing are hospital decisions |
| 22 | Replay/DR safety: projection rebuild and DB restore never resend or dispense | Outbox dispatcher V026/R006 | Replay test emits nothing; restore leaves egress quarantined | gap |
| 23 | Billing hook for dispensed items | M19 (not built) via outbox event | Event only; no charge on replay | gap; M19 dependency |
| 24 | EN/FR screens, accessibility, R07 no truncation of medication name/dose/unit | UI/UX v1.1 rules; i18n pattern in `apps/web/lib/content/i18n.ts` | Browser smoke, 320 px, enlarged text | gap |

## 4. Inputs the M13 design needs from the M07/M08 design (requests, not a contract)
This document deliberately defines **no** patient-safety-state, release-ticket or order schema; those belong to the M07/M08 worker. M13 needs the following to be answerable by that design, so the two can be reconciled without conflict:
1. A way to read, for a `dispense_id`, the current release decision with an explicit **pending / absent / authorized / denied / expired / stop-requested** distinction (architecture: "pending/absent distinction").
2. The order version and a **safety revision** that the reservation digest binds to, and the exact fields in the digest (patient, order version, product, batch, quantity).
3. Semantics of consume: single use, expiry source (configured, clinically approved), what happens on duplicate consume.
4. Events M13 must emit and consume (reserved, handover confirmed, exception opened, stop-requested received) with stable business IDs for deduplication.
5. How a cancellation after consumption reaches pharmacy (event vs poll) and who acknowledges it.
6. Whether patient allergy/safety facts reach M13 at all or only through the release decision (recommended by architecture: only through M08/M07).
7. Product identity key shared with M30 (entry key / product version) so stock, formulary and order refer to the same product.
8. Units and quantity semantics ("approved unit semantics", never silently converted or rounded).

## 5. M22 boundary (general stores vs medication stock)
M22 (merged, #211, `Non-medication Stores`) is a separate module in `operations-core`; M13 is an **independent service** per the architecture table.

| Aspect | M22 (exists) | M13 (not built) |
|---|---|---|
| Scope | Non-medication consumables and supplies, facility stores | All medication stock incl. controlled substances, cold-chain items, patient-specific dispenses |
| Service / DB | `operations-core`, schema `medicuria_operations`, `items` has `module_id IN (M21,M22,...)` | A separate service and schema (architecture: "Independent service"); must not add `M13` to operations-core `module_id` CHECK or `ModuleCatalog` |
| Ledger | `stock_balances`, `stock_movements`, V025 lots/reorder/adjustments/transfers | Own ledger with reservation-by-`dispense_id` and handover confirmation. The *pattern* is reusable; **tables, rows and code paths are not shared** so a medication movement can never be posted through an M22 permission |
| Permissions | `m22:*` (count, adjust, transfer) | Own pharmacy capabilities; an `m22:` capability must never move a medication lot |
| Enforcement today | `StockLedger` header and `StockControlService` comments state non-medication only. **No code checks an item's category**, so the exclusion is by convention and docs, not by a guard | Needs a guard if both ever share a catalogue: an authorised design should add an explicit medication-class rejection in M22 receive/issue (a separate M22 follow-up PR, not this one) |
| Supply side | M21 procurement and three-way match (#205) post receipts for general goods | Medication purchase/receipt: either M21 PO flow reused with a medication flag or its own receipt (S07/DOC-M13-04); decision needed |
| Expiry/reorder | Non-medication expiry report, reorder levels | Medication expiry, quarantine, recall; stricter and batch-recall driven |
| Shared infra | Outbox, FORCE RLS, maker-checker pattern | Same patterns, independent instances |
| Screens | M22-S01..S05 in `OperationsWorkbench` via the ops proxy slots | M13-S01..S07 at `/workforce/clinical/M13-S0x`, not the ops proxy; there is no `proxy slot M13` and none should be created without authorisation |

Open boundary decisions for the reviewer: (a) is a pharmacy-owned non-drug consumable (syringes, dressings) M22 or M13; (b) do medical gases or IV fluids count as medication; (c) is hospital pharmacy bulk store stock M13 only. These are pharmacy/regulatory classifications, not decided here.

## 6. Safe-test and evidence plan (to be executed only after authorisation)
Evidence classes: engineering (synthetic data, disposable PostgreSQL 18.6, own database and non-owner NOBYPASSRLS runtime role) is separate from clinical, pharmacy-regulatory, security and operational acceptance, none of which is claimed.
1. **Fixtures:** synthetic products, batches and patients only, clearly marked; no real drug dosing data. Clinical content (limits, interactions, controlled lists) comes from the approving authority; tests assert plumbing with placeholder rules, never a clinical threshold.
2. **Ledger invariants on real PostgreSQL:** non-negative on-hand, reserved <= on-hand, append-only movements (UPDATE/DELETE denied for the runtime role), exact-decimal quantities, every table FORCE RLS.
3. **Concurrency:** N-thread reservation race on one batch; duplicate `dispense_id`; duplicate handover confirmation; cancellation vs consume race against a fake core.
4. **Protocol with a test double of the core:** ticket expiry, consume once, lost response then status query, crash after handover before confirmation raises an exception and never re-dispenses, stop-requested after consumption. The test double is clearly labelled and is never counted as production evidence (architecture: mock pharmacy responses never count).
5. **Negative security:** IDOR across tenant/cell/facility/patient, forged scope headers and body fields, wrong role (stock officer attempting release confirmation), replay of signed commands, unsigned/expired JWT, authority from request fields denied.
6. **Replay/DR:** projection rebuild and restore emit nothing and dispense nothing.
7. **Screens:** EN/FR, keyboard, 320 px, enlarged text, no truncation of medication name/dose/unit (R07), status labels exactly as UI/UX v1.1, reservation never styled as authorization; Chromium smoke only against synthetic data.
8. **Printables:** issuance gate stays denied until a real safety verification exists; label barcode quality needs the actual printer, so it is a documented external test, not simulated.
9. **Contract parity:** OpenAPI vs handler tests, as for M01/M05/M22.

## 7. Exact authorisations and inputs needed before any build
Written in Issue #71 (module-specific, not inferred from this document):
1. Independent reviewer confirmation of sections 1 and 5, and the answer to the "other repository / checkpoint" question.
2. Named clinical safety lead and **pharmacist** as content/approval owners; named regulator-facing owner for controlled-medicine rules.
3. Scope decision: stock + reservation + handover only, or also compounding, controlled register, cold-chain, recall; and the M22/M13 classification decisions in section 5.
4. A signed-off M07/M08 release-ticket contract (section 4) from that worker; M13 will not define it.
5. Reserved migration numbers and runtime-authority overlay numbers in a new service (the brief reserves none for M07-M13; "no migrations without an authorisation note"), and a decision on service name/schema.
6. Capability/privilege codes and credentialing source for pharmacist and stock officer (M33).
7. Configured (not hard-coded) timeouts for ticket expiry and unconfirmed-consumption escalation, after clinical review.
8. Controlled-medicine legislation, retention periods, witness/dual-control rules, label content and printer media.
9. Cold-chain excursion limits and quarantine/recall procedure from the pharmacy owner.
10. Downtime/emergency release procedure approved by clinical review (manual path), including how it is recorded after the fact.
11. Test-environment approval for synthetic data and, later, a pilot protocol; no numerical pass rates invented.
12. External: any pharmacy robot, barcode scanner, label printer, wholesaler or national drug-registry integration needs vendor specs and credentials; until then adapters stay fail-closed.

## 8. Safety boundary
No orders, dosing, release, dispensing, handover, stock-of-medication, controlled-register or label behaviour is implemented here. All 24 rows remain blocked pending written authorisation and, for rows 7, 8, 13, the M07/M08 design. The `registers/mega600/M13.json` checkpoints are unchanged (3 verified inventory facts, 1 partial, 26 blocked). No hospital release, certification or clinical acceptance is implied.
