# M12 Imaging, radiology workflow and PACS references - requirement-to-code map (addendum, Issue #71 gated)

**Status: docs only. No code, migration, API, screen, form or printable was generated, and no clinical behaviour is implemented.** This extends `M12_EVIDENCE_DOSSIER_2026-11-07.md` and `registers/mega600/M12.json` (not repeated here: the specification, screen/template inventory and the 3215-path history scan). Worker 9, based on `main` `0769236` (2026-11-08). Implementation needs a written authorisation under Issue #71; nothing here is a clinical approval.

## 1. What a fresh scan of current main adds
The dossier scan (baseline `3eb2894`) found no dedicated M12 code. A fresh case-insensitive scan of current `main` for imaging, radiolog, pacs, dicom (excluding `docs/authority`, `registers/mega600`, build output) finds only the following. None is a service, migration, controller, contract or device/PACS adapter.

| Location | What it is | Is it M12 implementation? |
|---|---|---|
| `apps/web/app/ui/printables/catalog-rad.json` | 14 blank specimen templates, module M12: P05, HT-RAD-002 request, -003/-004/-005 screening, -006 ultrasound, -007 CT, -008 MRI, -009 X-ray, -010 mammography, -011 amendment, -012 media export handover, -013 interventional summary, -014 critical finding call sheet | No. Layout/field catalog only. |
| `apps/web/app/ui/printables/issuance-gate.ts` | Radiology/lab/pathology kinds need `resultValidationCompleted`, then always add `productionIssuanceServiceNotImplemented`; result is `BLANK_SPECIMEN_UNAPPROVED`, `allowed:false` | No. A fail-closed gate that already refuses issuing any radiology document. |
| `apps/web/app/ui/printables/print-profiles.ts` | radiology print profile (study/sequence, site/laterality, finding, impression; reporting radiologist + authorized reviewer signatures); radiology marked patient-identifying | No. Print layout only. |
| `registers/screen-routes.json`, `canonical-screens.json` | M12-S01..S07 routes at `/workforce/clinical/M12-S0x`, all `route_registered_domain_adapter_missing`, `clinical_commands_enabled:false` | No. Routes without a domain adapter. |
| `registers/ui-specific-252-prototype-contracts.json` and `apps/web/app/ui/catalog/*` | Prototype UI contracts ("Radiology report") | No. Static prototype contract. |
| `registers/hospital-document-template-catalog-v1.json`, `hospital-document-field-library.json` | Catalog entries | No. Catalog. |
| `services/operations-core/.../OperationsBusinessPgIntegrationTest.java` (lines ~176-188) | M29 configuration test uses the strings "Radiology service" and "RAD-IMAGING" as sample data | No. A consumer test fixture in M29. |

Conclusion unchanged: no dedicated M12 implementation exists on main; the printable catalog and the issuance gate are the only M12-adjacent assets, and the gate deliberately blocks production issuing.

## 2. Requirement-to-code map
Lifecycle invariant (authority v2.1): requested -> scheduled -> acquired -> reported -> verified, with amendment and cancellation history. "Reuse" lists existing shared platform pieces that a future authorised M12 must build on; they are not M12 code.

| Requirement | Existing code to reuse | Gap |
|---|---|---|
| Imaging request (S01, S02, DOC-M12-01 / HT-RAD-002) | Encounter/diagnosis aggregates in clinical-core (M05 V025, `DiagnosisHttpHandler`), patient identity (M01 V023), admission/grant gate pattern (`WorkforceAdmission`-style verified JWT + live grant) | Request aggregate, orderable catalog, indication/clinical question, cancel/amend lineage. Orders are high-risk: gated. |
| Safety screening (DOC-M12-04 / HT-RAD-003/-004/-005, DOC-M12-05 contrast consent) | Consent/identity patterns in M01/M31; template fields exist in `catalog-rad.json` | Screening decision rules, pregnancy/contrast/implant answers, consent linkage. Clinical rules must come from approved protocols, not invented here. |
| Scheduling (S03) | M02 scheduling-core (availability V001-V004, set-once appointment links) | Modality/room resources, slot-to-request link, double-booking rules. |
| Acquisition worklist and execution record (S04, DOC-M12-06) | M04 bed/occupancy, M35 interface hints, M23 asset holds (V030, PR #188) for out-of-service scanners | Modality worklist, performed-procedure record, equipment link (asset must not be on safety hold), dose/exposure fields: external standards and device interface. |
| Study viewer launch / PACS reference (S05) | None. M35 interface layer not built | Accession/study UID reference store and a launch adapter. Needs a real PACS and credentials: fail-closed adapter only. |
| Report editor (S06), P05 and HT-RAD-006..010 | Printable catalog and print profile; M05 diagnosis append-only pattern | Report aggregate (draft, signed, versioned), templates, immutable history. |
| Verification and amendment (S07, DOC-M12-07 / HT-RAD-011) | Maker-checker and set-once patterns (M01 merge decisions, M23 `pm_*`) | Independent verifier rule, addendum lineage, critical-finding escalation (HT-RAD-014) tied to M16/M37 notification pipeline. |
| Result release / printing | `issuance-gate.ts` already denies | Production issuance service (blocked by P03 / authorisation). |
| Cross-cutting: tenant/facility isolation, RLS, audit, outbox | PostgreSQL FORCE RLS + restricted runtime role pattern, clinical outbox dispatcher (V026/R006), M37 delivery | Apply to new tables; clinical-core migration range for M12 is not reserved (second-module work is gated: no migrations without authorisation). |

## 3. Questions for the reviewer (Issue #71)
1. Does any repository, archive or chat checkpoint outside this object database hold M12 source that should be recovered and compared first?
2. Is M12 scope to be a request/report/verification workflow only, or also modality worklist and PACS launch (the latter needs a real PACS, credentials and a device/IT validation plan)?
3. Which authority supplies screening protocols, critical-finding thresholds and report templates? None is invented in this repository.

## 4. Safety boundary
No orders, dosing, contrast administration, results or imaging behaviour is implemented or proposed as ready. Everything above remains blocked pending written authorisation. No hospital release, certification or clinical acceptance is implied.
