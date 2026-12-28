# Jobs and rights

Checked against the code on 28 December 2026. Who may do what, how a person gets it, and where it is written.

## The idea

- A **job** says what a person may do. It is a named set of rights.
- An **assignment** says where: hospital, department, ward, from when to when. A tick "head of department" adds the approval rights of that department.
- The **service** checks the right on every request. The menu and the page only hide what the service would refuse. A menu line gives no right.
- Nobody approves their own request, whatever rights they hold.
- The hospital director decides refunds, discounts, credit and exemptions. The administrator can take this right away on **Roles and permissions**.
- No list or register of the hospital is closed to the hospital director. The page **All registers** (`/workforce/registers`) leads to them by department. The acting director reads the same registers every day, and decides only on the days the director named them for. Reading gives no step: a page offers only what the reader may do.
- Not given to the director in advance: the medical record of a named patient, the patients behind a figure, and the HIV and tuberculosis follow-up. Occupational health entries keep their own rule.
- The hospital director also decides what staff ask of human resources (lost card, clock-in correction, pay question), never their own request.
- A person with two jobs gets one home page that holds both.

## The 37 jobs an installation starts with

Counted in `deploy/synthetic/init/job-access.catalog`.

| Job | Main area | Recorded by others before clinical work |
|---|---|---|
| Anaesthetist / Anesthésiste | [Surgery and theatre](05-modules/surgery-and-theatre.md) | professional registration |
| Billing officer / Agent de facturation | [Billing and cashier](05-modules/billing-and-cashier.md) | — |
| Insurance officer / Agent d’assurance | [Insurance and claims](05-modules/insurance-and-claims.md) | — |
| Biomedical and facilities technician / Technicien biomédical et des installations | [Assets and maintenance](05-modules/assets-and-maintenance.md) | — |
| Blood bank scientist / Technicien de la banque de sang | [Blood bank](05-modules/blood-bank.md) | — |
| Cashier / Caissier ou caissière | [Billing and cashier](05-modules/billing-and-cashier.md) | — |
| Dietitian / Diététicien ou diététicienne | [Catering and diets](05-modules/catering-and-diets.md) | professional registration |
| Doctor / Médecin | [Clinical notes and diagnoses](05-modules/clinical-notes-and-diagnoses.md) | professional registration, right to sign notes |
| Driver / ambulance crew / Chauffeur ou ambulancier | [Transport and ambulances](05-modules/transport-and-ambulances.md) | — |
| Finance manager / Responsable financier | [Billing and cashier](05-modules/billing-and-cashier.md) | — |
| Gate attendant / Agent de portail | [Human resources and payroll](05-modules/human-resources-and-payroll.md) | — |
| HR officer / Agent des ressources humaines | [Human resources and payroll](05-modules/human-resources-and-payroll.md) | — |
| Hospital director / Directeur de l’hôpital | The director's overview | — |
| IT administrator / Administrateur informatique | [Reliability and recovery](05-modules/reliability-and-recovery.md) | — |
| Kitchen staff / Personnel de cuisine | [Catering and diets](05-modules/catering-and-diets.md) | — |
| Laboratory manager / Responsable du laboratoire | [Laboratory](05-modules/laboratory.md) | professional registration, right to release results |
| Laboratory scientist / Technicien de laboratoire | [Laboratory](05-modules/laboratory.md) | professional registration, right to release results |
| Medical director / Directeur médical | [Terminology and clinical content](05-modules/terminology-and-clinical-content.md) | professional registration |
| Medical records officer / Agent des dossiers médicaux | [Patient registration](05-modules/patient-registration.md) | — |
| Mortuary attendant / Agent de la morgue | [Mortuary](05-modules/mortuary.md) | — |
| Nurse / Infirmier ou infirmière | [Nursing care](05-modules/nursing-care.md) | professional registration, right to give medicines, placement on a ward |
| Payroll officer / Agent de la paie | [Human resources and payroll](05-modules/human-resources-and-payroll.md) | — |
| Pharmacist / Pharmacien ou pharmacienne | [Pharmacy dispensing](05-modules/pharmacy-dispensing.md) | professional registration |
| Pharmacy technician / Préparateur en pharmacie | [Pharmacy dispensing](05-modules/pharmacy-dispensing.md) | — |
| Privacy and audit officer / Responsable de la confidentialité et de l’audit | [Consent and privacy](05-modules/consent-and-privacy.md) | — |
| Procurement officer / Agent des achats | [Procurement and suppliers](05-modules/procurement-and-suppliers.md) | — |
| Radiographer / Manipulateur en radiologie | [Imaging and radiology](05-modules/imaging-and-radiology.md) | professional registration |
| Radiologist / Radiologue | [Imaging and radiology](05-modules/imaging-and-radiology.md) | professional registration |
| Receptionist / Réceptionniste | [Patient registration](05-modules/patient-registration.md) | — |
| Specialist doctor / Médecin spécialiste | [Specialty clinical packages](05-modules/specialty-clinical-packages.md) | professional registration, right to sign notes |
| Statistician / Statisticien ou statisticienne | [Operations and analytics](05-modules/operations-and-analytics.md) | — |
| Storekeeper / Magasinier | [Stores](05-modules/stores.md) | — |
| Surgeon / Chirurgien | [Surgery and theatre](05-modules/surgery-and-theatre.md) | professional registration, right to sign notes |
| Theatre nurse / Infirmier ou infirmière de bloc opératoire | [Surgery and theatre](05-modules/surgery-and-theatre.md) | professional registration |
| Transport officer / Responsable du transport | [Transport and ambulances](05-modules/transport-and-ambulances.md) | — |
| Triage nurse / Infirmier ou infirmière de triage | [Triage and emergency intake](05-modules/triage-and-emergency-intake.md) | professional registration |
| Ward manager / Responsable de service | [Encounters, admission and beds](05-modules/encounters-admission-and-beds.md) | professional registration, placement on a ward |

