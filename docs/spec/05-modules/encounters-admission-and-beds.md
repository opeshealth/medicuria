# Encounters, admission and beds

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/09-inpatient-stay.md). All modules: [module table](README.md).

## Purpose

Opens visits, admits patients, assigns and moves beds, transfers between wards and discharges, with at most one patient per bed.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Receptionist, Ward manager.
- Users named in the source architecture: ADT officer; ward coordinator; clinician.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Encounter worklist | `/workforce/admissions/encounter-worklist` | Patient, type, department, clinician, status and start time | Open encounter |
| Encounter overview | `/workforce/admissions/encounter-overview` | Identity banner, active problems, care team, timeline, orders and disposition | Open clinical workspace |
| Admission assessment | `/workforce/admissions/admission-assessment` | Admission reason, clinician, ward, infection precautions, payer reference | Request admission |
| Bed board | `/workforce/admissions/bed-board` | Ward, bed, availability, cleaning, isolation constraints, reservation | Reserve eligible bed |
| Transfer coordination | `/workforce/admissions/transfer-coordination` | Current and destination location, handover, outstanding tasks, receiving acceptance | Confirm accepted transfer |
| Discharge planning | `/workforce/admissions/discharge-planning` | Readiness, medications, pending results, follow-up, instructions and responsible clinician | Submit discharge plan |
| Discharge authorization | `/workforce/admissions/discharge-authorization` | Approved plan, unresolved risks, discharge time, signature | Authorize discharge |

## Main workflows

- Life cycle: planned → active → discharge-planned → discharged; transfer subworkflow; at most one active occupant per bed.
- Create encounter, admit or assign, transfer with receiving acknowledgement, discharge plan then authorized discharge; never imply bed assignment on a failed reservation.
- A bed is never shown as assigned when the reservation failed.
- Emergency placement is never blocked by a missing consent or privilege record.
- A ward manager never approves an admission they requested (owner, 10 December); emergency admission has its own route.
- Cross-module journey led from here: Admission to discharge.
- Printed output owned here: discharge summary.

## Settings

