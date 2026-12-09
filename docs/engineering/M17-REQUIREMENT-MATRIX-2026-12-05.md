# M17 specialty clinics — requirement matrix, 5 December 2026

Source audited: worktree `Medicuria-int`, branch `claude/decisions-integration`, commit `845e7a85` (equal to GitHub main), plus the working-tree changes listed in section 7. Nothing here is a clinical approval, an activation or an acceptance claim. No register flag or status was changed.

**Short answer.** The eight existing packages work as free-text screens over the existing M17 service. None of the 20 packages has a usable typed workspace, because three things are absent: approved field schemas (0 of 381 groups), owner interfaces that return a proof M17 can check (0 of 186 owner-linked groups), and an HTTP route for typed records (the Java service exists but is wired to nothing). One further gap blocks even the free-text flow in a deployed service: enrolment always refuses, because the only patient verifier is the fail-closed one.

## 1. Words and file names used below

| Short name | Meaning |
|---|---|
| FW | `docs/specifications/medicuria-2026-12-05/package/specifications/MEDICURIA_M17_Specialty_Framework_v1.0.md` (line numbers are from this file) |
| FW-JSON | `docs/specifications/medicuria-2026-12-05/package/MEDICURIA_M17_Specialty_Framework_v1.0.json` |
| READY | `docs/specifications/medicuria-2026-12-05/package/specifications/MEDICURIA_M17_E1c1_Field_Readiness.json` (byte-identical, after line-ending normalisation, to `registers/m17-typed-readiness-v1.json`) |
| DRAFT | `registers/m17-package-drafts-v1/M17-Pnn-rN.json`. Each holds group id, labels, control type and owner modules only. It holds no value schema, unit, code or requiredness. Status in `index.json`: `NOT_INSTALLED_NOT_APPROVED` |
| LEGACY-UI | `apps/web/lib/specialty/package-screens.ts` and `apps/web/components/specialty/SpecialtyPackageScreen.tsx`: free-text groups saved through `POST /api/v1/specialty/episodes/{id}/assessments` |
| SHARED-UI | `apps/web/components/specialty/SpecialtyWorkbench.tsx` (screens M17-S01 to S04) |
| TYPED-UI | `apps/web/components/specialty/TypedSpecialtyFields.tsx` and `apps/web/lib/specialty/typed-form.ts`. Used by no screen; only by tests |
| TYPED-SVC | `services/specialty-core/src/main/java/org/medicuria/specialty/install/` (`TypedDefinition`, `TypedSubmissionValidator`, `TypedRecordService`, `JdbcTypedRecordStore`, `PackageInstaller`, `JdbcInstallationStore`) and migrations V104–V106. Plain classes: not Spring beans, no controller |
| SVC | `services/specialty-core/src/main/java/org/medicuria/specialty/` (`SpecialtyApi`, `SpecialtyStore`, `SpecialtyApplication`) |
| BFF | `apps/web/app/api/specialty/proxy/[...segments]/route.ts` and `apps/web/lib/specialty/proxy-policy.ts` |

Tests named below and whether they were run in this session are in section 6.

## 2. Package variants (20 rows)

Counts come from READY and were recomputed with a script: 381 groups = 192 written by M17 + 186 owner-linked + 3 unbound.

What is the same for every row, so it is not repeated in the table:

- **Missing, clinical (cannot be built here):** the approved value schema for every group — fields, units, codes, requiredness, value states (FW 2544; READY `pending` on all 381 groups; `clinicalDefinitionsApproved: 0`).
- **Missing, engineering that waits on the above:** a typed record HTTP route in SVC, a BFF route for it, and a screen that feeds TYPED-UI from the service. Would be implemented in `SpecialtyApi.java` (new mappings on the existing controller), `proxy-policy.ts` (two more allow-listed routes) and `SpecialtyPackageScreen.tsx`.
- **External dependency:** the authority adapter behind `TypedRecordService.AuthorityPort` and `PackageInstaller.Authority`. Only `UNCOMMISSIONED` exists (`TypedRecordService.java` line 37, `PackageInstaller.java` line 65). It needs M33 assignment, M32 consent, M30 content and the owner proofs of section 4.
- **Verification that exists:** `tests/test_m17_commissioning_e1b2.py`, `tests/test_m17_registry_e1a.py`, `tests/m17_typed_form.test.mjs`, `tests/m17_typed_fields.browser.mjs`, Java `TypedClinicalLocalChecks`, `TypedRecordPgIntegrationTest`. None of them tests a real package workspace, because none exists.