The approved list in [SPEC-job-roles.md](features/SPEC-job-roles.md) also names a Midwife and a Chief nursing officer. The installation does not start with these two jobs. Nurse covers midwife work today.

## From the job to the right

```mermaid
flowchart LR
  S[Human Resources create the staff file] --> A[IT administrator prepares the account and the job]
  A --> B[Human Resources approve]
  B --> C[One-time password]
  C --> D[Person chooses a password and a PIN]
  D --> E[Sign-in gives a token with the rights]
  E --> F[The service checks the token on every request]
```

1. Human Resources create the staff file. The IT administrator prepares the account and the job. Human Resources approve. Who approves is a setting (`m33.staff.accountApprover`).
2. The approved job is stored in the identity database (`services/identity/db`). A worker copies it to operations-core.
3. At sign-in the token carries the rights. A right is a short code with an area and an action, for example `m37:create` or `lab:verify`.
4. A changed job applies at the next sign-in or renewal of the session.

Some clinical acts need more than the job: see the last column above. Another person records these.

Step by step: [staff accounts and leaving](../workflows/16-staff-accounts-and-leaving.md).

## Where rights are written in the code

| What | File |
|---|---|
| The jobs and what they are made of | `deploy/synthetic/init/job-accounts.catalog` |
| The jobs an administrator may give | `deploy/synthetic/init/job-access.catalog` |
| The single rights behind them | `deploy/synthetic/init/personas.catalog` and `pilot-roles.catalog` |
| Rights taken away again (needed for existing installations) | `deploy/synthetic/init/retired-grants.catalog` |
| Tables and rules for jobs, assignments, forbidden pairs | `services/identity/db` |
| Menus | `apps/web/lib/app-shell/role-nav.json`; `job-nav.json` is built by `node tools/build_job_menus.mjs` |

**One person, one job and one head of department hold at most 512 rights** (raised from 128 by `services/identity/db/rights_ceiling_v1.sql`, because two jobs together passed 128). `tests/rights_ceiling.test.mjs` counts them.

## Emergency access

A clinician who is not on the patient's team can open the record with a reason. It lasts 30 minutes by default, shows a banner, is written in the log, and another person reviews it afterwards. The review is never optional. Details: [SPEC-emergency-access.md](features/SPEC-emergency-access.md).

## Settings

[Identity and access](05-modules/identity-and-access.md) lists them: session length, screen lock, emergency access, who approves accounts.
