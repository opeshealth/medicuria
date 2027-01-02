# Patient registration

**Stage: 3 Checked.** Reception can search for a patient, register a new one with a patient number, record the consent, print the patient card and send the patient to the cashier or to triage.
**Next step to the following stage:** a receptionist of the hospital registers ten patients, one of them already on file, without help.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes.

Step by step: [workflow page](../../workflows/01-registration-and-consent.md). All modules: [module table](README.md).

## What it is for

Registers each patient once, finds them again, keeps their identifiers and merges duplicates without losing either history.

## Who uses it

- Reception registers. The records office handles duplicates. Doctors and nurses search and read.
- Jobs with its pages in their menu: Doctor, Medical director, Medical records officer, Nurse, Pharmacist, Receptionist, Specialist doctor, Statistician, Surgeon, Triage nurse, Ward manager.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Search first. If a possible match is found, compare before registering a new person.
- Record the names, birth date, sex, phone and an identity document, and the consent for care at the desk. Sex is male or female. It may stay empty only in an emergency or a mass-casualty registration; it is then shown as "Not recorded".
- The database gives every patient a hospital number such as `SPH-0000123`. Prefix and length are settings. The number is unique, never reused and never changed; a repeated registration gives the same number. Search accepts it without zeros or dash.
- Identity is proved and kept for a set time (`m01.identityProof.verifiedDays`, 90 days). By default the person who registered may prove it alone (`m01.identityProof.registrarMayProve`).
- An emergency patient without a name is registered at once and identified later, from the list of provisional identities. The button "Add emergency patients without a name" puts those registered before the list existed on it, each with its own event. A child can be linked to a parent.
- Two records of one person are merged after a review, by another person unless the hospital allows one person to do both (`workflowRules.registration.merge_second_person`). Both histories stay, the other number still finds the patient, and the chart shows both.
- Before a merge the page shows how much appointments, billing, insurance and pharmacy still hold under the record that will be closed. A service that does not answer is shown as "Not read".
- A patient may check in by phone with the QR code of a check-in point and gets a queue number.
- When a death is recorded, new orders stop and the record is marked.
- Printed here: patient card and registration form.

## Screens

Reception works on these pages:

| Page | Address |
|---|---|
| Register patient | `/workforce?desk=register` |
| Arrivals | `/workforce?desk=arrivals` |
| Patient documents | `/workforce?desk=documents` |

Pages of the module:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Patient search | `/workforce/patients/patient-search` | Identifier, name, birth date or estimated age, contact, match confidence | Open selected patient |
| New patient registration | `/workforce/patients/new-patient-registration` | Names, identifiers and issuer, birth date or estimated flag, relevant demographic fields, contacts, address, language | Register patient |
| Patient identity profile | `/workforce/patients/patient-identity-profile` | Identifiers, demographic source, contacts, verification status, duplicate flags | Request demographic correction |
| Demographic correction | `/workforce/patients/demographic-correction` | Current and proposed values, source, reason, effective time | Submit correction |
| Duplicate identity review | `/workforce/patients/duplicate-identity-review` | Candidate records, distinguishing identifiers, encounters, merge impact | Propose merge |
| Merge approval and lineage | `/workforce/patients/merge-approval-and-lineage` | Survivor, absorbed record, reference changes, approvals, reversal history | Approve reviewed merge |
| Global patient search | `/workforce/workspace/global-patient-search` | Identifiers, demographics, scope and permitted matching results | Open verified patient context |

Other pages in the menus: Arrivals, Register patient, Appointments, Today's queue, Check-in points, Patient phone, Waiting room screen, Patients, Patient documents, Messages, My workday, Tasks, Handover, Incidents, Team & roster, Reports.

## Settings