| Package | FW lines | Groups: total / M17 / owner-linked / unbound | Existing source | What is missing for this package in particular | Owner modules its owner-linked groups name (count) |
|---|---|---|---|---|---|
| M17-P01 OBGYN | 541–635 | 22 / 8 / 14 / 0 | LEGACY-UI (`package-screens.ts` line 8, 11 free-text groups); DRAFT `M17-P01-r2.json`; code installed | Labour/delivery workflow reference and newborn identity link have no entity or interface (section 4, M17 and M01 rows). 1 catalog group needs an M30 code system | M01 (1), M04 (1), M06 (4), M08 (1), M10 (2), M11 (3), M12 (3), M14 (1), M16 (2), M17 (2), M32 (1) |
| M17-P02 PEDIATRICS_NEONATOLOGY | 636–728 | 20 / 6 / 13 / 1 | LEGACY-UI (line 12, 14 groups); DRAFT `M17-P02-r2.json`; code installed | Unbound group `immunisation` (section 3). Growth reference version (M30) and age from identity (M01) have no interface | M01 (1), M06 (4), M08 (1), M09 (1), M10 (4), M11 (2), M12 (2), M26 (1), M30 (1), M32 (1), M36 (1) |
| M17-P03 CARDIOLOGY | 729–819 | 18 / 7 / 11 / 0 | LEGACY-UI (line 16, 13 groups); DRAFT `M17-P03-r2.json`; code installed | Nothing beyond the common list | M06 (3), M08 (2), M11 (2), M12 (4), M14 (1), M16 (1) |
| M17-P04 DENTISTRY | 820–912 | 20 / 14 / 6 / 0 | LEGACY-UI (line 20, 14 groups); DRAFT `M17-P04-r2.json`; code installed | Tooth chart widget (3 groups): no component exists; tooth notation version not approved. 1 event, 1 catalog group | M07 (1), M08 (1), M12 (1), M16 (1), M22 (1), M32 (1) |
| M17-P05 DERMATOLOGY | 913–1004 | 19 / 10 / 9 / 0 | LEGACY-UI (line 24, 13 groups); DRAFT `M17-P05-r2.json`; code installed | Body map widget (3 groups): no component exists; site codes not approved. Image consent needs M32 and M31 | M05 (1), M08 (1), M11 (3), M12 (1), M14 (1), M31 (2), M32 (2) |
| M17-P06 ENDOCRINOLOGY_CHRONIC | 1005–1095 | 18 / 10 / 8 / 0 | LEGACY-UI (line 28, 12 groups); DRAFT `M17-P06-r2.json`; code installed | Nothing beyond the common list | M05 (1), M06 (2), M08 (3), M10 (1), M11 (2), M26 (1) |
| M17-P07 ONCOLOGY | 1096–1187 | 19 / 7 / 12 / 0 | LEGACY-UI (line 32, 14 groups); DRAFT `M17-P07-r2.json`; code installed | Cycle and session identity has no entity (no session table exists). Regimen and protocol references need M30. 1 independent review group needs an owner review record | M05 (1), M06 (1), M07 (1), M08 (1), M09 (1), M10 (1), M11 (3), M12 (2), M13 (1), M16 (1), M17 (1), M30 (2), M32 (1) |
| M17-P08 REHABILITATION | 1188–1279 | 19 / 15 / 4 / 0 | LEGACY-UI (line 36, 14 groups); DRAFT `M17-P08-r2.json`; code installed | Body map widget (1 group). R06 has no M17 navigation (section 5, role access) | M02 (1), M04 (1), M06 (2), M16 (1) |
| M17-P09 OPHTHALMOLOGY | 1280–1372 | 20 / 15 / 5 / 0 | DRAFT `M17-P09-r1.json` only. Code not installed, no screen id, no route | Package code and 3 screen ids need a scope approval (FW 74, finding M17-F12). Eye measure (5), eye findings (2), laterality (2) widgets: no component exists | M08 (1), M12 (2), M14 (1), M32 (1) |
| M17-P10 ENT_AUDIOLOGY | 1373–1464 | 19 / 13 / 6 / 0 | DRAFT `M17-P10-r1.json` only. Not installed | Scope approval. Body map (3), paired-organ findings (1), audiogram (2): no component exists; audiogram needs a study owner | M08 (1), M11 (1), M12 (1), M14 (1), M16 (1), M23 (1), M32 (1) |
| M17-P11 NEPHROLOGY_DIALYSIS | 1465–1558 | 21 / 8 / 13 / 0 | DRAFT `M17-P11-r1.json` only. Not installed | Scope approval. Dialysis session reference, session review and signed plan need the proposed coordination session (FW 115–126): no table, no API. R06 and R07 have no M17 navigation | M02 (2), M05 (1), M06 (3), M08 (1), M09 (1), M10 (1), M11 (2), M17 (3), M23 (1), M36 (2) |
| M17-P12 PSYCHIATRY | 1559–1650 | 19 / 11 / 8 / 0 | DRAFT `M17-P12-r1.json` only. Not installed | Scope approval. Restricted-field policy from M32 (3 owner-linked groups) | M07 (1), M08 (3), M10 (1), M16 (1), M32 (3) |
| M17-P13 NEUROLOGY | 1651–1742 | 19 / 11 / 8 / 0 | DRAFT `M17-P13-r1.json` only. Not installed | Scope approval. 1 laterality, 1 event group | M04 (1), M06 (1), M08 (2), M10 (1), M11 (3), M12 (3), M16 (1), M17 (1) |
| M17-P14 GASTROENTEROLOGY | 1743–1834 | 19 / 8 / 11 / 0 | DRAFT `M17-P14-r1.json` only. Not installed | Scope approval. 4 groups point at M14 procedures, which has no OpenAPI contract for its case read | M06 (1), M08 (1), M11 (4), M12 (3), M14 (4), M16 (1), M32 (1) |
| M17-P15 PULMONOLOGY | 1835–1925 | 18 / 9 / 9 / 0 | DRAFT `M17-P15-r1.json` only. Not installed | Scope approval. Series widget (1 group) needs a study owner | M06 (3), M08 (2), M09 (1), M10 (1), M11 (2), M12 (2), M16 (1), M36 (1) |
| M17-P16 UROLOGY | 1926–2017 | 19 / 8 / 11 / 0 | DRAFT `M17-P16-r1.json` only. Not installed | Scope approval. Body map widget (2 groups) | M04 (1), M06 (1), M08 (2), M10 (2), M11 (3), M12 (3), M14 (2), M32 (1) |
| M17-P17 RHEUMATOLOGY | 2018–2108 | 18 / 10 / 8 / 0 | DRAFT `M17-P17-r1.json` only. Not installed | Scope approval. Body map widget (2 groups) | M06 (1), M07 (1), M08 (2), M09 (1), M10 (1), M11 (3), M12 (1), M17 (1) |
| M17-P18 HEMATOLOGY | 2109–2199 | 18 / 6 / 12 / 0 | DRAFT `M17-P18-r1.json` only. Not installed | Scope approval. 3 groups point at M15 transfusion, which has no OpenAPI contract | M05 (1), M06 (1), M08 (2), M09 (1), M10 (1), M11 (3), M12 (1), M15 (3), M16 (1) |
| M17-P19 INFECTIOUS_DISEASE | 2200–2290 | 18 / 7 / 9 / 2 | DRAFT `M17-P19-r1.json` only. Not installed | Scope approval. Unbound groups `reporting` and `report_status` (section 3) | M05 (1), M08 (2), M09 (1), M10 (2), M11 (3) |
| M17-P20 PALLIATIVE_MEDICINE | 2291–2380 | 18 / 9 / 9 / 0 | DRAFT `M17-P20-r1.json` only. Not installed | Scope approval. R06 and R07 have no M17 navigation | M04 (2), M05 (1), M08 (2), M09 (1), M10 (2), M16 (2), M26 (1), M31 (1), M32 (2) |

