# M14 Surgery, theatre, anesthesia and recovery - source recovery and requirements mapping (2026-11-08)

**Status: source-UNKNOWN (Issue #71). This is a dossier, NOT module completion.** No code, migration, API, screen, form or printable was written. No surgical or anaesthesia workflow is implemented; that needs documented Issue #71 authorization. Refreshes (does not replace) `docs/program/mega600/M14_EVIDENCE_DOSSIER_2026-11-07.md` and `registers/mega600/M14.json`.
Re-scanned against `origin/main` `eb4f99ae15ec1c7fda53d0d944673f25d34e32af` (160 remote branches visible at scan time).

## 1. Requirements (authority)
* Architecture v2.1 module table, line 331: M14 Surgery, theatre, anesthesia and recovery; owner Perioperative care; wave B; lifecycle `proposed -> booked -> pre-op verified -> in-procedure -> recovery -> completed; checklists and consent gates`. Line 635: wave B is activated only after specialist validation; theatre is not bundled into an unreviewed pilot.
* UI/UX v1.1 (section "M14", ~line 685): personas surgeon, anesthetist, theatre nurse; icon Scissors; 6 screens; workflow "Book, assess, verify consent and checklist, perform, recover and hand over; emergency exceptions require approved recording paths". Cross-module workflow W10 (line 1114): M14-S02 -> S01 -> S03 -> S04/S05 -> S06; missing consent/checklist uses an approved emergency exception or blocks; a cancelled case preserves preparation records.

| Screen | Name | Layout | Inputs | Primary action |
|---|---|---|---|---|
| M14-S01 | Theatre schedule | B | procedure, patient, team, room, readiness, time | Open theatre case |
| M14-S02 | Surgical booking | F | procedure, laterality, surgeon, resource needs, priority | Submit booking |
| M14-S03 | Preoperative readiness | X | identity, procedure, site, consent, investigations, equipment, required checklist | Confirm readiness review |
| M14-S04 | Anesthesia assessment and record | F | assessment, approved monitoring fields, medications, times, clinician | Record anesthesia entry |
| M14-S05 | Intraoperative record | F | procedure, team, counts, specimens, events, completion time | Record operative outcome |
| M14-S06 | Recovery and handover | X | recovery observations, approved discharge criteria, destination, receiver | Complete recovery handover |

## 2. What exists on main (the only M14 traces)
| Trace | Location | Nature |
|---|---|---|
| Canonical module/screen registers | `registers/canonical-modules.json`, `registers/canonical-screens.json` (M14-S01..S06) | spec only |
| Screen routes | `registers/screen-routes.json`: all six `/workforce/clinical/M14-S0n`, status `route_registered_domain_adapter_missing`, `clinical_accepted:false`, `clinical_commands_enabled:false` | route shell, no domain adapter |
| Printable catalog | `apps/web/app/ui/printables/catalog-sur.json` (domain SUR, module M14, includes P13 Operative summary), also `catalog-con/opd/spc.json` mention surgery; `print-profiles.ts`, `PrintablePreview.tsx` | blank print templates only |
| Document field library | `registers/hospital-document-template-catalog-v1.json`, `registers/hospital-document-field-library.json`, `apps/web/app/documents/document-runtime.mjs` (`surgicalChecklist_1..3`, `anesthesia_4..5` column sets) | form layouts, no persistence |
| Offline contract gate | `packages/offline-device-sdk/tests/*`, `services/offline-sync-core/.../OfflinePgIntegrationTest.java` | `surgery.plan` is asserted to be REJECTED (`no_offline_contract`): fail-closed, correct behaviour |
| Cross-module consumer | `services/nutrition-core` test: fasting feed with reason `SURGERY` | a neighbour (M-nutrition) accepts a fasting reason string; it is not an M14 integration |
| Prior dossier + register | `docs/program/mega600/M14_EVIDENCE_DOSSIER_2026-11-07.md`, `registers/mega600/M14.json`, `tools/mega600/recovery_scan.py` | evidence (3 of 30 checkpoints verified) |
| Other registers | ownership, module-status/evidence matrices, reconciliation inventories, ui prototype contracts | status bookkeeping |

Document templates mapped (DOC-M14-01..09 incl. P13): consent, pre-op assessment, safety phase checklist, anaesthesia assessment/plan, anaesthetic record, operative summary, recovery handover, implant/device traceability, specimen transfer.

## 3. Branch / commit / history trace
* Commits mentioning M14 or surgery: `7e641d7 docs(m14): forensic source recovery dossier ...` (branch `work/claude-mega-m14-2026-11-07`, docs only) and `ec2dd01 feat(print): add 18 Surgery theatre and anesthesia document forms` (print templates; reachable from main). No commit adds a service, SQL migration, OpenAPI contract or screen component for M14.
* `git ls-tree` of main: only two paths contain "m14" (the dossier and its register); no path contains surg/theatre/anesth.
* Result matches the 2026-11-07 scan (0 domain-code hits across 161 refs). No new evidence of a lost implementation. This does not prove none exists elsewhere (other repositories, local machines, chat checkpoints).

## 4. Exists vs missing
Exists: spec, 6 registered route shells (commands disabled), print/form templates, fail-closed offline gate.
Missing (all of it, none authorized to build): booking and theatre schedule persistence; case lifecycle state machine; pre-op readiness (identity/site/consent verification, checklist phases incl. sign-in/time-out/sign-out content as defined by the hospital); anaesthesia assessment and record; intraoperative record (counts, specimens, events); recovery and handover; implant/device traceability; specimen transfer; emergency-exception recording path; EN/FR screens and forms wired to a domain API; RLS-scoped tables, audit/outbox, OpenAPI contract, tests.

## 5. Dependencies and external inputs (do not invent)
Neighbours named by architecture/prior dossier: M01 (patient), M04, M05, M08, M09, M15; consent (legal), checklist content, anaesthesia monitoring field set, discharge/recovery criteria and counts policy are clinical/institutional content that must be supplied by a clinical authority (UI/UX uses the words "approved"). Nothing in this dossier proposes thresholds or checklist items.

## 6. Questions for the integration lead
1. Does any other repository/archive/chat checkpoint hold M14 source to recover and compare first?
2. Who is the independent human reviewer for Issue #71, and is module-specific build authorization granted?
3. Which institution-approved WHO-style checklist, consent and anaesthesia field set will be the content source?

## 7. Bottom line
M14 remains **unbuilt in this repository beyond route shells and templates**; a dossier is not module completion and no readiness is claimed.
