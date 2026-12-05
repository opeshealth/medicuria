# MEDICURIA: 500-patient hospital dataset

**500 fictional patients, 100 healthcare practitioners, 20 support employees, 100 departments and 745 linked encounters.** The fixed snapshot is **5 December 2026, 16:00 Africa/Douala**. There are 270 earlier visits for returning patients, 475 current encounters and 25 patients whose current pathway is a cancelled, missed or future appointment. The package contains 92 related tables, 31,694 records and fourteen inspection views. All amounts are whole **FCFA (XAF)**.

## What importing this package does

`MEDICURIA_500_PATIENTS.sql` creates and populates **`medicuria_demo_v4`**, an isolated PostgreSQL fixture schema. Its views show queues, pharmacy work, laboratory results, beds, patient journeys and billing balances immediately in SQL/pgAdmin.

**It does not populate every running Medicuria screen.** Medicuria has multiple service databases, encrypted clinical aggregates, audit chains, access scopes and service-owned state transitions. Those cannot safely be populated by pretending fixture rows are native records. The optional `native-registration.sql` imports **500 patient demographics and 100 unverified practitioner directory entries** into the existing clinical schema; it was tested against the repository migrations. All other application import remains explicitly `NOT_IMPLEMENTED` in `IMPORT-COVERAGE.json`. No full native encounter/triage/pharmacy/lab/ADT/billing import or installed UI verification is claimed.

The current delivery is the PostgreSQL dataset for manual import, as requested. Connecting its workflow records to the installed application remains separate integration work. The original v3 archive and lightweight synthetic CI seed are preserved. Do not pass v4 to the old v3 extractor: that importer selects only 12 encounters and six inpatients and does not preserve all patient-to-encounter associations.

## Import the full fixture into PostgreSQL

Extract `MEDICURIA_Demo_Dataset_v4_500.zip`. In pgAdmin, create a new database named `medicuria_demo_500`; select that database, open `MEDICURIA_500_PATIENTS.sql` in Query Tool, and execute the entire file. No extensions are required.

With PostgreSQL command-line tools:

```sh
createdb -h localhost -U postgres medicuria_demo_500
psql -h localhost -U postgres -d medicuria_demo_500 -v ON_ERROR_STOP=1 -f MEDICURIA_500_PATIENTS.sql
```

The import is transactional. It checks references, exact counts, money, stock and bed intervals before committing. Re-importing the identical package is safe and does not duplicate records. A different package fingerprint or an edited existing fixture row causes refusal and rollback. Use a new disposable database for another seed or snapshot; the package never drops a schema or overwrites a patient's existing data.

The database name must contain the underscore-delimited word `demo`, `test` or `synthetic`. This is an accident-prevention guard, not an authorization mechanism. Use a disposable database without real patient records. No passwords, logins, RBAC grants, professional credentials, SMS, emails or partner transmissions are created.

Explore immediately:

```sql
SELECT * FROM medicuria_demo_v4.dashboard_counts;
SELECT * FROM medicuria_demo_v4.registration_worklist;
SELECT * FROM medicuria_demo_v4.department_activity ORDER BY name;
SELECT * FROM medicuria_demo_v4.imaging_worklist;
SELECT * FROM medicuria_demo_v4.specialty_case_details;
SELECT * FROM medicuria_demo_v4.prescription_schedule;
SELECT * FROM medicuria_demo_v4.procurement_worklist;
SELECT * FROM medicuria_demo_v4.payroll_register;
SELECT * FROM medicuria_demo_v4.queue_board;
SELECT * FROM medicuria_demo_v4.laboratory_worklist WHERE abnormal_flag = 'critical';
SELECT * FROM medicuria_demo_v4.pharmacy_worklist WHERE remaining_quantity > 0 AND status IN ('signed','partially_dispensed');
SELECT * FROM medicuria_demo_v4.ward_board ORDER BY ward, room, bed;
SELECT * FROM medicuria_demo_v4.billing_balances WHERE balance_fcfa > 0;
SELECT * FROM medicuria_demo_v4.patient_journey WHERE mrn = 'MC-DEMO-000001' ORDER BY opened_at;
```

Expected snapshot counters: **130 waiting/in-service patients; 10 critical laboratory alerts awaiting acknowledgement; 50 occupied beds; 82 available beds; 51 prescriptions awaiting full dispensing (including one with returned stock); 2,638,402 FCFA outstanding**. These are fixture counters, not live dashboard verification.

## Gaps corrected in this revision