"Code installed" means the code is one of the eight in `InstalledSpecialtyCodes.java` and `apps/web/lib/specialty/installed-specialty-codes.ts`. This list was not changed.

For P01–P08 the free-text screens stay the working path. FW finding M17-F02 requires them to remain readable as legacy records after typed forms arrive.

## 3. The three unbound groups

All three have `type: unbound`, no owner module, state `UNBOUND_BLOCKED`, and the pending item `authoritative_owner_resolution_and_new_reviewed_inventory_revision` in READY. FW 500–506 says: read-only unavailable state, no write, no invented value.

| Group | Where | What it needs | What the repository has | Can it be resolved here |
|---|---|---|---|---|
| `PEDIATRICS_NEONATOLOGY.FOLLOWUP.immunisation` — "Immunization evidence (owner pending)" | M17-P02-S03, FW 706 | One module that owns immunisation records | None. Searched `services/`, `contracts/`, `apps/web/lib`, `apps/web/components`, `registers/health-programmes.json` for immunis/immuniz/vaccin. Found only refusals: the malaria vaccine page is fail-closed for the same reason (`apps/web/lib/programmes/pages.ts` lines 233–235, `registers/health-programmes.json` line 503, `apps/web/components/programmes/CareWorkspace.tsx` line 182). The hospital-scope audit lists it as an explicit blocker needing an owner decision (`MEDICURIA_WP14_Hospital_Scope_Audit.md` lines 376–390, item SC20) | No. An owner decision is needed first. The legacy free-text group "Immunization record sources" (`package-screens.ts` line 15) stays as it is |
| `INFECTIOUS_DISEASE.TREATMENT.reporting` — "Approved programme/reporting reference" | M17-P19-S02, FW 2251 | An owner for the programme or statutory report a case belongs to | A possible source exists but is not one of the 40 modules and is not named by the specification: the health-programmes surveillance service (`contracts/openapi/medicuria-programmes-v1.yaml`, paths `/sur/cases/{id}`, `/sur/cases/{id}/notification`, `/sur/reports`, `/report-routes`). Whether it is the approved owner is not stated anywhere. P19 is also not an installed package | No. Naming programmes-core as owner would be inventing a binding. It needs a decision and a new reviewed inventory revision |
| `INFECTIOUS_DISEASE.FOLLOWUP.report_status` — "Authorized reporting status" | M17-P19-S03, FW 2271 | The same owner as above, plus a status vocabulary | The same surveillance paths; `/sur/reports/{id}/decision` carries a report decision. No contract ties a report to an M17 episode | No, for the same reason |

