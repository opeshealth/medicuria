# Patient portal

**State:** Gated by Issue #71; switched on by the owner on 11 December. Checked against `main` 7a4c9c82a on 13 December 2026.

## Purpose

Gives patients and their authorised proxies access to their own records and services on the web and on the patient phone app.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Medical records officer.
- The department-head tick adds this module's approval powers for: Medical records officer.
- Users named in the source architecture: Patient; verified proxy.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Patient home | `/portal/patient/patient-home` | Upcoming care, pending tasks, released results and communication preferences | Open next care task |
| My health record | `/portal/patient/my-health-record` | Released notes, allergies, medications, reports, provenance and access limits | Open released document |
| Patient appointment booking | `/portal/patient/patient-appointment-booking` | Service, location, available slots, contact and preparation information | Request appointment |
| Patient appointment detail | `/portal/patient/patient-appointment-detail` | Status, location, preparation, cancellation policy and check-in eligibility | Check in when eligible |
| Patient messages | `/portal/patient/patient-messages` | Care-team threads, response expectations, unread status and attachments | Open secure conversation |
| Patient message composer | `/portal/patient/patient-message-composer` | Recipient team, subject, text, attachments and emergency-use notice | Send message |
| Proxy access management | `/workforce/patient-portal/proxy-access-management` | Dependent, relationship evidence, permitted scope, expiry and revocation | Request or revoke proxy grant |
| Patient bills and payments | `/portal/patient/patient-bills-and-payments` | Invoices, payments, outstanding balance, currency and receipt | Start payment |
| Patient preferences and correction requests | `/portal/patient/patient-preferences-and-correction-requests` | Language, contact channels, privacy preferences and requested correction | Submit preference or correction |

## Main workflows

- Life cycle: invited → verified → active → suspended/closed; independent proxy authorization.
- Authenticate, select self or authorized dependent, access permitted records and services; proxy scope and expiry are checked for each request.
- Proxy scope and expiry are checked on every request.
- The patient portal account is not a staff job.
- Cross-module journey led from here: Patient/proxy portal.

## Settings

Registered today in `registers/facility-settings.json` and `registers/facility-settings.d/`:

| Setting key | Meaning | Default |
|---|---|---|
| `m18.portalCodes` | Portal relationships, scopes, services and care teams | none (entered at installation) |
| `m18.facilityTimeZone` | Patient portal time zone (from Appointments and scheduling) | none (entered at installation) |

Blockers and two-person rules found in the code, with the proposed setting (full list in [04-configuration.md](../04-configuration.md)):

| Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|
| A portal account verified and activated by different people | `workflowRules.portal.account_activation_second_person` | Off | hardcoded | The front desk checks the identity document and activates. |
| A proxy (third-party) access grant approved by a second person | `workflowRules.portal.proxy_grant_second_person` | On | hardcoded | Access by a third party to a patient's record. |
| A record release to the portal approved by a second person | `workflowRules.portal.release_second_person` | Off | hardcoded | Shortest real path. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Gated by Issue #71; switched on by the owner on 11 December. portal-core (about 1,800 lines), 9 migrations, no contract (52 routes); the patient phone app exists.
- Acceptance: 0 of 53 items in `registers/acceptance/modules/patient-portal.json` are verified. Engineering accepted: no.
- Issue #71: gated. The owner switched it on on 11 December; the independent review is still outstanding. It runs only with the enable flag and a real authorisation reference (see Traceability).

## Known gaps

- No OpenAPI contract.
- The patient identity adapter and a consent policy are missing (Issue #71 inputs).
- Account activation can need up to three people (see Settings).

## Open decisions for the owner

None recorded.

## Traceability

| Item | Values |
|---|---|
| Module ID | M18 |
| File stem | patient-portal |
| Issue #71 gate | `MEDICURIA_M18_ENABLED` and `MEDICURIA_M18_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | none |
| Screens | M18-S01, M18-S02, M18-S03, M18-S04, M18-S05, M18-S06, M18-S07, M18-S08, M18-S09 |
| Requirement IDs (`registers/acceptance/specifications/patient-portal.json`) | M18-SPEC-LIFECYCLE, M18-UX-PERSONAS, M18-UX-WORKFLOW, M18-S01-FIELDS, M18-S01-ACTION, M18-S02-FIELDS, M18-S02-ACTION, M18-S03-FIELDS, M18-S03-ACTION, M18-S04-FIELDS, M18-S04-ACTION, M18-S05-FIELDS, M18-S05-ACTION, M18-S06-FIELDS, M18-S06-ACTION, M18-S07-FIELDS, M18-S07-ACTION, M18-S08-FIELDS, M18-S08-ACTION, M18-S09-FIELDS, M18-S09-ACTION, M18-FLOW-W09, M18-UX01, M18-UX02, M18-UX03, M18-UX04, M18-UX05, M18-UX06, M18-UX07, M18-UX08, M18-UX09, M18-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W09 |
| Other acceptance items (`registers/acceptance/modules/patient-portal.json`) | M18-LIFECYCLE, M18-GATE-FUNCTIONAL, M18-GATE-API, M18-GATE-DATABASE, M18-GATE-WEB, M18-GATE-NATIVE, M18-GATE-SECURITY, M18-GATE-RELIABILITY, M18-GATE-INTEGRATION, M18-GATE-REPORTS, M18-GATE-OPERATIONS, M18-GATE-CLINICAL |
