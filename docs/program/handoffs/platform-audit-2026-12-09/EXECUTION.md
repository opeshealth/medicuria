# Executed checks and evidence boundaries

This appendix records what was executed on 9 December. Each service receipt includes the source commit, service, selector, outcome and timestamps. The Java suites include service, HTTP, PostgreSQL and unit cases. A row for a service running beside PostgreSQL does not imply that every test used the database. A case absent from the receipts has no result.

The first Java and Go runs used exports of the pinned Git tree made on Windows. Git applied working-tree line endings in that environment. The byte-sensitive specialty checks were rerun with canonical LF exports or original Git blobs. The local Node and Python checks included the concurrent uncommitted workspace changes. Installed-browser checks apply to the observed image. [Source snapshots](evidence/source-snapshots.json) · [Runtime images](evidence/runtime-posture.json)

## Service and database checks

Across the Java service runs, the latest available outcome for each distinct service/class/test-name key was 1694 passed, 10 failed, 18 errored, 1 skipped. There were 1950 case executions before collapsing repeated names. Counts are engineering evidence on pinned source. They do not represent accepted clinical scenarios.

| Service | Modules or area | Run and evidence | Executed cases | Maven exit |
| --- | --- | --- | --- | ---: |
| privacy-core | M32 | [service-db](evidence/service-db.json) | 17 passed | 0 |
| audit-core | M34 | [service-db](evidence/service-db.json) | 9 passed | 0 |
| clinical-core | M01, M03, M04, M05, M06, M07, M08, M09, M10, M11, M12 | [service-db](evidence/service-db.json) | 216 passed, 11 errored, 1 failed | 1 |
| operations-core | M14, M15, M19, M21, M22, M23, M25, M27, M29, M31, M36, M37 | [service-db](evidence/service-db.json) | 413 passed, 7 failed, 8 errored | 1 |
| staff-signin | M33 | [supporting-db](evidence/supporting-db.json) | no case receipt | 1 |
| programmes-core | PROGRAMMES | [supporting-db](evidence/supporting-db.json) | 80 passed | 0 |
| clinical-core | M03, M04, M05, M06, M08, M12 | [clinical-followup](evidence/clinical-followup.json) | 121 passed, 1 failed, 10 errored | 1 |
| audit-relay | M34 | [supporting-db](evidence/supporting-db.json) | 21 passed, 1 failed | 1 |
| analytics-feed | M28 | [supporting-db](evidence/supporting-db.json) | 20 passed, 3 errored | 1 |
| scheduling-core | M02 | [service-db](evidence/service-db.json) | 16 passed | 0 |
| privacy-client | M32 | [supporting-db](evidence/supporting-db.json) | 2 passed | 0 |
| content-client | M30 | [supporting-db](evidence/supporting-db.json) | no case receipt | 0 |
| referrals-core | M16 | [service-db](evidence/service-db.json) | 25 passed, 1 failed | 1 |
| staff-signin | M33 | [additional-services](evidence/additional-services.json) | 51 passed | 0 |
| specialty-core | M17 | [service-db](evidence/service-db.json) | 9 passed, 1 failed | 1 |
| operations-core | M15, M19, M22, M23, M27, M29, M31 | [additional-services](evidence/additional-services.json) | 60 passed, 3 failed | 1 |
| portal-core | M18 | [service-db](evidence/service-db.json) | 42 passed | 0 |
| insurance-core | M20 | [service-db](evidence/service-db.json) | 46 passed | 0 |
| analytics-feed | M28 | [additional-services](evidence/additional-services.json) | 3 passed | 0 |
| privacy-client | M32 | [client-retests](evidence/client-retests.json) | 10 passed | 0 |
| hr-payroll-core | M24 | [service-db](evidence/service-db.json) | 72 passed | 0 |
| content-client | M30 | [client-retests](evidence/client-retests.json) | 1 failed, 10 passed | 1 |
| specialty-core | M17 | [client-retests](evidence/client-retests.json) | 2 errored, 37 passed, 1 skipped, 1 failed | 1 |
| nutrition-core | M26 | [service-db](evidence/service-db.json) | 74 passed, 2 errored | 1 |
| specialty-core | M17 | [m17-install](evidence/m17-install.json) | 1 failed | 1 |
| specialty-core | M17 | [m17-typed](evidence/m17-typed.json) | 1 failed | 1 |
| specialty-core | M17 | [m17-install-named](evidence/m17-install-named.json) | 1 errored | 1 |
| analytics-core | M28 | [service-db](evidence/service-db.json) | 81 passed | 0 |
| specialty-core | M17 | [m17-typed-named](evidence/m17-typed-named.json) | 1 errored | 1 |
| nutrition-core | M26 | [canonical-services](evidence/canonical-services.json) | 44 passed | 0 |
| specialty-core | M17 | [m17-install-named-canonical](evidence/m17-install-named-canonical.json) | 1 passed | 0 |
| specialty-core | M17 | [m17-typed-named-canonical](evidence/m17-typed-named-canonical.json) | 1 passed | 0 |
| clinical-content-core | M30 | [service-db](evidence/service-db.json) | 54 passed | 0 |
| clinical-core | M08, M12 | [canonical-services](evidence/canonical-services.json) | 32 passed, 1 failed, 10 errored | 1 |
| integration-management-core | M35 | [service-db](evidence/service-db.json) | 25 passed | 0 |
| offline-sync-core | M38 | [service-db](evidence/service-db.json) | 44 passed | 0 |
| cell-lifecycle-core | M39 | [service-db](evidence/service-db.json) | 88 passed | 0 |
| reliability-core | M40 | [service-db](evidence/service-db.json) | 50 passed, 1 errored, 1 failed | 1 |
| pharmacy-core | M13 | [service-db](evidence/service-db.json) | 66 passed | 0 |
| pharmacy-core | M13 | [pharmacy-peer](evidence/pharmacy-peer.json) | 8 errored, 1 failed, 5 passed | 1 |
| reliability-core | M40 | [reliability-fixture](evidence/reliability-fixture.json) | 1 errored, 9 passed, 1 failed | 1 |
| reliability-core | M40 | [reliability-mounted](evidence/reliability-mounted.json) | 13 passed, 1 failed | 1 |

