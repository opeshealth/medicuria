# Spec: Job roles, assignment and merged dashboards — V1

Status: approved by the owner, 10 December 2026
Decisions recorded from the owner on 10 December 2026.

## Objective

Replace the 191 single-step accounts with 40 job roles. A person's **job** decides what they can do. Their **assignment**
(facility, department, ward, shift, care team) decides where and to whom. Each job has one home dashboard. Nobody sees a menu
item, page, panel, count or record they are not allowed to see.

This is role-based access control with context. The permission checks in the services do not change; a role layer is added
above the existing per-person grants (`medicuria_identity.workforce_grants`).

## Owner decisions

1. Job plus assignment is the rule. The tick-box matrix is used only to define a job and to give a named person a dated exception.
2. The jobs below (40 when approved; see decision 8).
6. The clinical lead is two jobs: Medical director and Chief nursing officer.
7. A ward manager never approves an admission they requested; emergency admission has its own route.
3. Dashboards merge with the accounts: one home per job.
4. A dashboard never shows what its viewer has no permission for.
5. The Hospital director approves a statistics report before it leaves the hospital.
8. 22 December 2026: there is no "Access administrator" job any more. The IT administrator prepares a staff account and its job, Human Resources
   is notified and approves or refuses. Who approves is a hospital setting, `m33.staff.accountApprover`: Human Resources (default) or a second
   administrator. Nobody approves an account they prepared, or their own: that is a rule, not a setting.

## The jobs

Forty were approved on 10 December; without the Access administrator (decision 8) the table holds 39. The jobs an installation starts with are in
`deploy/synthetic/init/job-accounts.catalog`.

Owner decision, 16 December 2026: insurance is its own job, split from billing.
The billing officer keeps billing only; the insurance officer holds the payer and claims work.

| Group | Jobs |
|---|---|
| Clinical (13) | Doctor; Specialist doctor; Surgeon; Anaesthetist; Nurse; Triage nurse; Theatre nurse; Midwife; Ward manager; Dietitian; Mortuary attendant; Medical director; Chief nursing officer |
| Diagnostics and pharmacy (7) | Laboratory scientist; Laboratory manager; Radiographer; Radiologist; Pharmacy technician; Pharmacist; Blood bank scientist |
| Front desk and money (7) | Receptionist; Cashier; Billing officer; Insurance officer; Finance manager; Medical records officer; Statistician |
| Support (9) | Procurement officer; Storekeeper; Biomedical and facilities technician; Transport officer; Driver / ambulance crew; Kitchen staff; HR officer; Payroll officer; Gate attendant |
| Management and system (3) | Hospital director; Privacy and audit officer; IT administrator |

The patient portal account is not a staff job. Queue displays are devices, not people.

## How it works

1. **Job.** A named set of permissions from the existing permission catalogue. Jobs are hospital settings: the IT
   administrator edits them in the admin panel through a matrix grouped by work area (View, Record, Approve, Configure).
   A change to a job needs a second administrator's approval and applies to everyone holding it.
2. **Assignment.** Person, job, facility, department, optional ward, start and end date, and a "department head" tick.
   The tick adds that department's approval permissions. A person may hold more than one assignment.
3. **Effective permissions.** The union of the person's assignments, plus dated exceptions, issued into
   `workforce_grants` by the existing grant functions. Services keep reading grants exactly as today.
4. **Separation of duties.**
   - Nobody approves their own work, whatever permissions they hold. Already enforced per function; this spec adds a test per maker-checker pair.
   - Refused job combinations are a hospital setting, seeded with: Cashier with Finance manager; Payroll officer with HR officer;
     IT administrator with any clinical job; Privacy and audit officer with IT administrator.
   - An administrator cannot change or approve their own assignment.
5. **Exceptions.** One extra permission for one person, with a reason, an approver and an end date. Listed on a review screen for the director.
6. **Leaving or moving.** Ending an assignment removes its permissions at the end date without anyone remembering to do it.

