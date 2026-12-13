# M11 Laboratory - forensic re-scan and requirement-to-code map (Worker 8, 2026-11-08)

**Status: source-review gated (Issue #71). Docs only.** No migration, API, screen, form, printable, analyzer adapter, order, result or critical-result logic was written. Nothing here is clinical approval or an authorisation to build; it is input for the independent reviewer and the integration lead. Extends `M11_EVIDENCE_DOSSIER_2026-11-07.md` (read that first).

## 1. Forensic re-scan at current main
Command: `python tools/mega600/recovery_scan.py --baseline HEAD` at `3f142b1` (main after #176). Output was written to a scratch file; the shared `registers/mega600/recovery-scan.json` was **not** modified.
* Paths that ever existed on any ref: 3354 (was 3215 on 2026-11-07); history-only paths matching M11 words: 0; archive-member matches: 0; path-name matches: 0.
* Domain-code hits for laboratory/specimen/analyte/lab result/lab order: **3, identical to the first scan**, all M35 (`contracts/openapi/medicuria-m35-integrations-v1.yaml`, `services/integration-management-core/db/migration/V001__m35_partner_integration_control.sql`, `.../IntegrationStore.java`). They only accept `LABORATORY` as an external *partner type*.
* Content contexts: domain_code 3, spec_or_record 76, tooling_or_test_reference 28, ui_or_catalog_reference 41.
* Conclusion unchanged: **no dedicated M11 implementation exists in this object database.** This does not prove none exists elsewhere (other repositories, private branches, chat checkpoints). Open question for the integration lead is the same as in the first dossier.

Extra targeted greps (services/ java, sql, ts, json, yaml): `LAB_RESULT` appears only as a *test fixture event-type string* in `IntegrationPgTest` (M35 source-message proofs); `clinical.lab` appears only in `InboxSchemaNegotiationTest` (a schema-negotiation negative test, not a lab consumer); `Laboratory` appears as a department name in an HR test and `lab-api` as a reliability-test service key. None is laboratory domain behaviour.

## 2. Requirement-to-existing-code map
Legend: SHARED = reusable platform capability that exists and would be consumed; MISSING = no code; both columns are facts about the repo, not a design decision.

| Requirement (authority v2.1 / UIUX v1.1) | Existing code that touches it | Gap |
|---|---|---|
| Lifecycle: requested, accepted/rejected, collected, received, processing, verified, amended; stable order/specimen IDs (Arch s.141, s.328) | None. `registers/canonical-modules.json` entry only. | MISSING: order, specimen and result aggregates, tables, state machine |
| M11-S01 Laboratory orders (L), S02 Laboratory request (F) | `registers/screen-routes.json`: route registered at `/workforce/clinical/M11-S0x`, status `route_registered_domain_adapter_missing`. Generic `[screenId]/page.tsx` renders the shell only. | MISSING: domain adapter, BFF, backend |
| Patient identity at order/collection (M01) | M01 registry + V023 identity lifecycle, `PatientRegistryHttpHandler`, `/api/registry/proxy` BFF | SHARED (patient lookup/verification) |
| Encounter and ordering clinician context (M04/M05) | Longitudinal aggregate behind `LongitudinalHttpHandler` (no production OIDC/DB wiring yet, P03), bed/occupancy V024, diagnoses V025 | Partly SHARED; encounter command path blocked on P03 |
| M11-S03 Specimen collection, label print (DOC P03) | Printable catalogue lists P03/DOC-M11-xx titles; no renderer | MISSING: specimen identity, label generator, collector verification |
| M11-S04 Receipt/rejection with explicit recollection | None | MISSING |
| M11-S05 Bench worklist with analyzer and quality flags | M36 analyzers are not implemented (scan: 0 hits); M35 has partner/connector control only | MISSING; analyzer/bedside gateway belongs to M36 (also gated) |
| M11-S06 Result entry: analyte, value, unit, reference interval, method, flags, source | M06 typed observation provenance (`DEVICE_VERIFIED`/`MANUAL_ENTRY`/`PATIENT_REPORTED`) is for vitals-style observations; M06 doc explicitly excludes UCUM, reference ranges and critical-result policy pending M30 terminology + clinical review | MISSING; **units, reference intervals, delta and critical limits are clinical content and must not be invented in code** |
| M11-S07 Verify and release (maker-checker, verifier) | Platform maker-checker pattern (V011 `stock_counts`, M01 identity verify/merge, M16 reasons) with DB triggers forbidding requester==reviewer | SHARED pattern; M11 policy MISSING |
| M11-S08 Critical result acknowledgement, escalation (hazard H05; drill R14) | M37 notification delivery: queue, attempts, receipts, acknowledge, escalation sweep, unconfirmed sweep (operations-core V014-V016, `NotificationDeliveryService`); M37 screens merged | SHARED transport/ack/escalation; M11 critical-result trigger and recipient policy MISSING |
| M11-S09 Report and amendment lineage; DOC-M11-04..13 | M31 governed documents/signatures exist in operations-core (`DOCUMENT`/`TEMPLATE` items); append-only lineage precedent in M01 corrections and M05 diagnoses | SHARED signing/lineage patterns; report templates MISSING |
| Result ingress from labs/analyzers (verified M11/M12 data accepted by core ingress, Arch s.381) | Clinical outbox dispatcher V026 + inbox consumer quarantine V022; M35 partner ingest with source-message proofs | SHARED transport; M11 event schemas/consumer MISSING |
| Tenant/cell/facility isolation, FORCE RLS, audit, outbox | Established across clinical-core and operations-core | SHARED (must be reused) |
| Specimen reagent/consumable stock | M22 general stores (this worker): lot/expiry, reorder, adjustments. Medication stock is M13 | Optional consumer; no coupling today |

## 3. What an authorised start would look like (no work done here)
Smallest safe, reviewable slice after written authorisation from Issue #71, in order: (1) order + specimen identity aggregates with append-only state history and set-once links to M01/M04, no results; (2) collection/receipt/rejection with maker-checker and recollection task; (3) result *entry* with reviewer-supplied reference-interval and critical-limit tables loaded as governed configuration (never defaults in code), then verification/release; (4) critical acknowledgement wired through the existing M37 escalation service; (5) report/amendment lineage on M31. Analyzer ingestion waits for M36.

## 4. Explicit non-actions and questions
* No M11 code, schema, route, form or printable was created. No clinical thresholds or units were written down.
* `registers/mega600/M11.json` is unchanged: checkpoints 01-03 stay verified (inventory), 04 partial (awaiting the Issue #71 reviewer), 05-30 blocked. This re-scan adds evidence for 02 but changes no status.
* Questions: (a) has the independent reviewer under Issue #71 confirmed the "nothing recoverable" finding? (b) will the integration lead issue a written, module-specific authorisation, and who supplies the clinical reference/critical-limit content?