The supplemental operations rerun configured the restricted evidence-issuer identity and its authority migrations. In the first run twelve evidence-issuance cases failed before their intended assertions because the issuer connection was absent. The later receipt gives the result with the issuer configured. The analytics feed rerun included deployment files that were absent on the first pass. The staff sign-in rerun used available explicit Maven build plugins with the original product source and dependencies. [Corrected fixtures](evidence/additional-services.json)

The M33 database-identity and facility role-profile suites ran separately. All ten checks passed on a private PostgreSQL 18.6 instance. M19’s independent refund test also passed on its own clean build and database. These particular controls have direct service evidence. [M33 database tests](evidence/identity-db.json) · [M19 refund test](evidence/refund-db.json)

## Unresolved service cases

| Service and case | Last outcome | Evidence and interpretation |
| --- | --- | --- |
| audit-relay · SourceRegistryCoverageTest · everyAuditTableIsMappedOrExplicitlyExcluded | failure | The relay coverage check listed consultation_audit, medicuria_signin.audit and public.statistics_record_read_audit without forwarding or exclusion decisions. [Receipt](evidence/supporting-db.json) |
| clinical-core · ImagingHttpPgIntegrationTest · fullWorkflowOverRealHttpAndPostgres | failure | The canonical test expected report-template content in the screening protocol. A disposable fixture queried each type separately and the entire HTTP workflow passed. [Verified follow-up](scenarios/workflow-round-imaging.json) [Receipt](evidence/canonical-services.json) |
| clinical-core · MedicationPgIntegrationTest · cancelAfterConsumeRaisesAStopAndItResolvesOnce | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/canonical-services.json) |
| clinical-core · MedicationPgIntegrationTest · cancelBeforeConsumeDenies | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/canonical-services.json) |
| clinical-core · MedicationPgIntegrationTest · concurrentConsumesProduceOneDecision | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/canonical-services.json) |
| clinical-core · MedicationPgIntegrationTest · everyCommandStaysInsideTheCareScopeOfTheSession | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/canonical-services.json) |
| clinical-core · MedicationPgIntegrationTest · expiryDeniesAndIsDurable | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/canonical-services.json) |
| clinical-core · MedicationPgIntegrationTest · handoverNeedsAnAuthorizedDecisionAndFitsTheTicket | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/canonical-services.json) |
| clinical-core · MedicationPgIntegrationTest · issueRefusesReviewRequiredInactiveAndBadQuantities | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/canonical-services.json) |
| clinical-core · MedicationPgIntegrationTest · safetyChangeBeforeConsumeDeniesAndAfterConsumeRaisesAStop | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/canonical-services.json) |
| clinical-core · MedicationPgIntegrationTest · theDoctorSeesTheHandoverOfPatientsInTheCareScopeAndNothingElse | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/canonical-services.json) |
| clinical-core · MedicationPgIntegrationTest · ticketIsOneUseAndReplaysAndABindingMismatchDoesNotBurnIt | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/canonical-services.json) |
| content-client · ContentActivationsHttpIntegrationTest · anotherFacilitysActivationIsInvisible | failure | The content client withheld data with content_unavailable. The case expected no_active_content. [Receipt](evidence/client-retests.json) |
| operations-core · BillingPgTest · chargeReversalInvoiceCancellationDiscountAndZeroValueRules | failure | The command was denied on capabilities before the test reached its expected domain outcome. [Receipt](evidence/additional-services.json) |
| operations-core · BillingPgTest · ledgerIsAppendOnlyBalancedAndScopedByForceRls | failure | Assertion expected 34 and observed 40. Verify the expected count or state against the current schema. [Receipt](evidence/additional-services.json) |
| operations-core · BloodApiPgTest · labResultsRecordedByOneVerifiedByAnotherUnlockReservation | failure | The workflow expected HTTP 201 and received HTTP 409. [Receipt](evidence/additional-services.json) |
| pharmacy-core · ReleaseAuthorityRealM08PgIntegrationTest · aLostStopReceiptIsRecoveredUnderTheNextShiftWithoutRepeatingDispensing | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/pharmacy-peer.json) |
| pharmacy-core · ReleaseAuthorityRealM08PgIntegrationTest · concurrentConsumeProducesOneDecision | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/pharmacy-peer.json) |
| pharmacy-core · ReleaseAuthorityRealM08PgIntegrationTest · crossFacilityIsRefusedAtTheExchangeAndHiddenByM08 | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/pharmacy-peer.json) |
| pharmacy-core · ReleaseAuthorityRealM08PgIntegrationTest · expiredTicketIsDeniedByM08WithoutTrustingM13sClock | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/pharmacy-peer.json) |
| pharmacy-core · ReleaseAuthorityRealM08PgIntegrationTest · fullLifecycleOverHttpKeepsTheActingUserInM08Audit | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/pharmacy-peer.json) |
| pharmacy-core · ReleaseAuthorityRealM08PgIntegrationTest · locallyExpiredTicketIsNotSentToM08 | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/pharmacy-peer.json) |
| pharmacy-core · ReleaseAuthorityRealM08PgIntegrationTest · lostConsumeResponseIsResolvedByLookupAndNeverRepeated | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/pharmacy-peer.json) |
| pharmacy-core · ReleaseAuthorityRealM08PgIntegrationTest · lostIssueResponseReplaysTheSameTicket | failure | The test expected one issued release ticket after a lost response. The observed count was zero. [Receipt](evidence/pharmacy-peer.json) |
| pharmacy-core · ReleaseAuthorityRealM08PgIntegrationTest · replayReturnsTheOriginalResultAndAConflictingBodyIsRefused | error | The medication interaction review was required before the scenario could reach its intended assertions. [Receipt](evidence/pharmacy-peer.json) |
| referrals-core · ReferralPgIntegrationTest · isolationIdempotencyAndDatabaseForgeryDenials | failure | Assertion expected 12 and observed 13. Verify the expected count or state against the current schema. [Receipt](evidence/service-db.json) |
| reliability-core · DomainRulesTest · vocabulary | failure | The test expected 22 reliability permissions. The permission vocabulary contained 24. Reconcile the new permissions and their coverage. [Receipt](evidence/reliability-mounted.json) |
| specialty-core · SpecialtyPgIntegrationTest · everyTableForcesRlsAndRuntimeRoleIsRestricted | failure | Assertion expected 17 and observed 18. Verify the expected count or state against the current schema. [Receipt](evidence/client-retests.json) |

