# 03 — Test plan for the unfinished work

Independent engineering review, 9 December 2026. Consolidates the test recommendations of reviewers 01 to 10 and the Codex RBAC follow-up.

Read-only review. Nothing was run. Nothing in this plan is accepted. **For acceptance purposes all 1,518 scenarios start as NOT RUN**, including the 35 the audit recorded as passed. A pass counts only when it meets the evidence rule in section 0.3.

Full scenario ID lists are in `appendix-test-buckets.json` (same folder). Every one of the 1,518 IDs appears there exactly once under `buckets`. Keys named in this plan (`campaigns.*`, `partB.*`) are in that file.

Two terms are used throughout and never mixed:

- **Confirmed failure to retest** — a receipt or source line shows the product is wrong. Fix, then retest.
- **Missing evidence to gather** — nothing shows it works or fails. Build the test, run it, keep the receipt.

---

## 0. Overview

### 0.1 Buckets (sum = 1,518)

| # | Bucket | Count | Kind | Where handled |
|---|---|---:|---|---|
| 1 | Audit "passed" — re-confirm at a labelled commit | 35 | Evidence to re-gather | A1, A6, A11 |
| 2 | Audit "failed" — retest after fix | 114 | Confirmed failure to retest | A7 (108), B3 (6 identity 503s) |
| 3 | Blocked, engineering: partly exercised | 456 | Missing evidence | A9 |
| 4 | Blocked, engineering: missing fixture | 368 | Missing evidence | A9 |
| 5 | Blocked, engineering: missing actor or account | 362 | Missing evidence | A9, A4 |
| 6 | Blocked, engineering: missing connected-service trace | 126 | Missing evidence | A9, A2, A5, A6 |
| 7 | Blocked: seven role accounts | 28 | Needs identity owner and hospital | B1 |
| 8 | Blocked: identity connections (M33) | 15 | Needs identity platform owner | B3 |
| 9 | Blocked: specialty cases needing clinicians | 8 | Needs clinicians | B1 |
| 10 | Blocked: recovery, representative infrastructure and witness | 6 | Needs infrastructure and witness | B4 |
| | **Total** | **1,518** | | |

Check, computed by script from `05-blocked-by-cause.json`, `05-by-module.json`, `05-failures.json` and the audit ledger:

- 35 + 114 + 1,369 = 1,518.
- 1,369 = 1,312 + 28 + 15 + 8 + 6.
- 1,312 = 456 + 368 + 362 + 126.
- The ten ID lists hold 1,518 IDs, 1,518 unique, equal to the ledger's ID set. Each list's ledger status matches its bucket.
- Per-group passed, failed and total match `05-by-module.json` `byIdPrefix` for all 44 groups.

Notes on the two "done" buckets:

- **35 passed.** 26 are service-plus-PostgreSQL tests with no browser. 5 browser passes rest on one good run after timeouts (`campaigns.passed_thin_browser`: M01-S01-T01, M01-S02-T01, M03-S02-T01, M05-S02-T01, M06-S01-T01). 1 (W04-B01) passed only after the auditor edited the test; the repository test is still red. 3 were seen on the installed demo, whose images carry no commit label (G-S06-T01, G-S11-T02, W47-T01). None is acceptance.
- **114 failed.** 104 are one control-size rule (C1). 2 more cite the triage role test (C1b: M03-S02-T04, R05-T04; R05-T04 is also in C1). 1 overflow at 320 px (M24-S04-T04, also in C1). 6 are M33 reads answering 503 because the identity connections are not set (C3). 1 theme fallback, 1 missing help link, 1 missing worklist filters.
- **The 114 understate clinical failures.** The medication release defect (reviewer 02, F1) is a confirmed product defect, yet its 30 ledger scenarios are recorded as blocked. Treat `campaigns.A2_cited_by_failing_service_cases` as failed on a known defect until campaign A2 is green.

### 0.2 Same counts per module

One row per ID prefix. Each scenario is counted once. Role (R) and workflow (W, SW) scenarios touch several modules and are shown as shared rows.

| Group | Total | Passed | Failed | Partly run | Fixture | Actor | Service trace | Role acct | Identity conn | Specialty | Recovery |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Shared screens (G) | 48 | 2 | 6 | 18 | 10 | 12 | 0 | 0 | 0 | 0 | 0 |
| M01 | 24 | 2 | 3 | 7 | 6 | 6 | 0 | 0 | 0 | 0 | 0 |
| M02 | 20 | 0 | 4 | 6 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M03 | 20 | 1 | 3 | 6 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M04 | 28 | 0 | 3 | 11 | 7 | 7 | 0 | 0 | 0 | 0 | 0 |
| M05 | 20 | 1 | 0 | 9 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M06 | 20 | 1 | 0 | 9 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M07 | 20 | 0 | 2 | 8 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M08 | 28 | 0 | 1 | 13 | 7 | 7 | 0 | 0 | 0 | 0 | 0 |
| M09 | 20 | 0 | 0 | 10 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M10 | 20 | 0 | 0 | 10 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M11 | 36 | 0 | 0 | 18 | 9 | 9 | 0 | 0 | 0 | 0 | 0 |
| M12 | 28 | 0 | 1 | 13 | 7 | 7 | 0 | 0 | 0 | 0 | 0 |
| M13 | 28 | 0 | 0 | 14 | 7 | 7 | 0 | 0 | 0 | 0 | 0 |
| M14 | 24 | 0 | 5 | 7 | 6 | 6 | 0 | 0 | 0 | 0 | 0 |
| M15 | 24 | 0 | 0 | 12 | 6 | 6 | 0 | 0 | 0 | 0 | 0 |
| M16 | 20 | 0 | 5 | 5 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M17 | 112 | 0 | 7 | 49 | 28 | 28 | 0 | 0 | 0 | 0 | 0 |
| M18 | 36 | 0 | 9 | 9 | 9 | 9 | 0 | 0 | 0 | 0 | 0 |
| M19 | 28 | 0 | 0 | 14 | 7 | 7 | 0 | 0 | 0 | 0 | 0 |
| M20 | 24 | 0 | 6 | 6 | 6 | 6 | 0 | 0 | 0 | 0 | 0 |
| M21 | 24 | 0 | 1 | 11 | 6 | 6 | 0 | 0 | 0 | 0 | 0 |
| M22 | 20 | 0 | 3 | 7 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M23 | 20 | 0 | 0 | 10 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M24 | 24 | 0 | 2 | 10 | 6 | 6 | 0 | 0 | 0 | 0 | 0 |
| M25 | 20 | 0 | 0 | 10 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M26 | 16 | 0 | 1 | 7 | 4 | 4 | 0 | 0 | 0 | 0 | 0 |
| M27 | 20 | 0 | 5 | 5 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M28 | 20 | 0 | 4 | 6 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M29 | 16 | 0 | 2 | 6 | 4 | 4 | 0 | 0 | 0 | 0 | 0 |
| M30 | 20 | 0 | 0 | 10 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M31 | 24 | 0 | 0 | 12 | 6 | 6 | 0 | 0 | 0 | 0 | 0 |
| M32 | 20 | 0 | 3 | 7 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M33 | 28 | 0 | 13 | 0 | 0 | 0 | 0 | 0 | 15 | 0 | 0 |
| M34 | 20 | 0 | 4 | 6 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M35 | 24 | 0 | 6 | 6 | 6 | 6 | 0 | 0 | 0 | 0 | 0 |
| M36 | 20 | 0 | 2 | 8 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M37 | 16 | 0 | 0 | 8 | 4 | 4 | 0 | 0 | 0 | 0 | 0 |
| M38 | 20 | 0 | 4 | 6 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M39 | 20 | 0 | 1 | 9 | 5 | 5 | 0 | 0 | 0 | 0 | 0 |
| M40 | 24 | 0 | 3 | 9 | 6 | 6 | 0 | 0 | 0 | 0 | 0 |
| Shared: role profiles (R) | 244 | 0 | 5 | 49 | 54 | 108 | 0 | 28 | 0 | 0 | 0 |
| Shared: workflows (W) | 199 | 27 | 0 | 0 | 54 | 0 | 104 | 0 | 0 | 8 | 6 |
| Shared: programme workflows (SW) | 31 | 1 | 0 | 0 | 8 | 0 | 22 | 0 | 0 | 0 | 0 |
| **Total** | **1518** | **35** | **114** | **456** | **368** | **362** | **126** | **28** | **15** | **8** | **6** |

Columns 5 to 8 are the engineering bucket (1,312). Columns 9 to 12 are the 57 the ledger assigns outside engineering.

### 0.3 Evidence rule for every campaign

A result counts under `docs/quality/MODULE_ACCEPTANCE_POLICY.md` only if the receipt holds all of these:

