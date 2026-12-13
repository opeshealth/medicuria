# M09 Medication administration and dose records - requirement-to-code map (Issue #71 / #88)

**Status: docs only. Source-review gated. No administration, dose, bedside-check, omission, correction or witness behaviour was written, and none will be until Issue #71 carries a written, module-specific authorisation.** Companion to `M09_EVIDENCE_DOSSIER_2026-11-07.md` (forensic recovery, unchanged) and in the style of `M08_REQUIREMENT_CODE_MAP_2026-11-08.md`. Worker 6, re-verified on `main` `a32f028` on 2026-11-08. Nothing here creates a table, endpoint, screen, capability string, outbox event type or migration number for M09 (clinical-core V047-V049 and the M06 range V051-V054 stay unused by this PR).

## 1. Forensic recovery re-check
The 2026-11-07 dossier found no M09 implementation on any of 161 refs, in the baseline archive or in quarantined history. A fresh case-insensitive scan of `services/`, `apps/`, `contracts/`, `packages/` for `administration`, `administered`, `dose`, `barcode`, `witness`, `controlled medicine`, `infusion` (administrator and platform-administration hits discarded) and for the architecture entity names `patient_safety_state`, `safety_revision`, `ReleaseDecision`, `DoseRecord`, `dose_id` on `main` `a32f028` finds only neighbouring contexts:

| Path | Context | Relevance to M09 |
|---|---|---|
| `apps/web/app/documents/*`, `apps/web/app/ui/printables/catalog-nur.json`, `catalog-emr.json`, `catalog-blo.json`, `catalog-con.json` | Printable/document renderers and template catalogues (the group key `medAdministration`, headings "Administration", "Witness", "Dose and unit") | Layout and field-label catalogue only. The renderer states that values and units must come from a validated source; no data source exists. Not an administration record |
| `registers/hospital-document-template-catalog-v1.json` | P07 and DOC-M09-02..07 entries | Template metadata; clinical sign-off still required |
| `services/clinical-core/.../ObservationActions.java`, `ObservationPorts.java` | M06 measurements, device-source typing, policy hooks | Provides the vitals an infusion or side-effect record would cite; not a dose record |
| `contracts/openapi/medicuria-m39-fleet-v1.yaml`, `cell-lifecycle-core/.../Api.java` | `releaseDecision` is the M39 software-release decision | Unrelated to the pharmacy `ReleaseDecision`; name collision only |
| `services/nutrition-core/**` | M26 meal/diet service orders | Different domain; not reusable as a dose record |

Domain-code hits for M09: **0**. `patient_safety_state`, `DoseRecord`, `ReleaseDecision` (pharmacy) and `dose_id` appear only in the architecture document. Still unanswered for the integration lead: does any other repository, archive or chat checkpoint hold M09 source to recover and compare before authorisation?

## 2. Requirement extraction (authority v2.1)
Sources: section 3 and 4 tables (lines 66, 143), module table (line 326), safety ownership 22.1 (lines 376-383), dispense/administration protocol 22.2 (line 402), hazard H03/H04 (lines 410-411), entity table (line 528), API table (line 560); UIUX v1.1 section M09 (lines 607-619) and workflow W05 (line 1109); print register P07.

* Owned record: Medication administration and dose records. Lifecycle invariant: `due -> checked -> administered`, with `omitted / refused / held` branches; one effect per dose ID.
* Entity `DoseRecord` keyed `(tenant_id, dose_id) -> order`: at most one final administration effect; a correction is a separate record, never an overwrite.
* Administration "repeats the safety check using a unique dose_id" and "supports accountable manual documentation during approved downtime"; late entries carry provenance.
* `POST /medication-administrations`, capability `medication.administer`, dose ID and current-check precondition, event `MedicationAdministered`.
* Safety ownership: M09 is a named writer of `patient_safety_state`; the safety row is locked first (READ COMMITTED, lock order: safety rows by tenant/patient, then orders, then dose/release rows); `safety_revision` increases for administrations affecting interactions.
* Hazards: H01 wrong patient/action (identity and wristband/device checks), H03 duplicate dose (stable business IDs, response-loss and crash-position tests), H04 incorrect unit/dose (M30 versioned content, unit validation, pharmacist approval; "clinical content must be independently validated").
* Screens M09-S01 (MAR, layout B), S02 (bedside verification, X), S03 (administration recording, F), S04 (omitted/refused/held, F), S05 (correction, X). Printables P07, DOC-M09-02..07.

## 3. Requirement-to-existing-code map