How they are held closed today:

- Service: `tools/m17_commissioning.py` line 81 rejects an unbound group that names an owner; READY marks the two packages `blockedByUnbound`; `TypedClinicalLocalChecks` expects exactly 2 blocked packages.
- Renderer: `TypedSpecialtyFields.tsx` shows "Approved definition or source unavailable" for an unbound field.
- Encoder (added in this session): `encodeAnswers` in `typed-form.ts` now throws `typed_field_unbound` if an answer for an unbound field is ever passed, whatever the access map says. Tested in `tests/m17_typed_form.test.mjs`.

## 4. The 186 owner-linked groups against the owner contracts that exist

**Count check.** READY has 186 groups of type `reference`. Per package: 14, 13, 11, 6, 9, 8, 12, 4, 5, 6, 13, 8, 8, 11, 9, 11, 8, 12, 9, 9 = 186. Of these 139 name one owner module and 47 name two or three. Together they name 23 modules 244 times. Every one of the 186 carries the pending item `owner_record_kind_subject_mode_and_current_attestation_contract`.

**What M17 needs from an owner** (from `TypedSubmissionValidator.java` lines 16–27 and FW 508–514): a record kind name, the record id, its revision, the patient it belongs to, its current status (confirmed, historical, withdrawn), its relation to the episode, and a time until which the answer is valid — from an authenticated source. For the browser it also needs a patient-scoped list with a readable label, so nobody types a raw UUID.

**Result: 0 of 186 can be bound today.** Reasons, in order:

1. No DRAFT defines a record kind for any owner-linked group. Searched all 20 files in `registers/m17-package-drafts-v1/`.
2. No owner service issues a proof to M17. The only proof path is a database insert into `medicuria_specialty.record_correlations` by a commissioned owner login (V102). Searched the whole repository outside `services/specialty-core` for `record_correlations` and `correlation_issuers`: only tests, tools and deployment scripts mention them. No owner service writes one.
3. `specialty-core` has no client for any owner. Its `pom.xml` depends on neither `services/privacy-client` nor `services/content-client`, and it has no HTTP client code. The pattern to copy exists elsewhere: `services/programmes-core/src/main/java/org/medicuria/programmes/OwnerRecords.java` (found / absent / unavailable, fail-closed, per-owner service token).
4. Where owner read endpoints exist, most contracts do not declare the response body, so revision and patient fields are not guaranteed by contract. Of 19 reads checked in the contract files, 4 declare their fields (the M06 list, M26, M31 and the generic operations item).

**Read endpoints that exist, by owner module.** "Groups" = owner-linked groups naming the module; "alone" = groups where it is the only owner.

