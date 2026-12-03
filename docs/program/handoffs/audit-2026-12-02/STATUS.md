# Audit tracker

Repair state of each finding in the 2 December 2026 audit. Last updated 3 December 2026. "Merged" means the code is on `main`. It does not mean clinically approved: every acceptance register stays `unverified`, Issue #71 review is still required, and the production decision stays HOLD.

States: **Merged** · **PR open** (reviewed by the integration session, waiting for checks) · **Held** (finished and reviewed, not pushed yet) · **In progress** · **Queued** (not started) · **Blocked** (needs a person, see below)

| Audit finding | State | Where |
| --- | --- | --- |
| M15 transfusion starts after crossmatch expiry | Merged | #518 |
| M11 incomplete lab panel verified, patient scope | Merged | #509; on `main` through #527 |
| M07/M26 allergy withdrawal | Merged | #505. Follow-up: the synthetic stack does not run the delivery job, and `m07_nutrition_delivery.receipts` has no patient key; on `main` through #527 |
| M14 handover without receiver acknowledgement | Merged | #513 |
| M18 reply sent to another care team | Merged | #523; on `main` through #527 |
| M38 wrong or unreachable record on the staff phone | Merged | #521 |
| M33 session revocation and production session binding | Merged | #510, then #504. Sign-in recovery #507 is merged; on `main` through #527 |
| M19 refund from a drawer in another currency | Merged | #525; on `main` through #527 |
| M22 damaged returns issued again | Merged | #522; on `main` through #527 |
| M24 overlapping attendance paid twice | Merged | branch `claude/m24-overlap-pay`, merge after #478; on `main` through #527 |
| M26 invented escalation time | Merged | #526; on `main` through #527 |
| Sample pages without invalid mark, French print text | Merged | branch `claude/print-sample-marks`. 358 other structured templates are only partly in French; on `main` through #527 |
| Cashier receipt versus controlled P11 rules | Built on `claude/dec-payments`, not independently verified | P11 is the only register (operations V169); finance approves the template |
| M31-S06 authorized print action | Merged | branch `claude/m31-authorized-print`, V146; on `main` through #527 |
| M31 follow-up: S05 shows the signer the stored document, amendment digest computed by the server, every reprint is a counted copy, OpenAPI contract | Merged | branch `claude/m31-followup` at `2b6142e3` (contains the M31 branch, merge after it). Operations suite 420/420. No conflicts with the 15 related branches checked; on `main` through #527 |
| Cold start, readiness, feed configuration, deployment guide | Merged | branch `claude/cold-start-recovery`; related #488 is merged. Full 28-service boot not run yet; on `main` through #527 |
| M28 feed scan resume | Merged | #485 |
| M01 merge retry receipt | Merged | branch `claude/m01-merge-retry`; on `main` through #527 |
| M01 new merge proposal refused after a rejection (found during repair) | Merged | branch `claude/m01-merge-retry` at `85e3d3ef`, V153. The upgrade stops if two patients have open merge proposals in both directions: reject one first; on `main` through #527 |
| M01 rejected merge reversal cannot be proposed again (found during repair) | In progress | built on branch `claude/dec-identity`, V172, not merged. Reversal is open with an impact preview, a second approver and a reconciliation worklist |
| M02 scoped booking and rescheduling | Merged | #511 |
| M02/M04 browser sign-in and journeys | Merged | #500 |
| M03 routine payment settlement policy | Built on `claude/dec-payments`, not independently verified | M19 clearance (operations V168) and the M03 routine call; finance approves the policies |
| M04 bed projection lag not visible in readiness | Merged | branch `claude/m04-m05-readiness`, overlay R152; on `main` through #527 |
| M05 signing check race | Merged | same branch; on `main` through #527 |
| M06 device, terminology and escalation sources | Merged | branch `claude/m06-observation-sources` at `92e9b2a6` (contains M08/M09, merge after it). 471 clinical tests: 464 passed, 7 stopped on a password missing from the local test setup, and those two classes then passed 15/15. Not run against live M30, M36 or M37; on `main` through #527 |
| Production chart settings for M06 | Merged | branch `claude/m06-chart-wiring` at `ce913a28` (contains the production chart and M06 branches, merge after both). 253 database tests passed on the merge. M06 is not gated: once its content connection is on, a bad token or an unreachable M30 refuses every capture; on `main` through #527 |
| M08/M09 formulary, rules and bedside checks | Merged | branch `claude/m08-m09-content-binding`, V147, reviewed and merged with `main` at `5a1eae10`; that head passed 138 clinical tests and 8 rule tests on PostgreSQL 18.6. With doctor access: keep both sides in M08.json, M09.json and the migration lock; on `main` through #527 |
| M08/M09 follow-up: production chart settings, and M30/M36 calls made while M09 held the patient lock | Merged | branch `claude/production-chart-wiring` at `b627e7e9` (contains M08/M09 and M04/M05, merge after both). M08/M09 tests 90/90, chart tests passed on a local Helm 3.22.1. With #505: keep both blocks in the chart values and schema. With `claude/doctor-access-followup`: keep both notes, check that its patient scope check runs before the M30/M36 reads, and run the M08/M09 tests again; on `main` through #527 |
| M12 appointment reader and PACS launch | Merged | branch `claude/m12-imaging-binding`, V148. The modality worklist connection still refuses; on `main` through #527 |
| M13 stopped-prescription confirmation | Merged | #483 |
| Ordering doctor cannot see results or dispensing time | Merged | branch `claude/ordering-doctor-access`, merge after #509; on `main` through #527 |
| Doctor-access follow-up: M08/M09 commands limited to the session's patients, lab alerts relayed to M37, personal staff inbox | Merged | branch `claude/doctor-access-followup` at `705206fa` (contains #509, M08/M09, doctor access and the production chart branches, merge after them). 181 clinical, 43 M37 and 14 M13 tests passed. No browser test. Keep both sides with #505, M12 and the M06 chart branch (chart values, schema, helper list and runbook), M36/M37 (notes) and shared screens (lab screen); on `main` through #527 |
| M17 owner correlation | Merged | #512 |
| M34 bounded audit manifest and relay poll health | Merged | #508 |
| M36-S05 run authorized diagnostic | Merged | branch `claude/m36-diagnostics-m37-limits` at `0383c471` (with `main`), V149, V151. Operations suite 388/388 before the merge with `main`; web build and browser not run; on `main` through #527 |
| M37 notification limits per process | Merged | same branch; on `main` through #527 |
| M39 cell write fence never called | Merged | branch `claude/m39-cell-write-fence`; on `main` through #527 |
| M39 follow-up: 17 more service databases fenced, FENCE orders delivered to each cell and confirmed by every database | Merged | branch `claude/m39-fence-followup` at `44e40f4e`, with main merged in. Merge after the M39 branch. Before that merge the agent ran the affected service suites (cell-lifecycle 88/88, 17/17 fence checks); after it, audit-relay 21/21 and operations and pharmacy compile. Not run: chart rendering, web build, full operations and clinical suites, reinstall of the synthetic stack. Conflicts: migration lock and `tools/pg_required/clinical-core.txt` (keep every entry), `M39.json` with #506 and the alias branch. Not included: `CellEpochProof.Guard` (reason in the M39 handoff), chart deployment of the epoch worker, an order for a manual route switch. A worker token with `m39:fence_report` is not limited to one cell, so fix that before a multi-cell rollout; on `main` through #527 |
| M40 recovery point calculation | Merged | #524; on `main` through #527 |
| Outage shown as empty list, duplicated controls, 19px heading, three CSS fixtures, M02 label | Merged | branch `claude/shared-ux-states` at `99c839bd` (with `main`). Conflicts to resolve: #478 (nursing screen), #509 (lab screen), M12 (imaging screen). Next build not run. After #506: hide the repeated language switch in five more screens; on `main` through #527 |
| 28 alias URLs | Merged | 7 in #506, 21 in branch `claude/alias-urls` at `31804581` (contains #506, merge after it). Signed-in roles not tested. With the M36 branch: keep both notes in M36.json; on `main` through #527 |
| Bound prints P01, P02, P08, P13 | Merged | branch `claude/bound-prints` at `1a2b00b4`, contains the print-marks branch, merge after it. All four stay previews. Keep both sides of the notes with M01, M04/M05, #504 and #522. Deploy web and clinical-core together; on `main` through #527 |
| M21 "specimen" wording in order and receipt models | Merged | branch `claude/m21-specimen-wording` at `6acf705d`. With the shared screens branch: keep both sections of the M21 evidence document; on `main` through #527 |
| Rename to Medicuria | Merged | #516; on `main` through #527 |

