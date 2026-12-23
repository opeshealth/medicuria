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

## 2. The settings catalogue

- One catalogue: `registers/facility-settings.json`, built from `registers/facility-settings.d/*.json` by `python tools/build_facility_settings.py`. CI runs it with `--check`.
- Each entry has: key, module, English and French labels, type, default, scope (facility or tenant), owner service, read and write API, permission, effect (immediate or next use), basis (the standard or reason for the default), table, state, and whether it is clinical.
- A new setting is registered in `facility-settings.d/` **in the same change** that adds the code reading it.
- `tools/check_hardcoded_settings.py` fails on hospital values written in code. A constant that is truly not a hospital choice goes in `registers/hardcoded-settings-allowlist.json` with its reason.
- Clinical entries can be proposed in the settings area but are activated only through their owner module's governance.
- Count on 13 December 2026: 63 entries in `facility-settings.json` plus 158 in `facility-settings.d/` (221). The UI/UX v2.4 package listed 182 governed settings; the two lists still have to be reconciled so no setting named there is lost.

## 3. Installation profile

Backend plan phase F; not built yet. Today the installer (deployment manager, step "hospital") records only the hospital name, country, time zone and languages, and cannot apply any other setting.

1. **Installer step:** shows the catalogue grouped by area (triage, orders, pharmacy, billing, staff, prints), defaults pre-filled; the administrator's choices are saved in the installation plan.
2. **Applied through the services' own APIs** on first start, as recorded, audited settings changes. Nothing is written directly into databases.
3. **Export and import:** one hospital's settings can be exported and imported into another installation, reviewing each difference before applying it.
4. **Starting profiles** (plain files in the repository): shortest real path (the default); teaching hospital with extra checks; small clinic.
5. **Site inputs** that are not hospital settings (certificates, secrets, database addresses, the Issue #71 references) stay in the installation checklist `deploy/production/REQUIRED_INPUTS.md`.

**Clinical starting content** (dose policy, prescribing rule packages, laboratory critical limits, blood compatibility, acuity policy) is not invented by the installer. A hospital either loads approved content or starts from a template marked "not approved" that its clinical lead must approve in the product; until then the module refuses, as it does today. Whether such templates are shipped at all is an open decision.

## 4. Hospital values that are always settings

Hospital name in English and French, address, telephone, email, city on the seal, seal (two variants), logo, watermark, currency (XAF with no decimals at Padre Pio Hospital), language, date and time format, time zone (default Africa/Douala), fees and tariffs, tax rates, payment methods, wards, beds, departments, job definitions and refused job combinations, document templates, message templates, retention periods, statistics identifiers (facility code, district, region, DHIS2 identifiers), reason lists. Demo values of these must never carry over to a real hospital.

## 5. Every blocker and two-person rule

Found by a read-only inventory of `main` 7a4c9c82a (13 December): about 230 code sites and about 198 database checks of the form "a different person must do this", about 35 database triggers, and about 25 "nothing configured, so refuse" gates. Many sites share one rule; the table lists each rule once with its proposed setting. "Today" says whether the rule is hardcoded or already a setting. Proposed keys under `workflowRules.*` follow the existing triage rules; the final key is fixed when the rule is built and registered.

<!-- BEGIN GENERATED: gate-table -->
| Module | Rule | Setting | Default | Today | Reason |
|---|---|---|---|---|---|
| Patient registration | A second clerk must verify an identity the first clerk registered | `workflowRules.registration.verifier_differs_from_registrar` | Off | hardcoded | The clerk sees the identity document at the desk. Which purposes need a verified identity is already a setting. |
| Patient registration | A patient merge (and unmerge) is decided by a second person | `workflowRules.registration.merge_second_person` | On | hardcoded | A wrong merge mixes two patients' records; records-management norm. Administrator may switch off. |
| Patient registration | Patient searches allowed per minute per user (zero refuses every search) | `registration.search_rate_per_minute` | 30 | environment value | Today an environment value only; zero blocks search on a fresh install. |
| Triage and emergency intake | Triage before the doctor's queue | `workflowRules.triage.triage_before_consultation` | On | already a setting | Owner's first workflow (12 Dec). |
| Triage and emergency intake | Signed triage assessment before the doctor's queue | `workflowRules.triage.signed_assessment_before_consultation` | On | already a setting | Owner's first workflow (12 Dec). |
| Triage and emergency intake | First look before a routine patient is called | `workflowRules.triage.first_look_before_call` | On | already a setting | Owner's first workflow (12 Dec). |
| Triage and emergency intake | Payment cleared before a routine patient sees the doctor (emergency never waits) | `workflowRules.triage.payment_before_consultation` | On | already a setting | Approved routine-payment rule; emergency bypass is fixed. |
| Triage and emergency intake | A second clinician sets the triage priority | `orderFlow.triageSecondCheck` | Off | already a setting | Shortest real path. |
| Encounters, admission and beds | An admission needs a separate approval step | `workflowRules.adt.admission_needs_approval` | Off | hardcoded | Shortest real path. When the step is on, the approver is never the requester (owner, 10 Dec: fixed). |
| Encounters, admission and beds | Transfer accepted by someone other than the requester | `workflowRules.adt.transfer_acceptor_differs` | Off | hardcoded | Shortest real path. |
| Encounters, admission and beds | Bed placement needs a ward privilege grant (role permission otherwise enough) | `workflowRules.adt.placement_needs_ward_privilege` | Off | hardcoded | Role permission is enough in most hospitals. |
| Encounters, admission and beds | Bed placement needs a granted admission consent record | `workflowRules.adt.placement_needs_admission_consent` | Off | hardcoded | Record consent, do not block. Emergency placement is never blocked. |
| Encounters, admission and beds | Discharge, left-against-advice, death or cancel outcome confirmed by a second person | `workflowRules.adt.outcome_needs_second_confirmation` | Off | hardcoded | Beds stay occupied otherwise. |
| Clinical notes and diagnoses | Privilege codes allowed to sign a note (empty means nobody can sign) | `notes.signing_privilege_codes` | Doctor and nurse privilege codes | environment value | Today an environment value; empty blocks every signature on a fresh install. |
| Clinical notes and diagnoses | A practitioner's credential is verified by someone other than the person who recorded it | `workflowRules.practitioners.verifier_differs_from_recorder` | Off | hardcoded | Small hospitals. Never by the practitioner themselves (fixed). |
| Observations and vitals | A quarantined observation is resolved by a second person | `workflowRules.observations.quarantine_second_person` | Off | hardcoded | Shortest real path. |
| Observations and vitals | An early-warning alert is acknowledged by someone other than the nurse who raised it | `workflowRules.observations.ack_differs_from_raiser` | Off | hardcoded | The raising nurse often escalates. |
| Allergies | Allergy reconciliation confirmed by a second person | `workflowRules.allergy.reconciliation_second_person` | Off | hardcoded | Single-clinician reconciliation is the norm. |
| Medication prescribing | High-alert medicine order needs an independent check by a third person | `workflowRules.medication.high_alert_independent_check` | On | hardcoded | ISMP recommendation. Protects patients: tell the owner before switching off. |
| Medication prescribing | Medication reconciliation decided by someone other than the preparer | `workflowRules.medication.reconciliation_second_person` | Off | hardcoded | Single-clinician reconciliation is the norm. |
| Medication administration | A dose checked without a barcode scan always needs a witness | `workflowRules.emar.manual_check_needs_witness` | Off | hardcoded | Most wards have no scanners. Witness stays for flagged (high-alert, controlled) medicines; a reason is recorded. |
| Medication administration | Witness for orders carrying a policy flag | `eMAR policy witnessRequiredFlags` | High-alert and controlled | already a setting | Already in the dose policy; move to the settings screen. |
| Medication administration | Witness for a dose correction | `eMAR policy correctionWitnessRequired` | Off | already a setting | Already in the dose policy. |
| Nursing care | A nurse cannot publish her own care plan or approve her own revision | `workflowRules.nursing.care_plan_second_approval` | Off | hardcoded | Shortest real path. |
| Nursing care | Only staff on a published roster shift may chart, verify or hand over (also blood custody, mortuary intake, maintenance) | `workflowRules.nursing.require_published_shift` | Off (On when the roster is run in Medicuria) | hardcoded | Hospitals without rosters in Medicuria cannot chart care otherwise. |
| Nursing care | Nursing task verification by a different nurse | `nursing task policy requiresVerification` | Per task type | already a setting | Already in the nursing task policy. |
| Laboratory | A laboratory result is validated before release | `workflowRules.lab.results_need_verification` | On | hardcoded | ISO 15189 practice. |
| Laboratory | The validator differs from the person who entered the result | `workflowRules.lab.verifier_differs_from_enterer` | Off | hardcoded | Small laboratories; a qualified scientist may validate own results. |
| Laboratory | The bench receiver differs from the specimen collector | `workflowRules.lab.receiver_differs_from_collector` | Off | hardcoded | Staff who collect and run tests are blocked otherwise. |
| Laboratory | The validator needs a laboratory validator grant | `workflowRules.lab.verifier_needs_registry_grant` | On (installation grants it to the laboratory manager) | hardcoded | Qualification stays; an empty registry blocks every validation. |
| Laboratory | Critical result phoned with read-back | `workflowRules.lab.critical_read_back` | On | hardcoded | Joint Commission critical-results practice. Protects patients. |
| Laboratory | Laboratory orders accepted automatically | `orderFlow.labAutoAccept` | On | already a setting | Owner: orders reach the lab directly (10 Dec). |
| Imaging and radiology | A report is verified by a second reader | `workflowRules.imaging.report_verifier_differs_from_author` | Off | hardcoded | A radiologist signs own report; second read for trainees only. |
| Imaging and radiology | A failed contrast or safety screening is reviewed by someone other than the requester | `workflowRules.imaging.screening_reviewer_differs` | On | hardcoded | Patient safety. |
| Imaging and radiology | Only the requesting clinician may acknowledge a verified report | `workflowRules.imaging.ack_by_requester_only` | Off | hardcoded | Any treating clinician may acknowledge. |
| Imaging and radiology | Imaging without an appointment | `orderFlow.imagingWalkIn` | On | already a setting | Owner: orders reach imaging directly (10 Dec). |
| Pharmacy dispensing | Dispensed stock reconciled by someone other than the person who handed over | `workflowRules.pharmacy.reconcile_second_person` | Off | hardcoded | Shortest real path. |
| Pharmacy dispensing | A generic substitution approved by a second person | `workflowRules.pharmacy.substitution_second_approval` | Off | hardcoded | Pharmacist substitutes generically (Cameroon practice); audited. |
| Pharmacy dispensing | A dispensing exception resolved by a second person | `workflowRules.pharmacy.exception_second_person` | Off | hardcoded | Shortest real path. |
| Pharmacy dispensing | Quarantined stock released by a second person | `workflowRules.pharmacy.quarantine_release_second_person` | On | hardcoded | Good distribution practice for recalled or suspect stock. |
| Pharmacy dispensing | Every stock movement needs a request approved by a second person | `workflowRules.pharmacy.stock_movement_second_approval` | Off | hardcoded | Shortest real path. |
| Pharmacy dispensing | Handover witness per product | `pharmacy governed config witnessRequired` | Per product; always on for products marked controlled | already a setting | Already a governed setting. Controlled-drug witness is fixed. |
| Surgery and theatre | An emergency consent exception approved by a second person before surgery starts | `workflowRules.surgery.emergency_exception_second_approval_before_start` | Off (retrospective confirmation within a set number of hours) | hardcoded | Never delay emergency surgery. |
| Blood bank | Number of bedside checks before a transfusion | `workflowRules.blood.bedside_checks_required` | 2 (1 allowed) | hardcoded (count fixed at 2) | WHO/BSH standard is two; BSH 2017 allows one with electronic identification. |
| Blood bank | Screening review independent of intake and result recorders | `workflowRules.blood.screening_review_independent` | On | hardcoded | Patient safety. |
| Blood bank | A returned unit reviewed by a second person | `workflowRules.blood.return_review_second_person` | Off | hardcoded | Shortest real path. |
| Blood bank | A transfusion reaction reviewed by someone other than the reporter | `workflowRules.blood.reaction_review_independent` | On | hardcoded | Haemovigilance practice. |
| Blood bank | Grouping and crossmatch results checked by a second person | `workflowRules.blood.lab_result_second_check` | On | hardcoded | Grouping and crossmatch errors kill. |
| Referrals and transitions | The referring doctor cannot authorise their own referral | `workflowRules.referrals.authoriser_differs_from_creator` | Off | hardcoded | Three people for one letter otherwise. |
| Referrals and transitions | The authoriser cannot send the referral | `workflowRules.referrals.sender_differs_from_authoriser` | Off | hardcoded | Shortest real path. |
| Referrals and transitions | A referral escalation acknowledged by someone other than the raiser | `workflowRules.referrals.escalation_ack_differs` | Off | hardcoded | Shortest real path. |
| Referrals and transitions | The creator may not request the consent proof | `workflowRules.referrals.creator_cannot_request_consent_proof` | Off | hardcoded | The consent proof itself stays required (legal). |
| Referrals and transitions | Hospital attestations (evidence issuer) decided by a second person | `workflowRules.evidence.second_person` | On | hardcoded | The hospital's own attestation authority. Also used by mortuary and privacy. |
| Patient portal | A portal account verified and activated by different people | `workflowRules.portal.account_activation_second_person` | Off | hardcoded | The front desk checks the identity document and activates. |
| Patient portal | A proxy (third-party) access grant approved by a second person | `workflowRules.portal.proxy_grant_second_person` | On | hardcoded | Access by a third party to a patient's record. |
| Patient portal | A record release to the portal approved by a second person | `workflowRules.portal.release_second_person` | Off | hardcoded | Shortest real path. |
| Billing and cashier | An invoice issued by someone other than the drafter | `workflowRules.billing.invoice_second_person` | Off | hardcoded | The cashier issues directly. |
| Billing and cashier | A discount approved by someone other than the requester | `workflowRules.billing.discount_approval` | On | hardcoded | Financial control. |
| Billing and cashier | A refund approved by a second person | `workflowRules.billing.refund_approval` | On | hardcoded | Financial control. |
| Billing and cashier | A cash shift closed by a supervisor | `workflowRules.billing.shift_close_by_supervisor` | On | hardcoded | Single-cashier sites switch off; the variance is still recorded. |
| Billing and cashier | Credit, exemption or insurance cover decided by someone other than the requester | `workflowRules.billing.cover_approval` | On | hardcoded | Financial control. |
| Billing and cashier | A billing dispute resolved by someone other than the raiser | `workflowRules.billing.dispute_second_person` | Off | hardcoded | Shortest real path. |
| Billing and cashier | No payment without an open cash shift | `workflowRules.billing.payment_needs_open_shift` | On | hardcoded | Cash control. |
| Billing and cashier | Check payment clearance before a routine triage call | `m19.clearancePolicy.routineCheck` | On | already a setting | Approved routine-payment rule. |
| Insurance and claims | A claim validated by a second person | `workflowRules.insurance.claim_validation_second_person` | Off | hardcoded | Small billing offices. |
| Insurance and claims | Prior authorisation, adjudication and appeal decided by a second person | `workflowRules.insurance.decision_second_person` | Off | hardcoded | Small billing offices. |
| Procurement and suppliers | A purchase approved by someone other than the requester | `workflowRules.procurement.purchase_approval` | On | hardcoded | Financial control. Nobody approves their own purchase (fixed). |
| Stores | A stock adjustment approved by someone other than the requester and counter | `workflowRules.stock.adjustment_second_approval` | On | hardcoded | Financial control. |
| Stores | Returned goods disposition by someone other than the returner and inspector | `workflowRules.stock.return_disposition_second_person` | Off | hardcoded | Shortest real path. |
| Assets and maintenance | Maintenance work verified by someone other than the technician | `workflowRules.maintenance.verification_second_person` | Off | hardcoded | Small technical teams. |
| Human resources and payroll | A payroll run approved (and reversed) by someone other than the preparer | `workflowRules.hr.payroll_second_approval` | On | hardcoded | Financial control. |
| Human resources and payroll | A salary payment confirmed by someone other than the instructor | `workflowRules.hr.payment_confirmation_second_person` | On | hardcoded | Financial control. |
| Human resources and payroll | A pay adjustment approved by a second person | `workflowRules.hr.adjustment_second_approval` | On | hardcoded | Financial control. |
| Human resources and payroll | A staff bank-account change approved by a second person | `workflowRules.hr.bank_account_change_second_approval` | On | hardcoded | Common payroll fraud route. |
| Human resources and payroll | Other staff record and contract changes approved by a second person | `workflowRules.hr.staff_change_second_approval` | Off | hardcoded | Shortest real path. |
| Human resources and payroll | Roster review and attendance approved by a second person | `workflowRules.hr.roster_review_second_person` | Off | hardcoded | Nobody approves their own leave, overtime or attendance (fixed). |
| Human resources and payroll | Minimum rest between two shifts of one person (hours) | `min_rest_hours` | 8 (proposed) | registered, no default | Registered with no value today, so rostering is blocked until two people set it. HR to confirm the value. |
| Transport and ambulances | A trip exception resolved by a second person | `workflowRules.transport.exception_second_person` | Off | hardcoded | Shortest real path. |
| Catering and diets | A diet order checked by someone other than the prescriber | `workflowRules.nutrition.diet_order_second_check` | Off | hardcoded | A doctor's diet order goes straight to the kitchen. |
| Catering and diets | Meal dispatch approved by someone other than the planner and preparer | `workflowRules.nutrition.dispatch_approval_differs` | Off | hardcoded | Shortest real path. |
| Catering and diets | A meal substitution decided by a second person | `workflowRules.nutrition.substitution_second_person` | Off | hardcoded | Shortest real path. |
| Catering and diets | A kitchen incident resolved by someone other than the reporter | `workflowRules.nutrition.incident_second_person` | Off | hardcoded | Shortest real path. |
| Catering and diets | Longest time since allergies were verified before a tray is blocked (hours) | `allergy_max_age_hours` | 72 (proposed) | registered, no default | Registered with no value, so trays are blocked. Clinical governance to confirm. |
| Catering and diets | Length of a meal service checked against fasting (minutes) | `meal_window_minutes` | 60 (proposed) | registered, no default | Registered with no value, so trays are blocked. Clinical governance to confirm. |
| Mortuary | Number of approvals before a body is released | `workflowRules.mortuary.release_approvals` | 1 (0, 1 or 2) | hardcoded | Up to five people today. |
| Mortuary | A witness at handover of the body | `workflowRules.mortuary.handover_witness_required` | On | hardcoded | Legal and dignity. |
| Mortuary | The intake receiver must be on a roster shift | `workflowRules.mortuary.receiver_must_be_on_shift` | Off | hardcoded | Same reason as the nursing shift rule. |
| Operations and analytics | A statistical report approved before it leaves the hospital | `workflowRules.statistics.report_approval_second_person` | On | hardcoded | Owner, 10 Dec: the Hospital director approves a statistics report before it leaves the hospital. |
| Operations and analytics | A manual statistics entry reviewed by a second person | `workflowRules.statistics.manual_entry_review` | Off | hardcoded | Shortest real path. |
| Operations and analytics | A data export approved by a second person | `workflowRules.analytics.export_approval` | On | hardcoded | Data leaving the hospital. |
| Forms and documents | Who signs and countersigns which document | `m31.documentRules` | Per document | already a setting | Already a setting. A countersignature is always by another person (fixed). |
| Consent and privacy | A consent directive or privacy policy verified and activated by different people (three staff today) | `workflowRules.privacy.consent_activation_second_person` | Off | hardcoded | Today a same-day patient has no active consent, so the doctor's chart read is refused. |
| Consent and privacy | A disclosure reviewed by a second person | `workflowRules.privacy.disclosure_review_second_person` | On | hardcoded | Privacy. |
| Consent and privacy | A privacy case closed by a second person | `workflowRules.privacy.case_closure_second_person` | On | hardcoded | Privacy. |
| Identity and access | A new staff account or job approved by another person | `m33.staff.accountApprover` | Human Resources | already a setting | Owner, 22 December 2026: the administrator adds, Human Resources approve; the other choice is a second administrator. Always audited. |
| Identity and access | A change to a job definition approved by a second administrator | `workflowRules.access.job_change_second_admin` | On | hardcoded | Approved job-roles specification (10 Dec). |
| Interoperability | Partner enablement and outbound mappings approved by a second person | `workflowRules.integration.partner_enablement_second_person` | On | hardcoded | Data leaves the hospital. |
| Interoperability | Message replay and dead-letter handling approved by a second person | `workflowRules.integration.replay_second_person` | Off | hardcoded | Shortest real path. |
| Devices and gateways | A result taken from a device reviewed by someone other than the ingester | `workflowRules.devices.result_review_second_person` | On | hardcoded | Device results reach the chart. |
| Offline synchronization | A device enrolment verified by a second person before use | `workflowRules.offline.device_enrolment_second_person` | Off | hardcoded | Single-administrator sites; the device is still bound to a signed-in administrator. |
| Offline synchronization | An offline conflict resolved by someone other than the author | `workflowRules.offline.conflict_resolver_differs` | Off | hardcoded | Shortest real path. |
| Reliability and recovery | A backup verification or incident resolution by a second person | `workflowRules.reliability.backup_incident_second_person` | Off | hardcoded | Restore approval stays fixed. |
| Health programmes | A surveillance report prepared and validated by different people | `workflowRules.programmes.surveillance_submission_second_person` | On | hardcoded | Official ministry reporting. |
| Health programmes | A health-coverage (CSU) decision by a second person | `workflowRules.programmes.uhc_coverage_second_person` | On | hardcoded | Payer rules, money. |
| Health programmes | A reporting period closed by a second person | `workflowRules.programmes.period_close_second_person` | On | hardcoded | Official reporting. |
| Every service | Operational lists, templates, codes and tariffs proposed by one person and approved by another | `workflowRules.config.second_approval.operational (one per service)` | Off | hardcoded | About 90 of the 230 refusal sites are this pattern. Shortest real path. |
| Every service | Clinical safety rule packages (dose and interaction rules, dose policy, blood compatibility, reference ranges, allergy safety) approved by a second person | `workflowRules.config.second_approval.clinical_rules (one per service)` | On | hardcoded | Protects patients; switching off needs a reason code and is audited. |

Refuses until configured (fresh-install blockers):

| Module | What refuses | What the installation supplies |
|---|---|---|
| Medication administration | No active dose administration policy: every dose is refused | Clinical: a starting template marked not approved; the medication safety lead approves it in the product |
| Medication prescribing | No prescribing rule package or evaluator: prescribing refused; formulary entry not active | Clinical: national formulary loaded through clinical content; rule package approved by the clinical content owner |
| Pharmacy dispensing | No product control rule, preparation checks or recipient checks: dispensing refused | Non-clinical default per product (not controlled, no witness, limit = ordered quantity); controlled list chosen by the pharmacist |
| Blood bank | No screening, storage or compatibility policy: blood bank refuses | Clinical: starting template marked not approved; blood bank scientist approves |
| Imaging and radiology | No screening protocol, imaging room or report template | Rooms and templates entered at installation; screening protocol approved by the radiologist |
| Laboratory | No panel definitions; empty validator registry | Test catalogue loaded at installation; validator grant for the laboratory manager |
| Clinical notes and diagnoses | Note signing privilege codes empty: nobody can sign | doctor and nurse privilege codes as the starting value |
| Patient registration | Patient search limit zero: search refused | 30 per minute as the starting value |
| Billing and cashier | Billing has nothing configured | Currency (XAF, 0 decimals at Padre Pio), tariffs, charge codes, payment methods entered at installation |
| Surgery and theatre | Theatre screens refuse until procedures, rooms and checklist are defined | Rooms and procedure list entered at installation; WHO checklist as starting template |
| Catering and diets | Allergy age and meal window have no value: trays blocked | Proposed 72 hours and 60 minutes, confirmed by clinical governance |
| Human resources and payroll | Minimum rest hours has no value | Proposed 8 hours, confirmed by HR |

Fixed rules (never settings):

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
<!-- END GENERATED: gate-table -->

## Open decisions for the owner

1. May the installer ship clinical starting templates marked "not approved", or must every hospital load its own approved content?
2. Confirm the proposed defaults in the table. None of them switches off an automatic safety check: the high-alert independent check, merge second person, two bedside blood checks, critical read-back and rule-package second approval stay on. The defaults set to "Off" remove a second **person** from a hand-off, not a check.
3. Admission approval: confirm the proposed default (no separate approval step) alongside the 10 December rule that a ward manager never approves an admission they requested.
4. Proposed values with no source yet: minimum rest between shifts (8 hours), allergy verification age for trays (72 hours), meal window (60 minutes), patient searches per minute (30). Each needs the hospital's confirmation.