| M09 need | Existing platform piece that an authorised build would REUSE (not duplicate) | Gap (nothing built) |
|---|---|---|
| Patient identity, merged-patient refusal | M01 `patient_master_index`, `PatientIdentityJdbc`; the `checkPatient` pattern in `DiagnosisJdbc` and `ObservationGovernanceJdbc` | M09 table and commands |
| Encounter link | M04 encounter and bed authority (V024); encounter ids are opaque in the encrypted case aggregate (`ClinicalCaseCore`) | validated encounter reference interface |
| The order a dose belongs to | M08 (no implementation; see its map). Architecture: `DoseRecord -> order` | the whole order model and its immutable approved unit semantics |
| Correct dose, unit and route | M30 `FormularyService` (approved entries, versions); M06 shows the pattern of a fail-closed `TerminologySource` port that refuses only when a source is configured | unit validation content, owned by the content owner; nothing invented |
| Allergy / current-safety check at bedside | M07 (no implementation) and the `patient_safety_state` registry of 22.1 (not built) | the entire shared guard; must come from an approved source |
| Pre-administration vitals and post-dose observations | M06 observations (`ObservationActions`, cursor timeline, typed provenance, quarantine and policy stores V050) | a read interface from M09; no clinical thresholds exist or are implied |
| Bedside barcode / wristband / device identity | M36 (gated; no implementation). M06 `ObservationPorts.DeviceSourceRegistry` is the only contract drafted, for observation devices | scanner contract, wristband identity attestation, clock quality |
| Duplicate-dose prevention (H03) | Pattern: idempotent command id with replay (`DiagnosisJdbc`, `ObservationGovernanceJdbc`), unique business id per effect, outbox in the same transaction | a `dose_id` unique effect row and its crash-position tests |
| Correction as a linked record | Pattern: supersede-not-overwrite (`DiagnosisJdbc`), correction lineage (`ObservationActions.correctionLineage`), append-only guard triggers (V025, V050) | the correction model and its witness rule |
| Witness / independent second person (controlled medicines, S05) | Maker-checker pattern: second person must differ (`NoteActions` co-sign, V007 registration review, V050 policy and quarantine) | which medicines require a witness is clinical policy, not code |
| Authority to administer | M05 `professional_authority_grants` (V046) and `SigningAuthorityGate` (fail-closed, empty registry); `ClinicalAccessPolicy` capability intersection of session and signed evidence | which privilege codes mean "may administer" is a hospital credentialing decision |
| Late entry / downtime documentation | Architecture 22.2 and break-glass rules; M38 offline-sync (`offline-sync-core`) for queued writes | provenance model, downtime procedure approved by clinical review |
| Scope isolation, RLS, audit | R-overlay pattern (R005, R045, R046, R050), `ScopedDbTransaction`, read audit V004, hash-chained events in `ClinicalCaseCore` | M09 policies |
| Events to pharmacy / nursing tasks | Transactional outbox and dispatcher (V026, R006), inbox consumer | M09 event types; M10 and M13 consumers |
| Screens M09-S01..S05 | routes registered at `/workforce/clinical/<ID>` (`route_registered_domain_adapter_missing`); the read workspace pattern in `LongitudinalReadWorkspace.tsx` | everything; no adapter exists |
| Printables P07, DOC-M09-02..07 | catalogue entries and renderers exist (section 1) | templates need clinical sign-off; no data source |

## 4. What is explicitly NOT done and why
Dose limits, unit rules, high-alert and controlled-medicine lists, witness requirements, late-entry windows, omission/refusal reason sets, escalation rules and the downtime procedure are clinical content or policy requiring named clinical approval. None is invented here. The same discipline used for M06 applies: build the fail-closed interface (policy store with maker-checker, no default values, refuse only when a source is configured) first, never embed the content.

## 5. What authorisation must supply
1. Independent reviewer confirmation of the recovery finding (section 1) and of the dependency contracts on M07, M08, M10, M13, M30 and M36 that M09 would rely on.
2. Written scope, content owner and approval path for the clinical content listed in section 4.
3. The hospital's administering-staff privilege codes for the M05 registry (V046), granted through its credentialing process, and the approved downtime and late-entry procedures.
4. A decision on whether `patient_safety_state` (architecture 22.1) is built first as shared platform work, since M07, M08, M09 and M13 all write to it; M09 must not create a private copy.

## 6. Proposed build order once authorised (not started)
(a) Shared safety-state lock and registry, (b) M08 order read interface, (c) `dose_id` effect table with append-only guard and R-overlay, idempotent administration command with outbox, (d) omission/refusal/hold branches, (e) linked correction with witness, (f) read workspace screens following the existing pattern, (g) printables after clinical sign-off. Each step ships with PostgreSQL 18.6 restricted-role tests including duplicate-dose response-loss and crash-position cases (H03).
