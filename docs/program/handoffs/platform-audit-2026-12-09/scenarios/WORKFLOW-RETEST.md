# Account workflow retest

Of the 1,518 scenarios, **35 passed, 114 failed and 1,369 remain blocked**. Of the previous 1,490 blocked cases, 11 now have complete passing evidence and 110 have a demonstrated failure. Find an individual scenario or account by its ID in the [searchable report](workflow-audit.html).

## Why the previous report had 1,490 blocked cases

The earlier report used one status for unmet test prerequisites, incomplete tests and missing acceptance evidence. It included 1,035 screen cases, all 244 role cases and 211 journey cases. A menu permission or a successful page load covered only part of a case. Several clinical tests also shared a missing encounter prerequisite. [Previous verdicts](pre-followup-verdicts.json)

Each outstanding row now specifies the account or team, test condition, action, authoritative fields or handoff, the missing observation and its evidence links. The figures below count cases by their primary outstanding requirement. Many are engineering tests that can continue on synthetic data. [Complete scenario ledger](ledger.json)

| Remaining requirement | Cases |
| --- | ---: |
| Role or patient switch during an in-flight read | 261 |
| Named exception and recovery | 259 |
| Primary task and owner outcome | 247 |
| Responsive and accessible task states | 161 |
| Correlated handoff and durable outcome | 130 |
| Interrupted handoff and scope decision | 64 |
| Assigned role worklist and totals | 54 |
| Role-specific exception and handover | 54 |
| Role navigation and owner decisions | 54 |
| Role home accessibility and unavailable states | 49 |
| Published test assignment missing | 28 |
| Specialty-specific trace and clinical authority | 8 |

| Who can move the remaining tests forward | Cases |
| --- | ---: |
| Engineering test evidence outstanding | 1,312 |
| Identity owner to issue a separately mapped synthetic test assignment | 28 |
| Identity platform owner for the restricted service connections, then engineering retest | 15 |
| Specialty owner and independent clinical reviewer | 8 |
| Operations owner for a representative multi-node environment and independent recovery witness | 6 |

The published roster has no separately mapped demo card for inpatient physician (R03), laboratory receptionist (R13), phlebotomist (R14), sonographer (R17), malaria and vaccination officer (R52), patient proxy (R56), midwife (R57). Each role owns four scenarios. An identity owner can supply a synthetic assignment, the appropriate shift or delegation, and an independent approving identity wherever that role requires one. [Design and published role mapping](../../platform-audit-plan-2026-12-09/coverage.json)

## What failed

104 distinct scenario IDs have a repeatedly measured undersized action. Shared components and role homes account for repeated findings across screens and accounts. Each affected scenario lists the tested card, width, button, measured hit span and required size. Other observed failures include the missing encounter filters and unavailable identity-service reads. [Browse failing scenarios](workflow-audit.html) · [Raw measurements](workflow-round-control-size.json)

## Account permissions and actual workflow outcomes

All 186 published cards have a signed-in observation in the cumulative account register. In this action retest, 186 cards reached their expected home, 186 reached the chosen task and 135 activated an eligible read control, tab or record detail. Each account entry links to its task, receipt and 40-module matrix. An explicit application refusal and an unavailable dependency are recorded separately. A timeout leaves that action undetermined. [Per-account report](workflow-audit.html) · [New action receipts](workflow-round-accounts.json) · [Cumulative register](accounts.json)

| Observed in this account action run | Accounts |
| --- | ---: |
| Visible read control activated | 60 |
| Alternate worklist selected | 58 |
| Work area reached without an enabled record, tab or named read action | 51 |
| Opened offered record detail | 17 |

The three earlier read-control runs recorded a click inside an assigned task for 158 distinct accounts. The remaining 28 were revisited through their own menus. Across 33 task openings, 19 additional accounts activated a control, inspected a form or opened a linked task. In total, 177 of 186 have a recorded in-task click in these runs. The account table identifies each remaining outcome, including a service refusal or a work area with no eligible read control. Clinical approvals and persisted updates have separate receipts. [Additional account visits](account-followthrough.json) · [Account table](ACCOUNT-WORKFLOW-RESULTS.md)

During ordinary signed-in task visits, the browser recorded 4,929 successful GET responses (HTTP 200), 1,418 forbidden responses (HTTP 403) and 10 authentication refusals (HTTP 401). One screen can call several services, including the shared shell. Each account entry links the counts to the originating task and sanitized operation. [Per-task browser receipts](account-workflows.json)

