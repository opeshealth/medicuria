# 23. Administrator settings

**Who:** IT administrator. Heads of department for the settings of their own area.

```mermaid
flowchart TD
  A[Open the setting] --> B[New value and reason] --> C{Second person needed?}
  C -->|Yes| D[Another administrator approves] --> E[New version in force]
  C -->|No| E
  E --> F[Written in the activity log]
  E --> G[The rule changes for everyone]
```

## Steps

1. **Hospital settings**, `/workforce/facility/facility-hierarchy?view=settings`: find the setting by its name.
2. Write the new value and the reason. Save.
3. If a second person is needed, the other administrator approves it.
4. Wards and beds: a person with the right to manage beds creates them on the **Bed board**, `/workforce/admissions/bed-board`. Departments are kept by human resources. **Facility hierarchy**, `/workforce/facility/facility-hierarchy`, shows the plan of departments and places. Rooms and services: **Locations**, `/workforce/facility/location-and-service-editor`.
5. Rights of the jobs: **Roles and permissions**, `/workforce/access/role-and-permission-policy`. For example: whether the hospital director may decide refunds, discounts, credit and exemptions (yes when installed).
6. Document models: **Forms and document templates**, `/workforce/documents/template-catalogue`.

Laboratory, imaging, theatre, wards, pharmacy, payroll and insurance also have a settings page in their own menu.

## What the system does by itself

- Keeps each change as a new version, with author, time and reason.
- Uses a workable default until the hospital chooses.
- Uses the rule that was in force when a record was made.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| A change waits | Another administrator approves it. |
| Somebody changed it meanwhile | Read the page again, then change it. |
| The change has no effect yet | Some settings start only after the service restarts. The setting says so. |

## Never a setting

- Nobody approves something for themselves: access, pay or leave.
- Emergency access is reviewed afterwards.
- A controlled medicine needs a witness.
- Doses, payments and verified results are only added to, never edited.
- Rights are checked on the server, and each change is logged.

## Settings

| Setting | Default |
| --- | --- |
| `identity.settings_second_person_required` | on |
| `m33.adminSettings.defaultLanguage` | French |
| `m33.adminSettings.timeZone` | Africa/Douala |

The full list, with each default, is made from `registers/facility-settings.d`.

## Not built

- A few settings are chosen at installation and changed only with a restart by the person who keeps the server.

## For developers

`registers/facility-settings.d`, `tools/build_facility_settings.py`, `tools/check_hardcoded_settings.py`, `services/operations-core/src/main/java/org/medicuria/operations/FacilitySettings.java`.