| Field | Requirement |
|---|---|
| Commit | 40-character SHA, on `origin/main`, clean tree. A dirty tree is recorded as `<sha>-dirty` and cannot count. |
| Image | For browser and installed runs: image digest and `org.opencontainers.image.revision` equal to the commit (campaign A1). |
| Command | Exact command line and selector. Test class and method names. |
| Environment | PostgreSQL 18.6 with the restricted runtime role and forced row security, Java 25, Node version, host, date and time (UTC). |
| Artefact | Raw output, not a summary: Surefire XML, browser trace, screenshots, HAR, PostgreSQL log extract. Error text kept for failures. |
| Scenario IDs | The ledger IDs the run claims, one receipt pointer per ID. |
| Reviewer | A named reviewer who is not the author of the change or the test. |
| Register update | The module's `registers/acceptance/modules/<fileStem>.json` updated in the same pull request; `python3 tools/verify_module_acceptance.py` and `python3 tools/verify_spec_extraction.py` exit 0. |

Rules that apply to all campaigns:

- Run on a disposable stack. **Never run write, load or failover tests on the shared demo.**
- One `tools/local_ci.py` run at a time on the dev PC; runs share container names.
- Three consecutive clean runs for any browser journey. One pass after timeouts does not count.
- Do not edit a test to make it pass without the module owner's review. Do not weaken a clinical gate.
- A test that did not run is not a pass. Use `tools/assert_surefire_ran.py` to prove the named cases executed.

---

## PART A — What engineering can test now with synthetic data

**Register cross-reference.** Campaign to remediation items in [02-remediation-register.md](02-remediation-register.md): A1 → REM-028 · A2 → REM-019, REM-020, REM-021, REM-006, REM-003 · A3 → REM-014, REM-015, REM-016, REM-018 · A4 → REM-010, REM-022, REM-030, REM-031, REM-033 · A5 → REM-001 · A6 → REM-004, REM-005 · A7 → REM-035 · A8 → REM-023 to REM-027 · A9 → REM-040 to REM-044, REM-066 · A10 → REM-034 · A11 → REM-036, REM-037.

Campaigns are in run order. IDs in A2 to A8 are also members of the sub-cause lists in A9; A9 is the complete sweep, the others are the priority subsets.

### A1. Provenance: tie every image to a commit

| | |
|---|---|
| Purpose | Make installed-build results countable. Today 25 of 25 images have no revision label, the 33 containers come from three working directories, and some were built from a dirty tree (W6). |
| Scenarios | No ledger ID tests this. It gates every installed-layer result: 116 IDs, appendix key `campaigns.A1_installed_layer` (113 of the 114 failures and 3 of the 35 passes came from the installed demo). |
| Kind | Missing evidence. |
| Preconditions | None. |
| Layer | Build pipeline and installed build. |
| Tool or harness | Build: pass the commit as a build argument; set `org.opencontainers.image.revision`, `.source`, `.created` in every Dockerfile. Deploy: one script writes a manifest of service, image digest and revision after each deploy; Compose references digests for acceptance runs; deploy from one directory. Web: a version endpoint that every evidence script records. Extend `tools/attest_app_builds.py`. |
| Pass criteria | Inspect all running containers: every one carries the same 40-character revision; that commit is on `origin/main`; none is `-dirty`; one working directory; manifest digests match the running digests. A build from a dirty tree is refused for acceptance. |
| Evidence to keep | The manifest (committed), `docker inspect` output for all containers, the commit SHA. |

Also in A1, same day: add `.gitattributes` so hash-pinned files (the 20 M17 package drafts and any other signed or hashed artefact) check out with LF on Windows (W8). Pass: on a fresh Windows clone with `core.autocrlf=true` all 20 hashes equal the canonical hashes and `PackageInstallerPgIntegrationTest` and `TypedRecordPgIntegrationTest` pass without a canonical-byte step.

### A2. Medication journey end to end

**Gate: do not start any medication browser run before step 1 is green.** Until the decoder fix lands, every release request is refused on any install with no active interaction content.

| | |
|---|---|
| Purpose | Retest a confirmed product defect (`MedicationInteractions.java` line 155 reads a NULL content version as 0, so a reviewed order is never released). Then gather the release-safety evidence that has never executed. |
| Scenarios | 76 IDs, appendix key `campaigns.A2_medication_journey`. Of these, 30 are cited by the failing service cases: `campaigns.A2_cited_by_failing_service_cases`. |
| Kind | Step 1 to 2: confirmed failure to retest. Steps 3 to 6: missing evidence. |
| Preconditions | Decoder fix merged under a clinical-core file lease, gate logic unchanged, Issue #71 reading recorded by the integration lead. Synthetic patient with one recorded allergy. Distinct identities for prescriber, pharmacist reviewer, releasing pharmacist, nurse and witness (use `second-doctor`, never two of the three shared physician cards). Seeded stock. A synthetic two-pair interaction content version for step 4. |

