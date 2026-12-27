# Patient portal

**State on 24 December 2026:** built, runs only when the Issue #71 gate is set (see [quality and release](../06-quality-and-release.md)); not accepted. Step by step: [workflow page](../../workflows/22-offline-and-phones.md). All modules: [module table](README.md).

## What it is for

Gives patients and the people they authorise access to their own records and services, on the web and on the patient phone app.

## Who uses it

- Patients and their authorised proxies. Reception, the records office and the privacy officer manage access. A portal account is not a staff job.
- Jobs with its pages in their menu: Medical records officer, Nurse, Privacy and audit officer, Receptionist.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The hospital invites the patient. The patient signs in and sees only their own record.
- A proxy (for example a parent) has a scope and an end date, checked at every request.
- Results appear after they are released. The patient can ask for appointments and write messages.
- Asking for a copy of the record opens a privacy case.
- When a death is recorded the account is closed (`m18.deathClosesAccess`).
- Six blank forms can be read and printed without signing in, in English and French: visit summary, access request, proxy access, appointment reminder, health history and teaching record. They carry the hospital's letterhead and no patient data.

## Screens

Main pages:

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

Other pages in the menus: Portal invitations, Installer, Settings.

## Settings

8 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m18.accessSecondPerson` | Another person decides an access to a patient’s portal record | on | on a page |
| `m18.deathClosesAccess` | A recorded death closes the patient's portal account and the family's access | on | at installation |
| `m18.facilityTimeZone` | Patient portal time zone (from M02) | none (the hospital enters it) | on a page |
| `m18.onePersonOpensAccount` | One person may check the identity and open a portal account | on | on a page |
| `m18.patientAppointmentRequests` | Patients may ask for appointments | on | on a page |
| `m18.phonePayments` | Patients may pay bills on the phone | off | at installation |
| `m18.portalCodes` | Portal relationships, scopes, services and care teams | none (the hospital enters it) | on a page |
| `m18.portalOpen` | Patient portal open to patients | on | on a page |
| `m18.resultsReleaseHours` | Release results to patients after (hours) | `72` | on a page |
| `m18.settingsSecondPerson` | A change of a patient portal setting needs a second person | on | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: portal-core. Contract: 7 files, 40 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (23, in the database of portal-core, schema `medicuria_portal`): every table.
- Sends: choices on care team and SMS to clinical-core and M37.
- Receives: deaths from M01; consent asked from M32; appointments, and the bookings the desk moved or cancelled, read from M02; files kept by M31.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Shows appointments (M02), released results (M11), documents (M31) and bills (M19).
- The patient's choices go to clinical records and notifications (M37). Record-copy requests go to consent and privacy (M32).
- Leads this path across modules: patient/proxy portal.

## Not built or not proven

- Paying bills on the phone is off (`m18.phonePayments`); no payment provider is connected.
- The phone app is not proven on real phones.
- The contract covers part of the addresses.
- The wording of the blank forms has no clinical or legal approval.
- None of the 53 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

## Traceability

| Item | Values |
|---|---|
| Module ID | M18 |
| File stem | patient-portal |
| Issue #71 gate | `MEDICURIA_M18_ENABLED` and `MEDICURIA_M18_AUTHORIZATION_REF` |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-portal-consent-events-v1.yaml`, `medicuria-m18-portal-accounts-v1.yaml`, `medicuria-m18-portal-admin-v1.yaml`, `medicuria-m18-portal-care-family-v1.yaml`, `medicuria-m18-portal-death-marks-v1.yaml`, `medicuria-m18-portal-releases-v1.yaml`, `medicuria-m37-portal-consent-feed-v1.yaml`, `medicuria-portal-thread-files-v1.yaml` |
| Screens | M18-S01, M18-S02, M18-S03, M18-S04, M18-S05, M18-S06, M18-S07, M18-S08, M18-S09 |
| Requirement IDs (`registers/acceptance/specifications/patient-portal.json`) | M18-SPEC-LIFECYCLE, M18-UX-PERSONAS, M18-UX-WORKFLOW, M18-S01-FIELDS, M18-S01-ACTION, M18-S02-FIELDS, M18-S02-ACTION, M18-S03-FIELDS, M18-S03-ACTION, M18-S04-FIELDS, M18-S04-ACTION, M18-S05-FIELDS, M18-S05-ACTION, M18-S06-FIELDS, M18-S06-ACTION, M18-S07-FIELDS, M18-S07-ACTION, M18-S08-FIELDS, M18-S08-ACTION, M18-S09-FIELDS, M18-S09-ACTION, M18-FLOW-W09, M18-UX01, M18-UX02, M18-UX03, M18-UX04, M18-UX05, M18-UX06, M18-UX07, M18-UX08, M18-UX09, M18-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W09 |
| Other acceptance items (`registers/acceptance/modules/patient-portal.json`) | M18-LIFECYCLE, M18-GATE-FUNCTIONAL, M18-GATE-API, M18-GATE-DATABASE, M18-GATE-WEB, M18-GATE-NATIVE, M18-GATE-SECURITY, M18-GATE-RELIABILITY, M18-GATE-INTEGRATION, M18-GATE-REPORTS, M18-GATE-OPERATIONS, M18-GATE-CLINICAL |
