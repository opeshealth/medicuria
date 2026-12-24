# Catering and diets

**State:** Built; not accepted. Checked against the code on 23 December 2026. Two limits have no starting value. All modules: [module table](README.md).

## Purpose

Takes diet orders, checks them against allergies and fasting, plans meals, and records delivery to the ward.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Dietitian, Kitchen staff.
- The department-head tick adds this module's approval powers for: Dietitian.
- Users named in the source architecture: Dietitian; kitchen coordinator; ward staff.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Dietary patient worklist | `/workforce/nutrition/dietary-patient-worklist` | Patient, location, diet, restrictions, fasting and last update | Open dietary order |
| Dietary order | `/workforce/nutrition/dietary-order` | Approved diet, restrictions, texture, effective times and prescriber | Submit dietary order |
| Meal production plan | `/workforce/nutrition/meal-production-plan` | Meal, ward, portions, restrictions and reviewed cutoff | Release production plan |
| Meal delivery and acknowledgement | `/workforce/nutrition/meal-delivery-and-acknowledgement` | Patient identification, tray, current restrictions, delivery time and exception | Record delivery outcome |

## Main workflows

- Life cycle: prescribed → checked → prepared → delivered → acknowledged; dietary restrictions reconciled.
- Prescribe diet, reconcile restrictions, prepare, deliver and acknowledge; bed moves and fasting changes trigger review.
- A doctor's diet order goes straight to the kitchen by default.

## Settings

Made from the settings register on 23 December 2026 (3 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `allergy_max_age_hours` | Longest time since allergies were last verified before a tray is blocked, in hours | none (entered by the hospital) | Yes |
| `meal_cutoff_hours` | Hours until the order cutoff suggested for a new meal batch | `4` | Yes |
| `diet_order_people` | People needed to put a diet order in force: 1, the person who wrote it may do it alone; 2, a second person approves it. The allergy check is the same in both cases | `1` | Yes |
| `meal_window_minutes` | Length of a meal service checked against fasting periods, in minutes | none (entered by the hospital) | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A diet order checked by someone other than the prescriber | `workflowRules.nutrition.diet_order_second_check` | Off | hardcoded | A doctor's diet order goes straight to the kitchen. |
| Meal dispatch approved by someone other than the planner and preparer | `workflowRules.nutrition.dispatch_approval_differs` | Off | hardcoded | Shortest real path. |
| A meal substitution decided by a second person | `workflowRules.nutrition.substitution_second_person` | Off | hardcoded | Shortest real path. |
| A kitchen incident resolved by someone other than the reporter | `workflowRules.nutrition.incident_second_person` | Off | hardcoded | Shortest real path. |
| Longest time since allergies were verified before a tray is blocked (hours) | `allergy_max_age_hours` | 72 (proposed) | registered, no default | Registered with no value, so trays are blocked. Clinical governance to confirm. |
| Length of a meal service checked against fasting (minutes) | `meal_window_minutes` | 60 (proposed) | registered, no default | Registered with no value, so trays are blocked. Clinical governance to confirm. |

Refuses until configured (installation must supply a value):

- Allergy age and meal window have no value: trays blocked. The installation supplies: proposed 72 hours and 60 minutes, confirmed by clinical governance.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: nutrition-core. Contract: 1 file, 44 operations, 44 with a described answer.
- Acceptance: 0 of 37 items in `registers/acceptance/modules/catering-and-diets.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- Allergy age and meal window have no installation value, so trays are blocked.
- Clinical-content events use this module's message prefix by mistake (to fix in the event catalogue).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M26 |
| File stem | catering-and-diets |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m26-nutrition-v1.yaml` |
| Screens | M26-S01, M26-S02, M26-S03, M26-S04 |
| Requirement IDs (`registers/acceptance/specifications/catering-and-diets.json`) | M26-SPEC-LIFECYCLE, M26-UX-PERSONAS, M26-UX-WORKFLOW, M26-S01-FIELDS, M26-S01-ACTION, M26-S02-FIELDS, M26-S02-ACTION, M26-S03-FIELDS, M26-S03-ACTION, M26-S04-FIELDS, M26-S04-ACTION, M26-UX01, M26-UX02, M26-UX03, M26-UX04, M26-UX05, M26-UX06, M26-UX07, M26-UX08, M26-UX09, M26-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/catering-and-diets.json`) | M26-LIFECYCLE, M26-GATE-FUNCTIONAL, M26-GATE-API, M26-GATE-DATABASE, M26-GATE-WEB, M26-GATE-NATIVE, M26-GATE-SECURITY, M26-GATE-RELIABILITY, M26-GATE-INTEGRATION, M26-GATE-REPORTS, M26-GATE-OPERATIONS, M26-GATE-CLINICAL |
