# M08 Medication prescribing and reconciliation - requirement-to-code map (Issue #71 / #87)

**Status: docs only. Source-review gated. No ordering, dosing, reconciliation, interaction or administration behaviour was written, and none will be until Issue #71 carries a written, module-specific authorisation.** Companion to `M08_EVIDENCE_DOSSIER_2026-11-07.md` (forensic recovery, unchanged). Re-verified on `main` `3f142b1` on 2026-11-08.

## 1. Forensic recovery re-check
The 2026-11-07 dossier found no M08 implementation on any of 161 refs, in the baseline archive or in quarantined history. A fresh case-insensitive scan of `services/`, `apps/`, `contracts/` for `medication`, `prescri*`, `formulary`, `allerg*` on `main` `3f142b1` finds only neighbouring contexts:

| Path | Context | Relevance to M08 |
|---|---|---|
| `services/clinical-content-core/.../FormularyService.java`, `V001__m30_clinical_content.sql` | M30 formulary entries (versioned, submit/decide maker-checker) | Reference content an M08 prescription would cite; not a prescription. The clinical meaning of any entry is the content owner's, not this repository's |
| `services/nutrition-core/**` | M26 nutrition-service orders use the verb `prescribe` (`m26:order_prescribe`) for dietary/nutrition orders | Different domain (M26); not a medication prescription and not reusable as one |
| `services/clinical-core/.../triage/*`, `security/ClinicalAccessPolicy.java` | M03 triage text mentions; access policy generic | The capability check pattern is reusable |
| analytics/fleet/hr `Platform.java` | keyword occurrences in unrelated platform code (matched by the scan, not inspected for behaviour) | none known |

Still unanswered for the integration lead: does any other repository, archive or chat checkpoint hold M08 source to recover and compare before authorisation?

## 2. Requirement-to-existing-code map
Spec (authority v2.1): owned record "Medication prescribing and reconciliation"; lifecycle invariant "draft -> authorized -> held/completed/discontinued; cancellation separate from fulfilment"; dependency hints M01, M04, M05, M07 (allergies), M13 (pharmacy), M30 (formulary/terminology).

| M08 need | Existing platform piece that an authorised build would REUSE (not duplicate) | Gap (nothing built) |
|---|---|---|
| Patient identity / merged-patient refusal | M01 `patient_master_index`, `PatientIdentityJdbc`; the M05 pattern `checkPatient` in `DiagnosisJdbc` | M08 table and commands |
| Encounter link | M04 encounter/bed authority (V024); encounter ids are opaque in the encrypted case aggregate (`ClinicalCaseCore`) | validated encounter reference interface |
| Indication / clinical context | M05 `encounter_diagnoses` (V025, append-only, `evidence_note_ref`) | M08 -> diagnosis link |
| Allergy / contraindication checking | M07 (no implementation; dossier M07) | the whole safety check; must come from an approved source, never invented |
| Formulary and product identity | M30 `FormularyService` (approved entries, versions) | read-only consumer interface; terminology mapping |
| Signing authority of a prescriber | M05 `professional_authority_grants` (V046) and `SigningAuthorityGate` (fail-closed, empty registry) | which privilege codes mean "may prescribe" is a hospital credentialing decision |
| State machine, optimistic version | pattern in `NoteActions` / `DiagnosisJdbc` (idempotent command id, immutable rows, supersede not overwrite, outbox in same transaction) | the lifecycle in the spec |
| Maker-checker / independent check (P06, DOC-M08-06) | note review/co-sign (`NoteActions`), registration review (V007) | high-alert list is a clinical policy, not code |
| Scope isolation, RLS, audit | R-overlay pattern (R005/R045/R046), `ScopedDbTransaction`, read audit V004 | M08 policies |
| Dispense / fulfilment hand-off | M13 pharmacy (no implementation) | event contract |
| Screens M08-S01..S07 | routes registered at `/workforce/clinical/<ID>` (`route_registered_domain_adapter_missing`) | everything; no adapter exists |
| Printables P06, DOC-M08-02..08 | hospital document catalogue entries only | templates need clinical sign-off |

## 3. What is explicitly NOT done and why
Dose limits, interaction rules, renal/weight adjustment, high-alert lists, therapeutic duplication, and any default order sets are clinical content requiring named clinical approval. None is invented. Nothing in this PR creates a table, endpoint, screen, capability string or migration number for M08 (clinical-core V047-V049 stay reserved and unused).

## 4. What authorisation must supply
1. Reviewer confirmation of section 1 and of the M07 and M30 contracts it will rely on.
2. Written scope, content owner and approval path for dosing/interaction/high-alert content.
3. The hospital's prescriber privilege codes for the M05 registry (V046), granted through its credentialing process.