### Installed permissions by account

186 of the 186 published cards matched an identity in the installed demo issuer. The inventory covers 19 service audiences, 516 distinct audience–capability pairs and 141 named clinical roster capabilities. 78 cards mapped to an explicit clinical roster entry. In the searchable account report, select a service and action to see whether its grant lists that capability. The service receipts show the outcomes of executed actions. [Search accounts](workflow-audit.html) · [Installed entitlement inventory](workflow-round-entitlements.json)

The cards **doctor, emergency-physician, specialty-physician** map to the same synthetic staff identity. Treat decisions between these cards as decisions by the same person. Use a distinct staff identity for the second approval. The other published cards had separate synthetic identities in this snapshot. [Installed identity comparison](workflow-round-entitlements.json)

The repository lists 71 permission pairs for separate duties. Each pair has at least two distinct candidate demo identities across its two sides. One installed grant contains both members of a listed pair. The stores approver has `m22:adjust` and `m22:approve`. In the implemented stock adjustment workflow, requesting an adjustment requires `m22:count` and deciding requires `m22:adjust`. The stores card has the request capability and the stores approver lacks it. The independent-review database test passed. Reconcile the catalogue rule with the business operations it is intended to separate. [Configured pairs](workflow-round-entitlements.json) · [Stock workflow](../../../../../services/operations-core/src/main/java/org/medicuria/operations/StockControlService.java) · [Independent database decisions](service-cases.json)

[All 186 account results in one table](ACCOUNT-WORKFLOW-RESULTS.md)

## Security and independent approval

In the disposable fixture, the directive maker created a scoped directive (HTTP 201), the checker verified it (HTTP 200), and the activator made it active (HTTP 200). Each used a fresh browser session and the normal authenticated application service. The earlier billing test also recorded a cashier’s self-approval refusal, a different supervisor’s approval and settlement of that same refund. [Consent handoff](workflow-round-handoffs.json) · [Refund approval and settlement](../evidence/refund-db.json)

## Clinical handoff

The ward clerk selected the published roster-assigned patient after consent activation. The create-visit button returned HTTP 200. The same encounter appeared in the clerk’s worklist and PostgreSQL. Earlier attempts used an unverified subject or stopped at an obsolete selector. [Ward clerk receipt](workflow-round-scoped-patient.json)

| Next step | Result | Owner observation |
| --- | --- | --- |
| M04 doctor opens existing visit and records arrival | PASSED | summary · 200 · ACTIVE |
| M05 doctor saves and reopens a draft | PASSED | note · 200 |
| M06 doctor records and reads a synthetic measurement | Capture and subsequent readback passed | Capture returned HTTP 200. A fresh session reopened the saved value, unit, time and state. |
| M04 ward manager reads current worklist outcome | PASSED | forbidden |

[Clinical browser and service receipts](workflow-round-final-clinical.json)


### Independent admission and the same encounter

| Account and action | Result | Owner decision |
| --- | --- | --- |
| M04 doctor requests admission | PASSED | encounter.request_admission HTTP 200 at revision 2 |
| M04 independent admission approver decides | PASSED | encounter.approve_admission HTTP 200 at revision 3 |
| M05 signed-in doctor saves draft through owner | PASSED | note.create_draft HTTP 200 at revision 4, note.write_draft HTTP 200 at revision 5 |
| M06 signed-in doctor records measurement through owner | PASSED | observation.capture_text HTTP 200 at revision 6 |
| Doctor filters the populated encounter worklist (M04-S01-T01) | FAILED | Both inspections found the assigned visit and seven status tabs. Neither inspection found a date, assigned-clinician or visit-type filter. |

[Independent account and version receipts](workflow-round-decisions.json)

## Screen and role-home checks

Chrome measured 259 intended task routes at verified native 400% zoom in this run. The earlier bilingual checks cover six CSS widths. The control-size check measured ordinary enabled text buttons in the task work area at desktop and mobile widths. It repeated each suspected discrepancy and sampled the hit area around the centre. The standard is 44 CSS px on desktop and 48 on mobile or at the bedside, from design v2.2 DEC-03. 105 measured screens or account homes had a repeatable undersized button. The ledger includes the viewport, button position and measured span. [Zoom receipts](workflow-round-screens.json) · [Control dimensions](workflow-round-control-size.json) · [Triage role checks](workflow-round-triage.json) · [Design standard](../../../../specifications/medicuria-2026-12-05/baseline-v2.2/MEDICURIA_FABLE_Master_UIUX_Design_v2.2.md)

