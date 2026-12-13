# Allergies

**State:** Gated by Issue #71. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Records allergies and intolerances, keeps "not assessed", "no known allergies" and real allergies apart, and feeds the medication safety checks.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Doctor, Nurse.
- Users named in the source architecture: Clinician; authorized nurse; pharmacist reviewer.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Allergy summary | `/workforce/allergies/allergy-summary` | Assessment status, substances, reactions, severity, verification, source and latest review | Start reconciliation |
| Allergy entry | `/workforce/allergies/allergy-entry` | Terminology system and code, substance, reaction, severity, onset, source and verification | Record allergy |
| Allergy reconciliation | `/workforce/allergies/allergy-reconciliation` | Existing and incoming entries, duplicates, discrepancies, reviewed source | Confirm reconciliation |
| Allergy detail and history | `/workforce/allergies/allergy-detail-and-history` | Clinical and verification status, prior revisions, author and reason | Request status correction |
| Allergy status correction | `/workforce/allergies/allergy-status-correction` | Existing status, proposed status, entered-in-error reason and source | Submit correction |

## Main workflows

- Life cycle: unassessed → assessed; item statuses independently tracked; no unknown-to-negative inference.
- Distinguish not assessed, patient reports none, and known allergies; review each entry and source; reconcile through authoritative commands.
- An unknown allergy state is never read as "no allergy".

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m07.safetyConfig` | Allergy safety configuration | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| Allergy reconciliation confirmed by a second person | `workflowRules.allergy.reconciliation_second_person` | Off | hardcoded | Single-clinician reconciliation is the norm. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Stale allergy/order.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Gated by Issue #71. Allergy code (about 1,000 lines), 4 migrations, contract (1 of 13 operations has a response schema).
- Acceptance: 0 of 42 items in `registers/acceptance/modules/allergies.json` are verified. Engineering accepted: no.
- Issue #71: gated. Dark in production until the independent reviewer's reference is configured; on in the demo with a synthetic reference.

## Known gaps

- Needs allergy terminology and severity lists approved by the hospital's clinical governance (Issue #71 input).
- Reconciliation needs a second person today (see Settings).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M07 |
| File stem | allergies |
| Issue #71 gate | `MEDICURIA_M07_ENABLED` and `MEDICURIA_M07_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | medicuria-m07-allergies-v1.json |
| Screens | M07-S01, M07-S02, M07-S03, M07-S04, M07-S05 |
| Requirement IDs (`registers/acceptance/specifications/allergies.json`) | M07-SPEC-LIFECYCLE, M07-UX-PERSONAS, M07-UX-WORKFLOW, M07-S01-FIELDS, M07-S01-ACTION, M07-S02-FIELDS, M07-S02-ACTION, M07-S03-FIELDS, M07-S03-ACTION, M07-S04-FIELDS, M07-S04-ACTION, M07-S05-FIELDS, M07-S05-ACTION, M07-SAFETY-H02, M07-UX01, M07-UX02, M07-UX03, M07-UX04, M07-UX05, M07-UX06, M07-UX07, M07-UX08, M07-UX09, M07-UX10, M07-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-H02 |
| Other acceptance items (`registers/acceptance/modules/allergies.json`) | M07-LIFECYCLE, M07-GATE-FUNCTIONAL, M07-GATE-API, M07-GATE-DATABASE, M07-GATE-WEB, M07-GATE-NATIVE, M07-GATE-SECURITY, M07-GATE-RELIABILITY, M07-GATE-INTEGRATION, M07-GATE-REPORTS, M07-GATE-OPERATIONS, M07-GATE-CLINICAL |
