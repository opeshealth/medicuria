# Catering and diets

**Stage: 2 Built.** The dietitian orders a diet, the kitchen plans and cooks, and a tray is checked against allergies and fasting before it leaves and is delivered.  
**Next step to the following stage:** put Meal delivery in the nurse's menu; the nurse has the right to confirm a tray, but no menu line leads to the page.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** no.

All modules: [module table](README.md).

## What it is for

Takes diet orders, checks them against allergies and fasting, plans meals, and records delivery to the ward.

## Who uses it

- Dietitians and kitchen staff. Nurses may see the trays and confirm them, but have no menu line for it yet. Doctors have no page of this module.
- Jobs with its pages in their menu: Dietitian, Kitchen staff.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The dietitian writes a diet order. The diet the ward wrote on the stay is shown to them. The person who wrote it may put it in force (`diet_order_people` = 1). With 2, a second person must do it.
- The allergy check is the same in both cases.
- An allergy without a kitchen code is shown in the words of the patient's record. The system compares nothing then: the person who approves the diet reads the words and confirms them. A change in the allergies stops the meals until somebody confirms again.
- The kitchen plans the meals and prepares trays. A tray that meets an allergy or a fasting period is blocked.
- The tray is delivered, then confirmed by another person (`tray_acknowledgement_people`, 2): the ward nurse, or a colleague of the kitchen. It can be returned after delivery, with a reason.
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

16 settings, from the settings register.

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
| `breakfast_start_hour` | Hour when breakfast starts (7 = 07:00) | `7` | on a page |
| `lunch_start_hour` | Hour when lunch starts (12 = 12:00) | `12` | on a page |
| `snack_start_hour` | Hour when the afternoon snack starts (15 = 15:00) | `15` | on a page |
| `dinner_start_hour` | Hour when dinner starts (18 = 18:00) | `18` | on a page |
| `tray_acknowledgement_people` | People needed before the ward confirms a tray (1 = one: the person who delivered it may confirm it, 2 = two: another person confirms) | `2` | on a page |
| `incident_resolution_people` | People needed to close a kitchen incident (1 = one: the person who reported it may close it, 2 = two: another person closes it) | `2` | on a page |
| `substitution_people` | People needed to replace a food of a meal (1 = one: the person who proposed it may decide it, 2 = two: another person decides) | `2` | on a page |
| `cooked_meal_release_people` | People needed when the person who cooked a meal lets it leave the kitchen (1 = one: the cook may, 2 = two: another person does) | `2` | on a page |

Changing them needs the right m26:settings_manage. Releasing the kitchen's plan is a separate right, m26:plan_release, and the person who made the plan may release it.

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: nutrition-core. Contract: 1 file, 48 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (17, in the database of nutrition-core, schema `medicuria_nutrition`): every table.
- Sends: own outbox, only counted by analytics-feed.
- Receives: allergies from M07; ward, bed and diet from M04; consent asked from M32.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Allergies, ward, bed and diet come from clinical records (M04, M07).
- Consent rules come from consent and privacy (M32).

## Done when

- [ ] The dietitian writes a diet for a patient in a bed, closes the page, opens it again and it is there.
- [ ] The kitchen sees the patient, ward, bed and diet without being told.
- [ ] A new allergy recorded on the ward stops a tray that was already planned.
- [ ] A fasting patient gets no tray, and the page says why.
- [ ] The kitchen sheet is printed and readable.
- [ ] The tray is delivered to the right patient, and the ward confirms it.
- [ ] A cashier who opens the diet pages is refused.
- [ ] The same work is done once in French, and the delivery once on a phone.

## Not built or not proven

- The nurse's menu has no line to Meal delivery. The nurse sees the trays of every ward, not only of their own.
- Loading, sending, delivering and taking back a tray stay with the kitchen. The nurse cannot report a wrong tray in this module.
- The printed diet order and tray paper are marked as samples until their templates are approved. The kitchen sheet prints normally.
- Two limits have no starting value: the longest age of an allergy check (`allergy_max_age_hours`) and the length of a meal service (`meal_window_minutes`). Trays are blocked until the hospital enters them.
- Automatic tests use invented data; they are not hospital approval.

## For developers

| Item | Values |
|---|---|
| Module ID | M26 |
| File stem | catering-and-diets |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m26-nutrition-v1.yaml` |
