# Catering and diets

**State on 24 December 2026:** built; not accepted. All modules: [module table](README.md).

## What it is for

Takes diet orders, checks them against allergies and fasting, plans meals, and records delivery to the ward.

## Who uses it

- Dietitians and kitchen staff. Doctors and nurses see the diet.
- Jobs with its pages in their menu: Dietitian, Kitchen staff.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The dietitian or doctor writes a diet order. The person who wrote it may put it in force (`diet_order_people` = 1). With 2, a second person must do it.
- The allergy check is the same in both cases.
- An allergy without a kitchen code is shown in the words of the patient's record. The system compares nothing then: the person who approves the diet reads the words and confirms them. A change in the allergies stops the meals until somebody confirms again.
- The kitchen plans the meals and prepares trays. A tray that meets an allergy or a fasting period is blocked.
- The tray is delivered and confirmed. It can be returned after delivery, with a reason.
- A move to another bed or a new fasting period asks for a review.
- After the kitchen has cooked, the dietitian allows the meals to leave; the kitchen then loads one tray for each patient. A patient who comes after the plan was made is added with "Add late patients" until the meals are cooked.
- A wrong tray is replaced in one step: it goes back and a new tray is loaded for the same meal, after a new diet and allergy check.
- A name corrected at reception is sent to the kitchen at once.
- For a patient in a bed, the clinical service tells the kitchen twice a day that the allergy list is unchanged, read from the record at that moment. The age of the list counts from that news (setting "Kitchen accepts the daily allergy news of the ward", on by default). Without news the tray is refused and the page says why. A patient whose allergies nobody recorded stays refused.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Dietary patient worklist | `/workforce/nutrition/dietary-patient-worklist` | Patient, location, diet, restrictions, fasting and last update | Open dietary order |
| Dietary order | `/workforce/nutrition/dietary-order` | Approved diet, restrictions, texture, effective times and prescriber | Submit dietary order |
| Meal production plan | `/workforce/nutrition/meal-production-plan` | Meal, ward, portions, restrictions and reviewed cutoff | Release production plan |
| Meal delivery and acknowledgement | `/workforce/nutrition/meal-delivery-and-acknowledgement` | Patient identification, tray, current restrictions, delivery time and exception | Record delivery outcome |

Other pages in the menus: Patients and diets, Diet orders, Meal production, Meal delivery, Meal substitutions, Kitchen incidents, Reports.

## Settings

7 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `accept_daily_allergy_news` | Kitchen accepts the daily allergy news of the ward (1: yes, 0: somebody confirms the allergies again) | `1` | on a page |
| `allergies_in_words_accepted` | A person may confirm a diet against allergies written in words (1: yes, 0: only allergies with a code) | `1` | on a page |
| `allergy_max_age_hours` | Longest time since allergies were last verified before a tray is blocked, in hours | none (the hospital enters it) | on a page |
| `diet_order_people` | People needed to put a diet order in force (1: the person who wrote it may do it alone) | `1` | on a page |
| `incident_escalation_roles` | Roles a delivery incident can be escalated to | `["DIETITIAN", "NUTRITION_MANAGER", "KITCHEN_SUPERVISOR", ...` | on a page |
| `meal_cutoff_hours` | Hours until the order cutoff suggested for a new meal batch | `4` | on a page |
| `meal_dispatch_people` | People needed to let a meal leave the kitchen (1: the person who planned it may allow it; never the person who cooked it) | `1` | on a page |
| `meal_window_minutes` | Length of a meal service checked against fasting periods, in minutes | none (the hospital enters it) | on a page |

Changing them needs the right m26:settings_manage. Releasing the kitchen's plan is a separate right, m26:plan_release, and the person who made the plan may release it.

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: nutrition-core. Contract: 1 file, 47 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (17, in the database of nutrition-core, schema `medicuria_nutrition`): every table.
- Sends: own outbox, only counted by analytics-feed.
- Receives: allergies from M07; ward, bed and diet from M04; consent asked from M32.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Allergies, ward, bed and diet come from clinical records (M04, M07).
- Consent rules come from consent and privacy (M32).

## Not built or not proven

- Two limits have no starting value: the longest age of an allergy check (`allergy_max_age_hours`) and the length of a meal service (`meal_window_minutes`). Trays are blocked until the hospital enters them.
- None of the 37 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
