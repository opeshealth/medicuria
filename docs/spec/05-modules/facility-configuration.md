# Facility configuration

**State:** Partly built. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Holds the hospital profile (name, seal, logo, address, currency, language, time zone), departments, wards and locations, and the settings dashboard.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Hospital director, IT administrator.
- Users named in the source architecture: Facility administrator; configuration approver.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Facility hierarchy | `/workforce/facility/facility-hierarchy` | Organization, sites, departments, locations and ownership | Open configuration node |
| Location and service editor | `/workforce/facility/location-and-service-editor` | Code, name, parent, service type, availability and effective dates | Submit configuration draft |
| Service catalogue | `/workforce/facility/service-catalogue` | Services, departments, eligible resources, status and effective version | Open service configuration |
| Configuration impact and publication | `/workforce/facility/configuration-impact-and-publication` | Changed values, dependent workflows, effective time, approvals and rollback | Publish reviewed configuration |

## Main workflows

- Life cycle: draft → reviewed → published → superseded; versioned impact analysis.
- Draft configuration, validate dependencies, review impact and publish version; cannot silently invalidate active care.
- Hospital name, seal, fees, roles and time zone are settings; nothing hospital-specific is written in code.
- The hospital uploads its own seal; two variants exist at Padre Pio Hospital (blue and white).

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m29.facilityProfile.hospitalName` | Hospital name on screens and prints | none (entered at installation) |
| `m29.facilityProfile.defaultCurrency` | Default currency | none (entered at installation) |
| `m29.facilityProfile.defaultLanguage` | Default language | `"en"` |
| `m29.facilityProfile.dateFormat` | Date format | `"DD/MM/YYYY"` |
| `m29.facilityProfile.timeFormat` | Time format | `"24H"` |
| `m29.facilityProfile.address` | Address on prints | none (entered at installation) |
| `m29.facilityProfile.phone` | Telephone on prints | none (entered at installation) |
| `m29.facilityProfile.email` | Email on prints | none (entered at installation) |
| `m29.facilityProfile.logoBase64` | Logo on prints | none (entered at installation) |
| `m29.facilityProfile.city` | City on the seal | none (entered at installation) |
| `m29.facilityProfile.sealBase64` | Hospital's own seal on prints | none (entered at installation) |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Partly built. operations-core facility settings, profile and hierarchy (about 900 lines), 7 migrations, contracts. Logo and seal upload work and print.
- Acceptance: 0 of 37 items in `registers/acceptance/modules/facility-configuration.json` are verified. Engineering accepted: no.

## Known gaps

- The installer cannot apply settings yet (installation profile not built).
- Only one seal is stored; a second (white) variant and an optional watermark are missing.
- Roles without facility-profile access print no hospital name.

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M29 |
| File stem | facility-configuration |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | medicuria-operations-facility-settings-v1.json, medicuria-operations-m29-facility-profile-v1.json |
| Screens | M29-S01, M29-S02, M29-S03, M29-S04 |
| Requirement IDs (`registers/acceptance/specifications/facility-configuration.json`) | M29-SPEC-LIFECYCLE, M29-UX-PERSONAS, M29-UX-WORKFLOW, M29-S01-FIELDS, M29-S01-ACTION, M29-S02-FIELDS, M29-S02-ACTION, M29-S03-FIELDS, M29-S03-ACTION, M29-S04-FIELDS, M29-S04-ACTION, M29-UX01, M29-UX02, M29-UX03, M29-UX04, M29-UX05, M29-UX06, M29-UX07, M29-UX08, M29-UX09, M29-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | none |
| Other acceptance items (`registers/acceptance/modules/facility-configuration.json`) | M29-LIFECYCLE, M29-GATE-FUNCTIONAL, M29-GATE-API, M29-GATE-DATABASE, M29-GATE-WEB, M29-GATE-NATIVE, M29-GATE-SECURITY, M29-GATE-RELIABILITY, M29-GATE-INTEGRATION, M29-GATE-REPORTS, M29-GATE-OPERATIONS, M29-GATE-CLINICAL |
