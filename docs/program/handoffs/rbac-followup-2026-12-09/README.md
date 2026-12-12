# Medicuria RBAC follow-up

9 December 2026. The installed synthetic demo still assigns **12 permissions across seven accounts** that the repository removed from those roles. All **21 selected owner-service tests** passed against private PostgreSQL 18.6 databases. The two results concern different controls. A service can correctly require a permission while the identity system gives it to the wrong person.

Open [the account directory](account-access.html) and search by job title, demo card or profile. It covers all 186 published accounts. The grant list is a fresh read of the installed issuer and active clinical roster. The signed-in permission tables cover operations, HR and nutrition where those services returned answers. The patient portal has its own authorization model.

## Retired role permissions still present on the demo

The previous audit had 326 account, service and permission combinations awaiting source attribution. All 2,194 combinations from the earlier installed snapshot were present again. Of the 326, **314** match current GitHub source and **12** match an earlier role definition that GitHub subsequently removed. The evidence records the current and historical source revision, file and line for each attribution. Confidence is high for this configuration finding. Whether staff used a listed permission, or a particular patient record was disclosed, remains unverified. [Grant trace](grant-trace.json) · [GitHub change that removed the permissions](https://github.com/opeshealth/medicuria/commit/a211e72fa640eecd1d5a1ddb91f4251f494da40d)

| Demo account | Permissions retained in the installed configuration |
| --- | --- |
| Surgeon | Record anaesthesia, document intraoperative activity and record recovery |
| Ward manager | Approve an admission |
| Admission approver | Read patient attributes, decide patient attribute codes and decide patient merges |
| Accountant | Record an insurance authorization |
| Insurance clerk | Record an insurance authorization |
| Clinical dietitian | Clinical feed permission for the nutrition service |
| Facility administrator | Submit and reopen statistics |

The demo refresh script skips personas it already knows. The pilot role script combines permissions already present with those listed in the catalogue. Both behaviors can preserve an old grant when the catalogue removes it. The evidence does not establish the sequence of commands previously run on this installation. [Persona refresh](https://github.com/opeshealth/medicuria/blob/c30e2303787093fae333226dcc6da02bb526785b/deploy/synthetic/init/refresh-personas.sh#L10-L15) · [Pilot role updates](https://github.com/opeshealth/medicuria/blob/c30e2303787093fae333226dcc6da02bb526785b/deploy/synthetic/init/pilot-roles.sh#L29-L43)

**Priority for the identity and deployment owners.** Reconcile these seven demo roles against the intended definitions. Preserve personal identities and independent approvers. Closure requires an upgraded disposable installation, a fresh sign-in for each affected role, and owner-service evidence that withdrawn actions are refused while authorized colleagues can still do their work. For clinical-feed access, additionally verify the service identity and audience requirements. The equivalent production roles and the hospital-approved duties remain open for independent review.

## What the independently signed-in accounts saw

Nine distinct demo accounts reached their registered workstations. The HR officer signed in a second time to resolve an unavailable result. These visits used the normal sign-in page and workstation UI. Permission questions were limited to the signed-in person's own session. The captured evidence contains account labels, results and service statuses. [Workstation visits](installed-workflows.json) · [HR officer repeat](hr-repeat-workflow.json)

| Workflow | Signed-in observations |
| --- | --- |
| Procurement | The requisitioner had create and submit. Approval and invoice matching were withheld. The procurement approver had approve and match. Submission and receiving were withheld. The buyer had receive and match, making the same-record independence rule important. |
| Payroll | The payroll officer had prepare and instruct payment. Approve payroll and confirm payment were withheld. The payroll approver had approve and confirm. Prepare and instruct were withheld. |
| HR and leave | The HR approver had leave decision and payroll approval. The HR officer initially received 25 unknown answers and an HR service read returned 503. On a fresh sign-in the HR permission service gave 14 grants and 11 withheld answers, including leave request granted and leave decision withheld. The same workstation also produced operation-specific 403 responses. |
| Theatre | The surgeon and anaesthetist both reached the anaesthesia workstation and saw successful operations reads. These visits established read navigation. The configured grant comparison establishes the surgeon finding. There was no recorded anaesthesia submission in these visits. |

## Independent approval and actual transaction outcomes

These tests executed service methods and SQL in new databases using Java 25 and PostgreSQL 18.6, against the exact merged GitHub source. The runner checked each selected test by name and verified that each private database was removed. These are synthetic service fixtures. They do not establish an end-to-end hospital workflow or production access policy. [Test runner and selections](owner-workflows.py) · [Merged engineering revision](https://github.com/opeshealth/medicuria/commit/c30e2303787093fae333226dcc6da02bb526785b)

| Module | Result | Examples of the assertions exercised |
| --- | --- | --- |
| HR and payroll | 9 of 9 passed | Payroll preparer and approver were separated, approval locked the pay period, changes to payment accounts needed another person, and credentials and leave decisions required an independent decision. [HR receipts](hr-owner-results.json) |
| Procurement | 8 of 8 passed | A requester could not approve their own requisition. A declared conflict prevented approval. A receiver, requester or invoice recorder could not match the same transaction. An eligible independent actor completed the exact match. [Procurement receipts](procurement-owner-results.json) |
| Surgery and theatre | 4 of 4 passed | The service required independent review of theatre configuration and emergency exceptions, checked the receiving session's active grant, and bound the signature to the responsible surgeon and exact operative summary. [Theatre receipts](theatre-owner-results.json) |

## Remaining audit scope

Hospital management still needs to confirm the approved job duties, exceptions and deputies for each role. Seven design roles still lack separately mapped demo accounts. The working scenario ledger currently shows 35 passed, 114 failed and 1,369 blocked or partially exercised across 1,518 design scenarios. This follow-up adds evidence at the configuration, signed-in UI and owner-service layers. It awards no extra end-to-end scenario passes. Use this supplement alongside the original independent audit handoff.

## Evidence guide

- [Account directory](account-access.html) for the readable view of all 186 cards.
- [Grant trace](grant-trace.json) and [attribution method](trace-grants.py) for all 326 previously unassigned items, including each historic role definition.
- [Workstation observations](installed-workflows.json), [repeat visit](hr-repeat-workflow.json) and [browser method](installed-workflows.cjs) for the paired account visits and explicit permission answers.
- [HR](hr-owner-results.json), [procurement](procurement-owner-results.json) and [theatre](theatre-owner-results.json) for the exact test cases, results, database version, source commit and cleanup.

