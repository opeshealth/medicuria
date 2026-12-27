# Configuration

Medicuria will run in more than 100 institutions. **Anything that differs between hospitals is a setting**: chosen at installation, changeable later by the hospital's administrators, never written in code (owner, 12 and 13 December). This includes every blocker, check, approval step and two-person rule.

## 1. Principles

1. **Industry-standard default, shortest real path.** Each setting ships with a default. Workflow hand-offs default to the shortest real path of Cameroon practice: the doctor prescribes and the pharmacy sees it; laboratory and imaging orders reach their queues directly. Extra approval or second-person steps are switched on by a hospital that wants them.
2. **Patient-safety checks on by default.** Allergy, interaction and dose checks, critical-result read-back, blood compatibility and surgical counts stay on. Switching off a check that protects patients is an administrator's audited decision, and the owner is told before such a default is changed.
3. **The database enforces the same rule as the code.** When a check becomes a setting, the database check stays and reads the setting **stamped on the row** at write time, for example `CHECK (approved_by <> created_by OR single_person_allowed)`. A database check cannot read a settings table, so the stamp keeps the backstop and the audit trail and nobody can bypass the rule.
4. **No self-approval, ever.** Turning a second-person rule off removes the second step; it never lets a person approve their own request (see the fixed rules).
5. **Every change is recorded.** A settings change has an author, a reason code and a version; it is audited and refused if it is based on a stale version (the pattern of the existing order-flow settings).
6. **Safety controls are not settings.** Permissions, row-level security, tenant isolation, audit, sign-in and the Issue #71 gates are fixed.
7. **Questions do not block work.** When a build choice would otherwise wait for an answer (a threshold, who approves, a retention period), it is built as a setting with a stated default and the work continues.

## 2. How settings work today

- The register has **730 settings** (24 December 2026, counted by `python tools/build_facility_settings.py --check`). Each entry holds the key, the name in both languages, the default, the reason for the default, the service that owns it and the right needed to change it.
- Files: `registers/facility-settings.json` and one file per subject in `registers/facility-settings.d/`. `python tools/build_facility_settings.py` joins them into the list the web app shows. A hand edit of that list is overwritten.
- The value itself is kept by the service that uses it, with every earlier version, the person, the time and the reason.
- `tools/check_hardcoded_settings.py` fails when a hospital value is written in code. A constant that is truly not a hospital choice goes into `registers/hardcoded-settings-allowlist.json` with its reason.
- **705 can be changed on a screen.** 25 are chosen at installation; the settings page shows them read-only and says where they are changed. `registers/facility-settings-forms.json` holds this for each setting without a module form, and the build fails for a setting that has no way to be changed.
- Most changes apply at once. 19 need a restart of the service; the entry says so (`effect`).
- Switching off one of 14 marked safety checks asks again with a warning.

**Where a person changes them**

| Who | Where |
|---|---|
| IT administrator | Menu **Settings**: find a setting, change it, give the reason, save. **Change history** shows every change |
| Hospital director | **Hospital settings** |
| Head of a service | The settings page of that service, for example laboratory or billing, when the job holds the right |
| Installer | Installation values: host name, backup folders, certificates ([installation](../deployment-manager/operations/INSTALL-HOSPITAL.md)) |

Some changes wait for a second person. Step by step: [administrator settings](../workflows/23-administrator-settings.md). Adding one in the code: [10-how-to-change.md](10-how-to-change.md).

**Settings by module** (each page lists them with their defaults; together 717)