## Dashboards

- One home per job. A person with two jobs gets one home holding both sets of work.
- Homes are composed from panels. Each panel declares the permission it needs. A panel whose permission the viewer lacks
  is not rendered and its data is not requested.
- Merged, not stacked: where two old homes listed the same things, the merged home has one list.
- Lists are filtered by assignment (a maternity nurse sees maternity patients).
- The department head tick adds one "Awaiting my approval" panel.
- Existing kit only (`components/dashboards/kit`); the rules of [user interface](../03-ui.md) apply. No new design system.

## Old accounts to new jobs

All 191 current accounts, none omitted. "+ department head" means the account's approval powers move to the tick.

| Module | Current account | Was | Becomes |
|---|---|---|---|
| M01 | `registrar` | registration clerk | Receptionist |
| M01 | `identityadmin` | M01 identity administrator | Medical records officer |
| M02 | `scheduler` | scheduler | Receptionist |
| M02 | `waitlistcoordinator` | M02 waitlist coordinator | Receptionist |
| M02 | `schedulingsupervisor` | M02 scheduling supervisor | Receptionist + department head |
| M03 | `triagenurse` | triage nurse | Triage nurse |
| M03 | `queuedisplay` | waiting-room display (called numbers and doors, no names) | Device, not a person |
| M04 | `wardclerk` | ward clerk | Receptionist |
| M04 | `wardmanager` | ward manager | Ward manager |
| M04 | `admissionapprover` | admission approver | Ward manager |
| M05 | `clinician` | clinician | Doctor |
| M05 | `credentialrecorder` | M05 credentialing clerk | HR officer |
| M05 | `credentialverifier` | M05 credentialing officer | HR officer + department head |
| M07 | `allergyrecorder` | M07 allergy recorder | Nurse |
| M07 | `allergychecker` | M07 reconciliation checker | Doctor |
| M08 | `prescriber` | M08 prescriber | Doctor |
| M08 | `medauthorizer` | M08 order authorizer | Doctor + department head |
| M08 | `medconfigmaker` | M08 M09 configuration maker | Pharmacist |
| M08 | `medconfigchecker` | M08 M09 configuration checker | Pharmacist + department head |
| M09 | `marnurse` | M09 administering nurse | Nurse |
| M09 | `marwitness` | M09 dose witness | Nurse |
| M10 | `nurseplanner` | M10 nurse planner | Nurse |
| M10 | `nursechecker` | M10 nursing checker | Nurse + department head |
| M10 | `wardnurse` | ward nurse | Nurse |
| M11 | `labordering` | M11 ordering clinician | Doctor |
| M11 | `labtech` | M11 laboratory technician | Laboratory scientist |
| M11 | `labverifier` | M11 result verifier | Laboratory scientist |
| M11 | `labtechbench` | M11 bench technician without facility access | Laboratory scientist |
| M11 | `labreceiver` | M11 second laboratory technician (specimen receipt) | Laboratory scientist |
| M11 | `labconfigmaker` | M11 configuration maker | Laboratory manager, Laboratory scientist |
| M11 | `labconfigchecker` | M11 configuration checker | Laboratory manager |
| M12 | `imagingorder` | M12 ordering clinician | Doctor |
| M12 | `imagingtech` | M12 radiographer | Radiographer |
| M12 | `imagingreporter` | M12 reporting radiologist | Radiologist |
| M12 | `imagingverifier` | M12 report verifier | Radiologist |
| M12 | `imagingconfigmaker` | M12 configuration maker | Radiologist |
| M12 | `imagingconfigchecker` | M12 configuration checker | Radiologist + department head |
| M13 | `pharmtech` | M13 pharmacy technician | Pharmacy technician |
| M13 | `pharmacist` | M13 pharmacist | Pharmacist |
| M13 | `pharmacistdenied` | M13 pharmacist without clinical facility access | Test-only account, not carried over |
| M13 | `pharmacychecker` | M13 stock and configuration checker | Pharmacist |
| M14 | `theatrebooker` | M14 theatre booking clerk | Surgeon |
| M14 | `surgeon` | M14 surgeon | Surgeon |
| M14 | `anaesthetist` | M14 anaesthetist | Anaesthetist |
| M14 | `theatrenurse` | M14 theatre nurse | Theatre nurse |
| M14 | `wardreceiver` | M14 receiving ward nurse | Ward manager |
| M14 | `theatreconfigmaker` | M14 configuration maker | Theatre nurse |
| M14 | `theatreconfigchecker` | M14 configuration checker | Surgeon + department head |
| M14 | `theatreemergencyapprover` | M14 emergency approver | Surgeon + department head |
| M15 | `bloodtech` | M15 blood bank technician | Blood bank scientist |
| M15 | `bloodscreenreviewer` | M15 screening and return reviewer | Blood bank scientist + department head |
| M15 | `transfusionnurse` | M15 transfusion nurse | Nurse |
| M15 | `transfusionphysician` | M15 reaction reviewer | Doctor |
| M16 | `referralclerk` | M16 referral clerk | Receptionist |
| M16 | `referralauthorizer` | M16 referral authorizer | Doctor + department head |
| M16 | `receivingclinician` | M16 receiving clinician | Doctor |
| M16 | `referralevidencerequester` | M16 referral evidence requester | Medical records officer |
| M16 | `referralevidenceissuer` | M16 referral evidence issuer | Medical records officer |
| M17 | `specialtyclinician` | M17 specialty clinician | Specialist doctor |
| M17 | `specialtyconfigmaker` | M17 configuration maker | Specialist doctor |
| M17 | `specialtyconfigchecker` | M17 configuration checker | Specialist doctor + department head |
| M18 | `portalsupport` | M18 portal support officer | Medical records officer |
| M18 | `portalverifier` | M18 identity and release verifier | Medical records officer |
| M18 | `portaladmin` | M18 portal configuration admin | Medical records officer + department head |
| M18 | `portalactivator` | M18 account activator (third person) | Medical records officer |
| M19 | `cashier` | M19 cashier | Cashier |
| M19 | `billingsupervisor` | M19 billing supervisor | Billing officer |
| M19 | `billingconfigmaker` | M19 configuration maker | Billing officer |
| M19 | `billingconfigchecker` | M19 configuration checker | Finance manager |
| M20 | `insuranceclerk` | M20 insurance clerk | Insurance officer |
| M20 | `claimsadjudicator` | M20 claims adjudicator | Insurance officer |
| M20 | `adjudicationchecker` | M20 adjudication checker | Insurance officer + department head |
| M20 | `payeradmin` | M20 payer configuration maker | Insurance officer |
| M20 | `payeractivator` | M20 payer activation checker | Finance manager |
| M21 | `procurement` | procurement officer | Procurement officer |
| M21 | `procurementapprover` | M21 procurement approver | Finance manager |
| M21 | `buyer` | M21 buyer | Procurement officer |
| M21 | `supplierqualifier` | M21 supplier qualifier | Procurement officer |
| M22 | `storekeeper` | M22 storekeeper | Storekeeper |
| M22 | `storessupervisor` | M22 stores supervisor | Storekeeper + department head |
| M23 | `biomedtech` | M23 biomedical technician | Biomedical and facilities technician |
| M23 | `assetmanager` | M23 asset manager | Biomedical and facilities technician + department head |
| M23 | `maintenanceapprover` | M23 maintenance approver | Finance manager |
| M24 | `hrofficer` | M24 HR officer | HR officer |
| M24 | `hrapprover` | M24 HR approver | HR officer + department head |
| M24 | `rosterplanner` | M24 roster planner | HR officer |
| M24 | `rosterreviewer` | M24 roster reviewer | HR officer + department head |
| M24 | `hrrulesmaker` | M24 labour rules maker | HR officer |
| M24 | `hrruleschecker` | M24 labour rules checker | HR officer + department head |
| M24 | `payrollofficer` | M24 payroll officer | Payroll officer |
| M24 | `payrollapprover` | M24 payroll approver | Hospital director |
| M25 | `dispatcher` | M25 transport dispatcher | Transport officer |
| M25 | `transportcrew` | M25 transport crew member | Driver / ambulance crew |
| M25 | `transportsupervisor` | M25 transport supervisor | Transport officer + department head |
| M26 | `dietician` | M26 dietician | Dietitian |
| M26 | `nutritionapprover` | M26 nutrition approver | Dietitian + department head |
| M26 | `kitchenstaff` | M26 kitchen staff | Kitchen staff |
| M26 | `deliveryporter` | M26 meal delivery porter | Kitchen staff |
| M27 | `mortuaryattendant` | M27 mortuary attendant | Mortuary attendant |
| M27 | `mortuaryreviewer` | M27 mortuary reviewer | Mortuary attendant + department head |
| M27 | `mortuaryhandover` | M27 handover officer | Mortuary attendant |
| M27 | `custodyreceiver` | M27 custody receiver and witness | Mortuary attendant |
| M27 | `mortalityreference` | M27 mortality reference officer | Mortuary attendant |
| M27 | `mortuaryevidencerequester` | M27 mortuary evidence requester | Medical records officer |
| M27 | `mortuaryevidenceissuer` | M27 mortuary evidence issuer | Medical records officer |
| M28 | `analyticsviewer` | M28 report viewer | Statistician |
| M28 | `analyticsengineer` | M28 analytics engineer (maker) | Statistician |
| M28 | `analyticschecker` | M28 analytics checker | Hospital director |
| M29 | `orgeditor` | M29 hierarchy editor | IT administrator |
| M29 | `orgreviewer` | M29 hierarchy reviewer | Hospital director |
| M30 | `contentauthor` | M30 content author | Medical director |
| M30 | `contentclinicalreviewer` | M30 clinical reviewer | Medical director |
| M30 | `contentpolicyreviewer` | M30 policy reviewer | Medical director |
| M31 | `docauthor` | M31 template author | Medical records officer |
| M31 | `docapprover` | M31 template approver | Hospital director |
| M32 | `privacyintake` | M32 privacy intake officer | Privacy and audit officer |
| M32 | `privacyreviewer` | M32 privacy reviewer | Privacy and audit officer |
| M32 | `directivemaker` | M32 directive maker | Privacy and audit officer |
| M32 | `directivechecker` | M32 directive checker | Privacy and audit officer |
| M32 | `directiveactivator` | M32 directive activator | Privacy and audit officer |
| M32 | `privacyevidencerequester` | M32 privacy evidence requester | Medical records officer |
| M32 | `privacyevidenceissuer` | M32 privacy evidence issuer | Medical records officer |
| M33 | `identityreviewer` | M33 identity and grant reviewer | No single job since 22 December 2026: approving staff accounts moved to HR officer (setting `m33.staff.accountApprover`) |
| M34 | `auditclerk` | M34 audit search clerk | Privacy and audit officer |
| M34 | `auditreviewer` | M34 audit reviewer | Privacy and audit officer |
| M35 | `integrationengineer` | M35 integration engineer | IT administrator |
| M35 | `integrationapprover` | M35 integration approver | Hospital director |
| M35 | `integrationoperator` | M35 replay operator | IT administrator |
| M36 | `iomtenrolment` | M36 device enrolment officer | Biomedical and facilities technician |
| M36 | `iomtreviewer` | M36 device reviewer | Biomedical and facilities technician + department head |
| M37 | `notificationcomposer` | M37 notification composer | IT administrator |
| M37 | `notificationapprover` | M37 notification approver | Hospital director |
| M37 | `notificationrecipient` | M37 notification recipient | Nurse |
| M37 | `routeproposer` | M37 role route proposer | IT administrator |
| M37 | `routeactivator` | M37 role route activator | Hospital director |
| M38 | `offlineclerk` | M38 offline clerk | IT administrator |
| M38 | `offlinesupervisor` | M38 transfer supervisor | IT administrator |
| PROGRAMMES | `programmesmaker` | programmes exchange maker | Statistician |
| PROGRAMMES | `programmeschecker` | programmes exchange checker | Medical director |
| PROGRAMMES | `programmesowner` | programmes feedback owner | Hospital director |
| PROGRAMMES | `coveragemaker` | coverage desk officer | Statistician |
| PROGRAMMES | `coveragechecker` | coverage reviewer | Medical director |
| PROGRAMMES | `financemaker` | hospital finance officer | Finance manager |
| PROGRAMMES | `financechecker` | hospital finance approver | Finance manager + department head |
| PROGRAMMES | `surveillancemaker` | disease surveillance officer | Statistician |
| PROGRAMMES | `surveillancechecker` | disease surveillance reviewer | Medical director |
| PROGRAMMES | `followupcare` | HIV and tuberculosis follow-up staff | No job at the start: confidential. An administrator gives `programmes:followup:read` and `programmes:followup:command` to a job on the role profiles page |
| M38 | `offlinechecker` | M38 contract and transfer checker | IT administrator |
| M39 | `fleetoperator` | M39 fleet operator | IT administrator |
| M39 | `fleetapprover` | M39 fleet approver | Hospital director |
| M40 | `reliabilityoperator` | M40 reliability operator | IT administrator |
| M40 | `reliabilityapprover` | M40 reliability approver | Hospital director |
| M28 | `hospitaldirector` | hospital director (facility aggregates only) | Hospital director |
| M28 | `statsubmitter` | statistics report submitter | Statistician |
| M24 | `gateattendant` | gate attendance clerk | Gate attendant |
| M32 | `privacyclerk` | M32 consent clerk | Privacy and audit officer |
| M28 | `reportdesigner` | M28 report designer | Statistician |
| M38 | `contractauthor` | M38 contract author | IT administrator |
| SHARED | `evidencerequester` | evidence requester | Medical records officer |
| SHARED | `evidenceissuer` | evidence issuer | Medical records officer |
| M14 | `surgeryconfig` | M14 configuration approver | Theatre nurse |
| M15 | `bloodbanktech` | M15 blood bank technician | Blood bank scientist |
| M15 | `bloodbankreview` | M15 blood bank reviewer | Blood bank scientist + department head |
| M19 | `billingapprover` | M19 billing approver | Finance manager |
| M36 | `devicetech` | M36 device technician | Biomedical and facilities technician |
| M36 | `deviceapprover` | M36 device approver | Biomedical and facilities technician + department head |
| M20 | `claimsofficer` | M20 claims officer | Insurance officer |
| M20 | `claimsreviewer` | M20 adjudication reviewer | Insurance officer + department head |
| M17 | `specialtyconfig` | M17 configuration approver | Specialist doctor |
| SHARED | `billing` | billing officer | Billing officer |
| SHARED | `hrmanager` | HR manager | HR officer + department head |
| SHARED | `facilities` | facilities technician | Biomedical and facilities technician |
| SHARED | `driver` | transport driver | Driver / ambulance crew |
| SHARED | `dietitian` | dietitian | Dietitian |
| SHARED | `mortuary` | mortuary attendant | Mortuary attendant |
| SHARED | `itadmin` | platform administrator | IT administrator |
| SHARED | `auditor` | auditor | Privacy and audit officer |
| SHARED | `patient` | patient | Patient (portal, not staff) |
| M38 | `offlineoperator` | M38 mobile device operator | IT administrator |
| M38 | `deviceverifier` | M38 independent device verifier | IT administrator |
| SHARED | `portalpatient` | patient (mobile portal) | Patient (portal, not staff) |
| M21 | `procurementbuyer` | M21 buyer and goods receiver | Procurement officer |
| M22 | `storesclerk` | M22 stores clerk | Storekeeper |
| M22 | `storesapprover` | M22 stores approver | Finance manager |
| M23 | `assetofficer` | M23 asset officer | Biomedical and facilities technician |
| M23 | `assetapprover` | M23 commissioning and retirement approver | Finance manager |
| M27 | `mortuaryintake` | M27 mortuary intake officer | Mortuary attendant |
| M27 | `mortuaryauthorizer` | M27 release authorizer | Doctor + department head |
| M27 | `mortuarycustody` | M27 custody receiver and witness | Mortuary attendant |
| M26 | `dietplanner` | M26 diet planner | Dietitian |
| M26 | `dietchecker` | M26 diet order checker | Dietitian + department head |
| M26 | `kitchen` | M26 kitchen and delivery | Kitchen staff |

