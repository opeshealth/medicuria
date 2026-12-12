# RBAC audit update

9 December 2026 · Installed synthetic demo and disposable PostgreSQL 18.6 · Engineering review

The permission services returned 21,791 explicit answers across 185 staff accounts. All matched the corresponding service grants in the installed issuer. Another 3,739 answers were unknown. The patient account uses a separate portal. These results concern the permissions displayed to staff. The service responsible for a clinical record still decides whether a particular person can read it or complete a transaction. [Account-level comparison](evidence/rbac-comparison.json) · [Executed account workflows](scenarios/ACCOUNT-WORKFLOW-RESULTS.md)

## What staff saw

| Permission service | Granted | Withheld | Unknown | Explicit answers differing from issuer |
| --- | ---: | ---: | ---: | ---: |
| Operations | 237 | 16,777 | 376 | 0 |
| Human resources | 67 | 4,558 | 0 | 0 |
| Nutrition | 50 | 102 | 3,363 | 0 |

Four staff accounts received an unknown answer for all 94 operations permissions. They were the portal administrator, laboratory specimen receiver, gate attendant and statistics submitter. The nutrition service returned unknown for all 19 questions for 177 accounts. Each affected account lacked a configured grant for that service audience in the mounted issuer. A successful HTTP response carrying an unknown answer leaves the business permission undetermined. [Observed answers and reconciliation](evidence/rbac-comparison.json)

Ten accounts signed in again, including all four with unknown operations permissions, an HR approver, a nutrition approver and the four mortuary accounts below. All 1,380 permission answers matched the previous observations, including 547 unknown answers. [Fresh signed-in receipts](evidence/rbac-own-permissions.json)

## Source coverage across all service audiences

The installed snapshot contained 2,194 account, service and capability combinations across 186 published accounts and 19 service audiences. This count combines issuer grants and active clinical-roster capabilities and deduplicates the same entry for the same card. The two source catalogues accounted for 1,058. The documented staff HR self-service rule accounted for 555 more. Literal bootstrap declarations accounted for another 255. Each of the 1,058 catalogue entries appeared in the snapshot. [Comparison](evidence/rbac-comparison.json) · [Installed grants and roster](scenarios/workflow-round-entitlements.json)

**326 installed combinations across 50 cards still need source attribution.** The comparison records each name and service. The remaining work is to trace generated or conditional rules and compare the resulting permissions with approved hospital duties. Source attribution by itself does not decide whether a grant is appropriate. The identity owner still needs to supply the hospital's approved duties and exceptions. [Per-account list](evidence/rbac-comparison.json)

## Duplicate roles and independent people

Exactly three groups had matching issuer audiences, capability lists and recorded clinical-roster flags. The comparison excludes patient assignments, employment records, job policy and other services' object-level rules. [Configuration comparison](evidence/rbac-comparison.json)

| Published choices | Evidence | Decision |
| --- | --- | --- |
| Doctor, emergency physician, specialty physician | Three menus resolve to one synthetic identity. | Review whether one demo sign-in can offer three work areas. Decisions made through these cards have the same actor. |
| Mortuary attendant and mortuary intake officer | Distinct identities share profile R36. Both returned the same five operations permissions for identification, intake, reading, storage and transfer. | Candidate for a shared intake job template. Retain individual staff identities and have the mortuary owner confirm actual duties. |
| Mortuary custody receiver and custody receiver (second witness) | Distinct identities also share R36. Both returned read and custody-receive permissions. The service tests require independent custody and handover decisions. | The two staff members can use a common witness template. Preserve separate sign-ins, signatures and audit trails. |

[Fresh mortuary permission results](evidence/rbac-own-permissions.json) · [Identity grouping](scenarios/workflow-round-entitlements.json) · [Mortuary database results](scenarios/workflow-round-recovered-xml.json)

## Independent approval

Two suites against fresh disposable databases passed all 13 selected entries, including two setup checks. The 11 business and configuration checks covered two named people commissioning the first administrators, incompatible authority pairs, withdrawal of an authority, HR gate witnessing, restricted service configuration, and installing and editing facility role templates. The administrative profiles carried no clinical access. A proposed role still required another person to approve it. The test database was removed. [Exact cases and exit results](evidence/rbac-commissioning.json)

Related workflow receipts show a cashier's self-approval refusal and another supervisor's approval, grant approval and revocation by different identities, and separate admission and consent decisions. The installed workforce directory still needs its restricted service connections. Seven design roles still need separately mapped test identities. These checks add evidence to the RBAC audit. The design ledger retains its original scenario verdicts and the hospital retains approval of actual staff access. [Refund](evidence/refund-db.json) · [Grant decisions](scenarios/workflow-round-identity.json) · [Admission](scenarios/workflow-round-decisions.json) · [Open cases](scenarios/WORKFLOW-RETEST.md)
