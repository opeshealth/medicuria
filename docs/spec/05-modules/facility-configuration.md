# Facility configuration

**Stage: 2 Built.** The IT administrator enters the hospital's name, address, seal and logo, changes the settings of every module with a reason, and sees who changed what; the values appear on the screens and on the papers.
**Next step to the following stage:** connect the published plan of departments and services (Service catalogue, Configuration impact and publication) to the modules, or take these pages out of the main work; today no module reads it.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes

Step by step: [workflow page](../../workflows/23-administrator-settings.md). All modules: [module table](README.md).

## Done when

- [ ] The IT administrator enters name, address, telephone, currency and seal; the next receipt and prescription carry them.
- [ ] The administrator changes one setting with a reason. The new rule applies at the desk, and **Change history** shows the person, the time and the reason.
- [ ] Switching off a rule that asks for a second person waits until another person approves it.
- [ ] The director proposes a new telephone number; the administrator approves it; a receipt shows it.
- [ ] A new department, ward and consultation point can be chosen by human resources, the bed board and reception.
- [ ] A receptionist cannot open or change the settings.
- [ ] A major incident is declared: every member of staff sees it. It is ended: the banner goes.
- [ ] The settings pages are complete in French.

## Who uses it

The IT administrator and the hospital director. Heads of department change the settings of their own area when their job holds the right. The server checks this at every request.

## How the work goes

- The hospital profile feeds the prints and the sign-in page. The administrator saves it; the director proposes a change that another person decides (`profile_director_change`). Every change can be made to wait (`profile_second_person`, off).
- Settings are grouped by area. Each shows its value, its standard value and its history.
- **Departments, wards and consultation points are not kept here.** Human resources keeps the departments, the bed board keeps the wards and beds, triage keeps the consultation points. The settings area shows all three together. Hospital areas (`/workforce/hospital-areas`) group them for the staff.
- The plan of places and services is a separate record: drafted, reviewed and published. Nobody publishes a change they prepared; this is not a setting.
- The first-day clinical set-up page shows which clinical rules are still missing, who proposes them and who approves them.
- The doctor on duty or the nurse in charge may start or raise a major incident, not lower it. In a mass casualty the quick registration opens.

## Screens

| Screen | Address | Main action |
|---|---|---|
| Settings | `/workforce/facility/facility-hierarchy?view=settings` | Change a setting or the hospital profile |
| Facility hierarchy | `/workforce/facility/facility-hierarchy` | See the plan of departments and places |
| Location and service editor | `/workforce/facility/location-and-service-editor` | Draft a place or service |
| Service catalogue | `/workforce/facility/service-catalogue` | Read the services of the plan |
| Configuration impact and publication | `/workforce/facility/configuration-impact-and-publication` | Publish a reviewed change |

## Settings

32 settings, changed on the settings page unless marked. How settings work: [configuration](../04-configuration.md).

| Setting | Meaning | Default |
|---|---|---|
| `approval_covers_impact` | The person who approves a change of the hospital configuration also confirms its impact (1 = yes, 0 = no: the records office approves the impact first) | `1` |
| `device_enrolment_needs_second_person` | Another person approves a device model and its fields, and activates the device (1 = yes, 0 = no) | `1` |
| `device_patient_link_needs_second_person` | The link between a device and a patient is confirmed by another person than the one who made it (if not, the same person may) | `1` |
| `device_reading_needs_second_person` | A held device reading is decided by another person than the one who sent it in (if not, the same person may) | `1` |
| `device_release_needs_second_person` | A blocked device is put back in use by another person than the one who blocked it (if not, the same person may) | `1` |
| `emergency_status_audience` | Who is told when a major incident is declared, raised or ended | `ALL_STAFF` |
| `m29.display.pageSize` | Size of the staff pages on a desktop screen | `DRAWN` |
| `m29.facilityProfile.address` | Address on prints | none (the hospital enters it) |
| `m29.facilityProfile.authorisationNumber` | Authorisation (licence) number on prints | none (the hospital enters it) |
| `m29.facilityProfile.city` | City on the seal | none (the hospital enters it) |
| `m29.facilityProfile.confidentialityLine` | Confidentiality line on prints | none (the hospital enters it) |
| `m29.facilityProfile.dateFormat` | Date format | `DD/MM/YYYY` |
| `m29.facilityProfile.defaultCurrency` | Default currency | none (the hospital enters it) |
| `m29.facilityProfile.defaultLanguage` | Default language | `en` |
| `m29.facilityProfile.email` | Email on prints | none (the hospital enters it) |
| `m29.facilityProfile.hospitalName` | Hospital name on screens and prints | none (the hospital enters it) |
| `m29.facilityProfile.logoBase64` | Logo on prints | none (the hospital enters it) |
| `m29.facilityProfile.openingHours` | Opening hours on prints | none (the hospital enters it) |
| `m29.facilityProfile.phone` | Telephone on prints and in Help | none (the hospital enters it) |
| `m29.facilityProfile.sealBase64` | Hospital's own seal on prints | none (the hospital enters it) |
| `m29.facilityProfile.sealWatermark` | Faint seal behind printed sheets | on |
| `m29.facilityProfile.taxNumber` | Tax number (NIU) on prints | none (the hospital enters it) |
| `m29.facilityProfile.timeFormat` | Time format | `24H` |
| `message_plan_ahead_days` | Days ahead a message may be planned | `30` |
| `message_resend_hours` | Hours a message that is sent again keeps being tried | `24` |
| `message_route_decision_jobs` | Jobs that approve where messages go | `BY_RIGHT` |
| `message_routes_need_second_person` | Who receives the messages of a role is activated by another person than the one who proposed it (if not, the same person may) | `1` |
| `message_texts_need_second_person` | A message text is activated by another person than the one who wrote it (if not, the same person may) | `1` |
| `profile_director_change` | What the hospital director may do with the hospital profile (0 = read only, 1 = propose a change, 2 = change it directly) | `1` |
| `profile_second_person` | Every change of the hospital profile waits for a second person (1 = yes, 0 = no) | `0` |
| `switch_off_needs_second_person` | Switching off a rule that asks for a second person takes a reason and a second person (1 = yes, 0 = no: one person may) | `1` |
| `workflowRules.settings.switch_off_second_person` | Switching off a clinical rule that asks for a second person takes two people | on |

## Connections

- Service: operations-core. Contract: 6 files, 22 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (9, in the database of operations-core, schema `medicuria_operations`): `facility_*`, `m29_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Each service keeps the values of its own settings. The settings area reads and changes them through that service.
- The public pages read only the hospital's name, address and seal.

## Not built or not proven

- No module reads the published plan of places and services.
- The installer does not ask for settings, and one hospital's settings cannot be exported to another.
- The change of a setting has not been tried by hospital staff.

## In the code

| Item | Values |
|---|---|
| Module ID | M29 |
| File stem | facility-configuration |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-workflow-rules-v1.json`, `medicuria-m29-casualty-history-v1.yaml`, `medicuria-m29-emergency-status-v1.yaml`, `medicuria-m29-public-hospital-identity-v1.yaml`, `medicuria-operations-facility-settings-v1.json`, `medicuria-operations-m29-facility-profile-v1.json` |
