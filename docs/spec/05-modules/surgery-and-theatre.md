# Surgery and theatre

**State:** Gated by Issue #71. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Books theatre, runs the pre-operative checks, records the procedure and anaesthesia, and hands the patient over to recovery.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Anaesthetist, Surgeon, Theatre nurse, Ward manager.
- The department-head tick adds this module's approval powers for: Surgeon.
- Users named in the source architecture: Surgeon; anesthetist; theatre nurse.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Theatre schedule | `/workforce/surgery/theatre-schedule` | Procedure, patient, team, room, readiness and time | Open theatre case |
| Surgical booking | `/workforce/surgery/surgical-booking` | Procedure, laterality, surgeon, resource needs and priority | Submit booking |
| Preoperative readiness | `/workforce/surgery/preoperative-readiness` | Identity, procedure, site, consent, investigations, equipment and required checklist | Confirm readiness review |
| Anesthesia assessment and record | `/workforce/surgery/anesthesia-assessment-and-record` | Assessment, approved monitoring fields, medications, times and clinician | Record anesthesia entry |
| Intraoperative record | `/workforce/surgery/intraoperative-record` | Procedure, team, counts, specimens, events and completion time | Record operative outcome |
| Recovery and handover | `/workforce/surgery/recovery-and-handover` | Recovery observations, approved discharge criteria, destination and receiver | Complete recovery handover |

## Main workflows

- Life cycle: proposed → booked → pre-op verified → in-procedure → recovery → completed; checklists and consent gates.
- Book, assess, verify consent and checklist, perform, recover and hand over; emergency exceptions require approved recording paths.
- The WHO surgical safety checklist phases and the instrument counts are fixed safety checks.
- Emergency surgery is never delayed by a consent exception approval.
- Cross-module journey led from here: Surgery.
- Printed output owned here: operative summary.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m14.config` | Theatre procedures, rooms, checklist and criteria | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| An emergency consent exception approved by a second person before surgery starts | `workflowRules.surgery.emergency_exception_second_approval_before_start` | Off (retrospective confirmation within a set number of hours) | hardcoded | Never delay emergency surgery. |

Refuses until configured (installation must supply a value):

- Theatre screens refuse until procedures, rooms and checklist are defined. The installation supplies: rooms and procedure list entered at installation; WHO checklist as starting template.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Gated by Issue #71. operations-core theatre code (about 730 lines), 6 migrations, a contract for recovery handover only. Thin.
- Acceptance: 0 of 45 items in `registers/acceptance/modules/surgery-and-theatre.json` are verified. Engineering accepted: no.
- Issue #71: gated. Dark in production until the independent reviewer's reference is configured; on in the demo with a synthetic reference.

## Known gaps

- Most routes have no contract.
- Theatre screens refuse until procedures, rooms and checklist are configured.
- Not checked in detail for go-live (Issue #71).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M14 |
| File stem | surgery-and-theatre |
| Issue #71 gate | `MEDICURIA_M14_ENABLED` and `MEDICURIA_M14_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | medicuria-m14-recovery-handover-v1.json |
| Screens | M14-S01, M14-S02, M14-S03, M14-S04, M14-S05, M14-S06 |
| Requirement IDs (`registers/acceptance/specifications/surgery-and-theatre.json`) | M14-SPEC-LIFECYCLE, M14-UX-PERSONAS, M14-UX-WORKFLOW, M14-S01-FIELDS, M14-S01-ACTION, M14-S02-FIELDS, M14-S02-ACTION, M14-S03-FIELDS, M14-S03-ACTION, M14-S04-FIELDS, M14-S04-ACTION, M14-S05-FIELDS, M14-S05-ACTION, M14-S06-FIELDS, M14-S06-ACTION, M14-FLOW-W10, M14-PRINT-P13, M14-UX01, M14-UX02, M14-UX03, M14-UX04, M14-UX05, M14-UX06, M14-UX07, M14-UX08, M14-UX09, M14-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W10, PLATFORM-P13 |
| Other acceptance items (`registers/acceptance/modules/surgery-and-theatre.json`) | M14-LIFECYCLE, M14-GATE-FUNCTIONAL, M14-GATE-API, M14-GATE-DATABASE, M14-GATE-WEB, M14-GATE-NATIVE, M14-GATE-SECURITY, M14-GATE-RELIABILITY, M14-GATE-INTEGRATION, M14-GATE-REPORTS, M14-GATE-OPERATIONS, M14-GATE-CLINICAL |