| Owner | Groups (alone) | Read endpoint that exists | Contract file | Gap for M17 |
|---|---|---|---|---|
| M01 identity | 2 (2) | `GET /api/v1/clinical/patients/{patientId}` | `medicuria-m01-patient-registry-v1.json` | No verified-identity answer for M17; the M17 verifier is fail-closed (section 5, episode row). No "newborn link" or "age with uncertainty" read |
| M02 scheduling | 3 (2) | `GET /api/v1/scheduling/appointments/{id}` | `medicuria-m02-scheduling-v1.yaml` | No patient-scoped list for M17; no proof |
| M04 encounters | 6 (2) | `GET /api/v1/clinical/patients/{patientId}/encounters/{encounterId}/summary` | `medicuria-m040506-restricted-v1.json` | M17 episodes hold no encounter reference at all (no such column in V100–V106). No handover or receiving-team read |
| M05 notes | 7 (6) | `GET .../encounters/{encounterId}/notes/{noteId}`, `GET /api/v1/clinical/encounters/{encounterId}/diagnoses` | `medicuria-m040506-restricted-v1.json`, `medicuria-m05-diagnoses-v1.json` | Reads are encounter-scoped; M17 has no encounter. No proof |
| M06 observations | 27 (19) | `GET .../encounters/{encounterId}/observations` (list), `.../observations/{observationId}/lineage` | `medicuria-m040506-restricted-v1.json` | No read of one observation by id other than its lineage; encounter-scoped. No proof |
| M07 allergies | 4 (1) | `GET /api/v1/clinical/allergies/{allergyId}`, `GET /api/v1/clinical/patients/{patientId}/allergies` | `medicuria-m07-allergies-v1.json` | No proof |
| M08 prescriptions | 31 (23) | `GET /api/v1/medication/orders/{orderId}`, `GET /api/v1/medication/patients/{patientId}/orders` | `medicuria-m08-medication-v1.json` | No proof; record kinds (order, plan, regimen) not defined |
| M09 administration | 8 (6) | `GET /api/v1/clinical/medication-administrations/{doseId}`, `GET /api/v1/clinical/patients/{patientId}/medication-administration-record` | `medicuria-m09-medication-administration-v1.json` | No proof |
| M10 nursing | 20 (10) | `GET /api/v1/clinical/nursing/care-plans/{planId}`, `/tasks/{taskId}`, `/handovers/{handoverId}` | `medicuria-m10-nursing-v1.json` | Encounter-scoped lists; no proof |
| M11 laboratory | 39 (16) | `GET /api/v1/clinical/lab/orders/{id}`, `/results/{id}`, `/patients/{id}/orders` | `medicuria-m11-laboratory-v1.json` | `/results/{id}` returns only result id and order id. No proof |
| M12 imaging | 29 (8) | `GET /api/v1/imaging/requests/{requestId}` | `medicuria-m12-imaging-v1.json` | No patient-scoped list in the contract; no proof |
| M13 dispensing | 1 (1) | `GET /api/v1/pharmacy/dispenses/{id}` | `medicuria-m13-pharmacy-v1.json` | No proof |
| M14 procedures | 11 (7) | `GET /api/v1/operations/M14/cases/{id}` | None for this path. Source only: `services/operations-core/.../M14Api.java`. `medicuria-m14-recovery-handover-v1.json` covers handovers only | No contract; no proof |
| M15 transfusion | 3 (2) | `GET /api/v1/operations/M15/units/{id}`, `/units/{id}/transfusion` | None found in `contracts/openapi/`. Source only: `.../blood/BloodApi.java` | No contract; no proof |
| M16 referrals | 14 (10) | `GET /api/v1/referrals/{id}` | `medicuria-m16-referrals-v1.yaml` | The contract says proof ids are never returned. M16 is the one owner M17 already correlates (`referral_proof`), but no service issues the correlation |
| M17 itself | 8 (5) | Pathway: exists (`pathways` table, `GET /api/v1/specialty/config`). Session, cycle, labour workflow, session review: nothing exists | No M17 OpenAPI file exists in `contracts/openapi/` | The proposed coordination session (FW 115–126) has no table and no API. Seven of the eight groups depend on it or on a rehabilitation/nursing link |
| M22 stores | 1 (1) | `GET /api/v1/operations/M22/items/{itemId}` | `medicuria-operations-shared-v1.json` | No proof |
| M23 assets | 2 (1) | `GET /api/v1/operations/M23/items/{itemId}`, `/M23/maintenance/assets/{assetId}/history` | `medicuria-operations-shared-v1.json`, `medicuria-m23-maintenance-v1.yaml` | No proof |
| M26 nutrition | 3 (0) | `GET /orders/{orderId}` (declares `patientRef`, `version`, `status`) | `medicuria-m26-nutrition-v1.yaml` | Closest to the needed shape; still no proof and no M17 client |
| M30 content | 3 (2) | `GET /code-system-versions/{versionId}/concepts/{code}`, `/packages/{id}`, `/activations/active` | `medicuria-m30-content-v1.yaml`; client library `services/content-client` | No growth-reference, protocol or regimen record kind. M17 is in M30's gated list (`GovernanceService.java` line 20). `specialty-core` does not use the client |
| M31 documents | 3 (2) | `GET /api/v1/operations/M31/documents/{itemId}` (declares `documentVersion`, `status`) | `medicuria-operations-m31-documents-v1.json` | No patient field declared; no proof |
| M32 consent | 15 (13) | `GET /api/v1/privacy/authorization/evaluate`, `GET /api/v1/privacy/directives` | `medicuria-m32-privacy-v1.yaml`; client library `services/privacy-client` | Evaluate answers allowed or not for a path; it is not a consent record reference with a revision. No guardian-authority read. `specialty-core` does not use the client |
| M36 devices | 4 (0) | `GET /api/v1/operations/M36/devices/{id}`, `/readings` | None found in `contracts/openapi/`. Source only: `.../devices/M36Api.java` | No contract; behind its own Issue #71 gate; no proof |

