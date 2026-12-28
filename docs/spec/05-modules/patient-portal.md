# Patient portal

**Stage: 1 Written.** The records office can open a portal account, give a relative access, release a document, and answer requests and messages; a real patient cannot sign in yet.
**Next step to the following stage:** give the patient a sign-in of their own (made when the account is opened) and connect the bills from billing.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** no.

Step by step: [workflow page](../../workflows/22-offline-and-phones.md). All modules: [module table](README.md).

## What it is for

Gives patients and the people they authorise access to their own records and services, on the web and on the patient phone app.

## Who uses it

- Patients and their authorised proxies. Reception, the records office and the privacy officer manage access. A portal account is not a staff job.
- Jobs with its pages in their menu: Medical records officer, Nurse, Privacy and audit officer, Receptionist.
- The hospital director and the acting director read the registers of this module from their page **All registers**. Steps they have no right to are not offered.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- The records office invites the patient, checks the identity and opens the account.
- The patient sees only their own record. A relative (for example a parent) has a scope and an end date, checked at every request.
- A document reaches the patient only when it is released: the patient's consent is asked first, another person approves, and it shows after `m18.resultsReleaseHours`.
- The patient asks for an appointment in a time window and staff confirm it. A booking moved or cancelled at the desk changes in the portal too.
- The patient writes to a team of the hospital, with files, and staff answer.
- Asking for a copy of the record opens a privacy case.
- When a death is recorded the account is closed (`m18.deathClosesAccess`).
- Six blank forms can be read and printed without signing in, in English and French: visit summary, access request, proxy access, appointment reminder, health history and teaching record. They carry the hospital's letterhead and no patient data.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Patient home | `/portal/patient/patient-home` | Upcoming care, pending tasks, released documents and communication preferences | Open next care task |
| My health record | `/portal/patient/my-health-record` | Documents released to the patient, with title and date | Open released document |
| Patient appointment booking | `/portal/patient/patient-appointment-booking` | Service, location, wished time window and contact | Request appointment |
| Patient appointment detail | `/portal/patient/patient-appointment-detail` | Status, location, preparation, cancellation policy and check-in eligibility | Check in when eligible |
| Patient messages | `/portal/patient/patient-messages` | Care-team threads, response expectations, unread status and attachments | Open secure conversation |
| Patient message composer | `/portal/patient/patient-message-composer` | Recipient team, subject, text, attachments and emergency-use notice | Send message |
| Proxy access management | `/workforce/patient-portal/proxy-access-management` | Dependent, relationship evidence, permitted scope, expiry and revocation | Request or revoke proxy grant |
| Patient bills and payments | `/portal/patient/patient-bills-and-payments` | Not connected: the page sends the patient to the cashier | Ask about a bill |
| Patient preferences and correction requests | `/portal/patient/patient-preferences-and-correction-requests` | Language, contact channels, privacy preferences and requested correction | Submit preference or correction |

Other pages in the menus: Portal invitations, Installer, Settings.

## Settings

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
| `m18.resultsSecondPerson` | Another person releases a result to the patient and answers a correction request | on | on a page |
| `m18.settingsSecondPerson` | A change of a patient portal setting needs a second person | on | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: portal-core.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (23, in the database of portal-core, schema `medicuria_portal`): every table.
- Sends: choices on care team and SMS to clinical-core and M37.
- Receives: deaths from M01; consent asked from M32; appointments, and the bookings the desk moved or cancelled, read from M02; files kept by M31.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Shows appointments (M02) and released documents (M31). Bills (M19) are not connected.
- The patient's choices go to clinical records and notifications (M37). Record-copy requests go to consent and privacy (M32).

## Not built or not proven

- **Patient sign-in.** No page or service makes a sign-in for a patient whose account was opened. Only the invented patient of the demo can enter.
- **Bills.** No service supplies them. The page says so and sends the patient to the cashier.
- **Free times.** The portal does not read the free times of scheduling. The patient asks for a time window.
- **Queue number.** The patient's own number of the day is not shown in the portal.
- Paying on the phone is off (`m18.phonePayments`); no payment provider is connected.
- The phone app was never run on a real phone.
- The contracts do not cover all addresses. Home, record, appointments and preferences of the patient are missing.
- The wording of the blank forms has no clinical or legal approval.

## Done when

- [ ] The records office opens an account for a patient with an identity paper, and that patient signs in on their own phone.
- [ ] The patient sees a released document and does not see one that is not released.
- [ ] A document of another patient is refused, also when its address is typed.
- [ ] The patient asks for an appointment. The appointments desk receives it and confirms it, and the patient sees the time.
- [ ] A parent opens the record of a child, and is refused after the end date or after the access is taken back.
- [ ] A message of the patient reaches the right team, and the answer reaches the patient.
- [ ] The bill in the portal shows the same amount as the cashier's receipt.
- [ ] All patient pages are read in French at phone width, and a blank form is printed with the hospital's letterhead.

## For developers

| Item | Values |
|---|---|
| Module ID | M18 |
| Switch | `MEDICURIA_M18_ENABLED` and `MEDICURIA_M18_AUTHORIZATION_REF` ([quality and release](../06-quality-and-release.md)) |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-portal-consent-events-v1.yaml`, `medicuria-m18-portal-accounts-v1.yaml`, `medicuria-m18-portal-admin-v1.yaml`, `medicuria-m18-portal-care-family-v1.yaml`, `medicuria-m18-portal-death-marks-v1.yaml`, `medicuria-m18-portal-releases-v1.yaml`, `medicuria-m37-portal-consent-feed-v1.yaml`, `medicuria-portal-thread-files-v1.yaml` |
