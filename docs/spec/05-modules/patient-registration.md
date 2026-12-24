# Patient registration

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/01-registration-and-consent.md). All modules: [module table](README.md).

## Purpose

Registers each patient once, finds them again, keeps their identifiers and merges duplicates without losing either history.

## Who uses it

- Jobs (approved job-roles mapping, 10 December): Medical records officer, Receptionist.
- Users named in the source architecture: Registration officer; identity steward.
- A person sees only the menu items, panels and records their job and assignment allow.

## Screens

Names and addresses from `registers/canonical-screens.json`. Every screen below must stay reachable from at least one job.

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Patient search | `/workforce/patients/patient-search` | Identifier, name, birth date or estimated age, contact, match confidence | Open selected patient |
| New patient registration | `/workforce/patients/new-patient-registration` | Names, identifiers and issuer, birth date or estimated flag, relevant demographic fields, contacts, address, language | Register patient |
| Patient identity profile | `/workforce/patients/patient-identity-profile` | Identifiers, demographic source, contacts, verification status, duplicate flags | Request demographic correction |
| Demographic correction | `/workforce/patients/demographic-correction` | Current and proposed values, source, reason, effective time | Submit correction |
| Duplicate identity review | `/workforce/patients/duplicate-identity-review` | Candidate records, distinguishing identifiers, encounters, merge impact | Propose merge |
| Merge approval and lineage | `/workforce/patients/merge-approval-and-lineage` | Survivor, absorbed record, reference changes, approvals, reversal history | Approve reviewed merge |
| Global patient search | `/workforce/workspace/global-patient-search` | Identifiers, demographics, scope and permitted matching results | Open verified patient context |

## Main workflows

- Life cycle: provisional → identified → merged; reversible reviewed merge; IDs never reassigned.
- Search before registration; possible matches require comparison; provisional identities remain visibly provisional; merge requires independent review and must preserve both histories.
- Health IDs come from OHN (national Health ID and patient index). Medicuria stores the OHN Health ID as an identifier from that issuer and never invents one. Lookup and link go through the OHN exchange connection, which is off by default (`programmes.health_id_link`).
- Sex is male or female. It may be left empty only in emergency (unidentified) or mass-casualty quick registration; it is then shown as "Not recorded" and is never an option in a list. Statistics count it as missing data. Older records are not rewritten.
- Emergency registration never requires an invented name or birth date.
- Check-in by QR code with no account (owner, 12 December): staff create a consultation point, Medicuria shows its QR code, the patient scans it and enters their details, joins the queue and is called for vitals. The routine payment rule and the emergency bypass apply.
- Cross-module journey led from here: Outpatient visit.
- Printed output owned here: patient identity card.

## Settings