Items the audit lists as outstanding proof (real devices, PACS, payers, identity provider, printers, two-site cutover, restores, clinical content approval) are site commissioning work. They are not code defects and are not in this table.

## How the 3 December work reached main

#527 combines every reviewed repair branch, the open repair PRs and the rename (#516). GitHub Actions did **not** run on it. The product owner decided on 3 December 2026 to rely on checks made on the integration computer, because the trial's Actions allowance ($18.00, 3,000 Linux minutes) was used up. GitHub shows a reset 29 days after 3 December. Merge notes such as "merge after" and "not pushed" in the table above describe the branches before this merge.

Local checks on the renamed code at `bcb128c5`: 14 workflow jobs passed and none failed, on Java 25 and PostgreSQL (M01 with the clinical-core suite, M08, M11, M13, M39, two operations suites, migration versions). Two Java 27 jobs were not run. Service compiles, the web type check and the Next build pass. Node: 1147 passed, 12 failed. Python: 459 passed, 20 failed, 14 errors. Apart from decision 26, those failures also occur on `main` on this computer. Not run: most other workflows, browser suites, the full 28-service boot.

The `image-size` repair was added after `bcb128c5`. Its own tests, the certification tests and the Android export of both mobile apps pass.

A full GitHub check of `main` is still owed once minutes are available. Until then `main` is only locally checked. Commits on that merge carry `[skip ci]`. `docs/quality/ACTIONS_MINUTES_SAVINGS.md` describes the changes that reduce Actions use.

