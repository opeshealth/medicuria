# Modules

All 40 modules and the health programmes, with how far each one is. The stage comes from the top of each module page. When it changes there, change it here.

## The stages

| Stage | Meaning | Modules now |
|---|---|---|
| 0 Not built | No working service or page | 0 |
| 1 Written | A main step is missing or not connected | 8 |
| 2 Built | Every main step works in the code | 8 |
| 3 Checked | Automatic tests with a real database cover the main steps, and it is on the demo | 25 |
| 4 Tried by staff | A member of the hospital's staff did the main work without help | 0 |
| 5 In daily use | A full week at the hospital without paper beside it | 0 |
| 6 Done | The head of the department ticked every box of "Done when" | 0 |

In doubt, the lower stage counts. Only the hospital gives stages 4 to 6. No stage is a clinical, legal or production approval. The full rule: [quality and release](../06-quality-and-release.md), section 2. What is missing: [not built, not proven](../12-not-built-not-proven.md).

## The modules

"Alone" means: by the hospital's own staff, without help. The codes are for developers and are never shown to staff.

| Code | Module | What staff do with it | Stage | Next step | Needed |
|---|---|---|---|---|---|
| M01 | [Patient registration](patient-registration.md) | Register a patient, find them again, print the card. | 3 Checked | Receptionist registers ten patients alone | First days |
| M02 | [Appointments and scheduling](appointments-and-scheduling.md) | Book, move and cancel appointments, and mark arrivals. | 2 Built | Test the step from arrival to queue number | After the first week |
| M03 | [Triage and emergency intake](triage-and-emergency-intake.md) | Set the priority and send the patient to the doctor's queue. | 3 Checked | Hospital approves its priorities; a nurse receives two patients alone | First days |
| M04 | [Encounters, admission and beds](encounters-admission-and-beds.md) | Admit, give a bed, transfer and discharge. | 3 Checked | Staff take one invented patient from admission to a freed bed | After the first week |
| M05 | [Clinical notes and diagnoses](clinical-notes-and-diagnoses.md) | Write and sign the consultation and the diagnosis. | 3 Checked | Doctor writes, signs and prints one consultation alone | First days |
| M06 | [Observations and vitals](observations-and-vitals.md) | Record vital signs and show them to the doctor. | 3 Checked | Nurse records and doctor reads one set alone | First days. Without critical limits no alert comes by itself |
| M07 | [Allergies](allergies.md) | Record allergies, or that there are none. | 3 Checked | Nurse and doctor each record one patient alone | First days |
| M08 | [Medication prescribing](medication-prescribing.md) | Prescribe, with safety checks, straight to the pharmacy. | 3 Checked | Medicines list and rules in force; doctor prescribes alone | First days |
| M09 | [Medication administration](medication-administration.md) | Give the doses due on the ward and record each one. | 3 Checked | Rules for giving medicines in force; nurse does one round alone | After the first week |
| M10 | [Nursing care](nursing-care.md) | Plan care, do ward tasks, hand over the shift, record births. | 2 Built | Test labour, birth, newborn and vaccines | After the first week |
| M11 | [Laboratory](laboratory.md) | Take samples, enter and validate results, print the report. | 3 Checked | Tests, ranges and limits entered; one real order done alone | Second place to open |
| M12 | [Imaging and radiology](imaging-and-radiology.md) | Do the examination, then write and print the report. | 3 Checked | Rooms, examinations and templates entered; one request done alone | After the first week |
| M13 | [Pharmacy dispensing](pharmacy-dispensing.md) | Prepare and hand over medicines; the stock goes down. | 3 Checked | Rule and counted stock for each medicine; pharmacist serves one patient alone | Third place to open. On day one only its queue is looked at |
| M14 | [Surgery and theatre](surgery-and-theatre.md) | Book an operation, do the checks, record it, hand over. | 3 Checked | Rooms, operations and checklist approved; one operation done alone | After the first week |
| M15 | [Blood bank](blood-bank.md) | Test, store, match and issue blood, and follow the transfusion. | 3 Checked | Blood rules entered; one bag followed from donor to bedside | After the first week |
| M16 | [Referrals and transitions](referrals-and-transitions.md) | Refer a patient to another hospital and record the answer. | 3 Checked | Doctor refers one invented patient alone | After the first week |
| M17 | [Specialty clinical packages](specialty-clinical-packages.md) | Follow a patient in one of eight specialty clinics. | 2 Built | Switch on one clinic on the demo and follow one patient to the bill | Not needed |
| M18 | [Patient portal](patient-portal.md) | Open an account for a patient, release documents, answer messages. | 1 Written | Give patients a sign-in of their own and connect the bills | Not needed |
| M19 | [Billing and cashier](billing-and-cashier.md) | Take payments, print receipts, refund, close the shift. | 3 Checked | Billing setup approved; cashier does one full day alone | First days |
| M20 | [Insurance and claims](insurance-and-claims.md) | Check cover, send claims, record the insurer's answer. | 1 Written | Make a payment at the insurance desk settle the bill | After the first week |
| M21 | [Procurement and suppliers](procurement-and-suppliers.md) | Request, approve, order, receive and pay a purchase. | 3 Checked | Staff take one purchase from request to payment alone | After the first week |
| M22 | [Stores](stores.md) | Receive, issue and count general stock. | 3 Checked | First items and shelves entered; storekeeper handles one item alone | After the first week |
| M23 | [Assets and maintenance](assets-and-maintenance.md) | Report, repair and check equipment. | 3 Checked | Ten machines entered; one fault reported and closed alone | After the first week |
| M24 | [Human resources and payroll](human-resources-and-payroll.md) | Keep staff files, rosters and leave, and pay salaries. | 3 Checked | One staff file, roster and leave request, and one month's pay, done alone | After the first week. Staff files behind the accounts: before day one |
| M25 | [Transport and ambulances](transport-and-ambulances.md) | Ask for a vehicle, send it, record arrival and handover. | 1 Written | Show these trips on the driver's phone | After the first week |
| M26 | [Catering and diets](catering-and-diets.md) | Order diets, cook, check and deliver trays. | 2 Built | Put Meal delivery in the nurse's menu | Not needed |
| M27 | [Mortuary](mortuary.md) | Receive a body, record its place, release it to the family. | 2 Built | Send the storage fee to the bill, then follow one case on the demo | After the first week |
| M28 | [Operations and analytics](operations-and-analytics.md) | Read the figures and make the monthly report. | 2 Built | Put the ministry's form in force and make one report on the demo | After the first week |
| M29 | [Facility configuration](facility-configuration.md) | Enter the hospital's name and seal, and change settings. | 2 Built | Connect the published plan of departments to the modules, or remove it | First days |
| M30 | [Terminology and clinical content](terminology-and-clinical-content.md) | Keep the medicines list and the clinical rules. | 3 Checked | Pharmacist adds one medicine and a colleague approves it | First days |
| M31 | [Forms and documents](forms-and-documents.md) | Print papers, and write and sign certificates. | 2 Built | Signing keys on the demo; sign, print and amend one document | First days for printing. Signing: after the first week |
| M32 | [Consent and privacy](consent-and-privacy.md) | Record consent and answer privacy requests. | 3 Checked | Five consents and one request done alone | First days for consent. Privacy office: after the first week |
| M33 | [Identity and access](identity-and-access.md) | Sign in, get a job, lose access on leaving. | 3 Checked | One new colleague added, approved and signed in alone | First days |
| M34 | [Audit and provenance](audit-and-provenance.md) | See who did what and who opened a record. | 3 Checked | Privacy officer finds one opening of a record alone | After the first week. It records from day one |
| M35 | [Interoperability](interoperability.md) | Register partners and approve how data is matched. | 1 Written | Give outgoing messages their content | Not needed |
| M36 | [Devices and gateways](devices-and-gateways.md) | Enrol machines and link them to patients. | 1 Written | Bring accepted readings into vital signs and laboratory | Not needed |
| M37 | [Notifications](notifications.md) | Receive, open and acknowledge alerts. | 3 Checked | Doctor and nurse answer one test alert alone | First days |
| M38 | [Offline synchronization](offline-synchronization.md) | Register phones and decide conflicts. | 1 Written | One service confirms a change sent from a real phone | Not needed |
| M39 | [Tenant and cell fleet](tenant-and-cell-fleet.md) | Record installations and releases. | 1 Written | Decide whether one hospital needs it | Not needed |
| M40 | [Reliability and recovery](reliability-and-recovery.md) | Watch the services, make backups, restore. | 3 Checked | Hospital's IT person checks a backup and restores alone | First days, for the IT administrator |
| — | [Integrated health programmes](health-programmes.md) | Report diseases and link care to national programmes. | 1 Written | Connect OHN on trial and send one weekly report | After the first week. Until then telephone and paper |

## The order in which places open

The next place opens only when the one before has worked for a full day ([the goal](../../GOAL-2026-12-30.md), section 6).

1. Reception and cashier, triage and doctor
2. Laboratory
3. Pharmacy
4. Wards and medicines given to patients
5. Imaging
6. Insurance, human resources, stock and the offices
7. Theatre and blood bank, when their people, lists and rules are in the system