| Module | Settings |
|---|---|
| [Patient registration](05-modules/patient-registration.md) | 38 |
| [Appointments and scheduling](05-modules/appointments-and-scheduling.md) | 4 |
| [Triage and emergency intake](05-modules/triage-and-emergency-intake.md) | 32 |
| [Encounters, admission and beds](05-modules/encounters-admission-and-beds.md) | 21 |
| [Clinical notes and diagnoses](05-modules/clinical-notes-and-diagnoses.md) | 10 |
| [Observations and vitals](05-modules/observations-and-vitals.md) | 10 |
| [Allergies](05-modules/allergies.md) | 2 |
| [Medication prescribing](05-modules/medication-prescribing.md) | 12 |
| [Medication administration](05-modules/medication-administration.md) | 5 |
| [Nursing care](05-modules/nursing-care.md) | 32 |
| [Laboratory](05-modules/laboratory.md) | 29 |
| [Imaging and radiology](05-modules/imaging-and-radiology.md) | 22 |
| [Pharmacy dispensing](05-modules/pharmacy-dispensing.md) | 16 |
| [Surgery and theatre](05-modules/surgery-and-theatre.md) | 20 |
| [Blood bank](05-modules/blood-bank.md) | 17 |
| [Referrals and transitions](05-modules/referrals-and-transitions.md) | 8 |
| [Specialty clinical packages](05-modules/specialty-clinical-packages.md) | 2 |
| [Patient portal](05-modules/patient-portal.md) | 7 |
| [Billing and cashier](05-modules/billing-and-cashier.md) | 88 |
| [Insurance and claims](05-modules/insurance-and-claims.md) | 4 |
| [Procurement and suppliers](05-modules/procurement-and-suppliers.md) | 16 |
| [Stores](05-modules/stores.md) | 37 |
| [Assets and maintenance](05-modules/assets-and-maintenance.md) | 8 |
| [Human resources and payroll](05-modules/human-resources-and-payroll.md) | 65 |
| [Transport and ambulances](05-modules/transport-and-ambulances.md) | 8 |
| [Catering and diets](05-modules/catering-and-diets.md) | 6 |
| [Mortuary](05-modules/mortuary.md) | 6 |
| [Operations and analytics](05-modules/operations-and-analytics.md) | 21 |
| [Facility configuration](05-modules/facility-configuration.md) | 21 |
| [Terminology and clinical content](05-modules/terminology-and-clinical-content.md) | 4 |
| [Forms and documents](05-modules/forms-and-documents.md) | 21 |
| [Consent and privacy](05-modules/consent-and-privacy.md) | 14 |
| [Identity and access](05-modules/identity-and-access.md) | 22 |
| [Audit and provenance](05-modules/audit-and-provenance.md) | 3 |
| [Interoperability](05-modules/interoperability.md) | 4 |
| [Devices and gateways](05-modules/devices-and-gateways.md) | 1 |
| [Notifications](05-modules/notifications.md) | 16 |
| [Offline synchronization](05-modules/offline-synchronization.md) | 6 |
| [Reliability and recovery](05-modules/reliability-and-recovery.md) | 32 |
| [Health programmes](05-modules/health-programmes.md) | 26 |

## 3. Installation profile

**Not built.** Today a hospital is installed with the defaults, and the administrator changes them on the screens. The plan (backend plan, phase F):