So: 22 of the 23 owner modules have at least one read endpoint for something of theirs; M17's own session entities do not exist. Three owners (M14, M15, M36) have source but no OpenAPI contract for the read. No owner has the proof interface, and M17 cannot call any of them.

Two owners in the brief are not named by any owner-linked group but gate every group:

- **M33 assignment and privileges.** Exists: workforce grants in `services/identity/db/` and the JWT claim `medicuria_permissions` that SVC checks. Missing: any lookup of a care assignment, care relationship or clinical privilege for a patient and package. Searched `contracts/openapi/` and all service sources for care assignment, care relationship and privilege; the only hit is M04 ward privileges (`/api/v1/clinical/adt/wards/{wardId}/staff-grants`). `TypedSubmissionValidator.Context.assignment` therefore has no source.
- **M39 fencing.** Exists and is wired: `V103__m39_cell_write_fence.sql`, `CellPlacements.java`, `CellPlacementWiring.java`; V105 and V106 extend it. Covered by `SpecialtyPgIntegrationTest` and `PackageInstallerPgIntegrationTest` (not run here).

## 5. Cross-cutting requirements

| Requirement | Spec reference | Existing source | What is missing | Where it would be implemented | Verification that exists | External dependency |
|---|---|---|---|---|---|---|
| Worklists | FW 156–169 (A01), finding M17-F11 (FW 73), each package's "Primary worklists" and `worklist_columns` in FW-JSON | `SpecialtyStore.worklist`, `GET /api/v1/specialty/episodes`; SHARED-UI screen M17-S01; BFF `list` with filters status, package, followupDue, limit ≤ 100 | Patient name and approved identifier (the list shows a truncated patient UUID); assigned team; source freshness; cursor paging; per-package worklists; package presentation on the task hub | `SpecialtyStore.java` (paging), SHARED-UI, the dashboards code for the hub (not touched: another worker owns it) | `tests/m17_specialty_web.test.mjs`, `SpecialtyPgIntegrationTest`, `tests/m17_specialty_safety.browser.mjs` | M01 read for name and identifier by patient id under M17's service token: none configured for `specialty-core` |
| Episode create and select | FW 193–209 (A04), FW 556 (shared workflow) | `SpecialtyStore` enrol (line 248), SHARED-UI M17-S02, episode hand-off `apps/web/lib/specialty/task-context.ts` | **Enrolment always refuses in a deployed service.** `SpecialtyApplication.java` line 28 wires `PatientVerifier.FailClosed`, the only implementation, so every enrol returns `patient_identity_unverified`. The form also asks for raw patient and clinician UUIDs, which FW 510 forbids for ordinary use | A real `PatientVerifier` bean in `SpecialtyApplication.java`; a patient and clinician picker in SHARED-UI | `SpecialtyAdmissionTest.productionPatientVerifierFailsClosed`; PG tests pass their own verifier | The M01 verified-identity contract for M17. The code comment assigns it to the integration lead. M17 is also one of the 14 modules behind Issue #71, so this was not built here |
| Patient and encounter context | FW 85, FW 93 ("linked encounter reference verified by owner") | Episode holds `patient_ref` only | No encounter reference on an episode (no column in V100–V106); no patient banner data; no check that the encounter is open | A forward migration adding a verified encounter reference, plus an M04 read | None | M04 encounter attestation for M17: absent |
| Typed read projections and masking | FW 128–150, cross-cutting case M17-C14 (FW 2469), C20 | `JdbcTypedRecordStore` writes records and returns receipts without clinical text; V106 gives no read grant on payloads; TYPED-UI collapses restricted fields and defaults missing access to unavailable | A server read of typed records with per-field access; a BFF route; a screen that renders it | `SpecialtyApi.java`, `JdbcTypedRecordStore.java`, a forward migration for the read grant, `proxy-policy.ts` | `tests/m17_typed_fields.browser.mjs` (restricted and denied states) | The field policy source (M32) and assignment source (M33). Added here, client side only: `maskAnswers` in `typed-form.ts` |
| Owner choice feeds | FW 508–514, every `binding_note` in FW-JSON ("A failed source is not an empty list") | TYPED-UI takes `choices` per field and shows "unavailable" when none is supplied; `permittedChoice` checks shape | Every feed. See section 4 | One owner-read adapter in `specialty-core` following `OwnerRecords.java`; a BFF route | `tests/m17_typed_form.test.mjs` | All of section 4. Added here: `ownerChoices` in `typed-form.ts`, which turns a feed into choices only if the whole feed is well-formed, for the same patient, and confirmed |
| Save, receipt, correction, history | FW 211–223 (A05), FW 181–191 (A03), findings M17-F03 and F06 | Free text: `assess` with `supersedesId`, history route, exact-retry in `useSpecialtyCommand.ts` and `client.ts`. Typed: `TypedRecordService.submit` and receipt, append-only with correction reason (V106) | Typed save has no HTTP route. Free-text corrections exist only on M17-S03, not on the 24 package screens (they always send `supersedesId: null`). A full browser restart loses the retry key | `SpecialtyApi.java`; `SpecialtyPackageScreen.tsx` for corrections | `tests/m17_client_safety.test.mjs`, `tests/m17_specialty_safety.browser.mjs`, `TypedRecordPgIntegrationTest`, `TypedRecordLocalChecks`, `JdbcTypedRecordLocalChecks` | Typed: the authority adapter. Free-text correction on package screens needs no outside input but changes clinical behaviour on a gated module, so it was listed, not built |
| Transitions | FW 111–113, FW 225–302 (A06, A08, A10, A11), finding M17-F14 | `start-treatment`, `followups`, `resolve`, `close`, `cancel` in SVC with version checks; SHARED-UI and LEGACY-UI call them | Named owner for a follow-up and reassignment; closing with unresolved owner results (C12) checks only M17's own follow-ups; the coordination session lifecycle does not exist | `SpecialtyStore.java`, a forward migration | `SpecialtyPgIntegrationTest`, `SpecialtyJwtHttpIntegrationTest` | Approved transition rules for sessions; owner results (M11, M16) for the close check |
| Printables | Cross-cutting case M17-C25 (FW 2480); M17-GATE-REPORTS in `registers/acceptance/modules/specialty-clinical-packages.json` | 48 M17 entries in the printable catalogue: `apps/web/app/ui/printables/catalog-spc.json` (22), `catalog-mat.json` (16), `catalog-ped.json` (10) | None is bound to M17 data. `apps/web/lib/print-bound/bindings.ts` has no specialty source (searched for "specialty"). They print as blank or sample forms | `apps/web/lib/print-bound/bindings.ts` | `tests/m17_specialty_web.test.mjs` (bound printables test covers other modules), `tests/print_bound_sources.test.mjs` | Approved template, signature and M31 document path per form |
| Role access | FW 150 (ten M17 permissions are a ceiling), each package's base roles | Ten permissions in `SpecialtyApplication.java` line 44; synthetic personas in `deploy/synthetic/PERSONAS.md`; navigation: `apps/web/lib/app-shell/role-nav.json` gives the four shared screens to R02 only | R06, R07 and R57 are proposed for P01, P02, P08, P11, P20 but have no M17 navigation. The 24 package screens are in no role's list in `role-nav.json`. No per-package or per-patient check: permission and facility scope only (finding M17-F04) | `role-nav.json` (not touched: another worker owns `lib/app-shell`); server checks in `SpecialtyStore.java` | `SpecialtyAdmissionTest`, `SpecialtyJwtHttpIntegrationTest` | A decision on role grants (the spec calls the roles "candidate only"); M33 assignment |
| English and French | Cross-cutting case M17-C19 (FW 2474); `AGENTS.md` | Both UI components carry full EN/FR dictionaries; group labels are bilingual in LEGACY-UI, DRAFT and READY | Before this session: status values and every server refusal were shown as raw English codes in both languages. Fixed (section 7). Still raw: package codes, purpose codes, link kinds and closure reason codes typed or shown as codes; pathway and closure labels come bilingual from configuration | `apps/web/lib/specialty/labels.ts` | `tests/m17_specialty_web.test.mjs` (new test: every service, proxy and client code has its own EN and FR text) | Human review of the French wording |
| States (loading, empty, signed out, forbidden, module off, offline, error, unknown outcome) | Cross-cutting cases M17-C15, C16, C20 (FW 2470–2475) | LEGACY-UI: loading, ready, signin, forbidden, dark (module off), error, empty, unknown outcome with exact retry. SHARED-UI: loading, ready, signin, forbidden, error | Before this session: a device that was offline showed "service unavailable". Fixed on the package screens (section 7). Still missing: SHARED-UI has no separate module-off or offline message of its own (it passes the code to the shared refusal component, which belongs to another worker); partial or capped list is not labelled; "local service down" and "internet down" are not told apart beyond the browser's offline flag | `SpecialtyWorkbench.tsx`, `SpecialtyPackageScreen.tsx` | `tests/m17_specialty_safety.browser.mjs` (forbidden state, stale response, retry) | None for the UI part |