Made from the settings register on 23 December 2026 (37 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m01.facility.displayLocaleEn` | Date and number format for screens shown in English | `en-CM` | Yes |
| `m01.facility.displayLocaleFr` | Date and number format for screens shown in French | `fr-CM` | Yes |
| `m01.facility.installationType` | Where the hospital's server runs | `ON_PREMISES` | Yes |
| `m01.identityProof.documentTypes` | Accepted identity documents | `NATIONAL_ID, PASSPORT, BIRTH_CERTIFICATE, RESIDENCE_PERMI...` | Yes |
| `m01.identityProof.evidenceKinds` | Accepted identity checks | `DEMOGRAPHICS,MRN,DOCUMENT,GUARDIAN,PROVISIONAL_RECORD` | Yes |
| `m01.identityProof.intakeMinutes` | Time to use a proof for a new booking (minutes) | `30` | Yes |
| `m01.identityProof.presentMinutes` | Time to present a proof (minutes) | `10` | Yes |
| `m01.identityProof.provisionalDays` | Validity of a provisional identity proof (days) | `7` | Yes |
| `m01.identityProof.registrarMayProve` | The person who registered a patient may also prove the identity | on | Yes |
| `m01.identityProof.verifiedDays` | Validity of a verified identity proof (days) | `90` | Yes |
| `m01.identityProof.verifiedPurposes` | Purposes that need a verified identity | none (entered by the hospital) | Yes |
| `m01.reception.appointmentPreparationEn` | What to do before an appointment, English (appointment slip) | `Come 15 minutes early with an identity document and your ...` | Yes |
| `m01.reception.appointmentPreparationFr` | What to do before an appointment, French (appointment slip) | `Venez 15 minutes avant avec une pièce d’identité et votre...` | Yes |
| `m01.reception.consentRemindersOnTasks` | Consent reminders on the reception Tasks page | `HIDDEN` | Yes |
| `m01.reception.dayPlan` | Steps of the reception day on My workday (HH:MM\|English\|French per line) | `["07:00\|Open the desk and check-in points\|Ouvrir le guich...` | Yes |
| `m01.reception.defaultRegistrationLanguage` | Language chosen first on the registration form | `fr` | Yes |
| `m01.reception.defaultTaskKind` | Kind of a task added at reception | empty | Yes |
| `m01.reception.defaultTaskWard` | Department of a task added at reception | empty | Yes |
| `m01.reception.emergencyMark` | Red Emergency mark on emergency arrivals (Arrivals, Today's queue) | `SHOWN` | Yes |
| `m01.reception.frenchWording` | French wording of the reception screens | `CORRECTED` | Yes |
| `m01.reception.identityDocumentType` | Type of identity document at registration | `REQUIRED` | Yes |
| `m01.reception.noAnswerButton` | No answer button on a called person (Arrivals, Today's queue) | `HIDDEN` | Yes |
| `m01.reception.panelVisitType` | Visit type line in the arrival panel | `HIDDEN` | Yes |
| `m01.reception.phonePointPicker` | Check-in point list above the patient phone | `HIDDEN` | Yes |
| `m01.reception.pointBlocks` | Buildings or blocks offered for a check-in point (code\|English\|French per line) | `["A\|A\|A", "B\|B\|B", "C\|C\|C", "D\|D\|D"]` | Yes |
| `m01.reception.pointDepartments` | Departments a check-in point can belong to (code\|English\|French per line) | `["Outpatients\|Outpatients\|Consultations externes", "Mater...` | Yes |
| `m01.reception.pointFloors` | Floors offered for a check-in point (code\|English\|French per line) | `["Ground floor\|Ground floor\|Rez-de-chaussée", "1st floor\|...` | Yes |
| `m01.reception.recordsOfficeRole` | Message role that stands for the records office | `RECORDS_OFFICE` | Yes |
| `m01.reception.reviewQuestionRow` | Pregnancy question row on Review of a check-in point | `HIDDEN` | Yes |
| `m01.reception.stockRequestsScreen` | Stock requests item of the reception menu | `STOCK_REQUESTS` | Yes |
| `m01.reception.teamView` | Reception team page: today only, or with a date and vacant shifts | `DRAWN` | Yes |
| `m01.reception.unsavedChangesWarning` | Warn before leaving a reception form with unsaved changes | `OFF` | Yes |
| `m01.reception.workdayGateScan` | Gate QR scan and attendance on the reception My workday page | `OFF` | Yes |
| `m01.registration.defaultAttributeCodes` | Identity documents and phone numbers a patient record can keep (kind\|code\|English\|French per line) | `["IDENTIFIER_SYSTEM\|NATIONAL_ID\|National ID card\|Carte na...` | Yes |
| `m01.registration.patientNumberDigits` | Digits in the patient number | `7` | Yes |
| `m01.registration.patientNumberPrefix` | Letters in front of the patient number | `SPH` | Yes |
| `m01.registration.patientSearchesPerMinute` | Patient searches one person may make in a minute | `120` | Yes |
| `workflowRules.registration.sex_required` | Patient's sex (male or female) required at registration | On | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A second clerk must verify an identity the first clerk registered | `workflowRules.registration.verifier_differs_from_registrar` | Off | hardcoded | The clerk sees the identity document at the desk. Which purposes need a verified identity is already a setting. |
| A patient merge (and unmerge) is decided by a second person | `workflowRules.registration.merge_second_person` | On | hardcoded | A wrong merge mixes two patients' records; records-management norm. Administrator may switch off. |
| Patient searches allowed per minute per user (zero refuses every search) | `registration.search_rate_per_minute` | 30 | environment value | Today an environment value only; zero blocks search on a fresh install. |

Refuses until configured (installation must supply a value):

- Patient search limit zero: search refused. The installation supplies: 30 per minute as the starting value.

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Hospital patient number (owner decision, 23 December 2026)

- Every patient has a number such as `SPH-0000123`: prefix, dash, digits counting up in one series for each hospital. The prefix and the number of digits are settings; a change applies to new patients only.
- The database gives the number in the transaction that writes the patient record, for every way in. It is unique, never reused and never changed; a repeated registration gives the same number. Patients registered before get theirs in the order of registration (clinical V1380).
- After a merge the kept record keeps its number, and the other number still finds the patient.
- It is the record number of this hospital. The national Health ID comes only from OHN and stays separate.
- Lists, banners, search, papers, labels and wristbands show it. Search and scanning accept it without zeros, without the dash and in small letters. Where a job may not see the patient, the number is not shown.

## Safety

- Hazards this module helps control (architecture hazard register): Wrong patient/action.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: clinical-core. Contract: 5 files, 43 operations, 23 with a described answer.
- Acceptance: 0 of 47 items in `registers/acceptance/modules/patient-registration.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

- QR self check-in code exists (poster, self-registration form, arrival handler) but has not been run; it answers "not configured" until the self check-in actor and facility are set at installation.
- Identity verification needs a second clerk and merges need a second person; both become settings (see Settings).
- Check the code, contracts, database checks and demo data against the male/female rule.

## Open decisions for the owner

- Should the QR self check-in actor and facility become hospital settings instead of installation environment values?

## Traceability

| Item | Values |
|---|---|
| Module ID | M01 |
| File stem | patient-registration |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-m01-identity-extensions-fail-closed-v1.json`, `medicuria-m01-patient-attributes-v1.json`, `medicuria-m01-patient-registry-v1.json`, `medicuria-registration-draft.yaml`, `medicuria-registration-release-gate.yaml` |
| Screens | M01-S01, M01-S02, M01-S03, M01-S04, M01-S05, M01-S06, G-S05 |
| Requirement IDs (`registers/acceptance/specifications/patient-registration.json`) | M01-SPEC-LIFECYCLE, M01-UX-PERSONAS, M01-UX-WORKFLOW, M01-S01-FIELDS, M01-S01-ACTION, M01-S02-FIELDS, M01-S02-ACTION, M01-S03-FIELDS, M01-S03-ACTION, M01-S04-FIELDS, M01-S04-ACTION, M01-S05-FIELDS, M01-S05-ACTION, M01-S06-FIELDS, M01-S06-ACTION, M01-FLOW-W01, M01-PRINT-P01, M01-SAFETY-H01, M01-UX01, M01-UX02, M01-UX03, M01-UX04, M01-UX05, M01-UX06, M01-UX07, M01-UX08, M01-UX09, M01-UX10, M01-ARCH-001 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-W01, PLATFORM-P01, PLATFORM-H01 |
| Other acceptance items (`registers/acceptance/modules/patient-registration.json`) | M01-LIFECYCLE, M01-GATE-FUNCTIONAL, M01-GATE-API, M01-GATE-DATABASE, M01-GATE-WEB, M01-GATE-NATIVE, M01-GATE-SECURITY, M01-GATE-RELIABILITY, M01-GATE-INTEGRATION, M01-GATE-REPORTS, M01-GATE-OPERATIONS, M01-GATE-CLINICAL |
