# Allergies

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. Step by step: [workflow page](../../workflows/04-consultation.md). All modules: [module table](README.md).

## What it is for

Records allergies and intolerances, keeps "not assessed", "no known allergies" and real allergies apart, and feeds the medicine safety checks.

## Who uses it

- Doctors and nurses record. Pharmacists and dietitians read and use them.
- Jobs with its pages in their menu: Dietitian, Doctor, Nurse, Pharmacist, Specialist doctor, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Choose the state: not assessed, no known allergies, or a list. "Not assessed" is never read as "no allergy".
- For each allergy enter the substance, the reaction and how serious it is.
- Reconciling the list confirms it is right today. A second person is off by default (`workflowRules.allergy.reconciliation_second_person`).
- After a merge, the allergies of both records are used.
- A record marked as sensitive asks for a reason before it opens.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Allergy summary | `/workforce/allergies/allergy-summary` | Assessment status, substances, reactions, severity, verification, source and latest review | Start reconciliation |
| Allergy entry | `/workforce/allergies/allergy-entry` | Terminology system and code, substance, reaction, severity, onset, source and verification | Record allergy |
| Allergy reconciliation | `/workforce/allergies/allergy-reconciliation` | Existing and incoming entries, duplicates, discrepancies, reviewed source | Confirm reconciliation |
| Allergy detail and history | `/workforce/allergies/allergy-detail-and-history` | Clinical and verification status, prior revisions, author and reason | Request status correction |
| Allergy status correction | `/workforce/allergies/allergy-status-correction` | Existing status, proposed status, entered-in-error reason and source | Submit correction |

## Settings

2 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m07.safetyConfig` | Allergy safety configuration | none (the hospital enters it) | on a page |
| `workflowRules.allergy.reconciliation_second_person` | Another person must confirm an allergy reconciliation | off | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. Contract: 1 file, 15 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (10, in the database of clinical-core, schema `m07_nutrition_delivery`, `public`): `allergy_*`, `m07_*`, `m07_nutrition_delivery.*`, `m04_nutrition_context_events`.
- Sends: allergy list to M26, through the worker m07-nutrition-delivery.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Prescribing (M08), dispensing (M13) and giving medicines (M09) check against this list.
- The kitchen (M26) checks trays against it. Theatre and the emergency room show it.

## Not built or not proven

- A new hospital must approve the list of safety inputs and the accepted allergy names on the first-day clinical set-up page. Until then an allergy cannot be recorded.
- None of the 42 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M07 |
| File stem | allergies |
| Issue #71 gate | `MEDICURIA_M07_ENABLED` and `MEDICURIA_M07_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m07-allergies-v1.json` |
| Screens | M07-S01, M07-S02, M07-S03, M07-S04, M07-S05 |
| Requirement IDs (`registers/acceptance/specifications/allergies.json`) | M07-SPEC-LIFECYCLE, M07-UX-PERSONAS, M07-UX-WORKFLOW, M07-S01-FIELDS, M07-S01-ACTION, M07-S02-FIELDS, M07-S02-ACTION, M07-S03-FIELDS, M07-S03-ACTION, M07-S04-FIELDS, M07-S04-ACTION, M07-S05-FIELDS, M07-S05-ACTION, M07-SAFETY-H02, M07-UX01, M07-UX02, M07-UX03, M07-UX04, M07-UX05, M07-UX06, M07-UX07, M07-UX08, M07-UX09, M07-UX10, M07-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-H02 |
| Other acceptance items (`registers/acceptance/modules/allergies.json`) | M07-LIFECYCLE, M07-GATE-FUNCTIONAL, M07-GATE-API, M07-GATE-DATABASE, M07-GATE-WEB, M07-GATE-NATIVE, M07-GATE-SECURITY, M07-GATE-RELIABILITY, M07-GATE-INTEGRATION, M07-GATE-REPORTS, M07-GATE-OPERATIONS, M07-GATE-CLINICAL |