## Workflow evidence in all 40 modules

The module index contains 107 named business and permission checks. Fresh PostgreSQL-backed receipts cover 40 modules and 107 named checks (107 pass). The other evidence, where present, is explicitly dated in the previous run. Case names describe the assertion exercised. Check the outcome beside each assertion before relying on it. [Module and evidence index](workflow-round-summary.json) · [Fresh database runs](workflow-round-db.json)

Some design scenarios span several modules. Each module below includes all scenarios that name it. The 1,518-case ledger counts each scenario once.

| Module | Business or access checks | Fresh / selected | Design cases passed / failed / blocked | Task screens at native 400% | Installed browser actions, retest / earlier |
| --- | --- | ---: | ---: | ---: | ---: |
| M01 Patient registration | Provisional Registration Commits Patient Demographics Audit Outbox And Claim Atomically (pass, rerun)<br>Duplicate Candidate Lookup Is Read Only And Scoped For The Runtime Role (pass, rerun) | 2 / 2 | 2 / 5 / 68 | 6 | 10 / 37 |
| M02 Appointments and scheduling | Complete Scheduler Journey Over Http On Restricted FORCERLSRole (pass, rerun)<br>Idempotent Retry And Stale Version Never Double Apply Or Lose The Reason (pass, rerun) | 2 / 2 | 2 / 5 / 40 | 5 | 2 / 0 |
| M03 Triage and emergency intake | Creates Provisional Patient And Case Over Http With Scope From The Bearer Only (pass, rerun)<br>Concurrent Http Retries Of One Command Create Exactly One Patient And Case (pass, rerun) | 2 / 2 | 1 / 6 / 36 | 5 | 6 / 6 |
| M04 Encounters, admission and beds | Privilege Consent Guarded Assignment Outcome And Projections Over Real Http And Postgres (pass, rerun)<br>Guarded Placement Needs Privilege Consent And The Approved Admission With The Proposed Bed (pass, rerun) | 2 / 2 | 1 / 6 / 91 | 7 | 6 / 5 |
| M05 Clinical notes and diagnoses | The Draft Review Revision And Signing Loop Is Enforced And Persisted (pass, rerun)<br>Co Signature Needs The Designated Reviewer And The Cosign Capability (pass, rerun) | 2 / 2 | 1 / 2 / 55 | 5 | 0 / 0 |
| M06 Observations and vitals | Capture Verification And Rejection Need An Independent Verifier With The Capability (pass, rerun)<br>A Correction Keeps The Original And The Lineage Is Reconstructable (pass, rerun) | 2 / 2 | 1 / 3 / 58 | 5 | 2 / 0 |
| M07 Allergies | Not Assessed No Known Allergies Unknown And Has Allergies Are Distinct Explicit States (pass, rerun)<br>Reconciliation Is Maker Checker With Stale Basis Protection And One Atomic Apply (pass, rerun) | 2 / 2 | 0 / 4 / 43 | 5 | 1 / 0 |
| M08 Medication prescribing | Authorize Records Revision And Input Versions And Advances (pass, rerun)<br>High Alert Needs An Independent Check Of That Exact Version (pass, rerun)<br>Incomplete Snapshot Routes To Review And Cannot Be Authorized (pass, rerun) | 3 / 3 | 2 / 3 / 60 | 7 | 3 / 0 |
| M09 Medication administration | Response Loss Replay Returns The Original Outcome With No Second Effect (pass, rerun)<br>Missing Safety Sources Block Administration But Not Documenting Non Administration (pass, rerun)<br>Witness Differs From Actor In The Database And Comes From Policy (pass, rerun) | 3 / 3 | 1 / 1 / 42 | 5 | 4 / 0 |
| M10 Nursing care | Lifecycle Draft Publish Revise Approve Complete With Append Only Revisions (pass, rerun)<br>Cancel Refused While Tasks Are Open And Pending Revision Is Kept (pass, rerun) | 2 / 2 | 0 / 1 / 46 | 5 | 2 / 0 |
| M11 Laboratory | Full Laboratory Flow Over Http On Real Postgres (pass, rerun)<br>Verification Is Separate Qualified And Enforced In The Database (pass, rerun) | 2 / 2 | 1 / 2 / 91 | 9 | 8 / 0 |
| M12 Imaging and radiology | Five State Lifecycle With Verified Report And Hash Chained History (pass, rerun)<br>Screening Referral Routes To AReviewer Who Is Not The Requester (pass, rerun)<br>Viewer Launch Is AFail Closed Seam That Preserves Study Metadata And Audits The Refusal (pass, rerun) | 3 / 3 | 1 / 3 / 63 | 7 | 5 / 0 |
| M13 Pharmacy dispensing | Full Lifecycle Uses Fefo And Binds The Ticket To The Safety Revision (pass, rerun)<br>A Lost Response Blocks Repeat And Goes To Human Reconciliation (pass, rerun)<br>Tickets Are One Use Bound And Expire (pass, rerun) | 3 / 3 | 1 / 0 / 43 | 7 | 5 / 0 |
| M14 Surgery and theatre | Full Lifecycle With Gates And Audit (pass, rerun)<br>The Responsible Surgeon Signs The Exact Operative Summary And ACorrection Needs ANew Signature (pass, rerun)<br>Receiver Must Be Current Active On Shift Staff Here (pass, rerun) | 3 / 3 | 1 / 5 / 33 | 6 | 9 / 4 |
| M15 Blood bank | Full Lifecycle With Independent Checks Mismatch Hard Stop Reaction And Trace (pass, rerun)<br>Bedside Mismatch Is AHard Stop For Later Checks And Administration (pass, rerun)<br>Return Reviewer Must Differ From Returner (pass, rerun) | 3 / 3 | 1 / 1 / 37 | 6 | 7 / 0 |
| M16 Referrals and transitions | Rejection Returns Ownership And The Referring Team Must Act On It (pass, rerun)<br>Referral Needs Real Scope Evidence And Cannot Be Reassigned (pass, rerun) | 2 / 2 | 3 / 7 / 44 | 5 | 6 / 2 |
| M17 Specialty clinical packages | Full Lifecycle With Independent Rules Audit Outbox And Immutability (pass, rerun)<br>Cancel Only Before Assessment And Needs Configured Reason (pass, rerun) | 2 / 2 | 0 / 7 / 128 | 28 | 4 / 0 |
| M18 Patient portal | Account Lifecycle Enforces Independence And One Open Account (pass, rerun)<br>Correction Requests Need Independent Human Resolution (pass, rerun)<br>Proxy Grant Needs Independent Verifier And Approver And Revokes (pass, rerun) | 3 / 3 | 0 / 10 / 42 | 9 | 7 / 6 |
| M19 Billing and cashier | Full Lifecycle Charge To Settled With Balanced Ledger Gap Free Numbers And Shift Reconciliation (pass, rerun)<br>Refund Needs Independent Approval Cannot Exceed Payment And Reopens The Invoice (pass, rerun)<br>Gateway Timeout Is Unknown Pending Lookup Reserves The Amount And Never Charges Twice (pass, rerun)<br>Unconfirmed Gateway Payment Has No Printable Receipt (pass, rerun) | 4 / 4 | 2 / 0 / 53 | 7 | 13 / 1 |
| M20 Insurance and claims | Full Lifecycle Eligibility Authorization Claim Adjudication Appeal Settlement (pass, rerun)<br>Claim Versions Are Retained And Submitted History Is Immutable (pass, rerun)<br>Maker Checker On Authorization Claim Validation Adjudication And Appeal (pass, rerun) | 3 / 3 | 2 / 6 / 39 | 6 | 11 / 36 |
| M21 Procurement and suppliers | Requester Cannot Approve Reject Or Match Own Requisition (pass, rerun)<br>Goods Receipt Blocks Over Receipt Is Idempotent And Gates Receive (pass, rerun)<br>Three Way Match Is Exact Segregated And Recorded Then Export Carries Matched Amount (pass, rerun) | 3 / 3 | 2 / 1 / 45 | 6 | 11 / 28 |
| M22 Stores | Adjustment Needs Reason And Independent Approver And Only Then Moves Stock Through The Ledger (pass, rerun)<br>Expired Lot Cannot Be Reserved Or Issued But Lot Metadata Is Set Once (pass, rerun)<br>Concurrent Transfers Cannot Overdraw The Source Bin (pass, rerun) | 3 / 3 | 2 / 3 / 31 | 5 | 9 / 17 |
| M23 Assets and maintenance | Technician Must Be ALive Workforce Member On Shift With The Maintenance Grant (pass, rerun)<br>Expired Or Missing Inspection Evidence Still Blocks Return To Service (pass, rerun)<br>The Verifier Must Be Independent Of The Technician And Of The Work Order Maker (pass, rerun) | 3 / 3 | 0 / 0 / 47 | 5 | 11 / 26 |
| M24 Human resources and payroll | Payroll Run Maker Checker Is Bound To The Authenticated Actor In The Database (pass, rerun)<br>Failed Payments Can Be Retried Without Ever Double Paying (pass, rerun)<br>Shift Authority Feed Is Published Only Active Only Leave Aware Scoped And Carries No Permissions (pass, rerun)<br>Compensation And Confidential Records Are Protected At Api And Database Level (pass, rerun) | 4 / 4 | 0 / 3 / 56 | 6 | 15 / 12 |
| M25 Transport and ambulances | Full Lifecycle Reaches Completed Frees The Vehicle And Every Transition Is Audited (pass, rerun)<br>Each Transition Needs Its Own Capability And AStale Version Is Refused (pass, rerun)<br>Patient Trip Cannot Be Handed Over Without Both Current Independent Proofs (pass, rerun) | 3 / 3 | 0 / 1 / 38 | 5 | 9 / 13 |
| M26 Catering and diets | Full Lifecycle Prescribed Checked Prepared Delivered Acknowledged (pass, rerun)<br>Fasting Started After Dispatch Approval Blocks Tray Load (pass, rerun)<br>Mistaken Patient Identity Is Rejected And Escalated (pass, rerun)<br>Kitchen Staff Cannot Create Or Change Clinical Prescriptions (pass, rerun) | 4 / 4 | 2 / 1 / 24 | 4 | 11 / 9 |
| M27 Mortuary | Complete M27 Release Requires Custody Two Approvers And Independent Handover (pass, rerun)<br>Legal Hold And Stale Version Block Release And Custody Cannot Be Self Received (pass, rerun)<br>Mismatched Body Identity Or Expired Authority Cannot Approve Transfer (pass, rerun) | 3 / 3 | 4 / 5 / 22 | 5 | 16 / 21 |
| M28 Operations and analytics | Computation Publishes Exact Suppressed And Unknown States Never Fabricated Zeros (pass, rerun)<br>Reads Are Gated Per Domain And Dashboard Shows Freshness (pass, rerun)<br>Financial Metrics Are Currency Aware And Exact (pass, rerun) | 3 / 3 | 2 / 4 / 56 | 5 | 7 / 3 |
| M29 Facility configuration | A Change Needs The Permission The Current Version AReason And ASafe Value (pass, rerun)<br>Two Administrators Cannot Overwrite Each Other (pass, rerun) | 2 / 2 | 2 / 2 / 35 | 4 | 8 / 8 |
| M30 Terminology and clinical content | Activation Needs Both Approvals Independent Activator And Is Atomic And Exclusive (pass, rerun)<br>Expired Or Revoked Approval Blocks Activation And Suspends Live Content (pass, rerun)<br>Rollback Repins Previous Version And Fails Safe When It Is No Longer Eligible (pass, rerun) | 3 / 3 | 1 / 0 / 27 | 5 | 8 / 6 |
| M31 Forms and documents | Stored Rendition Is What Is Signed And What Is Released (pass, rerun)<br>Draft Amended Revoked And Unstored Documents Are Refused (pass, rerun)<br>The Server Decides Permission And Scope (pass, rerun) | 3 / 3 | 1 / 1 / 65 | 6 | 8 / 12 |
| M32 Consent and privacy | Disclosure Needs Current Consent And Separate Reviewer (pass, rerun)<br>Revocation Moves Authorized Disclosures To Review (pass, rerun)<br>Privacy Case Requires Independent Closure And Is Immutable (pass, rerun) | 3 / 3 | 1 / 3 / 41 | 5 | 6 / 1 |
| M33 Identity and access | Pin And Password Both Sign In (pass, rerun)<br>Password Only Account Cannot Use APin (pass, rerun) | 2 / 2 | 1 / 13 / 36 | 7 | 7 / 0 |
| M34 Audit and provenance | Independent Export Review Only Produces Nonclinical Integrity Manifest (pass, rerun)<br>Legal Hold Blocks Retention Review And No Disposal Occurs (pass, rerun) | 2 / 2 | 1 / 4 / 42 | 5 | 7 / 2 |
| M35 Interoperability | Contract Adapter Delivers Only With Ack And Is Idempotent (pass, rerun)<br>Mappings Require Two Independent Reviews (pass, rerun)<br>Adapter Without Ack Throwing Or Permanent Failure Never Counts As Delivered (pass, rerun) | 3 / 3 | 0 / 6 / 41 | 6 | 10 / 4 |
| M36 Devices and gateways | Http Enforces Grants Maker Checker Idempotency And Safe Errors (pass, rerun)<br>Only ARostered Diagnostic Operator Can Request And The Gateway Picks Up Over Its Own Route (pass, rerun) | 2 / 2 | 0 / 2 / 56 | 5 | 7 / 0 |
| M37 Notifications | Accepted Then Signed Delivered Receipt Then Human Ack Are Separate States And Fully Audited (pass, rerun)<br>External Delivery Requires Authorized Recipient And Fails Closed (pass, rerun) | 2 / 2 | 0 / 0 / 29 | 4 | 5 / 3 |
| M38 Offline synchronization | Applies At Current Base And Replays Are Duplicates Not Reapplied (pass, rerun)<br>A Domain Refusal Is Rejected And Compensates The Reserved Head Version (pass, rerun)<br>Accept Local Needs The Reviewer To Have Seen The Current Head (pass, rerun) | 3 / 3 | 0 / 4 / 28 | 5 | 10 / 10 |
| M39 Tenant and cell fleet | Qualification Needs All Eight Passing Checks And An Independent Completer (pass, rerun)<br>Provisioning Is Maker Checker Idempotent And Deduplicated (pass, rerun)<br>Migration Runs Every Step With Evidence And Switches The Route With ANew Epoch (pass, rerun) | 3 / 3 | 0 / 1 / 30 | 5 | 3 / 3 |
| M40 Reliability and recovery | Incident Lifecycle With Sla Escalation And Independent Verification (pass, rerun)<br>Every Recovery Step Needs Positive Evidence And No Step Can Be Skipped (pass, rerun)<br>A Failed Validation Blocks Reopening And Nothing Is Measured For Aborted Recoveries (pass, rerun) | 3 / 3 | 0 / 3 / 46 | 6 | 5 / 7 |

