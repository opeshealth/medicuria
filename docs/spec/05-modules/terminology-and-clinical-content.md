# Terminology and clinical content

**Stage: 3 Checked.** A pharmacist loads or adds medicines, another person approves them, the prescribing rules are tested, approved and switched on, and the doctor then finds them when prescribing.
**Next step to the following stage:** the hospital's pharmacist adds one medicine and a colleague approves it, without help.
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes. Without a medicine list and approved rules the doctor cannot prescribe.

First-day set-up is on the settings pages of [facility configuration](facility-configuration.md). All modules: [module table](README.md).

## Done when

- [ ] The pharmacist loads the hospital's medicine list; wrong lines are shown and nothing is half loaded.
- [ ] A second person approves a medicine; the author's own approval is refused.
- [ ] The doctor finds this medicine and prescribes it.
- [ ] The prescribing rules are written, approved and switched on by the jobs the hospital chose.
- [ ] A new version of the rules is switched on, then the old one is brought back.
- [ ] The doctor finds a diagnosis in the hospital's ICD-10 list by its French and its English name.
- [ ] A nurse cannot change a list or a rule.

## Who uses it

Pharmacists propose and approve medicines. The medical director decides the clinical reviews. The records office and the IT administrator load lists. The hospital director reads the registers from **All registers**. The server checks the rights at every request.

## How the work goes

- A list (medicines, diagnoses, units, laboratory tests, scans, stock items) is imported and checked. The hospital chooses which entries it offers.
- Another person than the author approves each medicine. This is not a setting.
- Who writes and approves the prescribing rules is a setting (`m30.rulePackageApproval`).
- An approved version is switched on by a person. The old one is kept and can be brought back. When its approval expires, it stops being used.
- Each decision keeps the version it used.
- Entries of the medicine and stock lists are not deleted; the database refuses it without a recorded administrator's decision.

## Screens

| Screen | Address | Main action |
|---|---|---|
| Terminology browser | `/workforce/clinical-content/terminology-browser` | Find a code or term |
| Formulary editor | `/workforce/clinical-content/formulary-editor` | Submit a medicine |
| Clinical rule package workbench | `/workforce/clinical-content/clinical-rule-package-workbench` | Write and test a rule package |
| Content validation and approval | `/workforce/clinical-content/content-validation-and-approval` | Approve a package |
| Content activation and rollback | `/workforce/clinical-content/content-activation-and-rollback` | Switch on a version, or go back |

## Settings

7 settings, changed on the settings page unless marked. How settings work: [configuration](../04-configuration.md).

| Setting | Meaning | Default |
|---|---|---|
| `m30.contentSecondPerson` | A second person approves medicines and code matches, and puts content in use | on |
| `m30.governance.approvalMaxDays` | Longest review validity (days) | `366` |
| `m30.governance.competencyMaxDays` | Longest competency validity (days) | `1096` |
| `m30.governance.decider` | Who decides the clinical governance reviews | `MEDICAL_DIRECTOR` |
| `m30.packageSecondPerson` | The author of the prescribing rules gives no review of them | on |
| `m30.rulePackageApproval` | Who writes and approves the prescribing rule package | `THREE_JOBS` |
| `m30.secondJobs` | Jobs that may be the second person for medicines and codes | `BY_RIGHT` |

## Connections

- Service: clinical-content-core. Contract: 1 file, 62 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (27, in the database of clinical-content-core, schema `medicuria_content`): every table.
- Sends: own outbox, only counted by analytics-feed; active packages are read through content-client.
- Receives: no event.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- [Prescribing](medication-prescribing.md) uses the medicines and rules. The consultation searches the ICD-10 list; while the hospital has loaded none, it offers a short common list and says so.
- The clinical reviews of the [release gates](../06-quality-and-release.md) are recorded here.

## Not built or not proven

- The content is the hospital's. Nothing here is clinically approved by this project.
- Prescribing is refused until a medicine list and a rule package are in force.
- Tests use fictional data.

## In the code

| Item | Values |
|---|---|
| Module ID | M30 |
| File stem | terminology-and-clinical-content |
| Contracts (`contracts/openapi/`) | `medicuria-m30-content-v1.yaml` |