## 6. Verification run in this session

Run from the worktree root. Nothing else was run: no Docker, Maven, web build, `local_ci.py` or browser program.

| Command | Result |
|---|---|
| `node --test tests/m17_typed_form.test.mjs tests/m17_client_safety.test.mjs tests/m17_specialty_web.test.mjs tests/m17_registry_native_import.test.mjs` before any change | 34 passed, 0 failed |
| The same four files plus `tests/module_alias_redirects.test.mjs tests/ops_gated_wiring.test.mjs` after the changes | 52 passed, 0 failed (4 of them are the new tests) |
| `python -m pytest -q tests/test_m17_commissioning_e1b2.py tests/test_m17_definition_migration_e1b.py tests/test_m17_install_contract_e1b3.py tests/test_m17_integration_gate.py tests/test_m17_registry_e1a.py tests/test_m17_typed_records_e1c2.py` | 107 passed, 5 failed, 1 skipped — the same before and after the changes |
| Global `tsc` 7.0.2, strict, on `apps/web/lib/specialty/typed-form.ts` and `labels.ts` | No errors |
| The same on the two edited `.tsx` files | No syntax errors. Type errors could not be judged: React types are not installed in this worktree (no `node_modules`) |

The 5 Python failures are a Windows checkout effect, not a defect in the registers: the tests compare bytes and SHA-256 digests, and this checkout has CRLF line endings (`core.autocrlf=true`; `git ls-files --eol` shows `i/lf w/crlf`). After normalising line endings all 20 draft digests match `index.json`. The failing tests are `test_all_artifacts_deterministic`, `test_index_digests`, `test_exact_artifacts`, `test_exact_drafts_refused`, `test_generated_sources_exact`. The skip is `test_m17_commissioning_e1b2.py` line 53, which needs `MEDICURIA_M17_DESIGN_SPEC`.

