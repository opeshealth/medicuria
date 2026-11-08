# M36 Device, analyzer and bedside gateway integration - source recovery and requirements map (2026-11-08)

Basis: `origin/main` af0a855f85f5c2cd3ad5204e46c3da363e18c6c3. Worker: newest Claude (worker 7). Governing issue: #71 (source-unknown modules). Ownership register: `unknown_insufficient_evidence`, stage `reserved_after_issue_71_recovery_review`, `source_recovery_and_requirements_only`.

**This is a dossier only. It is NOT module completion.** No device protocol, gateway, parser, enrolment, credential, patient-device association or medical-device integration was written. Any build needs the independent Issue #71 authorization AND physical-device acceptance. This refreshes, and does not replace, `docs/program/mega600/M36_EVIDENCE_DOSSIER_2026-11-07.md` (Issue #99, baseline 3eb2894) and `registers/mega600/M36.json`.

## 1. Requirement (authority)
* Architecture v2.1 line 353: M36 Device, analyzer and bedside gateway integration; Device integration / local gateways; wave A; lifecycle `enrolled -> mapped -> active -> quarantined/retired; patient-device association and clock quality`.
* UI/UX Master v1.1 (line 1037 onward), five screens, none implemented:

| Screen | Name | Layout | Needs | Status |
|---|---|---|---|---|
| M36-S01 | Device and gateway fleet | L | device ID, location, status, connectivity, firmware, last seen | not_implemented |
| M36-S02 | Device enrolment and mapping | F | identity, protocol, approved model, field mapping, units, credentials | not_implemented |
| M36-S03 | Patient device association | X | patient identifiers, device, location, start/end, verifier | not_implemented |
| M36-S04 | Device data review and quarantine | X | raw reference, normalized value, units, clock quality, association, errors | not_implemented |
| M36-S05 | Gateway diagnostics | D | connection, queue, last delivery, clock drift, retry, error history | not_implemented |

All five are `specified_baseline`, review pending (`registers/canonical-screens.json`); routes `/workforce/clinical/M36-Sxx` are generic preview shells (`registers/screen-routes.json`), no domain adapter.
* Printables catalogued (`registers/hospital-document-template-catalog-v1.json`): DOC-M36-01 onboarding form, -02 analyzer calibration and verification log, -03 point-of-care result handoff, -04 device integration incident, -05 custody and removal record, -06 data provenance and correction. No renderer/form implementation found.

## 2. Exists on main (adjacent, NOT M36)
* `packages/offline-device-sdk` (M38): a client sync SDK. Its "device" is the app/browser instance syncing offline commands (`deviceId` in batches, `/devices/{id}/cursor`), pinned to the M38 OpenAPI contract. It is NOT a medical-device or analyzer gateway; it could carry queued commands but defines no device protocol. Do not conflate.
* `services/integration-management-core` (M35): partner/mapping/event-type registry and outbound delivery with fail-closed attempts and dead letters. Test fixtures reference a `LAB_LIS_HL7` mapping name only as test data; no HL7/ASTM/DICOM parser or listener exists. M35 is the natural owner of external interface contracts that M36 would use.
* `services/clinical-core` observations (M06 longitudinal, `ObservationPgIntegrationTest`): the sink for validated device observations; no device-origin provenance, units normalisation or quarantine path was found.
* M39 cell-lifecycle-core gateway classes (`EdgeGatewayApp`, `GatewayRouteAdmission`, `GatewayControlPlaneHttpClient`) are the tenant/cell HTTP routing edge, unrelated to bedside device gateways despite the word "gateway". Likewise `ClinicalHttpGateway` etc.
* Printable/catalog and nav references: `apps/web/app/ui/printables/catalog-*.json` and `print-profiles.ts` mention analyzer/bedside as document-text words only.

## 3. Missing (no trace found)
* Any server or edge code for: device registry/enrolment, approved-model catalogue, protocol adapters (HL7 v2, ASTM, vendor serial/IP, etc.), field and unit mapping, credential/certificate issuance, patient-device association with verifier, clock-quality/drift tracking, observation quarantine and release, gateway diagnostics, firmware/fleet status.
* Any M36 migration, OpenAPI contract (`contracts/openapi` has m01..m35 files but no m36), CI workflow, test, or ux-core/web adapter.
* The lifecycle `enrolled/mapped/active/quarantined/retired` is specified nowhere in code.

## 4. Forensic coverage
* `git grep` on current main: M36 appears only in docs, registers and the mega600 scan tooling (no services/apps/packages hit). Searches for HL7/DICOM/ASTM/modbus/device gateway/bedside/analyzer in services, apps and packages find only the adjacent items in section 2.
* History: `git log --all --grep` for "M36" and "device gateway" finds only the prior dossier commit 361a6af; `git log --all -S"analyzer"` hits unrelated M34/M35 commits (build output untracking, event-type registry) that were not individually diffed. The prior scan covered every PR head and 3215 historic paths with zero domain-code hits (`registers/mega600/recovery-scan.json`); this worker did not re-run `tools/mega600/recovery_scan.py`.
* `docs/program/M01_M37_FORENSIC_SUPPLEMENTAL_EVIDENCE_2026-11-07.md` independently records that no dedicated source path was located for M36.
* Limits: private branches, other machines/repos and unpushed work are invisible. Absence is a finding, not proof it was never built.

## 5. Relationships and dependencies
* M06 observations (sink), M11 laboratory (analyzer results; M11 is itself source-unknown), M35 interfaces (protocol/contract owner), M38 offline sync (store-and-forward of queued gateway data; its SDK is client-side only), M01/M04 for patient and bed/location identity in association, M32 consent/policy, M33/P03 for operator authority and device credentials (Issue #145; no authentication provider is defined here), M34 audit, M37 notifications for quarantine/clock alerts.
* M39 (cell lifecycle/routing) and M40 (reliability/telemetry): M36 gateways run in the cell and would need M39 placement/fencing so one cell is authoritative for a device, and M40 for monitoring, backup of device mappings and restore verification. No M36 integration exists with either.

## 6. Safety and acceptance gates
* Patient-device association and clock quality are patient-safety critical: a misassociated or mistimed observation can mislead care. Normalisation rules, approved model lists, units and plausibility limits are clinical/regulatory inputs that must come from approved sources, never invented.
* Needs: Issue #71 reviewer decision; integration lead answer on other repositories holding M36 source; approved device/model list and protocol specs from the hospital or vendors; physical-device (and vendor) acceptance testing; qualified clinical-engineering/regulatory review.

## 7. Statement
Not complete, not production-ready, not accepted. Inventory is verified by search only; nothing device-specific exists to test.