## Project structure

As planned in December. The access screens are in `apps/web/components/identity-and-access/`, and the jobs in `deploy/synthetic/init/job-accounts.catalog`, `job-access.catalog` and `pilot-roles.catalog`. Paths below that do not exist were not made.

- `services/identity/db/job_roles_v1.sql`: jobs, job permissions, assignments, exceptions, refused combinations; functions to propose, approve and apply; all under forced row security and the existing admin audit chain.
- `tests/job_roles_postgres.test.mjs`: database tests.
- `apps/web/components/access/`: job matrix, assignment form, exception list (M33 screens).
- `apps/web/lib/dashboards/panels.mjs`: panel registry with required permissions; `tests/dashboard_panels.test.mjs`.
- `deploy/synthetic/init/job-roles.catalog`: the 40 jobs for the demo, generated from the mapping above.

## Commands

- Database tests: `MEDICURIA_POSTGRES_INTEGRATION=1 node --test tests/job_roles_postgres.test.mjs`
- Web unit tests: `node --test tests/dashboard_panels.test.mjs`
- Access sweep: `node tests/e2e_every_job_every_screen.cjs` (new; signs in as each job and visits every menu entry and page)

## Success criteria

1. The sign-in page of the demo offers 40 jobs, not 191 accounts.
2. For each of the 191 old accounts, the new job holds every permission the old account held, except where this spec says the power moved to the department head tick. Checked by a generated test.
3. No job holds both halves of a maker-checker pair without the tick, and with the tick the same person still cannot approve their own item. One test per pair.
4. For every job, every menu entry opens a page that loads, and every page not in the menu refuses with the standard "not available" state. Zero exceptions.
5. For every job home, the set of network requests made contains none that the job lacks permission for.
6. Ending an assignment removes its permissions on the next request.
7. A refused combination cannot be assigned, including by an administrator.
8. Every job change, assignment, exception and refusal is in the audit log with who, what, when and the approver.
9. English and French; phone, tablet and desktop; keyboard and screen-reader checks on the three new screens.

## Boundaries

- Always: test first; forced row security on every new table; second-person approval for job changes; keep existing permission checks untouched.
- Ask first: removing any permission from the catalogue; changing a clinical rule; any new page design beyond the existing kit.
- Never: a job with every permission; a way to skip approval; weakening Issue #71 gates; deleting the old accounts' audit history.

## Rollout

1. Identity database on the demo (also needed for emergency access).
2. Jobs and assignments in the database, with tests.
3. Demo accounts regenerated as 40 jobs; the 191 stay available to the automated tests only.
4. Admin screens.
5. Merged homes, one job group at a time, each checked in the browser.

## Out of scope (deferred)

- Importing staff and jobs from an HR file.
- Automatic assignment from the duty roster.
- Per-patient "restricted record" flags (VIP, staff as patient).

## Open questions

None. In the mapping, accounts shown as Medical director cover clinical content and programme approvals; nursing content approvals go to the Chief nursing officer when jobs are defined.
