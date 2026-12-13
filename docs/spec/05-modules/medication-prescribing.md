# Medication prescribing

**State:** Gated by Issue #71. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Lets the doctor prescribe, checks the order against allergies, interactions and dose rules, and sends it straight to the pharmacy queue.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Doctor, Pharmacist.
- The department-head tick adds this module's approval powers for: Doctor, Pharmacist.
- Users named in the source architecture: Prescriber; authorized medication reviewer.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Medication worklist | `/workforce/prescriptions/medication-worklist` | Active orders, review-required flags, status, prescriber and fulfilment | Open medication order |
| Medication reconciliation | `/workforce/prescriptions/medication-reconciliation` | Reported, prescribed and external medications, source, last dose, discrepancies | Confirm reconciliation |
| Prescription editor | `/workforce/prescriptions/prescription-editor` | Drug and formulation, dose and unit, route, frequency, duration, indication, weight when required | Request safety assessment |
| Medication safety review | `/workforce/prescriptions/medication-safety-review` | Input freshness, allergy and interaction findings, missing facts, rule version, approved override fields | Authorize reviewed order |
| Medication order detail | `/workforce/prescriptions/medication-order-detail` | Signed prescription, safety revision, fulfilment, administrations, changes | Request order change |
| Medication hold and cancellation | `/workforce/prescriptions/medication-hold-and-cancellation` | Reason, effective time, pending dispensing, already released doses | Submit hold or cancellation |
| Medication reassessment queue | `/workforce/prescriptions/medication-reassessment-queue` | Changed inputs, affected active orders, priority and responsible prescriber | Reassess affected order |

## Main workflows

- Life cycle: draft → authorized → held/completed/discontinued; cancellation separate from fulfilment.
- Reconcile history, draft order, evaluate current safety inputs, review and authorize; hold/cancel and reassessment are explicit branches.
- Shortest real path (owner, 10 December): the doctor prescribes and the pharmacy sees it. No separate authorising person by default.
- Allergy, interaction and dose checks stay on. An override needs a reason.
- High-alert medicines keep an independent check by default; the owner is told before it is switched off.
- Cross-module journey led from here: Medication.
- Printed output owned here: prescription.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m08.ruleAndReleasePolicy` | Prescribing rule package and release policy | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| High-alert medicine order needs an independent check by a third person | `workflowRules.medication.high_alert_independent_check` | On | hardcoded | ISMP recommendation. Protects patients: tell the owner before switching off. |
| Medication reconciliation decided by someone other than the preparer | `workflowRules.medication.reconciliation_second_person` | Off | hardcoded | Single-clinician reconciliation is the norm. |

Refuses until configured (installation must supply a value):

- No prescribing rule package or evaluator: prescribing refused; formulary entry not active. The installation supplies: clinical: national formulary loaded through clinical content; rule package approved by the clinical content owner.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Stale allergy/order.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Gated by Issue #71. Medication (about 1,700 lines) and safety (about 950 lines) code, 8 migrations, contract with response schemas.
- Acceptance: 0 of 51 items in `registers/acceptance/modules/medication-prescribing.json` are verified. Engineering accepted: no.
- Issue #71: gated. Dark in production until the independent reviewer's reference is configured; on in the demo with a synthetic reference.

## Known gaps

- No recorded end-to-end proof that a prescription reaches the pharmacy queue.
- Needs real formulary and interaction content through Terminology and clinical content (Issue #71 input).
- Prescribing is refused until a rule package is active.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M08 |
| File stem | medication-prescribing |
| Issue #71 gate | `MEDICURIA_M08_ENABLED` and `MEDICURIA_M08_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | medicuria-m08-medication-v1.json |
| Screens | M08-S01, M08-S02, M08-S03, M08-S04, M08-S05, M08-S06, M08-S07 |
| Requirement IDs (`registers/acceptance/specifications/medication-prescribing.json`) | M08-SPEC-LIFECYCLE, M08-UX-PERSONAS, M08-UX-WORKFLOW, M08-S01-FIELDS, M08-S01-ACTION, M08-S02-FIELDS, M08-S02-ACTION, M08-S03-FIELDS, M08-S03-ACTION, M08-S04-FIELDS, M08-S04-ACTION, M08-S05-FIELDS, M08-S05-ACTION, M08-S06-FIELDS, M08-S06-ACTION, M08-S07-FIELDS, M08-S07-ACTION, M08-FLOW-W05, M08-PRINT-P06, M08-SAFETY-H02, M08-UX01, M08-UX02, M08-UX03, M08-UX04, M08-UX05, M08-UX06, M08-UX07, M08-UX08, M08-UX09, M08-UX10, M08-ARCH-001, M08-ARCH-002 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-T01, PLATFORM-W05, PLATFORM-P06 |
| Other acceptance items (`registers/acceptance/modules/medication-prescribing.json`) | M08-LIFECYCLE, M08-GATE-FUNCTIONAL, M08-GATE-API, M08-GATE-DATABASE, M08-GATE-WEB, M08-GATE-NATIVE, M08-GATE-SECURITY, M08-GATE-RELIABILITY, M08-GATE-INTEGRATION, M08-GATE-REPORTS, M08-GATE-OPERATIONS, M08-GATE-CLINICAL |