The existing population is retained: 500 patients, 100 practitioners and 20 support workers. Historical journeys now total 270 alongside the 475 current encounters. Every one of the 79 patient-facing departments has at least four linked encounters; 21 operational departments retain their support records.

| Previously identified data gap | Implemented correction |
|---|---|
| Four catalogue entries and repetitive notes | 24 formulary/supply entries; 79 distinct department-specific assessment descriptions; 636 distinct histories. Diagnosis identifiers belong to the explicit local synthetic namespace, not ICD/SNOMED. |
| One prescription item, always quantity 10 | 158 prescriptions with one to three items, 15 quantity variants, and structured strength, dose quantity/unit, route, frequency, duration, start/end and as-needed fields. |
| Generic specialty summaries | 515 linked assessments and 1,545 typed specialty observations. The 79 department profiles define their own fields and units. These are synthetic fixture schemas, not approved production clinical forms. |
| 110-minute inpatient stays and fixed two-day charges | Completed stays now vary from about 47 to 239 hours. Bed charges derive from each admission's elapsed time using an explicitly invented commenced-24-hour tariff. |
| Unseen visits labelled completed | All ten left-without-being-seen appointments now retain that explicit outcome. |
| Procurement status labels without transaction detail | 26 goods receipts, linked accepted/rejected quantities and stock lots, 13 supplier invoices with 26 lines, payments, outstanding balances and balanced journals. |
| Payroll totals without detail | 690 earning/deduction components, 80 posted/pending/failed payment attempts and 320 journal entries across the 120 employees. |

Earlier corrections are preserved: called queues, held/draft/cancelled prescriptions, medication returns reconciled to inventory, preliminary/verified/corrected results, retained original reports, acknowledged alerts, completed/cancelled bed transfers, mother/newborn chronology, and pending refunds. There are 745 registration-clearance records: paid registration precedes routine vitals; ten critical cases have emergency financial bypasses; 45 waiting/left cases retain unpaid charges.

All 261 declared lifecycle statuses across 64 status-bearing tables have fixtures. This measures this dataset's defined scope; it is not proof of every possible hospital scenario. Numeric medication schedules are software test values, not clinician-approved regimens. High-risk injection catalogue entries are stocked examples and are not arbitrarily assigned to patients.

If an earlier v4 package was imported, use a **new disposable database**, such as `medicuria_demo_500_r3`. The fingerprint guard refuses mixing revisions. The archive contains [GAP-CLOSURE.json](GAP-CLOSURE.json) with precise evidence and the separately unfinished native-application integration.

## Patient journeys

| Latest journey | Patients |
|---|---:|
| Registered, waiting and not attended | 35 |
| Vitals only | 30 |
| Waiting for consultation after triage | 35 |
| Consultation in progress, draft note | 30 |
| Consultation completed without a prescription | 30 |
| Prescription waiting for dispensing | 30 |
| Prescription partly dispensed | 20 |
| Prescription fully dispensed, visit completed | 35 |
| Laboratory work pending | 30 |
| Laboratory results ready for review | 20 |
| Critical result awaiting acknowledgement | 10 |
| Imaging work pending | 15 |
| Imaging report ready | 10 |
| Admission requested, no occupied bed yet | 15 |
| Admitted | 40 |
| Ready for discharge, still occupying a bed | 10 |
| Discharged | 20 |
| Referred to another facility | 10 |
| Left without being seen | 10 |
| Appointment no-show | 5 |
| Appointment cancelled | 5 |
| Future appointment | 15 |
| Returning patient, follow-up completed | 40 |
| **Total distinct patients** | **500** |

The 20 discharged patients include three deceased-patient administrative examples, with deceased timestamps, bed release and mortuary records. They have no subsequent encounters or follow-up bookings. Eight maternity episodes include four linked mothers/newborns. Unknown allergy assessment is separate from “no known allergies”; unknown blood groups and missing phone numbers are intentional test cases.

## Workforce and hospital operations

Healthcare practitioners: 30 doctors, 38 nurses, eight midwives, five pharmacists, six laboratory scientists, four radiographers, three physiotherapists, two dentists, two dietitians and two psychologists.

Support employees: three security guards, three cleaners, two drivers, two receptionists, two cashiers, and one accountant, storekeeper, biomedical technician, IT officer, HR officer, cook, porter and mortuary attendant.