[Machine-readable unresolved cases](evidence/unresolved-service-cases.json)

## Web, Python and platform checks

| Check | Result |
| --- | --- |
| Module-named Node tests on the local checkout | 690 passed, one skipped. The file-level receipt identifies the exact suite for each module. [Cases](evidence/module-node.txt) · [Per-file counts](evidence/module-node-by-file.json) |
| Module-named Python tests on the local checkout | 198 passed and three failed out of 201. The failing checks cover two uncontracted mortuary reads and two fleet write-fence contract discrepancies. [Case outcomes](evidence/module-python.json) |
| Targeted Node security checks | Initial run 233 passed, three failed, two skipped. Two mobile-shell failures passed after enabling the POSIX utilities required by those tests on Windows. The facility-image regression still failed locally. The pinned GitHub version passed the same check. [First run](evidence/security-tests.txt) · [Mobile recheck](evidence/mobile-controls-retest.txt) · [GitHub check](evidence/github-display-test.json) |
| Patient/staff mobile privacy tests | 17 passed. Generated release packages and real-device recording or screenshot behavior were not exercised. [Cases](evidence/mobile-privacy-tests.txt) |
| Supporting application checks | 106 passed across deployment-manager contracts, accessibility components, navigation, programme and print tests. [File outcomes](evidence/supporting-tests.json) |
| Acceptance reconciliation | Two commands passed and two failed. Counts in an evidence register do not constitute clinical acceptance. [Command output](evidence/acceptance-checks.json) |

