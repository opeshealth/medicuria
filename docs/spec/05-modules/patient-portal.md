# Patient portal

**State:** Built, gated by Issue #71; not accepted. Checked against the code on 23 December 2026. Contract covers part of the addresses. How the work goes, step by step: [workflow page](../../workflows/22-offline-and-phones.md). All modules: [module table](README.md).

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

Made from the settings register on 23 December 2026 (7 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m18.deathClosesAccess` | A recorded death closes the patient's portal account and the family's access | On | Yes |
| `m18.facilityTimeZone` | Patient portal time zone (from M02) | none (entered by the hospital) | Yes |
| `m18.patientAppointmentRequests` | Patients may ask for appointments | On | Yes |
| `m18.phonePayments` | Patients may pay bills on the phone | Off | Yes |
| `m18.portalCodes` | Portal relationships, scopes, services and care teams | none (entered by the hospital) | Yes |
| `m18.portalOpen` | Patient portal open to patients | On | Yes |
| `m18.resultsReleaseHours` | Release results to patients after (hours) | `72` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A portal account verified and activated by different people | `workflowRules.portal.account_activation_second_person` | Off | hardcoded | The front desk checks the identity document and activates. |
| A proxy (third-party) access grant approved by a second person | `workflowRules.portal.proxy_grant_second_person` | On | hardcoded | Access by a third party to a patient's record. |
| A record release to the portal approved by a second person | `workflowRules.portal.release_second_person` | Off | hardcoded | Shortest real path. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: portal-core. Contract: 7 files, 37 operations, 33 with a described answer.
- Acceptance: 0 of 53 items in `registers/acceptance/modules/patient-portal.json` are verified. Engineering accepted: no.
- Issue #71: gated. The module answers only when its two installation values are set. The independent review is still outstanding. See [quality and release](../06-quality-and-release.md), section 5.

## Known gaps (noted on 13 December, not all checked again)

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
| Contracts (`contracts/openapi/`) | `medicuria-clinical-portal-consent-events-v1.yaml`, `medicuria-m18-portal-admin-v1.yaml`, `medicuria-m18-portal-care-family-v1.yaml`, `medicuria-m18-portal-death-marks-v1.yaml`, `medicuria-m18-portal-releases-v1.yaml`, `medicuria-m37-portal-consent-feed-v1.yaml`, `medicuria-portal-thread-files-v1.yaml` |
| Screens | M18-S01, M18-S02, M18-S03, M18-S04, M18-S05, M18-S06, M18-S07, M18-S08, M18-S09 |
| Requirement IDs (`registers/acceptance/specifications/patient-portal.json`) | M18-SPEC-LIFECYCLE, M18-UX-PERSONAS, M18-UX-WORKFLOW, M18-S01-FIELDS, M18-S01-ACTION, M18-S02-FIELDS, M18-S02-ACTION, M18-S03-FIELDS, M18-S03-ACTION, M18-S04-FIELDS, M18-S04-ACTION, M18-S05-FIELDS, M18-S05-ACTION, M18-S06-FIELDS, M18-S06-ACTION, M18-S07-FIELDS, M18-S07-ACTION, M18-S08-FIELDS, M18-S08-ACTION, M18-S09-FIELDS, M18-S09-ACTION, M18-FLOW-W09, M18-UX01, M18-UX02, M18-UX03, M18-UX04, M18-UX05, M18-UX06, M18-UX07, M18-UX08, M18-UX09, M18-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W09 |
| Other acceptance items (`registers/acceptance/modules/patient-portal.json`) | M18-LIFECYCLE, M18-GATE-FUNCTIONAL, M18-GATE-API, M18-GATE-DATABASE, M18-GATE-WEB, M18-GATE-NATIVE, M18-GATE-SECURITY, M18-GATE-RELIABILITY, M18-GATE-INTEGRATION, M18-GATE-REPORTS, M18-GATE-OPERATIONS, M18-GATE-CLINICAL |

## Blank hospital forms (DOC-M18-01 to 06), 19 December 2026

The public page `/portal/documents/<form>` shows a real, form-specific blank paper form that a patient can read before a visit or print on A4 and fill by hand. Content lives in `apps/web/components/patient-portal/forms/blank-forms.ts` (sections, field type, English and French labels) and is drawn by `BlankFormView.tsx` inside the shared `FormFrame` (letterhead, print, footer "Blank form, no personal information · code · version"). No patient data, no inputs, no backend.

The internal release-gate list, "Release status", "No facility-approved wording" and the generic provenance and cryptographic block are no longer shown on this public page. The gate code (`m18ReleaseGate` in `lib/patient-portal/documents.ts`) and `M18DocumentView.tsx` are kept for other screens.

| Form | Sections | Basis |
|---|---|---|
| 01 Visit summary | Patient; visit (date, clinic, clinician, reason); findings and diagnosis; medicines table (medicine, dose, how often, how long); tests and advice; follow-up date, place, who to call | Usual after-visit summary content (WHO patient-held record practice) |
| 02 Health information access request | Requester and ID document; patient or representative with proof; records tick list and period; format (on site, paper, electronic); optional reason; signature; for hospital use (received by, date, ID checked, released) | Right of access to one's medical record, identity and representative proof as usual at records offices in Cameroon |
| 03 Proxy caregiver access | Patient; caregiver (relationship, phone, ID); scope ticks (appointments, results, messages, documents, payments); start and end dates; how to revoke; patient or representative, caregiver and witness signatures; for hospital use | Delegated portal access with explicit, revocable scope |
| 04 Appointment reminder copy | Patient; date, time, clinic, doctor; what to bring ticks; fasting yes/no and from when; arrival time; cancel or change (phone, hours) | Standard appointment card |
| 05 Self-reported health history | Current problems; chronic conditions ticks (hypertension, diabetes, asthma, sickle cell, HIV, TB, epilepsy, heart, kidney, other); operations and stays; medicines incl. traditional; allergies with reaction; vaccinations; family history; tobacco and alcohol; "If female": pregnancy and last period; signature | Common intake history; conditions chosen for Cameroon burden of disease. Sex is male or female only; the pregnancy section is a question, not a sex field |
| 06 Educational instruction record | Patient; topic, taught to, language; instructions; warning signs and when to return; teach-back tick; questions; understanding confirmed; leaflet; staff name, role, date, signature | Teach-back method (AHRQ health literacy toolkit) |

These are blank paper forms and are not clinical or legal approval of any wording; the hospital may replace the wording through its own approval.

### Forms list and print frame

- **List** (`/portal/documents`, `apps/web/app/portal/documents/page.tsx`): "Hospital forms / Formulaires de l'hôpital". It shows one bordered row per form, with a Lucide icon, a patient-friendly title, a one-line purpose and the form code, plus **View** and **Print** actions. Print opens the form with `?print=1`, which opens the browser's print dialog once; from there the patient can print or save as PDF. All text is in English and French. On phone the actions sit under the text at 48px; on desktop each form is one row. The "Back to the patient portal" link is kept.
- **Frame** (`components/patient-portal/forms/FormFrame.tsx`, `FormLetterhead.tsx`, `PrintButton.tsx`, `form-frame.module.css`):
  - Toolbar (screen only): back link and print button.
  - Paper: the universal hospital letterhead (`components/print/Letterhead`), the code, the title, the form body, and a discreet footer.
  - Building blocks: ruled lines, tick boxes, signature blocks and blank tables.
  - Print: A4 with 15mm margins, no toolbar, black rules, sections never split across pages.
- **Hospital identity on a public page:** the letterhead reads the M29 display profile (`/api/operations/proxy/M29/facility-profile/display`). That read is scoped to a signed-in member's facility, and no public (unsigned) read of the hospital name, seal and address exists yet. The login page shows the product brand, not the hospital profile. So a visitor who is not signed in gets a ruled "Hospital / Hôpital" line to write on, never a typed name and never the administrators' "not set" notice. A signed-in visitor gets the full letterhead. **Gap:** a public read-only identity endpoint (name, city, address, phone, e-mail, seal; no other settings) in M29, with its contract and proxy rule, would give public forms the real letterhead.
