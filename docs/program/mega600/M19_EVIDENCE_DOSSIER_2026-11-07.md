# M19 Charges, invoices, cashier and payment reconciliation - MEGA-600 evidence dossier (Issue #97)

**Status: UNKNOWN, not unbuilt.** Review-gated by Issue #71. This PR is source recovery and mapping only: **no code, migration, API, screen, form or printable was generated.** Branch `work/claude-mega-m19-2026-11-07`, based on `main` `3eb2894`. Not self-merged.
Machine-readable matrix: `registers/mega600/M19.json` (validated by `tests/test_mega600_registers.py`). **3 of 30 checkpoints verified; 30/30 is not claimed.**

## 1. Specification (authority v2.1, `registers/canonical-modules.json`)
* Owned records: Charges, invoices, cashier and payment reconciliation
* Owner / deployment: Revenue / service - wave A
* Minimum lifecycle invariant: calculated → posted → invoiced → settled; refund/reversal/dispute branches; balanced ledger
* Non-binding dependency hints for later design: M01, M04, M20 claims, M29 configuration

## 2. Canonical screens, forms and printables (mapped, not created)
| Screen | Name | Route status |
|---|---|---|
| M19-S01 | Billing account | route_registered_domain_adapter_missing |
| M19-S02 | Charge capture | route_registered_domain_adapter_missing |
| M19-S03 | Invoice review and issue | route_registered_domain_adapter_missing |
| M19-S04 | Cashier payment | route_registered_domain_adapter_missing |
| M19-S05 | Payment receipt | route_registered_domain_adapter_missing |
| M19-S06 | Refund and reversal | route_registered_domain_adapter_missing |
| M19-S07 | Cashier shift reconciliation | route_registered_domain_adapter_missing |

| Template | Title |
|---|---|
| P10 | Invoice |
| P11 | Payment receipt |
| DOC-M19-03 | Cashier shift reconciliation |
| DOC-M19-04 | Service charge request |
| DOC-M19-05 | Advance payment acknowledgment |
| DOC-M19-06 | Refund and credit note |
| DOC-M19-07 | Financial statement or patient account |
| DOC-M19-08 | Cash payment authorization |
| DOC-M19-09 | Daily cashier report |

## 3. Forensic recovery results (`registers/mega600/recovery-scan.json`, reproducible with `tools/mega600/recovery_scan.py --baseline 3eb2894`)
Searched: 3195 tracked paths (3179 text files read), **3215 distinct paths that ever existed on any of 161 refs** (including every pull-request head), the tracked archive `evidence/seed/MEDICURIA_Baseline_v0.1.0.zip` (21 members: authority documents and READMEs only) and the quarantined history under `docs/archive` and `docs/recovery`.
Capability words searched: invoice, cashier, charge capture, payment reconciliation, billing.
* Path names matching: 0. History-only paths matching: 0. Archive members matching: 0.
* Content hits by context: domain_code 9, spec_or_record 23, tooling_or_test_reference 4, ui_or_catalog_reference 13.
* **Domain-code hits (9)** - the only hits that could be an implementation, each listed for a human to judge. None is in a service dedicated to M19; each lives in a neighbouring module's context (a consumer that mentions the word):

| Path | Word | Owning context |
|---|---|---|
| `services/hr-payroll-core/src/main/java/org/medicuria/hr/Api.java` | payment reconciliation | M24 |
| `services/operations-core/db/migration/V002__workforce_and_operational_evidence.sql` | invoice | M21/M22/M23/M25/M27/M29/M31/M37 |
| `services/operations-core/db/migration/V004__seven_domain_records.sql` | invoice | M21/M22/M23/M25/M27/M29/M31/M37 |
| `services/operations-core/db/migration/V012__five_module_durable_connectors.sql` | invoice | M21/M22/M23/M25/M27/M29/M31/M37 |
| `services/operations-core/src/main/java/org/medicuria/operations/OperationsConnectorService.java` | invoice | M21/M22/M23/M25/M27/M29/M31/M37 |
| `services/operations-core/src/main/java/org/medicuria/operations/OperationsDomainEffects.java` | invoice | M21/M22/M23/M25/M27/M29/M31/M37 |
| `services/operations-core/src/main/java/org/medicuria/operations/OperationsIntegrationService.java` | invoice | M21/M22/M23/M25/M27/M29/M31/M37 |
| `services/operations-core/src/main/java/org/medicuria/operations/OperationsStore.java` | invoice | M21/M22/M23/M25/M27/M29/M31/M37 |
| `services/operations-core/src/main/java/org/medicuria/operations/domain/ModuleCatalog.java` | invoice | M21/M22/M23/M25/M27/M29/M31/M37 |

**Finding:** no dedicated M19 implementation exists in this repository's object database. This does not prove it was never built: private branches, other machines, other repositories and unpushed work are outside this scan. **Question for the integration lead:** does any other repository, archive or chat checkpoint hold M19 source that should be recovered and compared before anything is authorised?

## 4. Safety boundary and what authorization needs
Issue #97 and Issue #71 forbid generating clinical code for this module until (1) an independent human reviewer confirms the recovery finding and the proposed scope, and (2) the integration lead grants a grounded, module-specific authorization. Nothing may be built because a filename was not found. When authorized, the work must reuse the shared platform (identity, shift and grant admission, FORCE RLS, maker-checker, immutable audit, outbox) and the neighbours above, not duplicate them.

## 5. Checkpoint matrix (full text in the JSON)
| Status | Count | Checkpoints |
|---|---|---|
| blocked | 26 | 05, 06, 07, 08, 09, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30 |
| partial | 1 | 04 |
| verified_new | 3 | 01, 02, 03 |

Verified are inventory facts only (01-03); 04 is partial until the reviewer decides; 05-30 are **blocked**, not failed and not done. No hospital release, certification or clinical acceptance is implied.