1. **Installer step:** shows the catalogue grouped by area (triage, orders, pharmacy, billing, staff, prints), defaults pre-filled; the administrator's choices are saved in the installation plan.
2. **Applied through the services' own APIs** on first start, as recorded, audited settings changes. Nothing is written directly into databases.
3. **Export and import:** one hospital's settings can be exported and imported into another installation, reviewing each difference before applying it.
4. **Starting profiles** (plain files in the repository): shortest real path (the default); teaching hospital with extra checks; small clinic.
5. **Site inputs** that are not hospital settings (certificates, secrets, database addresses, the Issue #71 references) stay in the installation checklist `deploy/production/REQUIRED_INPUTS.md`.

**Clinical starting content** (dose policy, prescribing rule packages, laboratory critical limits, blood compatibility, acuity policy) is not invented by the installer. A hospital either loads approved content or starts from a template marked "not approved" that its clinical lead must approve in the product; until then the module refuses, as it does today. Whether such templates are shipped at all is an open decision.

## 4. Hospital values that are always settings

Hospital name in English and French, address, telephone, email, city on the seal, seal (two variants), logo, watermark, currency (XAF with no decimals at Padre Pio Hospital), language, date and time format, time zone (default Africa/Douala), fees and tariffs, tax rates, payment methods, wards, beds, departments, job definitions and refused job combinations, document templates, message templates, retention periods, statistics identifiers (facility code, district, region, DHIS2 identifiers), reason lists. Demo values of these must never carry over to a real hospital.

## 5. Second persons, payment and first-day blockers

These tables were compared with the settings register on 24 December. They show the main rules, not every one.

### Steps that can ask for a second person

"On" means the rule in the middle column applies. Read the rule: for some, "on" is the stricter choice, for others the easier one.

| Module | Rule | Setting | Default |
|---|---|---|---|
| Triage and emergency intake | Second clinician sets the triage priority | `orderFlow.triageSecondCheck` | Off |
| Triage and emergency intake | Another person must confirm the outcome of an emergency case | `workflowRules.emergency.outcome_second_person` | Off |
| Triage and emergency intake | The person who sent an emergency handover may also accept it | `workflowRules.triage.emergency_handover_same_person` | On |
| Triage and emergency intake | Emergency settings changes need a second person | `emergency.settings_two_person` | On |
| Encounters, admission and beds | Another person must approve an admission | `workflowRules.encounter.admission_second_person` | Off |
| Encounters, admission and beds | Another person must confirm how a stay ended (discharge, death) | `workflowRules.encounter.outcome_second_person` | Off |
| Encounters, admission and beds | Another person must accept a transfer to a ward | `workflowRules.encounter.transfer_second_person` | Off |
| Clinical notes and diagnoses | A second clinician must review a doctor's note before it is signed | `workflowRules.note.second_review_required` | Off |
| Observations and vitals | A change of the device-reading rule needs a second person | `observation.device_verification.second_person` | Off |
| Observations and vitals | Another person must acknowledge a critical measurement | `workflowRules.observation.alert_second_person` | Off |
| Observations and vitals | Another person must approve a critical limit | `workflowRules.observation.policy_second_person` | Off |
| Observations and vitals | Another person must verify a measurement | `workflowRules.observation.verification_second_person` | Off |
| Allergies | Another person must confirm an allergy reconciliation | `workflowRules.allergy.reconciliation_second_person` | Off |
| Medication prescribing | Another person must check a high-alert prescription before it is signed | `workflowRules.medication.high_alert_second_check` | Off |
| Medication prescribing | Another person must confirm a medicines reconciliation | `workflowRules.medication.reconciliation_second_person` | Off |
| Medication administration | A second person confirms a dose given without scanning | `workflowRules.medication.manual_dose_second_person` | On |
| Nursing care | Newborn record number: the midwife who checked the tag may also confirm it | `maternity.newborn.confirm_single_person_allowed` | On |
| Nursing care | A care plan waits for a second person | `m10.carePlan.secondPerson` | Off |
| Laboratory | Second person validates an accepted analyser result | `lab.analyserSecondPerson` | On |
| Laboratory | The laboratory manager may approve their own proposal | `lab.managerMayApproveOwnProposal` | On |
| Laboratory | One person may validate the result they entered | `lab.ownResultValidationAllowed` | Off |
| Laboratory | Another person must record the call to the doctor of a paper request | `lab.paperRequestCallSecondPerson` | Off |
| Laboratory | A second person approves the retirement of a test or limit | `lab.retireSecondPerson` | On |
| Imaging and radiology | A risky screening is reviewed by someone other than the requester | `m12.workflow.riskyScreeningSecondPerson` | Off |
| Imaging and radiology | A second reader must verify an imaging report | `workflowRules.imaging.report_second_reader` | Off |
| Pharmacy dispensing | A change of medicine needs a second person | `m13.dispensing.substitutionSecondPerson` | `NOT_APPROVED_SUBSTITUTE` |
| Pharmacy dispensing | Medicines that need a second person before release | `m13.dispensing.secondCheckScope` | `CONTROLLED` |
| Surgery and theatre | Theatre settings change only after a second person approves (1 = yes, 0 = no) | `settings_second_person` | Off |
| Blood bank | A second qualified person of the blood bank may do the second check (off: the head only) | `blood_second_check_by_colleague` | On |
| Blood bank | One person may record and validate a blood group or a cross-match (1 = yes, 0 = no) | `blood_lab_one_person_allowed` | Off |
| Referrals and transitions | Let one person take the second-person steps of the drawn referral registers | `m16_register_single_person_allowed` | Off |
| Referrals and transitions | Another person must authorise a referral before it is sent, and close it | `referral_second_person` | Off |
| Billing and cashier | Reversing a charge waits for a second person (1 = yes, 0 = no) | `charge_reversal_needs_second_person` | Off |
| Billing and cashier | A credit note waits for a second person (1 = yes, 0 = no) | `credit_note_needs_second_person` | Off |
| Billing and cashier | Cancelling an invoice is a request that a second person decides (1 = yes, 0 = no) | `invoice_cancellation_needs_request` | Off |
| Billing and cashier | An entry of the director's own account waits for a second person's confirmation (1 = yes, 0 = no) | `director_account_second_person` | Off |
| Billing and cashier | Moving money between accounts waits for a second person (1 = yes, 0 = no) | `money_transfer_needs_second_person` | Off |
| Billing and cashier | A payer's share typed on the invoice waits for a second person (1 = yes, 0 = no) | `payer_share_needs_second_person` | Off |
| Billing and cashier | Another person than the cashier counts and closes the shift (1 = yes, 0 = no: the cashier may close the own shift) | `shift_close_second_person` | Off |
| Insurance and claims | Let one person take the second-person steps of the drawn insurance registers | `m20_register_single_person_allowed` | Off |
| Procurement and suppliers | One person may record and approve the same procurement form (1 = yes, 0 = no: a second person approves) | `procurement_forms_single_person_allowed` | Off |
| Procurement and suppliers | An order needs a budget of the department that pays (1 = yes, 0 = no: without a budget the order goes out and is marked) | `order_needs_budget` | Off |
| Procurement and suppliers | The person who asked for or received the goods does not record the payment (1 = yes, 0 = no) | `supplier_payment_separate_people` | On |
| Procurement and suppliers | A change to a supplier's details waits for a second person (1 = yes, 0 = no) | `supplier_change_confirmation` | On |
| Procurement and suppliers | Purchases and supplier bills above this amount need two signatures (0 = off) | `two_signatures_above_minor` | `0` |
| Stores | Department head approves a stock request before the stock office sees it (1 = yes, 0 = no) | `request_head_approval_required` | Off |
| Stores | Stock office approves a department stock request before picking (1 = yes, 0 = no: a submitted request goes straight to picking) | `request_office_approval_required` | Off |
| Stores | One person may record and sign the same stock office form (1 = yes, 0 = no: a second person signs or witnesses) | `stock_forms_single_person_allowed` | Off |
| Human resources and payroll | Who approves a department roster: DIRECTOR (hospital director), REVIEWER (roster reviewer in human resources) or EITHER | `department_roster_approver` | `DIRECTOR` |
| Human resources and payroll | Who decides vacancies, posts, the staffing plan and job offers: DIRECTOR (hospital director), HR (human resources) or EITHER | `recruitment_approver` | `DIRECTOR` |
| Human resources and payroll | Who decides the leave of a head of department or assistant: DIRECTOR (hospital director), HR (human resources) or EITHER | `head_leave_approver` | `EITHER` |
| Human resources and payroll | Who decides the leave of other staff: HEAD (the head of the department; where there is none, the hospital director or human resources) or HR | `staff_leave_approver` | `HEAD` |
| Human resources and payroll | Who reads and treats blood exposure reports of staff: MEDICAL_DIRECTOR (medical director), HR (human resources) or EITHER | `exposure_report_reader` | `MEDICAL_DIRECTOR` |
| Insurance and claims | Another person checks a claim before it is sent | `claim_check_second_person` | On |
| Insurance and claims | Another person approves an insurer, its terms and its rules | `insurer_setup_second_person` | On |
| Insurance and claims | Another person records the insurer’s agreement | `insurer_agreement_second_person` | On |
| Insurance and claims | Another person confirms the insurer’s payment answer | `claim_payment_answer_second_person` | On |
| Insurance and claims | Another person decides that a refused claim is given up | `claim_write_off_second_person` | On |
| Billing and cashier | A refund is decided by another person than the one who asked for it (1 = yes, 0 = no: the same person may) | `refund_needs_second_person` | On |
| Billing and cashier | The cancellation of an invoice is decided by another person than the one who asked for it (1 = yes, 0 = no: the same person may) | `invoice_cancellation_needs_second_person` | On |
| Billing and cashier | A payment that did not come in cash is checked by another person than the one who recorded it (1 = yes, 0 = no: the same person may) | `transfer_check_needs_second_person` | On |
| Billing and cashier | Credit and exemptions are decided by another person than the one who asked for them (1 = yes, 0 = no: the same person may) | `credit_exemption_needs_second_person` | On |
| Billing and cashier | A disputed invoice is answered by another person than the one who recorded the dispute (1 = yes, 0 = no: the same person may) | `dispute_needs_second_person` | On |
| Billing and cashier | A supplier bill is approved or refused by another person than the one who recorded it (1 = yes, 0 = no: the same person may) | `supplier_bill_needs_second_person` | On |
| Procurement and suppliers | The invoice of a purchase is matched and paid by a second person (1 = yes, 0 = no: the same person may) | `supplier_invoice_needs_second_person` | On |
| Billing and cashier | Ages of unpaid supplier bills, in days after the due date | `supplier_ageing_days` | 30, 60 |
| Insurance and claims | A second person approves claims | `claim_second_person_required` | Off |
| Insurance and claims | Who records the insurer’s answer to a request | `insurer_answer_recorder` | `FINANCE_MANAGER` |
| Terminology and clinical content | Who decides the clinical governance reviews | `m30.governance.decider` | `MEDICAL_DIRECTOR` |
| Clinical notes and diagnoses | The hospital director may read patients’ signed notes (reading only, each opening recorded; the director cannot change it) | `workflowRules.note.director_reads` | Off |
| Human resources and payroll | A second person must approve that somebody leaves (1 = yes, 0 = no) | `leaving_second_person_required` | On |
| Human resources and payroll | A second person approves a new head of department or assistant (1 = yes, 0 = no) | `department_head_two_person` | Off |
| Human resources and payroll | Approval steps for a payroll run (2 or 3) | `pay_run_approval_steps` | `3` |
| Human resources and payroll | A second person records the filing of a CNPS or tax declaration (1 = yes, 0 = no) | `declaration_filing_two_person` | Off |
| Transport and ambulances | Let one person take the second-person steps of the drawn transport registers | `register_single_person_allowed` | Off |
| Catering and diets | People needed to put a diet order in force (1: its author alone) | `diet_order_people` | `1` |
| Catering and diets | People needed to let a meal leave the kitchen (1: the person who planned it may; never the cook) | `meal_dispatch_people` | `1` |
| Mortuary | A body move is confirmed by another person | `custody_move_second_person` | Off |
| Facility configuration | Every change of the hospital profile waits for a second person | `profile_second_person` | Off |
| Facility configuration | The person who approves a configuration change also confirms its impact (off: the records office first) | `approval_covers_impact` | On |
| Surgery and theatre | In an emergency, theatre goes on before a second person confirms the consent exception | `theatre_exception_before_confirmation` | On |
| Terminology and clinical content | Who writes and approves the prescribing rule package | `m30.rulePackageApproval` | `THREE_JOBS` |
| Forms and documents | A second person confirms each drawn administration step marked for a second person (for example Migration done) (1 = yes, 0 = no) | `admin_step_second_person` | Off |
| Consent and privacy | How consent for care counts: at the desk at once (AT_DESK), or after a second and a third person approve it (SECOND_PERSON) | `privacy.careConsentApproval` | `AT_DESK` |
| Identity and access | A settings change needs a second person | `identity.settings_second_person_required` | On |
| Identity and access | Who approves staff accounts | `m33.staff.accountApprover` | `HUMAN_RESOURCES` |
| Health programmes | Let the author also take a programme register step drawn for a second person (0 off, 1 on) | `programmes.register_single_person_verify` | Off |

An inventory of 13 December proposed names such as `workflowRules.billing.refund_approval` for about 100 rules. Many were built under another name, some were not built. The proposals are no longer on the module pages; they are only in the Git history. **A name that is not in the register is not a setting.** Nobody has checked the 100 rules one by one again.

### Payment before service

Outpatients pay first. Emergency and admitted patients never wait. See [paying before service](../workflows/08-paying-before-service.md).

| Module | Rule | Setting | Default |
|---|---|---|---|
| Triage and emergency intake | Hours an emergency patient is treated before paying, at the longest | `m03.emergency.paysLaterHours` | `72` |
| Triage and emergency intake | While billing does not answer, a routine patient | `m03.payment.whenBillingDoesNotAnswer` | `CONTINUE` |
| Triage and emergency intake | Emergency visit at reception does not wait for the cashier | `m03.reception.emergencyVisitBypassesPayment` | On |
| Triage and emergency intake | Payment cleared before a routine patient is called and sees the doctor | `workflowRules.triage.payment_before_consultation` | On |
| Encounters, admission and beds | An unpaid inpatient's bed is freed only once the cashier is paid | `workflowRules.discharge.payment_before_bed_release` | On |
| Billing and cashier | At night the ward may let an unpaid patient leave, with a written reason; the debt stays (20:00 to 07:00, both hours are settings) | `discharge_night_release` | On |
| Billing and cashier | A transfer or mobile payment ends the wait at discharge before a second person checked it | `discharge_accepts_unverified_transfer` | On |
| Billing and cashier | A transfer or mobile payment lets the patient go on to triage and the doctor before a second person checked it | `consultation_accepts_unverified_transfer` | On |
| Billing and cashier | A routine patient waits when the hospital has set no consultation fee | `missing_consultation_fee_holds_patient` | Off |
| Billing and cashier | An insurer's share must be the agreed one; another needs a written reason and the right to approve credit | `insurer_share_follows_agreement` | On |
| Laboratory | A laboratory test is paid before the sample is taken | `workflowRules.lab.payment_before_collection` | On |
| Imaging and radiology | Payment before the scan (never for emergencies) | `m12.workflow.paymentBeforeScan` | On |
| Pharmacy dispensing | Medicines wait for payment: an outpatient pays before the medicine is handed over | `m13.dispensing.medicinesWaitForPayment` | On |
| Billing and cashier | Accept approved credit as clearance | `m19.clearancePolicy.acceptCredit` | On |
| Billing and cashier | Accept an approved exemption as clearance | `m19.clearancePolicy.acceptExemption` | On |
| Billing and cashier | Accept insurance cover as clearance | `m19.clearancePolicy.acceptInsurance` | On |
| Billing and cashier | Check payment clearance before a routine triage call | `m19.clearancePolicy.routineCheck` | On |
| Billing and cashier | A planned procedure waits until the patient has paid (1 = yes, 0 = no) | `procedures_wait_for_payment` | On |
| Billing and cashier | Blood leaves the blood bank once the patient has paid (1 = yes, 0 = no) | `transfusions_wait_for_payment` | On |
| Billing and cashier | A planned ambulance trip leaves once the patient has paid (1 = yes, 0 = no) | `trips_wait_for_payment` | On |
| Billing and cashier | A clinic session waits until the patient has paid (1 = yes, 0 = no) | `specialty_sessions_wait_for_payment` | Off |
| Nursing and maternity | An antenatal visit is paid before it starts | `workflowRules.maternity.payment_before_visit` | Off |
| Nursing and maternity | A planned birth is paid before the woman is received for it | `workflowRules.maternity.payment_before_planned_birth` | Off |

### What stops work on a new installation until it is entered

Written on 13 December and not tried again on an empty installation since. Check each line on the new installation.

| Module | What refuses | What the installation supplies |
|---|---|---|
| Medication administration | No active dose administration policy: every dose is refused | Clinical: a starting template marked not approved; the medication safety lead approves it in the product |
| Medication prescribing | No prescribing rule package or evaluator: prescribing refused; formulary entry not active | Clinical: national formulary loaded through clinical content; rule package approved by the clinical content owner |
| Pharmacy dispensing | No product control rule, preparation checks or recipient checks: dispensing refused | Non-clinical default per product (not controlled, no witness, limit = ordered quantity); controlled list chosen by the pharmacist |
| Blood bank | No screening, storage or compatibility policy: blood bank refuses | Clinical: starting template marked not approved; blood bank scientist approves |
| Imaging and radiology | No screening protocol, imaging room or report template | Rooms and templates entered at installation; screening protocol approved by the radiologist |
| Laboratory | No panel definitions; empty validator registry | Test catalogue loaded at installation; validator grant for the laboratory manager |
| Clinical notes and diagnoses | Note signing privilege codes empty: nobody can sign | doctor and nurse privilege codes as the starting value |
| Billing and cashier | Billing has nothing configured | Currency (XAF, 0 decimals at Padre Pio), tariffs, charge codes, payment methods entered at installation |
| Surgery and theatre | Theatre screens refuse until procedures, rooms and checklist are defined | Rooms and procedure list entered at installation; WHO checklist as starting template |
| Catering and diets | Allergy age and meal window have no value: trays blocked | Proposed 72 hours and 60 minutes, confirmed by clinical governance |
| Human resources and payroll | Minimum rest hours has no value | Proposed 8 hours, confirmed by HR |

A price is also needed for every test, scan and medicine. Without one, an outpatient's service waits until a person gives a reason.

### Fixed rules, never settings

1. Nobody grants, onboards or approves something for themselves: access, privileges, credentials, pay, leave, overtime, attendance, purchases, expenses.
2. Emergency (break-glass) access is always reviewed afterwards by a different person.
3. A second person reviews any audit export, release of an audit hold, or retention decision on audit evidence.
4. Release of a legal hold and fulfilment of an erasure request are done by different people.
5. A restore from backup is approved by a second person (it overwrites live records).
6. Medicines the hospital marks as controlled need a witnessed record when given or handed over. The hospital chooses which products are controlled.
7. A signing key is never approved by its holder; a countersignature, where a document needs one, is by another person.
8. Whenever a witness, handover or receipt step exists, it is done by a different person. The setting decides whether the step exists, not who does it.
9. Records are only ever added to: dose records, payments, verified results, ledgers and audit. A refund never exceeds the payment. The person who gives a dose is the person who checked it. A merged patient stays merged until an approved unmerge.
10. Row-level security, restricted runtime database roles and least-privilege roles are never settings.
11. Automatic patient-safety checks stay on: allergy, interaction and dose rules, critical-result read-back, blood compatibility, surgical counts and checklist phases, identification of the deceased. An administrator may decide whether a rule can be overridden with a reason; the check is not silently removed.
12. Emergency care never waits for payment.
13. The Issue #71 release gates are installation-level controls set by the owner, not hospital settings.
14. Vendor operator controls for releases, migrations and fencing (tenant and cell fleet) are not on the hospital settings dashboard.

## Open decisions for the owner

1. May the installer ship clinical starting templates marked "not approved", or must every hospital load its own approved content?
2. Values with no starting value yet: shortest rest between two shifts (`min_rest_hours`), age of the last allergy check for trays (`allergy_max_age_hours`), length of a meal service (`meal_window_minutes`). The hospital must give them.