[Recovered database test output](workflow-round-recovered-xml.json) · [Database tests resumed after the restart](workflow-round-retry.json)

Two additional service runs cover scheduling exceptions and the supplier-to-stock handoff. The ledger links each assertion to its scenario. [Waitlist, cancellation, stock custody and reconciliation receipts](workflow-round-branches.json)

### Imaging request and independent screening

The original HTTP workflow stopped when it requested the screening protocol and expected the report template’s nested content. The disposable fixture now checks the active screening questions on the protocol and the nested content on the active report template. It retains the remaining workflow assertions. The follow-up recorded 4 passed, 0 failed and 0 skipped. The receipt includes the original and revised fixture hashes. [Imaging follow-up](workflow-round-imaging.json) · [Original canonical test](../evidence/canonical-services.json)

### Prescription handoff to pharmacy

The medication integration fixture records a pharmacy review before requesting release. With no interaction-content version installed, that review stores a NULL version. The production row decoder checks whether the JDBC value was null after reading the non-null status column. A two-row PostgreSQL 18.6 test using the clinical test driver confirmed that it decodes NULL as zero and decodes version 7 correctly. Comparing the decoded zero with the absent version can keep a reviewed order at the interaction-review gate. The full prescribing-to-dispensing journey remains unverified. The medication owner should correct the nullable read and rerun the normal review, release and independent handover cases. [Driver comparison](workflow-round-medication-jdbc.json) · [Review decoder](../../../../../services/clinical-core/src/main/java/org/medicuria/medication/MedicationInteractions.java) · [Prior connected release outcomes](../evidence/pharmacy-peer.json)

