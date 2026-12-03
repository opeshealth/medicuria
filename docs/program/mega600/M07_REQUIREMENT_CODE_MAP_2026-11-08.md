# M07 Allergies, intolerances and reconciliation - forensic re-check and requirement-to-code map (Issue #71 / #86)

**Status: docs only. Source-review gated. No allergy, intolerance, reaction or reconciliation behaviour was written - no table, endpoint, screen, capability string or migration number - and none will be until Issue #71 carries a written, module-specific authorisation.** Companion to `M07_EVIDENCE_DOSSIER_2026-11-07.md` (forensic recovery, unchanged) and `registers/mega600/M07.json` (unchanged: 3 of 30 verified, 26 blocked). Re-verified on `main` `a32f028` on 2026-11-08 by Worker 4. No clinical-core migration number or runtime-authority overlay is consumed.

## 1. Authorisation status
Issue #71 comments (owner, no later written authorisation present as of this check): source recovery and evidence collection only; an independently named human reviewer must examine the exact main/history and then the integration lead must record a module-specific gap and authorisation; "report actual anchor files, branches, tests, UI, gaps, reviewer identity and dated approval; do not invent human signoff". No reviewer identity or dated approval for M07 exists in the repository or the issue. This document is therefore evidence for that reviewer, not an approval.

## 2. Forensic recovery re-check (fresh, on `a32f028`)
* `git log --all --name-only` over 247 remote branches plus local refs, filtered case-insensitively for `allerg`, `intoler`, `m07`: the only paths that have ever existed are the dossier and the register of this module. No allergy source file exists, or ever existed, on any ref in this object database.
* Case-insensitive content search of `services/`, `apps/`, `contracts/`, `packages/` for `allerg*`: no dedicated allergy service, migration, controller, screen component or test. Hits are consumers or text only (table below). `apps/web/app/ui/catalog/*`, `apps/web/app/documents/DocumentRenderer.tsx` and `apps/web/app/ui/printables/catalog-*.json` contain static preview/printable catalogue text, not an adapter.
* Same limit as the 2026-11-07 dossier: this proves absence only from this repository's object database. **Open question for the integration lead:** does any other repository, archive, machine or chat checkpoint hold M07 source to recover and compare before anything is authorised?

| Path | Context | What it actually is |
| --- | --- | --- |
| `services/clinical-core/.../triage/TriageAssessmentService.recordAllergyReviewEvidence`, `TriageAuthenticatedCommandGateway` (`ALLERGY_REVIEW_REFERENCE`) | M03 triage | Stores an opaque `allergyReviewRef` (max 128 chars) as case metadata in stage ASSESSING. It is evidence that a review happened, not an allergy record, and not a link to an M07 object |
| `services/nutrition-core/db/migration/V001__m26_nutrition_core.sql` (`allergy_snapshots`, `consumed_events` kind `ALLERGY`), `Api.feedAllergies` (`PUT /feed/patients/{patientRef}/allergies`), `Safety`, `Domain` block rules, `contracts/openapi/medicuria-m26-nutrition-v1.yaml` (`AllergyFeed`) | M26 | **The only concrete consumer contract for an allergy authority.** Read projection keyed by an upstream opaque patient reference: `sourceEventId`, `sourceVersion >= 1` (stale versions refused), `allergenCodes[<=64]`, `verifiedAt`; empty list = verified no-known-allergies, no snapshot = UNKNOWN; DB check `no_known_allergies = (cardinality(allergen_codes) = 0)`. M26 blocks a diet with `ALLERGY_UNKNOWN`, `ALLERGY_OUTDATED` (max age 24 h, configurable 1-72), `ALLERGY_CHANGED`, `ALLERGEN_CONFLICT`. It states it "is not an allergy authority" |
| analytics, fleet, hr, offline, reliability `Platform.java`/`Domain.java`, content `Platform.java`, operations `NotificationTemplates.java` | M28, M39, M24, M38, M40, M30, M37 | Keyword occurrences in unrelated platform code or sample text; not inspected for behaviour beyond confirming none is an allergy store |

## 3. Requirement-to-existing-code map
Spec (authority v2.1, `registers/canonical-modules.json`): owned record "Allergies, intolerances and reconciliation"; owner "Allergy management / core - wave A"; lifecycle invariant "unassessed -> assessed; item statuses independently tracked; no unknown-to-negative inference"; dependency hints M01, M05, M30. Screens M07-S01..S05 are registered at `/workforce/clinical/<ID>` as `route_registered_domain_adapter_missing`; documents DOC-M07-01..05 exist as catalogue entries only.

