# Medication administration

**State:** Gated by Issue #71. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Shows the doses due on the ward, checks patient and medicine at the bedside, and records given, omitted, refused or held doses once each.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Nurse.
- Users named in the source architecture: Nurse; authorized administering clinician.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Medication administration record | `/workforce/medication-administration/medication-administration-record` | Due doses, actual times, status text, route, late and held markers | Open due dose |
| Bedside dose verification | `/workforce/medication-administration/bedside-dose-verification` | Patient identifiers, dose ID, medication, barcode result, route, current order and safety status | Confirm required checks |
| Administration recording | `/workforce/medication-administration/administration-recording` | Actual dose and unit, route, administration time, site, actor, witness when required | Record administration |
| Omitted refused or held dose | `/workforce/medication-administration/omitted-refused-or-held-dose` | Dose ID, outcome category, reason, clinical escalation and review time | Record non-administration |
| Administration correction | `/workforce/medication-administration/administration-correction` | Original record, proposed correction, reason, witness and audit history | Submit linked correction |

## Main workflows

- Life cycle: due → checked → administered; omitted/refused/held branches; one effect per dose ID.
- Select due dose, identify patient and medication, complete required checks, administer and document; omitted/refused/held are distinct outcomes.
- Most wards have no barcode scanners; a manual check records a reason and needs a witness only where the dose policy says so (high-alert, controlled).
- Printed output owned here: medication administration export.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m09.administrationPolicy` | Dose administration policy | none (entered at installation) |
| `m09.scanMaxAgeSeconds` | Maximum age of a bedside scan, in seconds | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A dose checked without a barcode scan always needs a witness | `workflowRules.emar.manual_check_needs_witness` | Off | hardcoded | Most wards have no scanners. Witness stays for flagged (high-alert, controlled) medicines; a reason is recorded. |
| Witness for orders carrying a policy flag | `eMAR policy witnessRequiredFlags` | High-alert and controlled | already a setting | Already in the dose policy; move to the settings screen. |
| Witness for a dose correction | `eMAR policy correctionWitnessRequired` | Off | already a setting | Already in the dose policy. |

Refuses until configured (installation must supply a value):

- No active dose administration policy: every dose is refused. The installation supplies: clinical: a starting template marked not approved; the medication safety lead approves it in the product.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Duplicate dose/dispense/payment.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Gated by Issue #71. Dose administration code (about 1,200 lines), 2 migrations, contract. The demo dose policy is a synthetic seed marked "not a clinical policy".
- Acceptance: 0 of 44 items in `registers/acceptance/modules/medication-administration.json` are verified. Engineering accepted: no.
- Issue #71: gated. Dark in production until the independent reviewer's reference is configured; on in the demo with a synthetic reference.

## Known gaps

- Needs a real dose policy approved in the product and a bedside device list (Issue #71 inputs).
- A manual check always needs a witness today (hardcoded; see Settings).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M09 |
| File stem | medication-administration |
| Issue #71 gate | `MEDICURIA_M09_ENABLED` and `MEDICURIA_M09_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | medicuria-m09-medication-administration-v1.json |
| Screens | M09-S01, M09-S02, M09-S03, M09-S04, M09-S05 |
| Requirement IDs (`registers/acceptance/specifications/medication-administration.json`) | M09-SPEC-LIFECYCLE, M09-UX-PERSONAS, M09-UX-WORKFLOW, M09-S01-FIELDS, M09-S01-ACTION, M09-S02-FIELDS, M09-S02-ACTION, M09-S03-FIELDS, M09-S03-ACTION, M09-S04-FIELDS, M09-S04-ACTION, M09-S05-FIELDS, M09-S05-ACTION, M09-FLOW-W05, M09-PRINT-P07, M09-SAFETY-H03, M09-UX01, M09-UX02, M09-UX03, M09-UX04, M09-UX05, M09-UX06, M09-UX07, M09-UX08, M09-UX09, M09-UX10, M09-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-P07, PLATFORM-H03 |
| Other acceptance items (`registers/acceptance/modules/medication-administration.json`) | M09-LIFECYCLE, M09-GATE-FUNCTIONAL, M09-GATE-API, M09-GATE-DATABASE, M09-GATE-WEB, M09-GATE-NATIVE, M09-GATE-SECURITY, M09-GATE-RELIABILITY, M09-GATE-INTEGRATION, M09-GATE-REPORTS, M09-GATE-OPERATIONS, M09-GATE-CLINICAL |