### Operational account workflows

| Account | Screen | Offered action | Observed result | Service GET responses during the action |
| --- | --- | --- | --- | --- |
| statistician | M28-S01 | Refresh the current worklist | Read control exercised | 200 |
| facility-admin | M29-S01 | Refresh the current worklist | Read control exercised | 200 |
| access-approver | M33-S01 | Inspect the scoped workforce directory | No eligible offered read control was active | No owner response observed |
| audit-clerk | M34-S01 | Refresh the current worklist | Read control exercised | 200 |
| integration-engineer | M35-S01 | Refresh the current worklist | Read control exercised | 200 |
| device-enrolment | M36-S01 | Choose another worklist view | Read control exercised | No owner response observed |
| notification-recipient | M37-S01 | Refresh the current worklist | Read control exercised | 200 |

The access approver could sign in and open the workforce directory address. On two sessions, the identity-service requests returned HTTP 503. The account table and search field were absent on the follow-up. This is a failed directory workflow on the installed demo. [Directory case](workflow-audit.html#case=M33-S01-T01)

The web service has its identity audience configured. Its directory and grant-administration database connections are absent. The identity owner needs to provide the restricted connections and TLS trust before retrying directory reads and grant approvals. [Installed configuration presence checks](workflow-round-directory-config.json)

The statistician requested 16 aggregate reporting areas. 16 returned an HTTP 200 response with the requested area and a results array. The receipt stores response shape and status only.

[Signed-in operational receipts](workflow-round-operational.json)

## Application logic and projection checks

43 local suites covered 40 modules on the pinned source. They recorded 290 passing, 0 failing and 0 skipped named checks. These include UI state functions, fixture-backed adapter calls and source-contract assertions. The module index lists each suite and its scope. [Local receipts](workflow-round-local-checks.json)

## Disposable test resources

The private clinical stack was removed after the ward, privacy, notes and observation runs. Verification returned 0 containers, 0 volumes and 0 networks for its project. [Cleanup verification](workflow-round-cleanup.json)

## Demo interruption and recovery

The public login timed out after 12 seconds. Both Docker API contexts also timed out. The audit stopped its concurrent browser runs. A later check returned HTTP 200 and Docker reported its engine version. These are availability observations on the test host. [Timestamped checks](workflow-round-environment.json)

The requested Docker Desktop restart returned exit 0. Of 33 previously running demo containers, 33 were running at inspection and 27 reported healthy. The public login returned HTTP 200. A new doctor session opened the encounter worklist and exercised an offered control. [Signed-in recovery check](workflow-round-restart-account.json) [Engine and container receipt](workflow-round-restart.json)

On a fresh physician session, selecting the measurement in the recorded-values table returned HTTP 200 and showed the same value, unit, timestamp and status. [Observation readback](workflow-round-readback.json)

## Source and demo at handoff

The local checkout was `51f0e5b3bb84715c47e4fa8cd6850bae0c702cc9`. GitHub main was `e9b8f77d232422c19a4dc654d64fb8c0aacca9f2` at the final check. The service tests used `e9b8f77d232422c19a4dc654d64fb8c0aacca9f2`. All 33 previously running demo containers were running at handoff. The login page returned HTTP 200. [Source and runtime receipt](workflow-round-closeout.json)

## Workforce accounts and permission changes on PostgreSQL

The repository’s two synthetic identity fixtures exercised 7 selected business tests. 7 passed. They cover account submission and verification by separate people, clinical privilege decisions, session revocation, audit history, grant approval, revocation and synchronization. The HTTP handlers received fixture identities and wrote to PostgreSQL 18.6. The installed demo directory still returned HTTP 503. [Exact test cases and results](workflow-round-identity.json)

The grant requester and approver were different people. Approval returned revision one. A database check matched the request, clinical facility, permissions, shift, expiry and both audit actors. A third actor revoked the same grant at revision two. A separate session administrator revoked a synthetic session. [Access administration journey](workflow-audit.html#case=W24-T01)

## Acceptance limits

The audit retains the original scenario contract and distinguishes the installed demo, isolated PostgreSQL services and browser components with simulated replies. Hospital role assignments and independent clinical, privacy and operations approvals still need their accountable reviewers. Throughput for 5,000 patients per day, 500 simultaneously signed-in staff and 3,000 physical visitors per day remains unverified under production-equivalent load. A routine browser or database result cannot provide that measurement. [Platform report and recovery evidence](../README.md)