| Step | Layer | Suite or harness | Pass criteria |
|---|---|---|---|
| 1. Gate unit cases (new) | Service + PostgreSQL 18.6 | New PostgreSQL test on `requireReviewed` | (a) no content, review recorded with acknowledgement: ticket issued, HTTP 201. (b) no content, no review: `interaction_review_required`. (c) content activated after review with a finding: refused until re-reviewed. (d) review at version N, content at N+1: refused until re-reviewed. |
| 2. Failing suites | Service + PostgreSQL 18.6 | `MedicationPgIntegrationTest`; `ReleaseAuthorityRealM08PgIntegrationTest` | 34 of 34 (was 24 pass, 10 error) and 14 of 14 (was 5 pass, 8 error, 1 failure), same commit, restricted runtime role. Error text captured for anything still red; that is a new finding. |
| 3. The 19 downstream assertions | Service + PostgreSQL 18.6 | Same two suites; list below | Each named assertion executes and passes. After a lost issue response: exactly 1 ticket row and 1 decision per dispense after retry, and the retry shows the refusal code when M08 refused. |
| 4. Interaction screen with content loaded (new) | Service + PostgreSQL 18.6 | New tests that activate the synthetic content through the real maker-checker path | BLOCK pair stops authorisation and release, 0 rows in `medication_release_tickets`. OVERRIDE_REQUIRED needs a listed reason and `medication:override`, audited with actor and reason. CLEAR releases as designed. Review goes stale when content version or findings change. |
| 5. Six unselected classes | Service + PostgreSQL 18.6, HTTP | `MedicationHttpPgIntegrationTest`, `MedicationContentBindingPgIntegrationTest`, `M08IssuanceToM09RecordPgIntegrationTest`, `DoseAdministrationHttpPgIntegrationTest`, `MedicationWorklistHttpPgIntegrationTest`, `AllergyHttpPgIntegrationTest` | All pass at the same commit. Already-green suites stay green: `AllergyPgIntegrationTest`, `PatientSafetyStatePgIntegrationTest`, `DoseAdministrationPgIntegrationTest`, `PharmacyPgIntegrationTest`. |
| 6. Browser journey | Disposable browser stack that **includes pharmacy-core** (the audit's stack had none), then installed build after A1 | Extend `deploy/synthetic/compose.e2e.yaml`; new journey script beside `tests/e2e_nav_m09.cjs` and `tests/e2e_nav_m13.cjs`; seed with `deploy/synthetic/e2e/seed-demo-prescriptions.mjs` and `seed-demo-dose-times.mjs` | Run A: allergy recorded → prescribe → interaction screen, no content loaded (both acknowledgements) → pharmacy review → release ticket → dispense → bedside check → administer → **second attempt refused**. Run B: same with content loaded; a blocked pair cannot be released. Run C: **new allergy recorded after review; the ticket is denied and the order returns to review.** Same patient and order version at every step. Three consecutive clean runs each, English and French. |

The 19 never-executed assertions (step 3):

| Safety property | M08 (clinical-core) | M13 connected (pharmacy-core) |
|---|---|---|
| Cancellation | `cancelBeforeConsumeDenies`, `cancelAfterConsumeRaisesAStopAndItResolvesOnce` | `aLostStopReceiptIsRecoveredUnderTheNextShiftWithoutRepeatingDispensing` |
| Safety change invalidates ticket | `safetyChangeBeforeConsumeDeniesAndAfterConsumeRaisesAStop` | — |
| Expiry | `expiryDeniesAndIsDurable` | `expiredTicketIsDeniedByM08WithoutTrustingM13sClock`, `locallyExpiredTicketIsNotSentToM08` |
| One use, replay, binding | `ticketIsOneUseAndReplaysAndABindingMismatchDoesNotBurnIt` | `replayReturnsTheOriginalResultAndAConflictingBodyIsRefused`, `lostConsumeResponseIsResolvedByLookupAndNeverRepeated`, `lostIssueResponseReplaysTheSameTicket` |
| Concurrency | `concurrentConsumesProduceOneDecision` | `concurrentConsumeProducesOneDecision` |
| Care and facility scope | `everyCommandStaysInsideTheCareScopeOfTheSession`, `theDoctorSeesTheHandoverOfPatientsInTheCareScopeAndNothingElse` | `crossFacilityIsRefusedAtTheExchangeAndHiddenByM08` |
| Handover | `handoverNeedsAnAuthorizedDecisionAndFitsTheTicket` | `fullLifecycleOverHttpKeepsTheActingUserInM08Audit` |
| Issue refusals | `issueRefusesReviewRequiredInactiveAndBadQuantities` | — |

Also fix and test with A2: the same read-order pattern in `pharmacy-core` `FeedRelay.java` line 166 (latent). Also confirm that a failed allergy read (the audit saw 404 seven times and 401 twice on record detail) is never shown as "no allergies".

Evidence to keep: commit SHA; Surefire XML for every class; the new test sources; browser traces and screenshots per step; ticket and decision row counts; image digests for the installed run.

### A3. Restore on a clean host, ending in a staff sign-in

| | |
|---|---|
| Purpose | Retest a confirmed failure (the shipped drill failed 21 of 21) and gather the evidence nobody has: that a full restore yields a system where staff can sign in and work. |
| Scenarios | 31 IDs, appendix key `campaigns.A3_restore`. Add a new scenario "sign in after restore"; the ledger has none. The six W14/W56 cases stay in B4. |
| Kind | Drill: confirmed failure to retest. Soundness of archives, sign-in after restore, identity link: missing evidence. |
| Preconditions | Fixes in place: recovery inventory written; sign-in database in `deploy/synthetic/backup/targets.yml`; globals export (`pg_dumpall --globals-only --no-role-passwords`) in each set; per-table row counts written at backup time; secrets backed up through an encrypted, separately held path or a written regenerate-and-reset procedure; backup folders locked down; nightly task scheduled; drill removes its volume (`docker rm -f -v`). Seed: staff A with test password, PIN and one assignment, created before the backup; staff B created after; one locked account; one cashier and one supervisor. |
| Layer | Empty PostgreSQL 18.6 host that never held the stack, then a disposable full stack. |
| Tool or harness | `deploy/synthetic/backup-nightly.sh`, `deploy/synthetic/restore-drill.sh` (repaired), `BackupTargetsContextTest` (changed to compare targets with live `pg_database`), `LogicalBackupRestorePgTest`. New script: destroy stack and volumes, restore from the backup set and the written procedure only, then drive sign-in in a browser. Run by someone other than the author. |

Pass criteria, all required:

1. `RESULT: PASS` for every database in the set, sign-in included. Restore errors 0.
2. Restored row count equals the recorded source count for every table. Counts of policies, forced-RLS tables, owners and grants equal the source catalogue (baseline: 709 of 713 scoped tables with RLS, 671 forced). Each `*_runtime` role owns nothing and has no `BYPASSRLS`.
3. Roles and grants come from the globals export, not placeholders.
4. Keys: token-signing key, redeem secret, database passwords and issuer configuration are restored or regenerated exactly as the procedure says. A token signed before the restore is rejected or accepted exactly as the procedure states.
5. Staff A signs in with staff ID and password, and with PIN; lands on the assigned home.
6. **One clinical read:** A opens one patient record. **One clinical write:** A records one observation and reads it back.
7. Staff B cannot sign in. The locked account is still locked. A staff member with no assignment is refused. Sign-in audit rows from before the backup are present.
8. Identity link holds: the restored cashier requests a refund, is refused approval of it, and the restored supervisor approves.
9. Negative controls: a set with one role removed from the globals export reports FAIL; a set with one table emptied reports FAIL; adding an empty database to the stack makes `BackupTargetsContextTest` fail.
10. Cleanup: Docker volume count unchanged after one passing, one failing and one interrupted drill.
11. `DomainRulesTest.vocabulary` explained and green (it failed in every reliability run).

Evidence to keep: commit SHA; backup set manifest with checksums; drill output; catalogue comparison; browser trace of the sign-in, read and write; operator name; timings from start to first clinical write (a lab figure, not an RTO).

### A4. Access enforcement

| | |
|---|---|
| Purpose | Turn "the menu hides it" into "the server refuses it". No receipt shows a card requesting a hidden screen's write and being refused. |
| Scenarios | 108 IDs, appendix key `campaigns.A4_access_enforcement`. |
| Kind | Missing evidence. The 12 retired permissions on seven demo accounts (Codex follow-up) are a confirmed configuration failure to retest. |
| Preconditions | **Codex answers first** for anything that asserts a role's allowed and denied set: the 186-card × 40-module expected matrix (ACR-12, ACR-17), the shared physician identity (ACR-05), duty pairs (ACR-06), menu entries (ACR-16), the 12 retired grants. Until then run only the parts with a fixed oracle (below). Distinct identities per approver. Two synthetic patients and one proxy for the portal. Disposable stack upgraded from the current catalogue so old grants are not preserved. |
| Layer | Service + PostgreSQL 18.6 for owner rules; disposable browser stack for direct requests; installed build after A1. |

| Test | Suite or harness | Pass criteria |
|---|---|---|
| (i) Server-side refusal for hidden controls | New direct-request harness: for each card, one read and one write per module the card should not hold, sent with that card's session. Personas from `deploy/synthetic/e2e/persona-table.cjs`. | Every request returns 403 (or 404 where existence is hidden); zero 200 with a body; each refusal has an audit row. "Unknown" permission answers are treated by the client as not available, never as allowed. |
| (ii) Two-person approvals with genuinely distinct identities | Existing owner tests (HR 9, procurement 8, theatre 4 passed in the Codex run; `BillingPgTest#refundNeedsIndependentApprovalCannotExceedPaymentAndReopensTheInvoice`; `LogicalBackupRestorePgTest` two-person case) plus a browser run per control: refund, admission approval, consent activation, co-signature, discharge authorisation, stock adjustment, payroll approval, restore approval. | Requester is refused approval of their own request even when holding the approve capability. A different person approves. The two actors have different subject identifiers in the token and in the audit row. Any earlier receipt that paired two of `doctor`, `emergency-physician`, `specialty-physician` is discounted. Seed personas `claimsreviewer`, `specialtyconfig`, `surgeryconfig` cannot sign in or cannot self-approve. |
| (iii) Patient-portal cross-patient isolation | New test over every `/api/m18` route; existing `tests/m18_patient_sign_out.test.mjs`, `tests/m18_portal_navigation.browser.mjs`. | Patient A substitutes patient B's identifiers for record, appointment, message thread and invoice: every response is 403 or 404 and none contains B's data, English and French. The proxy sees only the granted scope; after revocation the next request is refused. Each refusal is audited. After patient logout, the eight portal pages and the Back button show no patient name or record text and every `/api/m18` call returns 401. |
| (iv) Session boundary | Replay harness; `tests/audited_staff_logout.test.mjs`. | After staff logout, every recorded data request replayed with the old cookie returns 401 or a redirect; zero 200 with a body. Idle past the limit: lock screen, no record text behind it, unlock needs the credential. Role change revokes the live session. All 272 registered screens are in the address list, not 261. |
| (v) Retired grants | Fresh sign-in per affected role on the upgraded disposable stack. | The 12 withdrawn actions are refused by the owning service for all seven accounts; authorised colleagues can still do the work. |
| (vi) Unconfirmed denial | Rerun `M04-denied` (ended `ASSERTION_UNMET` in both languages). | The denial is observed three times. |
| (vii) Unclassified 403/401/404 background calls | Capture with response bodies and routes unmasked. | Each is either removed (the role can never be allowed) or explained and approved by Codex. Lab specimen receiver sees two patient identifiers with zero 403 in the visit. |

Evidence to keep: commit SHA; request and response log per card and module; token subject per actor; audit rows; Surefire XML.

### A5. Critical results: acknowledgement and escalation sweep

| | |
|---|---|
| Purpose | Gather missing evidence that an unacknowledged critical result escalates without a person pressing a button. The sweep worker starts only when two settings are present and no deploy file sets them. |
| Scenarios | 14 IDs, appendix key `campaigns.A5_critical_results`. |
| Kind | Missing evidence. The sweep being off by default is a source finding to fix first. |
| Preconditions | Sweep settings made required where the laboratory is enabled and set in compose and chart (`MEDICURIA_M11_CRITICAL_SWEEP_ACTOR_ID`, `MEDICURIA_M11_CRITICAL_SWEEP_FACILITIES`); escalation timer visible in admin settings. M37 notifications configured with a simulated delivery adapter. Seeded verified critical result; ordering clinician, escalation recipient, one recipient off shift. |
| Layer | Service + PostgreSQL 18.6, then disposable browser stack, then installed build after A1. |
| Tool or harness | `LabCriticalSweepWorkerTest`, `LabNotificationRelayPgIntegrationTest`, `LabPgIntegrationTest` (already green, isolated). New drill script on the stack; `tests/e2e_nav_m11.cjs` as base. |
| Pass criteria | Drill 1: result released, not acknowledged: the escalation recipient gets the alert within the configured timer with no manual check. Drill 2: first recipient off shift: alert routes to the on-duty recipient. Drill 3: delivery refused: retried until acknowledged. Acknowledgement on M11-S08 stops further alerts. Every drill leaves an audit row naming the acknowledging clinician. Startup fails or a standing alert shows when the sweep settings are absent. |
| Evidence to keep | Commit SHA, sweep configuration, timestamps of release, alert and acknowledgement, audit rows, browser trace. |

### A6. Front-door journey, three clean runs

| | |
|---|---|
| Purpose | Re-confirm five thin passes and gather the linked-journey evidence: register → visit → triage → note → vitals. |
| Scenarios | 17 IDs, appendix key `campaigns.A6_front_door`. |
| Kind | Thin evidence to re-gather; missing evidence for the linked journey. M04-S01-T01 (worklist filters) is a confirmed failure, retested in A7. |
| Preconditions | Disposable stack sized so the host is not saturated (the audit's timeouts were collected at 99 % CPU). Receptionist, triage nurse, doctor and nurse identities. Health ID link simulated by a fail-closed adapter. `51f0e5b3b` vitals fix present in the web image. |
| Layer | Disposable browser stack; installed build after A1. |
| Tool or harness | `tests/r05_triage_officer.browser.mjs`, `tests/consultation_chart_result_visibility.browser.mjs`, `tests/e2e_nav_m06.cjs`; seeds `seed-demo-patients.mjs`, `seed-demo-triage.mjs`, `seed-demo-consultation-points.mjs`. Service base: `EmergencyIntakeHttpPgIntegrationTest`, `ConsultationEncounterTriagePgIntegrationTest`, `PatientJourneySeamPgIntegrationTest`. |
| Pass criteria | **Three consecutive runs with no timeout, retry or manual step**, English and French: new patient registered (HTTP 201, appears in search) → visit opened → triage recorded with acuity → patient appears on the doctor's worklist → note and diagnosis saved and signed → vitals recorded and read back in the chart. Same patient and visit identifiers at every step, matched against the owner database. Triage role home shows the Emergency intake quick action with its French label and no demo wording. The unexplained "no mutations attempted" failure in the triage receipt is explained. |
| Evidence to keep | Commit SHA, image digests, three traces, owner-row readbacks, host CPU and memory during the runs. |

### A7. Shared UI retest

| | |
|---|---|
| Purpose | Retest confirmed UI failures after their fixes. |
| Scenarios | 108 IDs, appendix key `campaigns.A7_ui_retest_failed` (the 114 failures less the six identity 503s). Control size: `campaigns.failed_C1` (104). |
| Kind | Confirmed failures to retest. |
| Preconditions | Hospital ruling on where 48 px applies (B1) before the fix is chosen. Fix in the shared `apps/web/app/globals.css` token under an integration-lead lease. **Every screen seeded with a record**: 100 of 261 screens had zero eligible buttons and were never measured. Owner approval for the theme change (design change). |
| Layer | Disposable browser stack; installed build after A1. |

| Item | IDs | Suite or harness | Pass criteria |
|---|---|---|---|
| Control size | 104 (C1) + M03-S02-T04 | The audit's control-size probe is not in the repository: rebuild it, extended to buttons, link-buttons, selects and inputs. Base: `tests/a11y_wcag_audit.mjs`, `tests/e2e_every_screen.cjs`. | At **390 px**: every enabled control in the work area has height and hit span ≥ 48 px (or the ruled value), two agreeing measurements, record loaded, English and French. At **1440 px**: none below 44 px. All 272 screens measured, not only the 104. Name the control in the receipt. `tests/r05_triage_officer.browser.mjs` asserts the same rule as the design at mobile width. |
| 320 px overflow | M24-S04-T04, and all screens | Layout probe at 320, 390, 768, 1024, 1440, 1920 px | Overflow 0 at 320 px on every screen in both languages after the control change. The nine rows with zero visible controls at narrow widths (M11-S05/S06/S07, M14-S03/S05/S06, M15-S03/S05/S06) show their controls. |
| Theme fallback | G-S06-T02 | Named browser test with storage blocked | With storage blocked, choosing Dark leaves the theme light and shows the session-only message. With preview off, the Dark option is absent. |
| Help link | G-S12-T01 | Named browser test | A signed-in receptionist on a retired address sees the return link and a help link to G-S11, keyboard reachable, English and French. |
| Worklist filters | M04-S01-T01 | Named browser test | Encounter worklist filters by date, assigned provider and visit type; results match a direct database count. |
| Tablet menu | related to G cases | `shared_shell_tablet_accessibility` browser fixture (failed) and the three that timed out | All four fixtures pass; keyboard stays inside the tablet menu at 200 % zoom. |

Evidence to keep: commit SHA, image digest, per-screen measurement file with control name, width, height and hit span, screenshots at 320, 390 and 1440 px.

### A8. Load, soak and failover stages that fit the dev PC

The dev PC has about 8 CPUs and 7.7 GiB for Docker. It cannot hold a production-shaped replica set. Stages below fit it. Larger stages are in B4.

| | |
|---|---|
| Purpose | Gather missing evidence. No test at 500 sessions or 5,000 patients a day exists, and the ledger has no load scenario. |
| Scenarios | No ledger ID. Register CAP-01 to CAP-08e as new scenarios first. Related ledger IDs that the results inform: 21 IDs, appendix key `campaigns.A8_capacity_related`. |
| Kind | Missing evidence. Two confirmed failures to retest inside it: connection budget (pools total about 185 against 97 usable connections) and the triage board (p95 about 15 s). |
| Preconditions | Connection budget fixed before any load run; otherwise results cannot be read. Triage board redesign (stored per-case summary) before CAP-03 is expected to pass. Open-model load tool (k6 arrival-rate executor or Gatling); the existing `deploy/synthetic/load/*.mjs` are closed-loop, reuse six shared sessions and target the demo, so they do not qualify. **Generator on a separate machine.** 500 distinct seeded staff identities across roles. Disposable database only. |

Targets used in every stage:

| Measure | Target |
|---|---|
| Commands (writes), service edge | p95 ≤ 750 ms, p99 ≤ 2 s |
| Chart and list reads, service edge | p95 ≤ 500 ms, p99 ≤ 1.5 s |
| Arrivals | 17–21 per minute at peak; 35 per minute for the 2× surge |
| Sessions | 500 distinct signed-in sessions (dev PC stages run 50 and 125) |
| Connection budget | Σ(replicas × pool max) ≤ 80 % of usable connections; peak client backends ≤ 80 %; zero `53300 too_many_connections`; pool pending p99 = 0; acquire p99 ≤ 50 ms |
| Errors | ≤ 0.1 %; zero lost or duplicated acknowledged commands (reconcile command IDs against rows) |
| New arrival visible on triage board | ≤ 5 s at p99 |

| Stage | On the dev PC | Workload | Pass criteria |
|---|---|---|---|
| CAP-01 Budget check | Yes: source arithmetic and a preflight check | none | Budget rule holds for demo and chart, including rolling-update surge; preflight fails when it does not. Idle timeout 60–120 s on the Spring pools. |
| CAP-02 Baseline | Yes: 5–7 services (clinical, operations, pharmacy, scheduling, privacy, web, edge) | concurrency 1; every command and the top 20 reads; 200 samples each; 500 patients | Command p95 ≤ 750 ms, read p95 ≤ 500 ms. If not, profile before going on. Include medication and billing writes (never load-tested). |
| CAP-03 Triage board | Yes | 100 sessions polling two views every 30 s; arrivals 21/min; production consent check on; 2,000 open cases; 60 min | Queue p95 ≤ 500 ms, p99 ≤ 1.5 s; arrival visible ≤ 5 s p99; zero 503; board equals a direct count of open cases. |
| CAP-04 Ramp, first two steps | Yes for 50 and 125 sessions | proportional arrivals, 20 min per step; 50,000 patients, 250,000 encounters | Latency targets; errors ≤ 0.1 %; connections ≤ 80 %; pool pending 0; first bottleneck named. 250 and 500 sessions: B4. |
| Short soak | Yes: 4 h at the 125-session step | as CAP-04 | p95 drift ≤ 10 % first hour to last; heap and connection count flat; no restart. The 24 h and 72 h soaks: B4. |
| CAP-08a Database leader loss | Yes: disposable copy of `deploy/synthetic/compose.ha.yaml` (two nodes, witness, router, 5–7 services) | busy-hour load scaled to the stage; kill leader at minute 10 of 30 | Zero acknowledged commits lost; exactly one writable primary; writes resume ≤ 60 s; no manual step. |
| CAP-08c Sync standby loss | Yes | 5 arrivals/min; stop standby 10 min | Behaviour equals the written durability policy; no silent asynchronous fallback. |
| Reduced replica kill | Yes: kill web, clinical-core and one other service in turn | CAP-04 125-session step | 5xx ≤ 0.1 % for 60 s then none; no signed-in user forced to sign in again. |
| Cold and warm 503 check | Yes | M11-S02, M15-S06, M39-S05 opened 100 times cold (15 min idle) and 100 times warm, bodies and service logs kept | Zero 5xx; first API response ≤ 2 s cold. |
| Unattended restart | Yes | reboot the disposable host | Stack healthy and sign-in works with no manual step (the audit's restart took about 21 minutes and a manual Docker start). |
| Local PITR | Yes | WAL archiving on; point-in-time recovery of all databases; about 10 GB synthetic data | Chosen recovery point honoured for every database; first restore-time curve recorded. A lab figure, not an RTO. |

Record for every stage: per-endpoint p50, p95, p99 at the service edge and in the browser; error codes; pool active and pending per pool; `pg_stat_activity` by database; lock waits; replica lag; outbox age; `docker stats`, JVM heap and OOM events per container; command IDs sent against rows committed.

Evidence to keep: commit SHA, image digests, tool script and version, workload manifest, raw result files, PostgreSQL log, host metrics.

### A9. The 1,312 engineering-blocked scenarios, by sub-cause

Ten ledger reasons roll up into four sub-causes. Each sub-cause has one cheap enabler. Build the enabler once, then sweep.

| Ledger reason | Sub-cause | Count | Appendix key |
|---|---|---:|---|
| Role or patient switch during an in-flight read | actor | 254 | `campaigns.A9_actor__role_or_patient_switch_during_an_in_flight_read` |
| Assigned role worklist and totals | actor | 54 | `campaigns.A9_actor__assigned_role_worklist_and_totals` |
| Role navigation and owner decisions | actor | 54 | `campaigns.A9_actor__role_navigation_and_owner_decisions` |
| Correlated handoff and durable outcome | connected | 126 | `campaigns.A9_connected__correlated_handoff_and_durable_outcome` |
| Named exception and recovery | fixture | 252 | `campaigns.A9_fixture__named_exception_and_recovery` |
| Interrupted handoff and scope decision | fixture | 62 | `campaigns.A9_fixture__interrupted_handoff_and_scope_decision` |
| Role-specific exception and handover | fixture | 54 | `campaigns.A9_fixture__role_specific_exception_and_handover` |
| Primary task and owner outcome | partial | 246 | `campaigns.A9_partial__primary_task_and_owner_outcome` |
| Responsive and accessible task states | partial | 161 | `campaigns.A9_partial__responsive_and_accessible_task_states` |
| Role home accessibility and unavailable states | partial | 49 | `campaigns.A9_partial__role_home_accessibility_and_unavailable_states` |

| Sub-cause | Count | Cheapest way to clear | Harness | Pass rule per scenario |
|---|---:|---|---|---|
| **Missing fixture** | 368 | **Seed fixtures.** One seeded record per screen in the state its exception needs (rejected specimen, failed QC, stale read, denied assignment, interrupted boundary, role exception). Extend the existing `deploy/synthetic/e2e/seed-demo-*.mjs` family; one fixture manifest keyed by scenario ID. | Scripted walkthrough per module on the disposable browser stack; owner service + PostgreSQL 18.6 for the durable outcome. | The named exception is shown, the recovery action works, the owner record matches, the refusal or recovery is audited. |
| **Missing actor or account** | 362 | **Add accounts.** Two synthetic identities per role (second assigned context) and a staged pending read; an assigned worklist with known totals per role. Needs Codex's expected allow/deny per role for the 108 role cases (T01, T03). The 254 screen switch cases need only two contexts. | Switch harness: start a read as context 1, switch role or patient before it returns, assert on what renders. | No data from context 1 is shown after the switch; the late response is discarded; totals on the role worklist equal a direct count; the full menu sweep matches the approved menu; owner-side denial observed for one out-of-role request. |
| **Missing connected-service trace** | 126 | **Connected-service trace.** Run the journey actor by actor across the owning services on one stack with every peer present (add pharmacy-core and the other missing peers to the e2e compose project) and carry one correlation ID through each hop. 96 of the 126 already have owner-service cases; 30 have unverified prerequisites. | Journey scripts per workflow (W, SW); correlation ID read back from each service's audit and outbox. | Every handoff names the same patient, order and version; the durable outcome exists once in each owning database; outbox delivered; no step done by a shared identity. |
| **Partly exercised** | 456 | **Finish the partial runs.** (a) 246 primary actions: execute the action against an owner record. In 223 the labelled control was "not seen" (`campaigns.A9_primary_label_not_seen`): for each, decide label mismatch or missing control; a missing control is a confirmed failure to move out of this bucket. (b) 161 responsive rows and 49 role homes: add 200 % text, focus order, and loading, empty, stale and error states. | Same seeded walkthrough as the fixture sweep; `tests/a11y_wcag_audit.mjs` and the layout probe for (b). | (a) Action completes, owner record matches, exact design label present in English and French. (b) No loss of content or function at 200 % text; focus order follows reading order; each state renders with its message; unavailable states are stated, not blank. |

Order inside A9: seed fixtures first (they also unlock the 246 primary actions and the unmeasured control sizes), then accounts, then connected traces, then the responsive remainder. Modules marked BLOCKER by reviewers go first: M07, M08, M09, M11, M13, M29, then M03, M04, M10, M18.

Cases that were mislabelled as blocked and should be recorded as failed now: G-S09-T01 (the emergency-access request control does not exist in source), M33-S02-T01 (its receipt shows three 503 reads), and the 30 medication IDs in A2.

Evidence to keep per scenario: commit SHA, image digest, fixture manifest entry, trace, owner-row readback, reviewer.

### A10. The 11 screens with no scenarios: write scenarios first

| | |
|---|---|
| Purpose | Eleven registered screens have no design acceptance case: M19-S08, M20-S07, M28-S21, M28-S22, M28-S23, M28-S24, M28-S25, M28-S26, M28-S27, M39-S06, M40-S07. The register holds 272 screens; the ledger has 261 screen parents. |
| Scenarios | None yet. 44 to write (T01 to T04 per screen). These are **in addition to** the 1,518. |
| Kind | Missing evidence, and missing scenarios. |
| Preconditions | Owner decision: are the eleven canonical? If yes, extract fields and actions, write four cases each, update the governing count. If no, remove them from the register and navigation. |
| Tool | `python3 tools/verify_spec_extraction.py` (22 errors today), `python3 tools/verify_module_acceptance.py`, `tests/canonical_261_route_browser.mjs` (update the count). |
| Pass criteria | Both validators exit 0; ledger screen-parent count equals the register count; every registered route resolves (zero 404, including the seven surveillance routes that return 404 today or their recorded deferral); the new cases then run under A9. M28-S24 renders content on first load. |

Also write, as new scenarios: CAP-01 to CAP-08e; sign-in after restore; cross-patient portal isolation; patient logout then portal revisit; configured interaction content; screenshot and app-switcher privacy on a device.

### A11. Red suites and contract checks on main

Short campaign. Each item must pass **unmodified by the tester** at one commit.

| Item | Kind | Pass criteria |
|---|---|---|
| `ImagingHttpPgIntegrationTest.fullWorkflowOverRealHttpAndPostgres` (W04-B01) | Confirmed failure in the repository; the audit's pass used an auditor-edited test | Owner merges a reviewed correction or fixes the endpoint; 3 of 3 runs pass. |
| `BillingPgTest.chargeReversalInvoiceCancellationDiscountAndZeroValueRules` | Confirmed failure, cause not established | Rerun with the message captured; passes, including "no discount without an approved request". |
| `BillingPgTest.ledgerIsAppendOnlyBalancedAndScopedByForceRls` (34 against 40) | Stale expectation | Passes; forced row security asserted for all 40 `m19_` tables. |
| Blood lab-unlock, referral isolation, specialty RLS count, content-client `anotherFacilitysActivationIsInvisible`, `DomainRulesTest.vocabulary` | Confirmed red tests | Each passes or is a filed defect with error text. |
| M27 OpenAPI parity | Confirmed failure (two evidence reads missing from the contract) | `tests.test_m27_mortuary_contract.M27ContractParity` passes; a card without the evidence capability gets 403 on both routes. |
| Audit relay coverage | Confirmed failure (three audit tables not forwarded) | `SourceRegistryCoverageTest.everyAuditTableIsMappedOrExplicitlyExcluded` passes; one consultation event, one sign-in and one statistics record read appear in M34 audit search. |
| Cell write-fence contract | Confirmed contract failures | `test_m39_cell_write_fence` passes; sign-in fence decision recorded. |
| Sign-in database ownership (S2) | Confirmed failure | Runtime role owns nothing; forced row security on the four tables; same-cell allowed and cross-cell denied in a PostgreSQL test. |
| Content-Security-Policy, npm advisories | Confirmed absence; reachability unknown | CSP header on every page; each high advisory traced to reachable or not. |
| Mobile secure window (config only) | Confirmed configuration failure | Prebuild output `MainActivity` contains the FLAG_SECURE marker for each app that ships. Device behaviour is B2. |
| Deployment-manager browser suite | Missing evidence (stopped after one assertion) | The 20-step wizard, restart and draft behaviour complete; preview bound to loopback. |

---

## PART B — What engineering cannot close alone

Counts are unique scenario IDs named in each section's table (appendix `partB`). Sections overlap with each other and with Part A: most of these IDs sit in the ledger's engineering bucket, because engineering can prove the mechanism now. The last step of acceptance needs the outside input named here.

| Section | Unique IDs | Of which the ledger itself assigns outside engineering |
|---|---:|---|
| B1 Hospital input | 524 | 36 (28 role accounts + 8 specialty cases) |
| B2 Physical devices | 69 | 0 |
| B3 External integrations | 91 | 15 identity connections (plus the 6 failed M33 reads) |
| B4 Representative recovery environment | 40 | 6 |

### B1. Hospital input

| Input needed | Scenario IDs | Exactly what is needed | Who supplies | Engineering prepares meanwhile | Pass criteria |
|---|---|---|---|---|---|
| Seven role assignments | 28 IDs, appendix key `partB.B1_*.seven_role_assignments` | A separately mapped identity for R03 Inpatient physician, R13 Laboratory receptionist, R14 Phlebotomist, R17 Sonographer, R52 Malaria and vaccination officer, R56 Patient proxy, R57 Midwife; capabilities, shift or delegation, independent approver; proxy grant flow for R56. | Identity owner issues the synthetic accounts; hospital management approves the duties; Codex states the capabilities. | The four cases per role written against the existing menus and owner-service checks. No identities created. | Each role signs in, sees its approved menu, completes its worklist, exception and navigation cases, and is refused one out-of-role request. |
| Approved job duties and deputies | 211 IDs, appendix key `partB.B1_*.job_duties_and_deputies_role_cases` | For each role: allowed and denied capabilities, exceptions, deputies, which duty pairs must be different people, whether the three physician cards are one person. | Hospital management, with Codex. | The direct-request denial harness (A4); role totals and responsive parts that need no access oracle. | Every role case passes against the signed matrix; zero unexplained difference between rendered and approved menu. |
| Eight specialty cases | W33-B01, W33-B02, W33-B03, W33-B04, W33-B05, W33-B06, W33-B07, W33-B08 (8) | A specialty lead and an independent clinical reviewer per registered package (Issue #71). | Hospital specialty leads; independent reviewer. | Package framework tests on synthetic content; packages stay inactive. | Each specialty trace completed with the clinician present; sign-off recorded; no package active without it. |
| Interaction list and the no-content decision | W05-T01, W05-T02, W05-T03, W05-B01, M08-S03-T02, M08-S04-T02, M07-S01-T02, M07-S02-T02 (8) | The interaction list with severities, actions and override reasons. A written decision: content must be active before release is enabled, or the acknowledged "not checked" mode is allowed, for how long, with what manual check. Whether a CLEAR screen needs pharmacy review. Whether reviewer, releaser and prescriber must be different people. | Chief pharmacist and clinical lead, through the maker-checker screen. | A2 steps 1 to 6 with a synthetic two-pair list; a commissioning check that refuses to enable release if the decision says content is required. | The hospital's list is active through maker-checker; A2 run B passes with it; the decision is on file. |
| Formulary, rule thresholds, terminology | 9 IDs, appendix key `partB.B1_*.formulary_rules_terminology` | Formulary, high-alert list, rule thresholds, terminology licence and version, pharmacy stock lists (hospital data; never deleted by agents). | Chief pharmacist; clinical and policy reviewers. | Mechanism tests with synthetic content; import tooling. | Content activated through maker-checker; another facility's activation is invisible; clinical content journey passes. |
| Triage acuity policy | M03-S03-T01, M03-S04-T01, M03-S01-T02, M03-S02-T02, M03-S03-T02, M03-S04-T02 (6) | The acuity scale, re-triage intervals, escalation rules. | Emergency department lead. | A6 with a default scale marked as provisional. | Triage cases pass with the approved policy loaded. |
| Other clinical policy | 9 IDs, appendix key `partB.B1_*.other_clinical_policy_M01_M10` | Witness list and timing windows for doses, omission and refusal escalation, nursing policies, scheduling rules, diagnosis coding policy, identity matching rules. | Nursing lead, clinical lead, records lead. | Exception fixtures with industry-standard defaults, marked provisional. | Each exception case passes with the approved values. |
| Critical-result thresholds and recipients | M11-S07-T01, M11-S08-T01, M11-S07-T02, M11-S08-T02 (4) | Critical thresholds, reference intervals, escalation timer, who receives escalations. | Laboratory lead. | A5 with synthetic thresholds. | A5 drills pass with the approved values on the installed build. |
| Emergency access decision | 10 IDs, appendix key `partB.B1_*.emergency_access_decision` | Build emergency access, or go live with a written alternative procedure. Who may invoke, who reviews, within what deadline. | Hospital management and privacy lead; Codex. | `tests/break_glass_postgres.test.mjs` run; trace of whether a grant is consulted by any clinical read (today none is). Record G-S09-T01 as failed. | If built: clinician without assignment requests with reason, gets a time-limited grant, use and audit rows exist, read refused after expiry, a different reviewer decides, self-review refused. If not: signed procedure on file. |
| RPO and RTO sign-off | see B4 | Signed RPO and RTO per failure class (process, node, host, site); durability policy when the sync standby is lost. | Hospital operations lead. | A3, A8 lab figures. | Signed document exists; B4 drills meet it. |
| Tariffs, price list, payers | 15 IDs, appendix key `partB.B1_*.tariffs_price_list_payers` | Price list, discount policy, payer list, plans, tariffs. | Finance lead. | Billing tests with `seed-demo-charge-tariff.mjs`; test payer adapter. | Charges on a seeded visit equal the approved tariff; discount needs an approved request. |
| The 48 px ruling | 104 IDs, appendix key `partB.B1_*.control_size_48px_ruling` | Does the 48 px bedside/mobile minimum apply at phone width on every screen, including back-office ones? | Owner (design authority). | The token fix prepared both ways; probe rebuilt (A7). | Ruling on file; A7 passes against it. |
| Visitor-logging decision | none | Whether the 3,000 daily visitors are logged in Medicuria. No visitor workflow exists in source. | Hospital management. | Nothing until decided; if yes, about 6,000 gate events a day are added to the load model. | Decision on file; workload manifest updated. |
| Day-one scope: patient portal | 40 IDs, appendix key `partB.B1_*.scope_portal` | In or out on day one; which record types are released to patients and after what delay; whether queue status is offered. | Hospital management. | A4 (iii); portal stays closed. | If in: A4 (iii) passes and zero 5xx on `/api/m18` over 50 patient-home loads. If out: portal disabled and stated. |
| Day-one scope: offline working | 24 IDs, appendix key `partB.B1_*.scope_offline` | In or out on day one. | Hospital management. | Offline switched off by default. | If in: B2 handset tests pass. If out: disabled and stated. |
| Day-one scope: blood bank | 26 IDs, appendix key `partB.B1_*.scope_blood_bank` | In or out on day one; compatibility rules. | Transfusion lead. | Service tests with synthetic units; red lab-unlock test fixed (A11). | If in: transfusion journey passes with scanner (B2) and approved rules. |
| Back-office reference data and policy | 35 IDs, appendix key `partB.B1_*.back_office_reference_data` | Approval limits, supplier list, stock lists and reorder levels, asset register, payroll and tax rules, shift templates, vehicle and crew list, menus and diet catalogue, release-authority issuers, indicator definitions, facility hierarchy and the governed settings, who may read the seal. | Department heads; facility administrator. | Mechanism tests with synthetic data; settings stay in the admin panel, not in code. | Each case passes with hospital values loaded through the admin screens. |
| Other decisions | none | Idle timeout value; number of cells; iOS screenshot decision; whether phones are in day one; whether the repository stays public. | Hospital management; owner. | Defaults documented as provisional. | Decisions on file. |

### B2. Physical devices

Engineering prepares a simulator or manual-entry path and negative tests for each. An emulator is not acceptance evidence for a device.

| Device | Scenario IDs | Exactly what is needed | Who supplies | Engineering prepares meanwhile | Pass criteria |
|---|---|---|---|---|---|
| Barcode scanner | 12 IDs, appendix key `partB.B2_*.barcode_scanner` | The hospital's scanner models; wristband and medicine-pack, specimen, blood-unit, stock and tray barcodes. Decision whether scanning is required at go-live. | Hospital IT and pharmacy. | Keyboard-wedge simulator; manual verified-check path; wrong-patient and wrong-medicine negative tests. | Correct scan accepted; wrong patient, wrong medicine, wrong unit and unreadable code refused with a reason; scan failure falls back to the manual check with a second identifier. |
| Label and wristband printer | 10 IDs, appendix key `partB.B2_*.label_wristband_printer` | The printer models and label stock for wristbands, specimen labels, medicine labels, tray labels, body tags. | Hospital IT. | Print previews (376 templates render with a sample watermark); a print-to-file adapter. | Printed label scans back to the same patient or item; two patient identifiers readable; reprint is audited. |
| Receipt and document printer | M19-S05-T01, M21-S04-T01, M21-S05-T01 (3) | Receipt printer at the cashier; office printers for purchase orders, goods receipts, prescriptions, discharge summaries. | Hospital IT. | Preview and PDF output checks. | Receipt prints once per payment with the correct total; reprint marked as a copy. |
| Vitals monitor through the device gateway | 15 IDs, appendix key `partB.B2_*.vitals_monitor_device_gateway` | Monitor, pulse oximeter, BP cuff (and thermometer or glucometer if connected); gateway pairing. | Biomedical engineering; vendor. | Device simulator against the M36 gateway; fail-closed adapter; wrong-patient association negative tests. M36 is under the Issue #71 gate. | Reading reaches the right patient with raw and normalised values and units; unassociated or mismatched device data is quarantined, never charted; release of readings is audited. |
| Laboratory analyser | M11-S05-T01, M11-S06-T01 (2) | Analyser or its interface through M36. | Laboratory; vendor. | Analyser message simulator; QC-failure and wrong-specimen negative tests. | Result lands on the right order and specimen; failed QC blocks release; duplicate message is not double-posted. |
| Imaging modality and PACS | M12-S04-T01, M12-S05-T01, M12-S05-T02, W04-T01, W04-T02, W04-T03 (6) | Modality worklist, a modality or simulator, PACS and DICOM viewer. | Radiology; vendor. | DICOM simulator; viewer-launch fail-closed test (already green); PACS-offline and wrong-study negative tests. | Study links to the right request; PACS offline shows a stated unavailable state, not "no study"; wrong-study is refused. |
| Biometric clock and gate scanner | 10 IDs, appendix key `partB.B2_*.biometric_clock_gate_scanner` | Gate scanner, staff badges, badge printer; biometric clock if used. | HR; hospital IT. | `SW07-T01` gate tests (service level, green); simulator feed. | A clock event maps to the right staff member once; offline events sync without duplicates; attendance feeding payroll matches the device log. |
| Enrolled Android and iOS phones | 18 IDs, appendix key `partB.B2_*.android_ios_phones`. Screenshot privacy has **no ledger scenario**: write one (A10). | Enrolled devices, at least two Android versions and one iPhone, release builds of each app that ships. | Hospital IT (device management); mobile team. | Secure-window plugin added to the patient app config and decided for the staff app; prebuild marker check (A11). | Android: screenshot refused or blank, recent-apps card blank, screen recording blank. iPhone: app-switcher card hides the record; screenshot result recorded against the owner decision. Offline capture, reconnection with concurrent change, and loss of connectivity pass on a real handset. Device model and OS version recorded. |

### B3. External integrations

Engineering keeps a fail-closed adapter and contract tests for each. No provider or approval is invented.

| Integration | Scenario IDs | Exactly what is needed | Who supplies | Engineering prepares meanwhile | Pass criteria |
|---|---|---|---|---|---|
| OHN Health ID service | M01-S01-T02, M01-S02-T02, SW01-T01, SW01-T02, SW01-T03, SW01-B01 (6) | Access to OHN-02/03; test Health IDs. Medicuria links Health IDs, never invents them. | OHN. | Contract tests; simulator; refusal when OHN is unreachable. | A real test Health ID links to one patient; duplicate and mismatch refused; outage leaves registration usable with the link pending. |
| Hospital identity provider and directory (M33) | 35 IDs, appendix key `partB.B3_*.identity_provider_directory_m33` | The identity database with TLS; the screens and grant-administration connection settings; which service identity and audience; the hospital's provider for sign-in, MFA and recovery. Follow `deploy/production/M33_AUTHORITY_COMMISSIONING.md`. | Identity platform owner; hospital IT; Codex for the connection design. | M33 proven on a disposable stack with TLS PostgreSQL: `tests/m33_authority_commissioning_postgres.test.mjs`, `tests/m33_grant_admin_api_postgres.test.mjs`, `services/identity/sync/m33_web_check.mjs`. A visible "not set up" state instead of an empty work area. The in-process synthetic identity stays off on any live system. | As access-approver, English and French: 0 of ≥ 20 `/api/m33` calls return 5xx across three visits ten minutes apart; S01 to S07 each return 200; one request approved by a second person persists and is audited; self-approval refused; a session is revoked. The six failed reads (confirmed failures) and the 15 blocked cases are then retested. |
| SMS and email provider | 15 IDs, appendix key `partB.B3_*.sms_email_provider` | Provider account, sender identity, delivery receipts. | Hospital IT; provider. | Simulated delivery adapter; delivery-failure, shift-change and non-response drills (A5). | A message reaches a real handset; refused delivery is retried and escalated; no patient detail beyond the approved template. |
| Payment and mobile money | M19-S04-T01, M18-S08-T01, M24-S06-T01, M24-S06-T02, W18-T02, W07-T03, W07-B01 (7) | Gateway or mobile-money test account; payroll bank file format. | Finance; provider; bank. | Gateway refund fails closed when unconfigured (already green); test adapter. | A test payment settles once; a lost callback is reconciled without double posting; refund needs a different approver and matches the gateway record. |
| Insurers and UHC | W43-T01, W43-T02, SW04-T01, SW04-T02, SW04-T03, W32-T02, W32-T03 (7) | Payer or UHC eligibility and claims endpoint (off by default). | Insurers; ministry. | Test payer adapter; refusal path tests. | Eligibility reply with a real service date drives the claim; refusal is shown and audited. |
| National reporting and surveillance | 15 IDs, appendix key `partB.B3_*.national_reporting_surveillance` | Recipient endpoints and formats; which surveillance pages are needed on day one (seven registered routes return 404 today). | Ministry; district health office. | Contract and quarantine tests (25 interoperability cases green); route check (A10). | A submitted report is accepted by the recipient's test endpoint; a rejected one is quarantined and visible. |
| Receiving facility | M25-S02-T02, M25-S03-T02, W19-T01, W19-T02, W08-T01, W08-T03 (6) | A partner facility to accept or refuse a referral or transfer. | Partner facility; OHN exchange. | Simulator for accept and refuse. | Accept and refuse both reach the referring clinician; consent decision respected. |
| GitHub administration | none | Organisation admin to protect `main` (pull request, one independent review, required checks, no force push, no deletion), switch on secret scanning with push protection and dependency alerts, export the access list, decide on public visibility and the public `backup/*` branches. | Repository owner. | The list of required checks; a planted-token test commit. | Branch API returns `protected: true` with the rules; a direct push and a force push by a write-level account are rejected; the planted token is blocked; the access list is exported and signed. |
| Institutional signing provider | none named | Signing service for issued documents. | Hospital; provider. | Blank-template previews (307 render); signing adapter fails closed. | A signed document verifies; an unsigned one cannot be issued as signed. |

### B4. Representative recovery environment

The dev PC cannot do these. They need production-equivalent hardware, representative data size and an independent witness.

| Item | Scenario IDs | Exactly what is needed | Who supplies | Engineering prepares meanwhile | Pass criteria |
|---|---|---|---|---|---|
| The six recovery cases | W14-T01, W14-T02, W14-T03, W56-T01, W56-T02, W56-T03 (6) | A representative multi-node environment and an independent recovery witness. | Operations owner; hospital infrastructure; witness from outside the build team. | A3 and the dev-PC failover stages of A8; written procedure; marker-write load. | W14 (platform recovery) and W56 (database and endpoint failover) each run to their expected result with the witness's signed record. |
| Node failover | CAP-08a (production step), CAP-08b; related IDs in `partB.B4_*.failover_and_recovery_related` (22 IDs, appendix key `partB.B4_*.failover_and_recovery_related`) | Two or more replicas on separate nodes; busy-hour load. | Hospital infrastructure. | CAP-08a on the dev PC. | Leader loss: zero acknowledged commits lost, one writable primary, writes resume ≤ 5 min. Application node loss: 5xx ≤ 0.1 % for 60 s then none; sessions survive. |
| Site loss and failback | CAP-08e | A recovery site or off-host material only; real key service and object store. | Hospital; funded recovery site. | Local PITR (A8); encrypted PITR tooling (refuses Windows today; decide the host). | RPO ≤ signed value (audit proposes 5 min); RTO ≤ signed value (audit proposes 60 min) measured from incident declaration to a staff sign-in and one clinical read and write; reconciliation clean; witnessed. |
| WAL archiving and PITR at representative size | W40, W14 related | WAL archiving on with encrypted off-host shipping; data loaded to the hospital's expected size. | Database owner; hospital infrastructure. | WAL archiving on a disposable stack; 10 GB restore-time curve. | A chosen point in time is recovered for every database; tampered backup, missing WAL and wrong key scope are refused; time recorded by the witness. The 41 s figure from the 5,000-row drill is not an RTO. |
| N-1 capacity | CAP-04 (250 and 500 sessions), CAP-05, CAP-06 | Production-equivalent environment; hospital arrival curve, staff by role and shift times. | Hospital infrastructure and management. | CAP-01 to CAP-04 first two steps. | Targets of A8 met at 500 sessions in the busiest 15 minutes of a 5,000-arrival day and with one application node removed; surge at 35 arrivals a minute loses no acknowledged command and recovers within 5 min. |
| Long soak | CAP-07 | 24 h, then 72 h before go-live, with nightly backup and reports. | Hospital infrastructure. | 4 h soak on the dev PC. | p95 drift ≤ 10 %; heap and connections flat; no restart; backup completes without breaching targets. |
| Cold start | CAP-08d | Production-equivalent host. | Hospital infrastructure. | Unattended restart on the disposable host. | First authorised workflow ≤ 15 min from power-on, unattended. |
| Install host | 12 IDs, appendix key `partB.B4_*.install_host_16gb` | A 16 GB machine for the installation tests (on hold today). | Owner. | Deployment-manager browser suite (A11). | Install completes from the labelled release; first sign-in works; settings applied through the admin panel. |

---

## 4. Sequencing

### 4.1 What must be green before what

| Before | Must be green first | Why |
|---|---|---|
| Any medication browser run (A2 step 6) | Decoder fix and A2 steps 1 to 2 | Every release is refused until then. |
| A2 run B on real content; go-live choice of mode | Hospital interaction list and the no-content decision (B1) | The decision selects which path is the acceptance path. |
| Any installed-build result counting as acceptance | Image labels and manifest (A1) | An unlabelled image cannot be tied to a commit. |
| Role tests that assert allowed and denied sets (A4, role cases in A9) | Codex answers (expected matrix, physician identity, duty pairs, menus, retired grants) | Without an oracle, a result is neither pass nor fail. |
| Two-person approval evidence | Distinct identities seeded; shared physician cards excluded | Two cards on one identity is a self-approval test. |
| The 28 role-account cases | Seven accounts issued (B1) | No sign-in exists for those roles. |
| M33 retest (6 failed, 15 blocked) and emergency-access review | Identity connections commissioned (B3) | Reads answer 503 until then. |
| Any load result (CAP-02 onward) | Connection budget (CAP-01) | Random connection refusal makes results unreadable. |
| CAP-03 expected to pass | Triage board redesign | Cost is linear in open patients today. |
| Control-size and layout retest (A7) | 48 px ruling (B1); screens seeded with records | 100 screens had nothing to measure. |
| A9 sweeps | Fixture seeds, second identities, full-peer e2e stack | These are the four enablers. |
| Scenarios for the 11 screens run | Scenarios written and validators green (A10) | Nothing to run against. |
| Restore campaign (A3) | Sign-in in targets; globals export; secrets procedure; sign-in ownership design (Codex) | The set is incomplete without them. |
| B4 drills | A3 and dev-PC failover stages green; signed RPO and RTO | Do not spend a witness on a known-red drill. |
| Windows-checkout M17 tests | `.gitattributes` (A1) | Hashes differ under CRLF. |
| Mobile device tests (B2) | Secure-window config fix and prebuild check (A11) | The flag is not bound today. |

### 4.2 Suggested first two weeks

| Day | Work | Output |
|---|---|---|
| 1 | A1 labels, manifest, `.gitattributes`. Decoder fix under file lease. Lock down backup folders. Send the B1 question list to the hospital and the open questions to Codex. Ask the repository owner for branch protection. | Labelled images; fix merged; requests sent. |
| 2 | A2 steps 1, 2, 3, 5. CAP-01 budget check. A11 red suites captured with error text. | Surefire XML at one commit; budget report. |
| 3 | A2 step 4 (synthetic content tests). A3 fixes: targets, globals export, row counts, guard test. Rebuild the control-size probe. | New tests; repaired drill. |
| 4 | A3 clean-host restore to sign-in, read and write. A5 sweep settings and service drills. | Restore receipt; sweep configured. |
| 5 | A2 step 6 on the disposable stack with pharmacy-core. A6 three clean runs. | Journey traces. |
| 6 | A7 fix (after the ruling) and full 272-screen re-measure at 390 and 1440 px, 320 px overflow, theme, help link, filters. | Measurement file. |
| 7 | A4 (i), (iii), (iv), (vi): direct-request denials, portal isolation, session replay. M33 on a disposable TLS stack. | Denial log; portal receipt. |
| 8 | A9 enabler 1: fixture seeds for BLOCKER modules (M07, M08, M09, M11, M13, M29). A10 scenarios written. | Fixture manifest; 44 scenarios. |
| 9 | CAP-02 baseline and CAP-03 triage board (generator on a second machine). A5 browser drills. | Baseline numbers; first bottleneck named. |
| 10 | A9 enabler 2: second identities and the switch harness. A4 (ii) two-person runs with Codex answers received so far. | Switch receipts. |
| 11 | A9 enabler 3: full-peer stack and correlation trace for W01, W03, W05, W06. CAP-08a and CAP-08c on the HA copy. | Journey traces; failover numbers. |
| 12 | CAP-04 at 50 and 125 sessions; 4 h soak overnight. A9 sweep continues by module. | Ramp results. |
| 13 | Installed-build reruns of A2, A5, A6, A7 on the labelled build. Local PITR with WAL archiving. | Installed receipts with digests. |
| 14 | Register update: move mislabelled blocked cases to failed; record what passed with receipts and reviewer; publish the remaining list and the B1 to B4 status. | Updated ledger and acceptance registers. |

Hospital, device, integration and recovery work (Part B) runs in parallel from day 1; none of it should wait for week three to be requested.

---

## 5. Exit criteria for go-live

Nothing below is met today. Each line needs a receipt that meets section 0.3 or a signed document.

**Campaigns that must pass**

- [ ] A1: every running image carries the release commit; manifest committed; `main` protected (B3).
- [ ] A2: all six steps, including three clean browser runs of A, B and C on the installed build, with the hospital's interaction decision applied.
- [ ] A3: clean-host restore ending in staff sign-in, one clinical read and one clinical write, with negative controls; backups scheduled and locked down.
- [ ] A4: server-side refusals, distinct-identity approvals, session boundary; portal isolation if the portal is in day-one scope.
- [ ] A5: three escalation drills on the installed build.
- [ ] A6: three clean front-door runs on the installed build.
- [ ] A7: all 108 UI failures retested green; all 272 screens measured.
- [ ] A8: CAP-01 to CAP-03, CAP-04 first two steps, CAP-08a and CAP-08c green on the dev PC.
- [ ] A9: every scenario for modules in day-one scope has a receipt; no BLOCKER-module scenario left without one; mislabelled cases moved to failed and fixed.
- [ ] A10: the 11 screens have scenarios or are removed; both validators exit 0.
- [ ] A11: no red test on `main`; audit relay, sign-in ownership and CSP closed.
- [ ] M33 administration works on the installation (B3): six failed reads and 15 blocked cases retested.
- [ ] B4: CAP-04 at 500 sessions, CAP-05, CAP-06, CAP-07 (72 h), CAP-08b, CAP-08d, CAP-08e and the six W14/W56 cases, witnessed.
- [ ] B2 and B3 tests for every device and integration that is in day-one scope.

**Hospital sign-offs that must exist**

- [ ] Day-one scope: modules, portal, offline, blood bank, phones, devices, visitor logging.
- [ ] Interaction list approved through maker-checker, and the written decision on the no-content mode and on CLEAR.
- [ ] Formulary, high-alert list, rule thresholds, critical-result thresholds and escalation recipients.
- [ ] Triage acuity policy.
- [ ] Approved job duties, exceptions and deputies for every role; the seven role assignments; Codex's findings closed.
- [ ] Emergency access decision and reviewer.
- [ ] RPO and RTO per failure class, durability policy, downtime and paper procedure.
- [ ] Tariffs, price list, payer list.
- [ ] The 48 px ruling and the dark-theme decision.
- [ ] Specialty package sign-off for any package activated (the eight specialty cases).
- [ ] Independent clinical authorisation under Issue #71 for the gated modules in scope.
- [ ] Witness record for the recovery drills.
- [ ] Repository visibility and access list signed by the owner.

A merged pull request, a green CI run or a screen that renders is not one of these.

---

## Sources

Reviewer reports 01 to 10 and `05-*.json` (independent review, 9 December 2026); Codex RBAC follow-up; audit package `platform-audit-2026-12-09` (ledger at source head `e9b8f77d`) and plan `platform-audit-plan-2026-12-09`; repository read at `51f0e5b3b` for suite and tool names. Reviewer statements were not re-verified by running anything. Suite names quoted from reviewer reports that this plan did not open in source are the reviewers' wording. Part B ID lists follow the reviewers' judgement of each scenario's wording; they are working lists, not ledger fields.
