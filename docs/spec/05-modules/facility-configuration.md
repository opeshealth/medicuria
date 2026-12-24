# Facility configuration

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/23-administrator-settings.md). All modules: [module table](README.md).

## What it is for

Holds the hospital profile (name, seal, logo, address, currency, language, time zone), departments, wards and locations, and the settings pages.

## Who uses it

- The IT administrator and hospital director. Heads of department read their part.
- Jobs with its pages in their menu: Finance manager, Hospital director, IT administrator, Laboratory manager, Medical records officer, Statistician.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The administrator enters the hospital's name, address, seal and logo. They appear on every print and on the sign-in page.
- Departments, wards, rooms and consultation points are added here.
- Settings are grouped by department. Each shows its value, its standard value and its history. Every change is recorded.
- Most settings change on a page. A few are given at installation.
- The first-day clinical set-up page shows which clinical rules are still missing, who proposes them and who approves them.
- A major incident is declared, raised and ended here. The staff are told inside Medicuria (`emergency_status_audience`, everybody). The doctor on duty or the nurse in charge may start or raise it, not lower it. In a mass casualty the quick registration opens.
- The administrator saves the hospital profile. The director proposes a change that another person decides (`profile_director_change`). Every change can be made to wait (`profile_second_person`, off).
- Nobody puts in force a configuration change they prepared themselves. This is not a setting.
## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Facility hierarchy | `/workforce/facility/facility-hierarchy` | Organization, sites, departments, locations and ownership | Open configuration node |
| Location and service editor | `/workforce/facility/location-and-service-editor` | Code, name, parent, service type, availability and effective dates | Submit configuration draft |
| Service catalogue | `/workforce/facility/service-catalogue` | Services, departments, eligible resources, status and effective version | Open service configuration |
| Configuration impact and publication | `/workforce/facility/configuration-impact-and-publication` | Changed values, dependent workflows, effective time, approvals and rollback | Publish reviewed configuration |

Other pages in the menus: Settings.

## Settings

21 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `approval_covers_impact` | The person who approves a change of the hospital configuration also confirms its impact (1 = yes, 0 = no: the records office approves the impact first) | `1` | on a page |
| `emergency_status_audience` | Who is told when a major incident is declared, raised or ended | `ALL_STAFF` | on a page |
| `m29.display.pageSize` | Size of the staff pages on a desktop screen (drawn = the size of the drawings, large = about 16% larger at 1440 px) | `drawn` | at installation |
| `m29.facilityProfile.address` | Address on prints | none (the hospital enters it) | on a page |
| `m29.facilityProfile.authorisationNumber` | Authorisation (licence) number on prints | none (the hospital enters it) | on a page |
| `m29.facilityProfile.city` | City on the seal | none (the hospital enters it) | on a page |
| `m29.facilityProfile.confidentialityLine` | Confidentiality line on prints | none (the hospital enters it) | on a page |
| `m29.facilityProfile.dateFormat` | Date format | `DD/MM/YYYY` | on a page |
| `m29.facilityProfile.defaultCurrency` | Default currency | none (the hospital enters it) | on a page |
| `m29.facilityProfile.defaultLanguage` | Default language | `en` | on a page |
| `m29.facilityProfile.email` | Email on prints | none (the hospital enters it) | on a page |
| `m29.facilityProfile.hospitalName` | Hospital name on screens and prints | none (the hospital enters it) | on a page |
| `m29.facilityProfile.logoBase64` | Logo on prints | none (the hospital enters it) | on a page |
| `m29.facilityProfile.openingHours` | Opening hours on prints | none (the hospital enters it) | on a page |
| `m29.facilityProfile.phone` | Telephone on prints and in Help | none (the hospital enters it) | on a page |
| `m29.facilityProfile.sealBase64` | Hospital's own seal on prints | none (the hospital enters it) | on a page |
| `m29.facilityProfile.sealWatermark` | Faint seal behind printed sheets | on | on a page |
| `m29.facilityProfile.taxNumber` | Tax number (NIU) on prints | none (the hospital enters it) | on a page |
| `m29.facilityProfile.timeFormat` | Time format | `24H` | on a page |
| `profile_director_change` | What the hospital director may do with the hospital profile (0 = read only, 1 = propose a change, 2 = change it directly) | `1` | on a page |
| `profile_second_person` | Every change of the hospital profile waits for a second person (1 = yes, 0 = no) | `0` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: operations-core. Contract: 6 files, 17 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (9, in the database of operations-core, schema `medicuria_operations`): `facility_*`, `m29_*`.
- Sends: own outbox, only counted by analytics-feed.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Every module reads its settings and the hospital profile from here.
- The public pages read only the hospital's name, address and seal.

## Not built or not proven

- The installer does not yet let the hospital choose its settings; this is done afterwards on the pages.
- Exporting one hospital's settings to another was not checked.
- None of the 37 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M29 |
| File stem | facility-configuration |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-workflow-rules-v1.json`, `medicuria-m29-casualty-history-v1.yaml`, `medicuria-m29-emergency-status-v1.yaml`, `medicuria-m29-public-hospital-identity-v1.yaml`, `medicuria-operations-facility-settings-v1.json`, `medicuria-operations-m29-facility-profile-v1.json` |
| Screens | M29-S01, M29-S02, M29-S03, M29-S04 |
| Requirement IDs (`registers/acceptance/specifications/facility-configuration.json`) | M29-SPEC-LIFECYCLE, M29-UX-PERSONAS, M29-UX-WORKFLOW, M29-S01-FIELDS, M29-S01-ACTION, M29-S02-FIELDS, M29-S02-ACTION, M29-S03-FIELDS, M29-S03-ACTION, M29-S04-FIELDS, M29-S04-ACTION, M29-UX01, M29-UX02, M29-UX03, M29-UX04, M29-UX05, M29-UX06, M29-UX07, M29-UX08, M29-UX09, M29-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/facility-configuration.json`) | M29-LIFECYCLE, M29-GATE-FUNCTIONAL, M29-GATE-API, M29-GATE-DATABASE, M29-GATE-WEB, M29-GATE-NATIVE, M29-GATE-SECURITY, M29-GATE-RELIABILITY, M29-GATE-INTEGRATION, M29-GATE-REPORTS, M29-GATE-OPERATIONS, M29-GATE-CLINICAL |