| M07 need | Existing platform piece an authorised build would REUSE (not duplicate) | Gap (nothing built) |
| --- | --- | --- |
| Patient identity, merged-patient refusal | M01 `patient_master_index`, `PatientIdentityJdbc`; `checkPatient` pattern in `DiagnosisJdbc`/`BedOccupancyJdbc` | M07 tables and commands |
| Per-patient assessment state (unassessed / assessed) and "no unknown-to-negative inference" | M26 already encodes the same distinction on the consumer side (no snapshot = UNKNOWN; empty list only from an explicit verified feed) | The authority that emits the verified feed; an explicit "assessed, none known" act distinct from absence of rows |
| Independent item statuses (active, resolved, refuted, entered-in-error), allergy vs intolerance, reaction detail, severity, criticality | pattern: append-only, supersede-not-overwrite rows with immutable guards (M05 `encounter_diagnoses` V025, M01 identity lifecycle V023, `bed_assignments` V024) | The vocabulary and status set are clinical content; they must come from the content owner (M30 terminology) and an approved source, never be invented here |
| Substance / reaction coding | M30 clinical content (terminology, versioned, maker-checker) | Read-only consumer interface; mapping to the 64-code `Code` shape M26 accepts |
| Encounter / documentation link | M04 encounter ids are opaque in the encrypted case aggregate; M05 notes carry `evidence_note_ref` | Validated encounter reference through the `EncounterAdmissionGateway`-style seam (PR #223) once the production loader exists |
| Reconciliation at admission/transfer/discharge (S03) | M04 transfer and discharge workflow (aggregate), M04 outcomes (PR #223) as trigger points | Reconciliation lifecycle and who may complete it (hospital policy) |
| Alert to downstream (M08 prescribing, M26 diet, M10 nursing) | Transactional outbox V002/V026 dispatcher + idempotent inbox consumer (`BedStateProjectionConsumer` in PR #223 is the pattern); M26 `consumed_events` for exactly-once | Event schema; must carry `sourceVersion` monotonic per patient so M26's stale-version refusal works |
| Correction with provenance (S05, DOC-M07-04) | M01 correction lineage, M05 append-only corrections | Correction semantics for allergies |
| Authority to record / correct | M05 `professional_authority_grants` (V046) and fail-closed `SigningAuthorityGate`; maker-checker (note co-sign, registration review V007) | Which privileges may record or retract an allergy is a hospital credentialing decision |
| Scope, RLS, audit | R-overlay pattern (R004/R005), `ScopedDbTransaction`, read audit V004, hash-linked audit | M07 policies |
| Screens M07-S01..S05, printables DOC-M07-01..05 | Canonical routes already registered; EN/FR workbench patterns (`BedBoard`, `DiagnosisWorkbench`) | Everything; no adapter; printable content needs clinical sign-off |

## 4. Interface findings the reviewer should rule on before any authorisation
1. **Item-level status does not survive the M26 feed.** `AllergyFeed` carries only a flat `allergenCodes` list. Intolerance vs allergy, refuted and entered-in-error items would have to be filtered by the producer before emitting; whether a refuted allergy is removed or kept (and how M26 should treat an intolerance) is a clinical decision, not a code decision.
2. **Unknown must never become negative.** The only safe producer rule is: emit an empty list only from an explicit, attributed "assessed, none known" act; emit nothing otherwise. The spec invariant and M26's `nka_matches_list` check agree; an authorised build needs a test for exactly this.
3. **Versioning.** M26 refuses stale `sourceVersion`; M07 must therefore keep a monotonic per-patient version, including across corrections, or M26 will block deliveries after a correction.
4. **M03 `allergyReviewRef` is opaque.** Whether it should become a validated reference to an M07 assessment is an open design question; today it is free evidence text.
5. **High-risk boundary.** Any downstream use for medication or diet safety (M08, M13, M26) turns M07 into a safety-critical source; this is why Issue #71 gates it.

## 5. What is explicitly NOT done and why
Allergen lists, severity scales, cross-reactivity rules, default "no known allergies" behaviour, reaction vocabularies and alert thresholds are clinical content requiring named clinical approval. None is invented here. Nothing in this PR adds code, schema, contracts, screens or capability strings for M07.

## 6. What authorisation must supply
1. Reviewer identity and dated confirmation of sections 2-4 and of the M26 consumer contract.
2. Written scope for M07 in Issue #71, a content owner and approval path for vocabularies and status semantics, and the M30 mapping.
3. The hospital's decision on who may record, correct and reconcile allergies (M05 registry privilege codes, V046).
4. An explicit allocation of clinical-core migration and overlay numbers for M07 if a build is authorised.