Not run, so not verified here: every Java test (`SpecialtyAdmissionTest`, `Issue71ModuleGateFilterTest`, `SpecialtyPgIntegrationTest`, `SpecialtyJwtHttpIntegrationTest`, `SpecialtyDefinitionMigrationPgTest`, `PackageInstallerPgIntegrationTest`, `TypedRecordPgIntegrationTest`, and the `*LocalChecks` classes); the browser programs `tests/m17_specialty_safety.browser.mjs`, `tests/m17_typed_fields.browser.mjs`, `tests/clinical_workstation_headings.browser.mjs`; the web build and its TypeScript check.

## 7. Changes made in this session

All are in the web client and its tests. No Java, SQL, register, deployment or shell file was changed. Nothing is activated, no package code is added, and every new path refuses when in doubt.

| File | Change |
|---|---|
| `apps/web/lib/specialty/typed-form.ts` | `encodeAnswers` refuses an unbound field always and, when given the server's access map, any field not marked allowed. New `maskAnswers` drops answers for unknown, unbound or not-allowed fields from a typed read. New `ownerChoices` turns an owner feed into choices for one reference field, or returns `undefined` (unavailable) when the feed is missing, oversized, malformed, duplicated or about another patient; only confirmed records the definition permits become choices. It calls no owner |
| `apps/web/lib/specialty/labels.ts` (new) | English and French text for the 13 state values of V100/V101 and for every refusal code of the service, the proxy route and the client. An unknown code stays visible |
| `apps/web/components/specialty/SpecialtyPackageScreen.tsx` | Uses the labels for refusals and states; adds an offline state with its own EN/FR message |
| `apps/web/components/specialty/SpecialtyWorkbench.tsx` | Uses the labels for refusals and states. The status filter options now carry an explicit `value`, so the filter still sends the code |
| `tests/m17_typed_form.test.mjs` | 3 new tests: unbound and access refusal, read masking, owner feed refusal cases |
| `tests/m17_specialty_web.test.mjs` | 1 new test: reads the codes out of the Java, proxy, client and SQL sources and requires distinct EN and FR text for each |

Open risk: the two `.tsx` edits were syntax-checked only. They need the web build and `tests/m17_specialty_safety.browser.mjs` (French status labels are longer than the codes; the 320 px no-overflow check has not been rerun).

## 8. Found but not built, and why

| Item | Why it was left |
|---|---|
| A real `PatientVerifier` calling M01 | Java cannot be compiled here; it needs a service token set up under `deploy/` (off limits); it changes behaviour of a module behind Issue #71; the contract is assigned to the integration lead |
| Typed record HTTP route and BFF route | Would expose a write path whose authority adapter does not exist; with `UNCOMMISSIONED` it could only ever refuse, and it cannot be compiled or tested here |
| Owner-read adapter in `specialty-core` | No record kinds and no proof contract to code against (section 4); would be guessing an API, which FW 2545 forbids |
| Corrections from the 24 package screens | Possible with the existing API, but it changes clinical recording on a gated module and could not be browser-tested here |
| Role navigation for R06, R07, R57 and the package screens | The files belong to another worker, and the roles are "candidate only" in the specification |
| Printable bindings for the 48 M17 forms | No approved template or signature path |
| An M17 OpenAPI contract | None exists in `contracts/openapi/` for the 17 existing routes (FW case M17-C28). It is pure documentation work and safe, but it needs the Java sources compiled and a parity test to be worth trusting; left for a session that can run Maven |
