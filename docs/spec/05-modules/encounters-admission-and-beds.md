# Encounters, admission and beds

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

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

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m04.wardRoundFrequencyHours` | Hours between nursing rounds, per ward | none (entered at installation) |
| `m04.wardFloor` | Floor of each ward | none (entered at installation) |
| `m04.wardWing` | Wing or block of each ward | none (entered at installation) |
| `m04.wardNumber` | Number of each ward | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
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

- Partly built. Facility code in clinical-core (ADT, beds, ward board, about 3,500 lines), 12 migrations, 2 contracts, one event-fed bed projection. The visit opener is proven in the first workflow.
- Acceptance: 0 of 50 items in `registers/acceptance/modules/encounters-admission-and-beds.json` are verified. Engineering accepted: no.

## Known gaps

- Admit, transfer and discharge have no executed end-to-end proof.
- Admission approval, transfer acceptance, placement privilege, placement consent and outcome confirmation are hardcoded second-person or blocking rules (see Settings).
- The ADT workflow contract has no success response schemas.

## Open decisions for the owner

- The job-roles decision (a ward manager never approves an admission they requested) and the inventory proposal (admission approval off by default) must be read together: confirm that "no separate approval step" is the default and "never self-approve" applies whenever the step is on.

## Traceability

| Item | Values |
|---|---|
| Module ID | M04 |
| File stem | encounters-admission-and-beds |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-m04-adt-workflow-v1.json, medicuria-m04-bed-occupancy-v1.json, medicuria-m040506-restricted-v1.json |
| Screens | M04-S01, M04-S02, M04-S03, M04-S04, M04-S05, M04-S06, M04-S07, M04-S08 |
| Requirement IDs (`registers/acceptance/specifications/encounters-admission-and-beds.json`) | M04-SPEC-LIFECYCLE, M04-UX-PERSONAS, M04-UX-WORKFLOW, M04-S01-FIELDS, M04-S01-ACTION, M04-S02-FIELDS, M04-S02-ACTION, M04-S03-FIELDS, M04-S03-ACTION, M04-S04-FIELDS, M04-S04-ACTION, M04-S05-FIELDS, M04-S05-ACTION, M04-S06-FIELDS, M04-S06-ACTION, M04-S07-FIELDS, M04-S07-ACTION, M04-S08-FIELDS, M04-S08-ACTION, M04-FLOW-W01, M04-FLOW-W02, M04-FLOW-W06, M04-PRINT-P08, M04-UX01, M04-UX02, M04-UX03, M04-UX04, M04-UX05, M04-UX06, M04-UX07, M04-UX08, M04-UX09, M04-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T05, PLATFORM-W06, PLATFORM-P08 |
| Other acceptance items (`registers/acceptance/modules/encounters-admission-and-beds.json`) | M04-LIFECYCLE, M04-GATE-FUNCTIONAL, M04-GATE-API, M04-GATE-DATABASE, M04-GATE-WEB, M04-GATE-NATIVE, M04-GATE-SECURITY, M04-GATE-RELIABILITY, M04-GATE-INTEGRATION, M04-GATE-REPORTS, M04-GATE-OPERATIONS, M04-GATE-CLINICAL |