## Decisions and inputs needed from people

The product owner answered items 1 to 25 on 3 December 2026. See [DECISIONS.md](DECISIONS.md). The text below is the original question, kept for context. Clinical, fiscal, payroll, French and site reviews still need real people. The `image-size` exception is not extended.

1. **Routine payment policy (M03/M19).** The hospital must say when a routine patient counts as settled: paid, payer-allocated, disputed, refunded and offline.
2. **`image-size` security exception.** It expires on 8 December 2026. Decide whether to extend it or to schedule the Expo 55 upgrade, which is untested.
3. **Clinical review (Issue #71).** Required for M07 to M15, M17 to M20 and M36 before hospital use.
4. **Reviewed clinical content.** An approved formulary, dose rules, terminology and critical limits must be supplied and activated by clinicians.
5. **French review.** New French text needs a native reader.
6. **M15, M19, M22 and M11 engineering defaults.** Blood bank, finance, stores and laboratory leads confirm or change them. Each is described in its module document.
7. **M01 merge reversal.** The accountable owner must approve the reattribution policy before reversal is exposed.
8. **M28 feed sources.** Two different people must register and approve each analytics source. Built on claude/dec-provisioning: registration and approval are on screen, M28 issues id and credential, and the worker follows without a file edit or restart. The people remain to be named.
9. **Installed demo.** Its services that stopped on 2 December stay down until it is rebuilt from the cold-start branch.
10. **M24 payroll review.** Payroll checks `/attendance/overlaps` at each site, corrects periods already paid, and confirms whether authorised overtime shifts are meant to be paid on top of attended hours. Stop the HR service while V005 is applied.
11. **Cashier receipt versus P11 (M19/M31).** The cashier print uses no reviewed template and appears to count copies separately from P11. P11 templates ship empty and refuse to print, so switching would stop cashier printing until a site approves one. The owner chooses the rule.
12. **M11 bench access.** #509 makes `lab:facility` necessary for staff who work for the whole facility. The hospital decides who holds it. Built on claude/dec-provisioning: facility role profiles on M33-S03, and the synthetic `labtech` and `labverifier` accounts have it. The hospital still names the holders.
13. **M12 imaging commissioning.** Both connections stay closed until these are supplied:
    - a PACS viewer that verifies the launch token and accepts each token once
    - each facility's PACS addresses, network ranges, search token and signing key
    - confirmation that the PACS Patient ID is the Medicuria patient UUID, or an approved mapping
    - an M02 reader identity whose grant lasts at most 15 minutes
    - clinical approval of which examinations each imaging resource performs; until then no examination can be booked
    - the M37 notification rules
14. **M04 bed projection worker.** Production reports NOT_RUNNING until the site creates the `medicuria_outbox_dispatcher` login and the Helm chart passes `MEDICURIA_OUTBOX_DB_URL`, `_USER` and `_PASSWORD`. Built on claude/dec-provisioning: the chart creates the password and login and starts the worker by default. No cluster has run it.
15. **M05 signing.** The site supplies its real credentialing registry and signing codes, and keeps application and database clocks synchronized.
16. **M07 to M26 delivery.** The hospital provides a service that issues and renews the M26 writer token (15 minutes at most); delivery stops without it. Built on claude/dec-provisioning: the worker gets and renews this token at the hospital issuer. It also commissions the delivery login, consent policy and terminology.
17. **M08/M09 medicine content and scanning.** Pharmacy supplies a licensed, reviewed M30 formulary, rules and codes, and approves GTIN coding and the M36 scanner association procedure. The hospital issues the M30 and M36 service identities and facility tokens. Pharmacy also decides whether a newer formulary version should stop doses already ordered on the older one; today it does.
18. **M36/M37 gateway diagnostics and message limits.** The hospital supplies a gateway that signs its results, a second person approves its key, and the `m36:diagnose` permission is granted to the right staff. Operations reviews the 20% share kept for urgent messages, and which severities count as urgent. Facilities that share one message provider account must split its limit.
19. **M02 patient identity proof.** Clerks have no way to obtain the proof number that booking needs. The hospital chooses and connects an identity-proof issuer; booking stays closed until then.
20. **Bound prints (P01, P02, P08, P13).** The hospital supplies approved preparation text for appointment slips, decides the identifier and card stock for patient cards, approves structured sources for discharge medicines, pending results and follow-up, and decides who signs the operative summary. The system has no signing step for it today. All four prints stay "PREVIEW, NOT VALID" until these and Issue #71 are done.
21. **Optional production connections.** The site supplies the outbox database password and the short-lived M30 and M36 service tokens. Clinical governance sets the longest allowed scan age and the rule package. The Issue #71 reviewer confirms that M30 and M36 answers may be older by the lock wait (500 ms budget per attempt).
22. **M06 critical measurements.** A critical value is refused, not recorded, when M37 does not confirm the alert or when the encounter names no responsible clinician. Clinical leads confirm this or choose "record it and show that nobody was alerted". They also activate the reviewed M30 observation package and the critical limits, approve the M36 devices and mappings, and publish the M37 template `M06_CRITICAL_OBSERVATION`. The hospital issues three service identities.
23. **M31 document signing.** The hospital appoints and configures an e-signature provider. Unsigned or amended documents kept only by outside reference cannot be signed until their content is saved in M31-S04.
24. **Doctor access, inbox and lab alerts.** Built on claude/dec-provisioning: role profiles, issued alert token and first-start backlog handling. The hospital grants `medication:facility` to pharmacy and release staff and their service identities, otherwise they can reach only patients on their own care list. It grants `m37:inbox` and the operations audience to clinicians, and issues the lab alert token. Clinical leads approve four M37 templates: `M11_REPORT_RELEASED`, `M11_REPORT_AMENDED`, `M11_CRITICAL_RESULT`, `M11_CRITICAL_ESCALATED`. Decide what happens to lab events already waiting, because all of them are sent when the relay first starts, and whether the demo Doctor may hold the operations audience. Without it, that account still gets 403 on the inbox. The demo nurses and prescribers keep their access, because their grants name the demo patient. The demo pharmacist has no clinical grant and is unchanged.
25. **M39 cell fleet only.** Built on claude/dec-provisioning: off unless `deploymentProfile: distributed`, and a fence worker token works for one cell only. The epoch worker chart and its mutual TLS are not built. Each cell needs a certificate, a workload token and a restricted database login per database for the epoch worker. `CellEpochProof.Guard` needs mutual TLS inside the cell, proof keys and a route claim from the identity issuer. A hospital without a cell fleet needs none of this.
26. **M31 document preview (security review).** `tests/m05_note_rendering_security.test.mjs` forbids `srcDoc` anywhere in the web app. Three M31 screens (`DocumentContentPanel`, `DocumentPrintPanel`, `DocumentSigningPanel`) show the stored document with it, in a sandboxed frame without scripts. **That test fails on `main`.** It was not weakened. A security reviewer either approves a named exception or the document is served from its own route with a sandbox content policy.

## Where to resume

- Run the full GitHub checks on `main` when Actions minutes exist, and repair what they find.
- Settle decision 26, then the M01 rejected-reversal item in the table.
- Hide the repeated language switch in the five screens named in the shared screens row.
- Limit the M39 worker token with `m39:fence_report` to one cell before any rollout with more than one cell.
