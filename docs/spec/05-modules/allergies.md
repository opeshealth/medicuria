# Allergies

**Stage: 3 Checked.** A doctor or nurse can record a patient's allergies, or that there are none, correct them, and the prescriber and the pharmacist see them.  
**Next step to the following stage:** a triage nurse and a doctor of the hospital each record one invented patient's allergies on the demo without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes.

It runs only when its Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)). All modules: [module table](README.md). Step by step: [workflow page](../../workflows/04-consultation.md).

## What it is for

Records allergies and intolerances, keeps "not assessed", "no known allergies" and real allergies apart, and feeds the medicine safety checks.

## Who uses it

- Doctors and nurses record. Pharmacists and dietitians read and use them.
- Jobs with its pages in their menu: Dietitian, Doctor, Nurse, Pharmacist, Specialist doctor, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Choose the state: not assessed, no known allergies, or a list. "Not assessed" is never read as "no allergy".
- For each allergy enter the substance, the reaction and how serious it is. The substance comes from the hospital's published medicines, or is written in words.
- Reconciling the list confirms it is right today. A second person is off by default (`workflowRules.allergy.reconciliation_second_person`).
- A correction adds a new version. The earlier entry stays in the history.
- A change makes the system check the patient's open prescriptions again at once.
- After a merge, the allergies of both records are used.
- A record marked as sensitive asks for a reason before it opens.

## Screens

| Screen | Address |
|---|---|
| Allergy summary | `/workforce/allergies/allergy-summary` |
| Allergy entry | `/workforce/allergies/allergy-entry` |
| Allergy reconciliation | `/workforce/allergies/allergy-reconciliation` |
| Allergy detail and history | `/workforce/allergies/allergy-detail-and-history` |
| Allergy status correction | `/workforce/allergies/allergy-status-correction` |

## Settings

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m07.safetyConfig` | Allergy safety configuration: required safety information and accepted allergy names | the lists that come with Medicuria, until the hospital approves its own | on a page |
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

## Done when

- [ ] A nurse records an allergy, closes the page, opens it again and it is there.
- [ ] A nurse records "no known allergies"; a patient nobody asked still shows "not assessed".
- [ ] The doctor sees the allergy in the consultation, and prescribing a matching medicine asks for a written reason.
- [ ] The pharmacist sees the allergy on the same patient's prescription.
- [ ] The printed consultation paper shows the allergy.
- [ ] A cashier who tries to open the allergy pages is refused.
- [ ] The same work is done once in French.
- [ ] A nurse records an allergy on a phone without a cut-off field.

## Not built or not proven

- The words that match a medicine to an allergy wait for a pharmacist's review. An allergy written in words is compared with the medicine by name, also with a usual misspelling. When nothing matches, the prescriber reads beside it that it was not checked automatically and compares it (written 2 January 2027, not yet checked on the demo).
- Automatic tests use invented data; they are not hospital approval.

## For developers

| Item | Values |
|---|---|
| Module ID | M07 |
| File stem | allergies |
| Issue #71 gate | `MEDICURIA_M07_ENABLED` and `MEDICURIA_M07_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-m07-allergies-v1.json` |
