# Configuration

Medicuria is installed in many hospitals, each with its own server. **Anything that differs between hospitals is a setting**: it has a working default, the hospital's administrators change it, and it is never written in code. This includes blockers, checks, approval steps and two-person rules. The few rules that are never settings are [at the end](#fixed-rules-never-settings).

## 1. Principles

1. **Industry-standard default, shortest real path.** Each setting ships with a default. Workflow hand-offs default to the shortest real path of Cameroon practice: the doctor prescribes and the pharmacy sees it; laboratory and imaging orders reach their queues directly. Extra approval or second-person steps are switched on by a hospital that wants them.
2. **Patient-safety checks on by default.** Allergy, interaction and dose checks, critical-result read-back, blood compatibility and surgical counts stay on. Switching off a check that protects patients is an administrator's audited decision, and the owner is told before such a default is changed.
3. **The database enforces the same rule as the code.** When a check becomes a setting, the database check stays and reads the setting **stamped on the row** at write time, for example `CHECK (approved_by <> created_by OR single_person_allowed)`. A database check cannot read a settings table, so the stamp keeps the backstop and the audit trail and nobody can bypass the rule.
4. **A second person is a choice, except in the fixed rules.** When a hospital switches such a rule off, one person who holds both rights may do both steps; the record keeps which rule was in force. Switching one off takes a reason and a second person (`switch_off_needs_second_person`, and `workflowRules.settings.switch_off_second_person` for the clinical rules).
5. **Every change is recorded** with its author, time, reason and version. It is refused when somebody else changed the value meanwhile.
6. **Safety controls are not settings.** Permissions, row-level security, tenant isolation, audit, sign-in and the Issue #71 gates are fixed.
7. **Questions do not block work.** When a build choice would otherwise wait for an answer (a threshold, who approves, a retention period), it is built as a setting with a stated default and the work continues.

## 2. How settings work today

- The register has **941 settings** (28 December 2026). `python tools/build_facility_settings.py --check` counts them. Each entry holds the key, the name in both languages, the default, the reason for the default, the service that owns it and the right needed to change it.
- Files: `registers/facility-settings.json` and one file per subject in `registers/facility-settings.d/`. `python tools/build_facility_settings.py` joins them into the list the web app shows. A hand edit of that list is overwritten.
- The value itself is kept by the service that uses it, with every earlier version, the person, the time and the reason.
- `tools/check_hardcoded_settings.py` fails when a hospital value is written in code. A constant that is truly not a hospital choice goes into `registers/hardcoded-settings-allowlist.json` with its reason.
- **926 can be changed on a screen.** 15 are chosen at installation; the settings page shows them read-only and says where they are changed. `registers/facility-settings-forms.json` holds this for each setting without a module form, and the build fails for a setting that has no way to be changed.
- Most changes apply at once. 12 need a restart of the service; the entry says so (`effect`).
- 93 settings are marked as safety checks. Loosening one asks again with a warning.

**Where a person changes them**

| Who | Where |
|---|---|
| IT administrator | Menu **Settings**: find a setting, change it, give the reason, save. **Change history** shows every change |
| Hospital director | **Hospital settings** |
| Head of a service | The settings page of that service, for example laboratory or billing, when the job holds the right |
| Installer | Installation values: host name, backup folders, certificates ([installation](../deployment-manager/operations/INSTALL-HOSPITAL.md)) |

Some changes wait for a second person. Step by step: [administrator settings](../workflows/23-administrator-settings.md). Adding one in the code: [10-how-to-change.md](10-how-to-change.md).

Each [module page](05-modules/README.md) lists its settings with their defaults.

## 3. Installation profile

**Not built.** Today a hospital is installed with the defaults, and the administrator changes them on the screens. Planned: choosing settings in the installer, exporting them from one hospital and importing them into another, and starting profiles (shortest path, teaching hospital, small clinic). Certificates, secrets and database addresses are not hospital settings; they are in `deploy/production/REQUIRED_INPUTS.md`.

**Clinical starting content** (rules for giving medicines, prescribing rules, critical limits, blood compatibility) is never approved by the installer. The first-day clinical set-up page in the settings area proposes a standard starting text for some of it; the hospital's own staff propose and approve it. Until then the module refuses.

## 4. Hospital values that are always settings

Hospital name in English and French, address, telephone, email, city on the seal, seal (two variants), logo, watermark, currency (XAF with no decimals at Padre Pio Hospital), language, date and time format, time zone (default Africa/Douala), fees and tariffs, tax rates, payment methods, wards, beds, departments, job definitions and refused job combinations, document templates, message templates, retention periods, statistics identifiers (facility code, district, region, DHIS2 identifiers), reason lists. Demo values of these must never carry over to a real hospital.

## 5. Second persons, payment and first-day blockers

### Second persons

The settings page shows every rule with its present value; the search word "person" finds them. The defaults:

- **Off, so the doctor and the ward are not held up:** second check of the triage priority, second review of a note, second check of a high-alert prescription, second reader of an imaging report, second person for an admission, a transfer to a ward or the end of a stay.
- **On, because a mistake costs a life or money:** a dose given without scanning, the bedside check of blood, the release of blood, an analyser result, joining two patient records, refunds, discounts, prices, credit and exemptions, supplier invoices, stock adjustments, rosters and contracts.
- **Payroll:** two steps, the officer prepares and the director approves (`pay_run_approval_steps`); a hospital with an accountant who checks chooses three.
- **Who approves** is a setting too: staff accounts, leave, rosters, recruitment, prescribing rules.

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

1. Nobody grants or approves for themselves: access, staff account, pay, leave, exchange of a shift, departure.
2. Emergency access is always reviewed afterwards, by another person than the one who opened the record.
3. In the activity log, another person decides an export, the end of a hold and what is no longer kept.
4. Deleting data after a privacy request is reviewed by another person than the one who asked. Complaints, privacy incidents and disclosures have no one-person setting.
5. A restore from backup is approved by a second person: it overwrites the records.
6. A controlled medicine always needs a witness when it is given or handed over.
7. Nobody publishes a change of the hospital's plan, or approves a medicine of the list, that they prepared themselves.
8. The scrub nurse and the circulating nurse are two different people.
9. Records are only added to: doses, payments, verified results, ledgers, activity log. A correction stands beside the first entry. A refund is never more than the payment.
10. Rights are checked on the server. Hospitals are kept apart by the database, and the programs use restricted database roles.
11. Allergies are always checked, and patient and blood unit are always scanned twice before a transfusion. A setting may decide who does it or whether a doctor may go on with a reason; it never removes the check.
12. Emergency care never waits for payment.
13. The release gates (Issue #71) are set at installation on the owner's decision.

## Open decisions for the owner

1. May the installer ship clinical starting templates marked "not approved", or must every hospital load its own approved content?
2. Values with no starting value yet: shortest rest between two shifts (`min_rest_hours`), age of the last allergy check for trays (`allergy_max_age_hours`), length of a meal service (`meal_window_minutes`). The hospital must give them.