## Installed browser coverage

Chrome exercised every published demo card and every registered canonical screen using synthetic roles. The primary route sweep observed reads for 650 milliseconds after navigation. The targeted follow-up observed seven affected or sensitive screens for 4.5 seconds in English at 1,440 px and French at 390 px. Main language matched the request and no horizontal overflow was observed in these fourteen visits. Source and browser observations preserve stable IDs and omit patient text and session credentials. [All cards](evidence/demo-role-homes.json) · [All screens](evidence/demo-screens.json) · [Targeted repeat visits](evidence/targeted-ui.json)

Fifty-one of 58 registered programme URLs returned HTTP 200 and seven returned 404. For the lock screen, a normal receptionist session signed out successfully. Returning to the previously authenticated home redirected to login. [Programme and lock results](evidence/programme-ui.json)

Of 376 structured blank templates, 376 were visited. 376 produced a correctly identified, watermarked blank PDF after the checker verified that the sheet contained no inputs. Only outcome flags and digests were retained. This check does not test the signing, issuance, billing or recipient of a patient-specific document. [Per-template results](evidence/print-previews.json)

The separate hospital document catalogue contains 307 entries. 307 visited pages identified the expected template. The sample-to-blank UI switch was observed in the blank state on 307. These are synthetic preview controls. [Document template results](evidence/document-previews.json)

Separate deployment-manager checks used a temporary source tree. Go tests and named subtests recorded 25 failed, 151 passed, 2 skipped after the available repository fixtures were mounted. The Windows executable and web builds returned 0 and 0. The real Go-server/Chrome suite returned 1, with 1 assertions completed. The source register contains 42 management views. No host change or production cluster operation was authorized by this audit. [Initial run](evidence/management.json) · [Latest management result](evidence/management-retest.json)

On two attempts the management browser suite reached the database-unavailable check. On the second run it stopped where it parses the displayed hardware discovery region as JSON. Later wizard, restart and draft assertions did not execute. This is an open browser-test contract, with no evidence of a hardware outage. [Browser scenario source](../../../../apps/deployment-manager/tests/go-server.browser.mjs)

The independent package-review rerun supplied the exact Git blob bytes to the Go verifier. 20 specialty draft files differed between Git and the Windows checkout. The Go result on the canonical bytes was 107 passed, exit 0. Use the canonical bytes when checking signed package integrity. [Hashes and case outcomes](evidence/package-review.json)

## Data flows and unverified outcomes

| Boundary | Evidence actually obtained | Still open |
| --- | --- | --- |
| Staff or patient browser to service | Auth/session, patient and encounter disclosure, origin/CSRF and role tests. Demo sign-ins and role-specific reads. | Every patient-assignment/consent combination, an operational hospital identity provider, staff revocation across devices and every export recipient. |
| Service to database and downstream audit | Catalogue RLS/role inspection, restricted service tests, refund separation, service-specific workflow outcomes and the audit relay coverage check. | All data partitions and runtime users, clinical sign-off, delivery and retention of every external audit event. |
| Patient app, devices, notifications and integrations | Mobile app configuration and source controls, selected device, notification, imaging and interoperability suites. | Deployed binary/device controls, PACS or equipment validation, notification preview privacy on actual phones and downstream partner controls. |
| Print, analytics, files and logs | Template assertions, synthetic marker and credential signature checks in bounded data, database dump permissions and hashes. | Historical downstream copies, free-text PHI, all retention periods, real printing and handling by recipients. |
| Recovery and operational continuity | Twenty-one logical dumps restored with diagnostic prerequisites. Encrypted local-provider PITR exercised 5,000 synthetic rows after source destruction. | Independent custody, real key and object providers, restoration of all identities and external artifacts, site failover, clinical reconciliation and hospital-scale RPO/RTO. |

The role-profile, screen and service receipts support module-level review. The 64 source design journeys, 19 auxiliary surfaces, 182 governed settings, overlapping 304/376 document registers and 1,518 design scenarios remain independently traceable in the discovery register. Neither a successful screen visit nor a source-level test advances an individual scenario’s clinical acceptance. [Complete coverage register](../platform-audit-plan-2026-12-09/coverage.json) · [Module dossiers](MODULES.md) · [Account review](ACCOUNTS.md) · [Hidden UI and code](HIDDEN-UI-AND-CODE.md)