Made from the settings register on 23 December 2026 (21 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m04.wardFloor` | Floor of each ward | none (entered by the hospital) | Yes |
| `m04.wardNumber` | Number of each ward | none (entered by the hospital) | Yes |
| `m04.wardRoundFrequencyHours` | Hours between nursing rounds, per ward | none (entered by the hospital) | Yes |
| `m04.wardWing` | Wing or block of each ward | none (entered by the hospital) | Yes |
| `m04.wards.cleanBeforeReuse` | A bed is cleaned before it is used again | On | Yes |
| `m04.wards.fastBreathing` | Fast breathing above (/min) | `24` | Yes |
| `m04.wards.fastPulse` | Fast pulse above (/min) | `110` | Yes |
| `m04.wards.feverTenthsC` | Fever from (tenths of °C, 380 = 38.0 °C) | `380` | Yes |
| `m04.wards.isolationWarning` | Warn when an infectious patient gets an ordinary bed | On | Yes |
| `m04.wards.leftListDays` | Days of ended stays shown on the ward Discharges page ("Left" card) | `30` | Yes |
| `m04.wards.lowSpo2` | Low oxygen below (%) | `94` | Yes |
| `m04.wards.roundHours` | Hours between nursing rounds | `4` | Yes |
| `m04.wards.slowPulse` | Slow pulse below (/min) | `50` | Yes |
| `m04.wards.taskLateMinutes` | A nursing task is late after (minutes) | `30` | Yes |
| `m04.wards.taskRules` | Ward task rules (overdue time, escalation, second-nurse check per task category) | `[]` | Yes |
| `workflowRules.admission.consent_required` | A bed is given only once consent to admission is recorded | Off | Yes |
| `workflowRules.admission.ward_grant_required` | Only staff named for a ward may place patients in it | Off | Yes |
| `workflowRules.discharge.payment_before_bed_release` | An unpaid inpatient's bed is freed only once the cashier is paid | On | Yes |
| `workflowRules.encounter.admission_second_person` | Another person must approve an admission | Off | Yes |
| `workflowRules.encounter.outcome_second_person` | Another person must confirm how a stay ended (discharge, death) | Off | Yes |
| `workflowRules.encounter.transfer_second_person` | Another person must accept a transfer to a ward | Off | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| An admission needs a separate approval step | `workflowRules.adt.admission_needs_approval` | Off | hardcoded | Shortest real path. When the step is on, the approver is never the requester (owner, 10 Dec: fixed). |
| Transfer accepted by someone other than the requester | `workflowRules.adt.transfer_acceptor_differs` | Off | hardcoded | Shortest real path. |
| Bed placement needs a ward privilege grant (role permission otherwise enough) | `workflowRules.adt.placement_needs_ward_privilege` | Off | hardcoded | Role permission is enough in most hospitals. |
| Bed placement needs a granted admission consent record | `workflowRules.adt.placement_needs_admission_consent` | Off | hardcoded | Record consent, do not block. Emergency placement is never blocked. |
| Discharge, left-against-advice, death or cancel outcome confirmed by a second person | `workflowRules.adt.outcome_needs_second_confirmation` | Off | hardcoded | Beds stay occupied otherwise. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: clinical-core. Contract: 6 files, 67 operations, 36 with a described answer.
- Acceptance: 0 of 53 items in `registers/acceptance/modules/encounters-admission-and-beds.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Admit, transfer and discharge have no executed end-to-end proof.

## Open decisions for the owner

- The job-roles decision (a ward manager never approves an admission they requested) and the inventory proposal (admission approval off by default) must be read together: confirm that "no separate approval step" is the default and "never self-approve" applies whenever the step is on.

## Traceability

| Item | Values |
|---|---|
| Module ID | M04 |
| File stem | encounters-admission-and-beds |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-death-confirmations-v1.json`, `medicuria-m04-adt-workflow-v1.json`, `medicuria-m04-bed-occupancy-v1.json`, `medicuria-m04-encounter-worklist-v1.json`, `medicuria-m04-transfer-details-v1.json`, `medicuria-m040506-restricted-v1.json` |
| Screens | M04-S01, M04-S02, M04-S03, M04-S04, M04-S05, M04-S06, M04-S07, M04-S08 |
| Requirement IDs (`registers/acceptance/specifications/encounters-admission-and-beds.json`) | M04-SPEC-LIFECYCLE, M04-UX-PERSONAS, M04-UX-WORKFLOW, M04-S01-FIELDS, M04-S01-ACTION, M04-S02-FIELDS, M04-S02-ACTION, M04-S03-FIELDS, M04-S03-ACTION, M04-S04-FIELDS, M04-S04-ACTION, M04-S05-FIELDS, M04-S05-ACTION, M04-S06-FIELDS, M04-S06-ACTION, M04-S07-FIELDS, M04-S07-ACTION, M04-S08-FIELDS, M04-S08-ACTION, M04-FLOW-W01, M04-FLOW-W02, M04-FLOW-W06, M04-PRINT-P08, M04-UX01, M04-UX02, M04-UX03, M04-UX04, M04-UX05, M04-UX06, M04-UX07, M04-UX08, M04-UX09, M04-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T05, PLATFORM-W06, PLATFORM-P08 |
| Other acceptance items (`registers/acceptance/modules/encounters-admission-and-beds.json`) | M04-LIFECYCLE, M04-GATE-FUNCTIONAL, M04-GATE-API, M04-GATE-DATABASE, M04-GATE-WEB, M04-GATE-NATIVE, M04-GATE-SECURITY, M04-GATE-RELIABILITY, M04-GATE-INTEGRATION, M04-GATE-REPORTS, M04-GATE-OPERATIONS, M04-GATE-CLINICAL |