There are rosters, attendance, leave requests, payroll examples, department assignments, inventory and stock movements, expired/quarantined/recalled batches, purchase orders, assets and maintenance, cleaning/access/portering tasks, ambulance trips, nutrition, blood-bank stock and requests, procedures, immunizations, referrals, portal-account fixtures, privacy requests, notifications, device readings, offline conflicts, integration jobs, quality incidents and backup-job fixtures. Completed notification, synchronization and backup examples are explicitly labelled fixture states: no external action or backup occurred.

The original 100-department directory is retained. **79 patient-facing departments have linked encounter evidence; the other 21 have operational-task evidence**. Every declared lifecycle `status` in the 92-table fixture schema has at least one example, recorded in `COVERAGE.json`. This does not claim activation of uncommissioned specialty clinics. `department_coverage` links each claim to a real fixture record.

## Financial and clinical interpretation

Invoices have itemized quantities and tariffs, discounts, whole-FCFA totals, posted/pending/failed payments, partial balances, refunds, insurance claims and balanced demonstration ledger entries. Tariffs, 80% insurance examples, zero fixture tax and payroll deductions are **invented test values**, not Cameroon reimbursement, taxation or payroll policy. Refunded charges have reversing ledger entries. Pending/failed payments never reduce the balance.

All identities and addresses are fictional. Names use generated Cameroon-style combinations; coincidental resemblance is possible. Phone placeholders deliberately use **`+237-TEST-…`**, so they cannot contact real subscribers. Emails use **`.invalid`**. These contacts must not be silently converted to random live phone numbers merely to satisfy a production validator.

Medications, diagnoses, observations, results, procedures and documentation are demonstration material, not treatment advice, approved terminology, prescribing protocols or clinician-verified records. Dose instructions explicitly authorize no clinical dosing. Clinical gates and professional signing grants remain unchanged.

## Optional native registry import

Use only an already migrated **disposable synthetic clinical database**, with its existing tenant, facility and seed actor. Load the full fixture SQL into that database first. In a single database session, substitute the actual existing UUIDs, then execute `native-registration.sql`:

```sql
SET medicuria.synthetic_only = 'yes';
SET medicuria.demo_tenant = 'EXISTING-TENANT-UUID';
SET medicuria.demo_facility = 'EXISTING-FACILITY-UUID';
SET medicuria.demo_actor = 'EXISTING-SEED-ACTOR-UUID';
```

With `psql`, execute `\i native-registration.sql` in that same session. With pgAdmin, run the settings and file contents together. The database operator requires the same administrative seed authority as the existing synthetic seed; this script does not grant itself rights. It creates provisional identities, native demographics and unverified practitioner directory entries. It refuses mismatched native identities on replay. It does **not** insert encrypted contacts, MRN search tokens, allergies or clinical histories; the fixture MRN remains available in the fixture schema. It does not create the 20 support workers in the HR service, authenticate the 120 employees, or authorize patient access. Application visibility still depends on the existing identity and scope setup.

Do not run `deploy/synthetic/e2e/up-e2e.sh` merely to import this package into an existing installation: that script contains a stack reset. Use an additive importer on the chosen disposable test installation.

## Regenerate and verify

From the repository root, using Python 3.10+:

```sh
python3 "demo data/v4/generate.py"
python3 "demo data/v4/test_dataset.py"
python3 "demo data/v4/test_postgres.py" --pg-bin /path/to/postgresql/bin
python3 "demo data/v4/package.py"
```

The generator itself requires only the Python standard library. The real database test additionally requires PostgreSQL binaries and `psycopg` 3. It starts a temporary local cluster, runs tests and removes that cluster; it does not contact the installed hospital database. Verified with **PostgreSQL 18.6**. The report records 154 database checks plus 42 generator/negative-data regression tests. This is synthetic data engineering evidence, not clinical or production certification.

To move the demonstration date, run `generate.py --as-of YYYY-MM-DD --out /new/output/directory`. To change the fictional population, add `--seed INTEGER`. IDs remain deterministic by entity order; a different snapshot/seed must go into a new database. Rerun validation and PostgreSQL tests against the new generated output before packaging; the committed report applies only to the recorded dataset SHA-256. The standard packaging script refuses stale verification hashes.

The archive includes SQL, JSON, 92 UTF-8 CSV files, the generator and schema definitions, reference views, validation reports, coverage by state and patient journey, native registry adapter, import limitations and SHA-256 hashes. CSV files are for inspection or controlled ETL; their empty cells represent nulls and are not a substitute for the typed SQL import.

For the application-import continuation, read [APPLICATION-IMPORT-HANDOFF.md](APPLICATION-IMPORT-HANDOFF.md). Continue the existing module APIs; do not rebuild the application or mistake fixture creation for running-app acceptance.