41 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m01.facility.displayLocaleEn` | Reception pages in English: how a day is written in words | `en-CM` | on a page |
| `m01.facility.displayLocaleFr` | Reception pages in French: how a day is written in words | `fr-CM` | on a page |
| `m01.facility.installationType` | Where the hospital's server runs | `ON_PREMISES` | on a page |
| `m01.identityProof.documentTypes` | Accepted identity documents | `NATIONAL_ID, PASSPORT, BIRTH_CERTIFICATE, RESIDENCE_PERMI...` | on a page |
| `m01.identityProof.evidenceKinds` | Accepted identity checks | `DEMOGRAPHICS,MRN,DOCUMENT,GUARDIAN,PROVISIONAL_RECORD` | on a page |
| `m01.identityProof.intakeMinutes` | Time to use a proof for a new booking (minutes) | `30` | on a page |
| `m01.identityProof.presentMinutes` | Time to present a proof (minutes) | `10` | on a page |
| `m01.identityProof.provisionalDays` | Validity of a provisional identity proof (days) | `7` | on a page |
| `m01.identityProof.registrarMayProve` | The person who registered a patient may also prove the identity | on | on a page |
| `m01.identityProof.verifiedDays` | Validity of a verified identity proof (days) | `90` | on a page |
| `m01.identityProof.verifiedPurposes` | Purposes that need a verified identity | none (the hospital enters it) | on a page |
| `m01.reception.appointmentPreparationEn` | What to do before an appointment, English (appointment slip) | `Come 15 minutes early with an identity document and your ...` | on a page |
| `m01.reception.appointmentPreparationFr` | What to do before an appointment, French (appointment slip) | `Venez 15 minutes avant avec une pièce d’identité et votre...` | on a page |
| `m01.reception.consentRemindersOnTasks` | Consent reminders on the reception Tasks page | `HIDDEN` | on a page |
| `m01.reception.dayPlan` | Steps of the reception day on My workday (HH:MM\|English\|French per line) | `["07:00\|Open the desk and check-in points\|Ouvrir le guich...` | on a page |
| `m01.reception.defaultRegistrationLanguage` | Language chosen first on the registration form | `fr` | on a page |
| `m01.reception.defaultTaskKind` | Kind of a task added at reception | empty | on a page |
| `m01.reception.defaultTaskWard` | Department of a task added at reception | empty | on a page |
| `m01.reception.emergencyMark` | Red Emergency mark on emergency arrivals (Arrivals, Today's queue) | `SHOWN` | on a page |
| `m01.reception.frenchWording` | French wording of the reception screens | `CORRECTED` | on a page |
| `m01.reception.identityDocumentType` | Type of identity document at registration | `REQUIRED` | on a page |
| `m01.reception.noAnswerButton` | No answer button on a called person (Arrivals, Today's queue) | `HIDDEN` | on a page |
| `m01.reception.panelVisitType` | Visit type line in the arrival panel | `HIDDEN` | on a page |
| `m01.reception.phonePointPicker` | Check-in point list above the patient phone | `HIDDEN` | on a page |
| `m01.reception.pointBlocks` | Buildings or blocks offered for a check-in point (code\|English\|French per line) | `["A\|A\|A", "B\|B\|B", "C\|C\|C", "D\|D\|D"]` | on a page |
| `m01.reception.pointDepartments` | Departments a check-in point can belong to (code\|English\|French per line) | `["Outpatients\|Outpatients\|Consultations externes", "Mater...` | on a page |
| `m01.reception.pointFloors` | Floors offered for a check-in point (code\|English\|French per line) | `["Ground floor\|Ground floor\|Rez-de-chaussée", "1st floor\|...` | on a page |
| `m01.reception.recordsOfficeRole` | Message role that stands for the records office | `RECORDS_OFFICE` | on a page |
| `m01.reception.reviewQuestionRow` | Pregnancy question row on Review of a check-in point | `HIDDEN` | on a page |
| `m01.reception.stockRequestsScreen` | Stock requests item of the reception menu | `STOCK_REQUESTS` | on a page |
| `m01.reception.teamView` | Reception team page: today only, or with a date and vacant shifts | `DRAWN` | on a page |
| `m01.reception.unsavedChangesWarning` | Warn before leaving a reception form with unsaved changes | `OFF` | on a page |
| `m01.reception.workdayGateScan` | Gate QR scan and attendance on the reception My workday page | `OFF` | on a page |
| `m01.registration.defaultAttributeCodes` | Identity documents and phone numbers a patient record can keep (kind\|code\|English\|French per line) | `["IDENTIFIER_SYSTEM\|NATIONAL_ID\|National ID card\|Carte na...` | on a page |
| `m01.registration.patientNumberDigits` | Digits in the patient number | `7` | on a page |
| `m01.registration.patientNumberPrefix` | Letters in front of the patient number | `SPH` | on a page |
| `m01.registration.patientSearchesPerMinute` | Patient searches one person may make in a minute | `120` | on a page |
| `workflowRules.registration.merge_second_person` | Another person decides whether two patient records are joined | on | on a page |
| `workflowRules.registration.unmerge_second_person` | Another person decides that joined records are separated again | on | on a page |
| `workflowRules.registration.identity_second_person` | Another person than the registrar verifies the patient's identity | on | on a page |
| `workflowRules.registration.codes_second_person` | Another person approves the hospital's own codes for identifiers and contacts | on | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: clinical-core. The contract files are named under Reference. The two `medicuria-registration-*` files hold no operation, and nothing in the identity extensions file is built (guardian, Health ID and other-facility search routes).
<!-- BEGIN FROM MODULE-MAP -->
- Tables (29, in the database of clinical-core, schema `public`): `patient_*`.
- Sends: `patient.merged`, `patient.unmerged` to programmes; `patient.identity.proofs_revoked`, `patient.death_marked` to M02; deaths also to M18.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Triage (M03) receives arrivals; appointments (M02) use the identity proof.
- Consent (M32) receives consent still to be collected.
- Death is told to the patient portal (M18) and to appointments (M02). Merges are told to the health programmes.
- The national Health ID comes only from OHN, through the exchange of the [health programmes](health-programmes.md). Medicuria never invents one. The link is off by default. The registration desk reads a Health ID the patient already has (patients list, patient panel, printed patient card) with its own narrow right `programmes:healthid:read` while `programmes.reception_reads_health_id` is on (the default, since 28 December 2026); it never searches, requests or links one. Written, not yet checked on the demo.
- Verify identity starts with the document type and number typed at registration; the clerk compares them with the document in hand and confirms. Written, not yet checked on the demo.
- Who records the insurance cover is the hospital's choice (`reception_records_cover`, off at the start, changed by two people in the control panel). Off: the insurance desk records it and the registration desk reads it and sends the patient there. On: on the visit of a registered patient paid by insurance, the desk fills in the insurer, the policy and member numbers and the dates, with its own narrow right `m20:cover_record_desk`. Written, not yet checked on the demo. On the form of a new patient the fields come only after the patient is registered (the cover needs the record).
- Leads this path across modules: outpatient visit.

## Not built or not proven

- OHN is not connected, so no real Health ID has been linked.
- QR self check-in answers only when the installation gives it an account and a facility. These are installation values, not settings on a page.
- The registration form does not check the phone number: letters are kept as typed.
- A registration brought over from the hospital's former system keeps its original time and says in the audit which export it came from and when it was loaded (V1698). The service itself can never write that. Written, not yet checked.
- A phone number and an old file number are found among any number of patients through a keyed token (V1696). Written, not yet checked. Numbers saved before V1696 have no token and are still opened one by one, the newest 20,000 phones and 50,000 file numbers.
- The search by name compares a form of the name without accents, case and punctuation that the database keeps beside the name (V1699), and the start of a record reference is looked up in the key. The results are the same as before. Written, compared on 58,130 invented patients, not yet checked on the demo.
- Similar patients are shown while reception fills in the form, once the name stands with a birth date or a phone, and are checked again at Save. Written, not checked. The older form of the other jobs (`RegistrationForm.tsx`) still has its own button for it.
- Automatic tests use invented patients; they are not hospital approval.
- Launch test repairs of 28 December 2026, written and not yet checked on the demo: the date of birth on the reception forms adds its separators while typing; removing a paid ticket warns and asks for a tick (a refund task to the cashier is not built); a linked walk-in shows the record's name and number; form errors sit above the buttons.

## Done when

- [ ] A receptionist registers a new patient, gets the patient number, reloads the page and finds the same record by name, phone and number.
- [ ] The same person registered a second time brings up the first record, and no second one is made without a decision.
- [ ] An emergency patient without a name is registered at once; the name is added later on the same record.
- [ ] The patient card and the registration form are printed, and carry the same name, birth date and number as the screen.
- [ ] The new patient is seen by the cashier or by triage without being typed again.
- [ ] The records officer joins two records; the old number still finds the patient, and both histories are there.
- [ ] A job without the right cannot register or join records, also when it opens the address directly.
- [ ] The whole work is done once in French, and once at phone width.

## Reference

| Item | Values |
|---|---|
| Module ID | M01 |
| Contracts (`contracts/openapi/`) | `medicuria-m01-identity-extensions-fail-closed-v1.json`, `medicuria-m01-patient-attributes-v1.json`, `medicuria-m01-patient-registry-v1.json`, `medicuria-merge-check-v1.yaml`, `medicuria-registration-draft.yaml`, `medicuria-registration-release-gate.yaml` |
| Screens | M01-S01, M01-S02, M01-S03, M01-S04, M01-S05, M01-S06, G-S05 |

- 28 December 2026 (written, not checked): reception forms show each error under its own field, with one counted line at the top of the form; the boxes under the form are gone.
