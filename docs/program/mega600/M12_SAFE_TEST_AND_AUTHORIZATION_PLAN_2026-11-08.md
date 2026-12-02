# M12 Imaging, radiology workflow and PACS references - screens, safe-test/evidence plan and required authorizations (Issue #71 gated)

**Status: docs only.** No code, migration, API, screen, form, printable, workflow file or register was generated or changed. No clinical behaviour is implemented or proposed as ready. Worker 9, batch 2, based on `origin/main` `ca59e1e86a5c20cad46faa068db1650ea446c88b` (2026-11-08). This builds on, and does not repeat, `M12_EVIDENCE_DOSSIER_2026-11-07.md` (specification, 3215-path history scan, checkpoint matrix) and `M12_REQUIREMENT_TO_CODE_MAP_2026-11-08.md` (PR #207, requirement-to-reuse map). Nothing here is a clinical approval.

## 1. Forensic recovery refresh (current main)
Case-insensitive scan for imaging, radiolog, pacs, dicom over the tracked tree at the SHA above, excluding `node_modules`, `target`, `.git`, `docs/authority`, `registers/mega600`, `docs/program/mega600`: 34 files match. By kind:

| Kind | Files | M12 implementation? |
|---|---|---|
| Printable catalog / gate / profile | `apps/web/app/ui/printables/catalog-rad.json` (14 blank templates), `catalog-con.json`, `catalog-ins.json`, `catalog-spc.json`, `issuance-gate.ts`, `print-profiles.ts` | No. Layouts and a fail-closed gate (`BLANK_SPECIMEN_UNAPPROVED`, `allowed:false`). |
| Registers | `canonical-modules.json`, `canonical-screens.json`, `hospital-document-*.json`, `phases.json`, `production-completion-ownership-40-v1.json`, `operational-*.json`, `ui-*.json`, `reconciliation/*.json` | No. Inventory and planning. |
| UI contract | `apps/web/app/ui/catalog/screen-contract.mjs`, `tests/hospital_documents_contract.test.mjs` | No. Static contract / catalog test. |
| Programme docs | `docs/program/*`, `docs/runbooks/M39_EXECUTABLE_CLINICAL_EDGE_2026-11-07.md`, `docs/program/recovery/M17_*`, `M36_*` | No. Prose. |
| Tooling | `tools/mega600/recovery_scan.py` | No. The scanner itself. |
| Service test fixture | `services/operations-core/src/test/java/.../OperationsBusinessPgIntegrationTest.java` (strings "Radiology service", "RAD-IMAGING") | No. M29 sample data. |

Result: still **no** dedicated M12 service, migration, controller, OpenAPI contract, DICOM/HL7/FHIR or PACS adapter, modality worklist, or test exists. No `db/migration` or `db/runtime-authority` file mentions imaging. Pull-request history search (`gh pr list --search M12`): only #113 (dossier, closed) and #207 (map, merged); no unmerged M12 source branch. The recovery finding therefore stands, with the same caveat as the dossier: private branches, other machines and repositories are outside this scan.

## 2. Canonical screens (registers/canonical-screens.json, screen-routes.json, UI/UX v1.1 section M12)
Eligible personas: radiographer, radiologist, ordering clinician. Navigation icon ScanLine. All seven rows: `status: specified_baseline`, `code_status: not_implemented`, `tests: []`, `review: pending`; routes `/workforce/clinical/M12-S0x` are `route_registered_domain_adapter_missing`, `clinical_accepted:false`, `clinical_commands_enabled:false`. These are the only M12 screens; no duplicate route may be created.

| Screen | Name | Layout | Data groups | Primary action | State of backing |
|---|---|---|---|---|---|
| M12-S01 | Imaging requests | L (list) | Patient, procedure, priority, screening, status | Open imaging request | No request aggregate |
| M12-S02 | Imaging request and screening | F (form) | Procedure, indication, approved contraindication questions, contrast requirements | Submit imaging request | No aggregate; screening content must be externally approved |
| M12-S03 | Imaging schedule | B (board) | Modality, room, slot, preparation, patient arrival | Book examination | M02 scheduling-core has no modality/room resource model |
| M12-S04 | Acquisition worklist | L | Verified patient, accession, procedure, modality, acquisition status | Confirm acquisition outcome | No worklist; accession numbering unspecified |
| M12-S05 | Study viewer launch | D (detail) | Accession, patient identifiers, series metadata, PACS availability | Open authorized PACS viewer | No PACS; M35 interface layer absent |
| M12-S06 | Radiology report editor | F | Findings, impression, comparison, author, report version | Submit report for verification | No report aggregate |
| M12-S07 | Radiology verification and amendment | X (review) | Report, study references, reviewer, signature, amendment reason | Verify report | No verifier/amendment lineage |

UI/UX constraints that bind any future build (UI/UX v1.1): the external PACS viewer is an integration surface and MEDICURIA makes no claim of certified image interpretation; images and signatures are never stretched (contain, no distortion); imaging interpretation is not declared mobile-capable merely because a viewer opens; large images may use a labelled contained pan/scroll viewport with an accessible alternative; workflow W04 is S02 to S03 to S04 to S05/S06 to S07, where failed screening routes to an authorized reviewer, a PACS outage shows an unavailable status, and a signed-report correction uses amendment. Architecture v2.1 adds: imaging API family is "imaging orders/reports"; the core ingress handlers accept verified M11/M12 data and adapters never write safety tables directly; PACS/object-service outage marks unavailable, preserves metadata and queues only allowed operations; entire studies are never placed in event payloads or caches; imaging load is modelled as a separate workload once volume manifests exist.

Document set (blank, unapproved): P05 and HT-RAD-002..014 in `catalog-rad.json`; DOC-M12-01 request, -03 ultrasound, -04 CT/MRI screening, -05 contrast consent, -06 execution record, -07 addendum, -08 contrast reaction. The mapping between DOC-M12 and HT-RAD identifiers is not reconciled in the repository (the dossier lists DOC-M12 ids, the catalog uses HT-RAD ids); this is an open item for the reviewer.

## 3. Requirement-to-existing-code map (summary; detail in the PR #207 map)
Denominator: the 7 screens plus the 5 lifecycle states (requested, scheduled, acquired, reported, verified) plus amendment and cancellation history = 14 specified behaviours. Existing M12-owned code that implements any of them: **0 of 14**. Reusable platform pieces verified present on main for a future authorised build: M01 identity V023, M02 scheduling-core V001-V004, M04 encounters/ADT, M05 append-only diagnosis pattern (V025), M16 escalations, M23 asset safety holds (scanner out-of-service), M37 notification delivery, clinical outbox/inbox (V026/R006), printable gate. The M12 lifecycle table design (request, schedule link, acquisition, report versions, verification, amendments, cancellation) is deliberately not drawn here: schema design is part of the authorised work.

## 4. Safe-test and evidence plan (what can be done once authorized, and what can never be proven by software alone)
Principles: synthetic data only; no real DICOM, no real patient images, no real PACS credentials in the repository or CI; fail closed for every external dependency; engineering evidence kept separate from clinical, security and operational acceptance, none of which this plan claims.

| Layer | Safe test | Evidence produced | Not proven |
|---|---|---|---|
| Lifecycle invariants (pure/DB) | Table-driven tests of the legal transition set requested to scheduled to acquired to reported to verified; illegal skips and reversals rejected; cancel and amend preserve history (append-only, no UPDATE/DELETE grant) | Unit and PostgreSQL 18.6 tests with counts | Clinical appropriateness of any pathway |
| Isolation | Restricted NON-OWNER NOBYPASSRLS role, FORCE RLS on every new table (ops-style every-table check); cross-tenant, cross-facility and cross-patient IDOR tests; scope derived from the verified JWT only, forged headers/fields ignored | Negative security tests | Penetration test, threat model sign-off |
| Concurrency | Idempotency-key replay, optimistic-version races on report submit/verify, double-booking race on a slot | Concurrency tests against real PG | Production load behaviour |
| Maker-checker | Verifier must differ from report author; amendment references the preserved signed version; signed report never overwritten | Tests reusing the M01/M23 patterns | Radiologist credentialing rules |
| Outbox/inbox | Request and verified-report events through the existing clinical outbox; payload carries identifiers only, never study bytes | Outbox contract test | Downstream consumer behaviour |
| PACS adapter | Interface plus a fail-closed default adapter returning "PACS unavailable" (S05 shows unavailable status, preserves metadata); a simulated-PACS fake in tests only, clearly named, never reachable in production profile | Adapter contract tests, outage test | Interoperability with any real PACS or vendor |
| Screens | EN/FR, labelled controls, live regions, keyboard access, responsive, extending the existing canonical routes; component tests plus Chromium smoke update if the covered screens change; no connected screen faked while the backend lacks production OIDC/DB wiring | tsc check, node tests, browser smoke | Usability study, clinician acceptance |
| Printables | Reuse `issuance-gate.ts`; production issuance stays denied until result validation and the issuance service are separately authorized | Existing gate tests | Legal validity of any form |
| Contracts | OpenAPI for the imaging orders/reports API family with parity tests | Parity test | Partner contract agreement |

Evidence for hospital use that no repository test can supply: approved screening protocols and contraindication question sets, critical-finding definitions and call-back windows, report templates and terminology, dose/exposure recording requirements, PACS vendor limitations, device/IT validation (DICOM conformance statements, modality worklist profile), data-residency and retention decisions, and clinical safety case sign-off.

## 5. Exact authorizations needed before any M12 code (to be granted in writing under Issue #71)
1. A reviewer confirmation of the recovery finding in section 1 (or supply of recovered M12 source to compare first).
2. A scope decision, one of: (A) request, screening record, report, verification and amendment workflow only; (B) A plus scheduling with modality/room resources; (C) B plus modality worklist and PACS launch (C additionally needs item 6).
3. A migration allocation: clinical-core V/R range for M12 (none is reserved; the brief says second-module work gets no migrations without an authorisation note) and confirmation that M12 data is owned by an "independent service" per architecture v2.1 (clinical-core schema or a new imaging-core service).
4. A named clinical authority for: screening question sets, contrast requirements, critical-finding thresholds and notification windows, report templates. Without it the screening and critical-finding behaviour stays a configuration interface with no content, and no threshold is invented.
5. Authorization for the high-risk behaviours individually: imaging request submission (order), contrast screening decision capture, acquisition outcome confirmation, report verification and amendment, result release/printing (the last also needs the production issuance service tracked as P03).
6. For PACS launch only: a real PACS endpoint and test environment, credentials supplied through the secrets mechanism (never committed), the interface contract from M35, and a device/IT validation plan. Until then only the fail-closed adapter may be built.
7. A decision on the DOC-M12 versus HT-RAD template identifier mapping and which set is canonical.
8. Confirmation of owner for backend wiring of the clinical BFF (production OIDC/DB), since a connected screen has nothing to talk to without it.

## 6. Open questions for the coordinator
* Is scope A, B or C intended for the first authorised increment?
* Which person or body is the clinical authority for item 4?
* Is a new imaging-core service preferred over clinical-core tables?

## 7. Safety boundary
No orders, dosing, contrast administration, results or imaging behaviour is implemented or proposed as ready. Engineering counts: 0 of 14 specified behaviours implemented; 0 of 7 canonical screens connected; checkpoint register `registers/mega600/M12.json` is unchanged (3 of 30 inventory facts verified, 26 blocked, 1 partial). No hospital release, certification, clinical, security or operational acceptance is claimed.
