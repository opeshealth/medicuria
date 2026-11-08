# M10 Nursing care plans, inpatient tasks and handovers - recovery refresh and requirement-to-code map (Issue #71 / #89 / #175)

**Status: still UNKNOWN, still review-gated. Docs only. No code, migration, API, screen, form, printable or clinical rule was written.**
Worker 7, second module. Base: `origin/main` `3f142b1a813b9b2009c01bb1e58eca5ea7052035`. Extends (does not replace) `M10_EVIDENCE_DOSSIER_2026-11-07.md` and `registers/mega600/M10.json`.

## 1. Authorization state (as read on 2026-11-08)
* Issue #71 is OPEN. Its latest comments (2026-11-07 20:15, 2026-11-08 01:31, 2026-11-08 01:57) state that the mega-assignment authorizes **source recovery and evidence collection only** and that an independently named human reviewer plus an integration-lead decision are still required before any build. No written, module-specific authorization for M10 exists. Therefore nothing clinical was implemented.
* `AGENTS.md` (2026-11-08 override) confirms the same rule for M07-M15, M17-M20, M36.

## 2. Forensic recovery refresh (reproducible)
Command: `python tools/mega600/recovery_scan.py --baseline 3f142b1 --out <scratch>.json` (scan output kept out of the tree; the committed `registers/mega600/recovery-scan.json` is the 3eb2894 baseline).
* Refs and history: 3372 distinct paths have ever existed on any ref (3215 at the previous baseline); 46 history-only paths overall across the 14 gated modules.
* M10 capability words (care plan, nursing care, nursing handover, inpatient task): **0 path-name matches, 0 history-only path matches, 0 archive-member matches, 0 domain-code hits**. Content hits: spec_or_record 13 (was 12), ui_or_catalog_reference 5.
* Same finding as before: no dedicated M10 implementation exists in this repository's object database. This is not proof that nothing was built on another machine, repository or chat checkpoint. **Question for the integration lead (unchanged): does any other repository, archive or checkpoint hold M10 source to compare before anything is authorized?**
* Near-miss that must not be mistaken for M10: `services/clinical-core/.../triage/TriageHandoverService.java` is the **M03 triage handover** (triage queue to receiving clinician). It is not a nursing shift handover and has no care plan, task or acknowledgement-by-receiver model for wards.

## 3. Requirement to existing-code map
Sources: architecture v2.1 module table (row M10, wave B, "planned -> assigned -> performed -> reviewed; handover acknowledged; overdue work visible"), UI/UX v1.1 M10 section (personas Nurse and ward lead; workflow "Assess, plan, assign, perform and review; handover is complete only after receiver acknowledgement"), `registers/canonical-screens.json`, `registers/screen-routes.json`, `registers/hospital-document-template-catalog-v1.json`.

| Requirement | Existing code that already covers it | Gap (nothing built) |
|---|---|---|
| Canonical routes `/workforce/clinical/M10-S01..S05` | Registered in `registers/screen-routes.json`; rendered by the shared `[screenId]/page.tsx` as the unintegrated placeholder (`UnintegratedScreen.tsx`) with status `route_registered_domain_adapter_missing` | Domain adapter, BFF and a real workbench |
| M10-S01 Ward nursing worklist (patients, assigned nurse, acuity, tasks, overdue care, precautions) | Patient identity and registry (M01, `PatientIdentityJdbc`, registry BFF); ward, bed and occupancy authority (M04, V024/R004, `BedOccupancyHttpHandler`, bed board); acuity source from triage (M03) | Nurse assignment model, task store, overdue computation, precaution flags source |
| M10-S02 Nursing care plan (needs, goals, interventions, frequency, responsible staff, review date; publish) | Encounter and note actions inside the encrypted `ClinicalCaseCore` aggregate (`EncounterActions`, `NoteActions`, `LongitudinalHttpHandler`, which has no production OIDC/DB wiring yet); append-only diagnoses (M05, V025/R005) as problem context | Care plan aggregate, versioned publish, goal and intervention vocabularies (clinical content decision) |
| M10-S03 Task execution (task, observations, completion or exception, time, escalation) | Typed observation provenance (M06); notification and escalation primitives (M37 delivery, escalation sweeps in operations-core) could carry overdue alerts | Task state machine planned -> assigned -> performed -> reviewed; exception reasons; linkage to M09 administration tasks (M09 is itself gated, no implementation exists) |
| M10-S04 Shift handover (patient summary, outstanding risks, tasks, receiver, acknowledgement; complete only after receiver acknowledgement) | Maker-checker and set-once acknowledgement patterns exist elsewhere (M16 referrals withdraw/escalations, operations-core `OperationWorkflow` maker-checker, M37 acknowledge by named recipient) | Handover record, receiver acknowledgement rule (receiver must differ from sender, shift-bound), summary content rules |
| M10-S05 Care plan review (progress, unmet goals, changes, approving nurse; approve revised plan) | Generic maker-checker and immutable audit in the shared platform | Revision lineage, reviewer role (ward lead) grant, review date scheduler |
| Lifecycle invariant and overdue visibility | Outbox and inbox consumers (clinical-core V021/V022/V026), dispatcher | Overdue clock, due-time authority, time-zone and shift calendar source (M24 roster is another module) |
| Identity, shift and grant admission | `WorkforceAdmission` pattern (operations-core) and clinical-core scope foundation (V001, R00x overlays), FORCE RLS runtime roles, signed-JWT controller test style | Clinical-core has no nursing permissions, and professional-registration evidence for nurses is not modelled |
| Printables DOC-M10-01..07 (admission assessment, care plan, shift handover, wound chart, falls prevention, pressure injury, intervention note) | Catalog templates exist as `BLANK_SPECIMEN_UNAPPROVED`; the shared print library renders blank specimens only | Data binding, language review (`pending-full-review`), clinical content approval for the assessment instruments |

## 4. Reusable platform pieces if and when M10 is authorized
Identity and shift admission, tenant/cell/facility/patient RLS, optimistic versions, transactional outbox with the existing dispatcher, immutable audit, maker-checker, M04 bed/ward authority, M01 patient scope, M37 escalation. The migration range for clinical-core must be re-fetched at that time; none is reserved for M10 now.

## 5. What authorization must settle before any build
1. Independent reviewer confirmation of this recovery finding (and an answer to the question in section 2).
2. A written, module-specific scope from the integration lead: which of S01-S05 and DOC-M10-01..07 are in scope, who owns clinical vocabularies for needs, goals and interventions, and which risk instruments (falls, pressure injury) the hospital approves. Clinical thresholds and scoring must come from the hospital's approved instruments and must not be invented in code.
3. Dependency decisions: whether task execution may link to M09 before M09 is cleared; whether `LongitudinalHttpHandler` gets production OIDC/DB wiring first (integration lead P03 work).

## 6. Register impact
`registers/mega600/M10.json` is unchanged: checkpoints 01-03 remain `verified_new`, 04 `partial` (reviewer decision pending), 05-30 `blocked`. This refresh adds evidence only and claims no further completion.
