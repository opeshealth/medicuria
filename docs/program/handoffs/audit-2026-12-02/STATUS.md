# Audit tracker

Repair state of each finding in the 2 December 2026 audit. Last updated 3 December 2026. "Merged" means the code is on `main`. It does not mean clinically approved: every acceptance register stays `unverified`, Issue #71 review is still required, and the production decision stays HOLD.

States: **Merged** · **PR open** (reviewed by the integration session, waiting for checks) · **Held** (finished and reviewed, not pushed yet) · **In progress** · **Queued** (not started) · **Blocked** (needs a person, see below)

| Audit finding | State | Where |
| --- | --- | --- |
| M15 transfusion starts after crossmatch expiry | Merged | #518 |
| M11 incomplete lab panel verified, patient scope | PR open | #509 |
| M07/M26 allergy withdrawal | PR open (draft) | #505, repair reviewed, not pushed. Follow-up: the synthetic stack does not run the delivery job, and `m07_nutrition_delivery.receipts` has no patient key |
| M14 handover without receiver acknowledgement | Merged | #513 |
| M18 reply sent to another care team | PR open | #523 |
| M38 wrong or unreachable record on the staff phone | Merged | #521 |
| M33 session revocation and production session binding | PR open | #510, then #504. Sign-in recovery #507 is merged |
| M19 refund from a drawer in another currency | PR open | #525 |
| M22 damaged returns issued again | PR open | #522 |
| M24 overlapping attendance paid twice | Held | branch `claude/m24-overlap-pay`, merge after #478 |
| M26 invented escalation time | PR open | #526 |
| Sample pages without invalid mark, French print text | Held | branch `claude/print-sample-marks`. 358 other structured templates are only partly in French |
| Cashier receipt versus controlled P11 rules | Blocked | owner decision 11 |
| M31-S06 authorized print action | Held | branch `claude/m31-authorized-print`, V146 |
| M31 follow-up: S05 shows the signer the stored document, amendment digest computed by the server, every reprint is a counted copy, OpenAPI contract | Held | branch `claude/m31-followup` at `2b6142e3` (contains the M31 branch, merge after it). Operations suite 420/420. No conflicts with the 15 related branches checked |
| Cold start, readiness, feed configuration, deployment guide | Held | branch `claude/cold-start-recovery`; related #488 is merged. Full 28-service boot not run yet |
| M28 feed scan resume | Merged | #485 |
| M01 merge retry receipt | Held | branch `claude/m01-merge-retry` |
| M01 new merge proposal refused after a rejection (found during repair) | Held | branch `claude/m01-merge-retry` at `85e3d3ef`, V153. The upgrade stops if two patients have open merge proposals in both directions: reject one first |
| M01 rejected merge reversal cannot be proposed again (found during repair) | Queued | reversal is not open to users until owner decision 7 |
| M02 scoped booking and rescheduling | Merged | #511 |
| M02/M04 browser sign-in and journeys | Merged | #500 |
| M03 routine payment settlement policy | Blocked | owner decision 1 |
| M04 bed projection lag not visible in readiness | Held | branch `claude/m04-m05-readiness`, overlay R152 |
| M05 signing check race | Held | same branch |
| M06 device, terminology and escalation sources | Held | branch `claude/m06-observation-sources` at `92e9b2a6` (contains M08/M09, merge after it). 471 clinical tests: 464 passed, 7 stopped on a password missing from the local test setup, and those two classes then passed 15/15. Not run against live M30, M36 or M37 |
| Production chart settings for M06 | Held | branch `claude/m06-chart-wiring` at `ce913a28` (contains the production chart and M06 branches, merge after both). 253 database tests passed on the merge. M06 is not gated: once its content connection is on, a bad token or an unreachable M30 refuses every capture |
| M08/M09 formulary, rules and bedside checks | Held | branch `claude/m08-m09-content-binding`, V147, reviewed and merged with `main` at `5a1eae10`; that head passed 138 clinical tests and 8 rule tests on PostgreSQL 18.6. With doctor access: keep both sides in M08.json, M09.json and the migration lock |
| M08/M09 follow-up: production chart settings, and M30/M36 calls made while M09 held the patient lock | Held | branch `claude/production-chart-wiring` at `b627e7e9` (contains M08/M09 and M04/M05, merge after both). M08/M09 tests 90/90, chart tests passed on a local Helm 3.22.1. With #505: keep both blocks in the chart values and schema. With `claude/doctor-access-followup`: keep both notes, check that its patient scope check runs before the M30/M36 reads, and run the M08/M09 tests again |
| M12 appointment reader and PACS launch | Held | branch `claude/m12-imaging-binding`, V148. The modality worklist connection still refuses |
| M13 stopped-prescription confirmation | Merged | #483 |
| Ordering doctor cannot see results or dispensing time | Held | branch `claude/ordering-doctor-access`, merge after #509 |
| Doctor-access follow-up: M08/M09 commands limited to the session's patients, lab alerts relayed to M37, personal staff inbox | Held | branch `claude/doctor-access-followup` at `705206fa` (contains #509, M08/M09, doctor access and the production chart branches, merge after them). 181 clinical, 43 M37 and 14 M13 tests passed. No browser test. Keep both sides with #505, M12 and the M06 chart branch (chart values, schema, helper list and runbook), M36/M37 (notes) and shared screens (lab screen) |
| M17 owner correlation | Merged | #512 |
| M34 bounded audit manifest and relay poll health | Merged | #508 |
| M36-S05 run authorized diagnostic | Held | branch `claude/m36-diagnostics-m37-limits` at `0383c471` (with `main`), V149, V151. Operations suite 388/388 before the merge with `main`; web build and browser not run |
| M37 notification limits per process | Held | same branch |
| M39 cell write fence never called | Held | branch `claude/m39-cell-write-fence` |
| M39 follow-up: 17 more service databases fenced, FENCE orders delivered to each cell and confirmed by every database | Held | branch `claude/m39-fence-followup` at `44e40f4e`, with main merged in. Merge after the M39 branch. Before that merge the agent ran the affected service suites (cell-lifecycle 88/88, 17/17 fence checks); after it, audit-relay 21/21 and operations and pharmacy compile. Not run: chart rendering, web build, full operations and clinical suites, reinstall of the synthetic stack. Conflicts: migration lock and `tools/pg_required/clinical-core.txt` (keep every entry), `M39.json` with #506 and the alias branch. Not included: `CellEpochProof.Guard` (reason in the M39 handoff), chart deployment of the epoch worker, an order for a manual route switch. A worker token with `m39:fence_report` is not limited to one cell, so fix that before a multi-cell rollout |
| M40 recovery point calculation | PR open | #524 |
| Outage shown as empty list, duplicated controls, 19px heading, three CSS fixtures, M02 label | Held | branch `claude/shared-ux-states` at `99c839bd` (with `main`). Conflicts to resolve: #478 (nursing screen), #509 (lab screen), M12 (imaging screen). Next build not run. After #506: hide the repeated language switch in five more screens |
| 28 alias URLs | Held | 7 in #506, 21 in branch `claude/alias-urls` at `31804581` (contains #506, merge after it). Signed-in roles not tested. With the M36 branch: keep both notes in M36.json |
| Bound prints P01, P02, P08, P13 | Held | branch `claude/bound-prints` at `1a2b00b4`, contains the print-marks branch, merge after it. All four stay previews. Keep both sides of the notes with M01, M04/M05, #504 and #522. Deploy web and clinical-core together |
| M21 "specimen" wording in order and receipt models | Held | branch `claude/m21-specimen-wording` at `6acf705d`. With the shared screens branch: keep both sections of the M21 evidence document |
| Rename to Medicuria | Queued, last | #516 |

Items the audit lists as outstanding proof (real devices, PACS, payers, identity provider, printers, two-site cutover, restores, clinical content approval) are site commissioning work. They are not code defects and are not in this table.

## Blocker 1: GitHub stopped running checks (2 December 2026, about 23:45 UTC)

GitHub refuses new jobs with this message: "The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings."

- Only the account owner can fix this, in GitHub, Settings, Billing & plans. No merge can pass its checks until then.
- Branches that conflicted or were behind are merged with `main` on the integration computer and are not pushed yet, except the rename (#516), which goes last.
- After the fix: push the updated branches in small groups, let the checks run, then merge the green ones.

Re-checked on 3 December 2026 at 03:21, 03:36, 03:56 and 05:18 UTC: one refused job was run again and got the same refusal each time.

## Decisions and inputs needed from people

1. **Routine payment policy (M03/M19).** The hospital must say when a routine patient counts as settled: paid, payer-allocated, disputed, refunded and offline.
2. **`image-size` security exception.** It expires on 8 December 2026. Decide whether to extend it or to schedule the Expo 55 upgrade, which is untested.
3. **Clinical review (Issue #71).** Required for M07 to M15, M17 to M20 and M36 before hospital use.
4. **Reviewed clinical content.** An approved formulary, dose rules, terminology and critical limits must be supplied and activated by clinicians.
5. **French review.** New French text needs a native reader.
6. **M15, M19, M22 and M11 engineering defaults.** Blood bank, finance, stores and laboratory leads confirm or change them. Each is described in its module document.
7. **M01 merge reversal.** The accountable owner must approve the reattribution policy before reversal is exposed.
8. **M28 feed sources.** Two different people must register and approve each analytics source. An operator then puts the issued id in the feed configuration and restarts the worker.
9. **Installed demo.** Its services that stopped on 2 December stay down until it is rebuilt from the cold-start branch.
10. **M24 payroll review.** Payroll checks `/attendance/overlaps` at each site, corrects periods already paid, and confirms whether authorised overtime shifts are meant to be paid on top of attended hours. Stop the HR service while V005 is applied.
11. **Cashier receipt versus P11 (M19/M31).** The cashier print uses no reviewed template and appears to count copies separately from P11. P11 templates ship empty and refuse to print, so switching would stop cashier printing until a site approves one. The owner chooses the rule.
12. **M11 bench access.** #509 makes `lab:facility` necessary for staff who work for the whole facility. The hospital decides who holds it. The synthetic `labtech` and `labverifier` accounts do not have it yet.
13. **M12 imaging commissioning.** Both connections stay closed until these are supplied:
    - a PACS viewer that verifies the launch token and accepts each token once
    - each facility's PACS addresses, network ranges, search token and signing key
    - confirmation that the PACS Patient ID is the Medicuria patient UUID, or an approved mapping
    - an M02 reader identity whose grant lasts at most 15 minutes
    - clinical approval of which examinations each imaging resource performs; until then no examination can be booked
    - the M37 notification rules
14. **M04 bed projection worker.** Production reports NOT_RUNNING until the site creates the `medicuria_outbox_dispatcher` login and the Helm chart passes `MEDICURIA_OUTBOX_DB_URL`, `_USER` and `_PASSWORD`. The chart change is still to be written.
15. **M05 signing.** The site supplies its real credentialing registry and signing codes, and keeps application and database clocks synchronized.
16. **M07 to M26 delivery.** The hospital provides a service that issues and renews the M26 writer token (15 minutes at most); delivery stops without it. It also commissions the delivery login, consent policy and terminology.
17. **M08/M09 medicine content and scanning.** Pharmacy supplies a licensed, reviewed M30 formulary, rules and codes, and approves GTIN coding and the M36 scanner association procedure. The hospital issues the M30 and M36 service identities and facility tokens. Pharmacy also decides whether a newer formulary version should stop doses already ordered on the older one; today it does.
18. **M36/M37 gateway diagnostics and message limits.** The hospital supplies a gateway that signs its results, a second person approves its key, and the `m36:diagnose` permission is granted to the right staff. Operations reviews the 20% share kept for urgent messages, and which severities count as urgent. Facilities that share one message provider account must split its limit.
19. **M02 patient identity proof.** Clerks have no way to obtain the proof number that booking needs. The hospital chooses and connects an identity-proof issuer; booking stays closed until then.
20. **Bound prints (P01, P02, P08, P13).** The hospital supplies approved preparation text for appointment slips, decides the identifier and card stock for patient cards, approves structured sources for discharge medicines, pending results and follow-up, and decides who signs the operative summary. The system has no signing step for it today. All four prints stay "PREVIEW, NOT VALID" until these and Issue #71 are done.
21. **Optional production connections.** The site supplies the outbox database password and the short-lived M30 and M36 service tokens. Clinical governance sets the longest allowed scan age and the rule package. The Issue #71 reviewer confirms that M30 and M36 answers may be older by the lock wait (500 ms budget per attempt).
22. **M06 critical measurements.** A critical value is refused, not recorded, when M37 does not confirm the alert or when the encounter names no responsible clinician. Clinical leads confirm this or choose "record it and show that nobody was alerted". They also activate the reviewed M30 observation package and the critical limits, approve the M36 devices and mappings, and publish the M37 template `M06_CRITICAL_OBSERVATION`. The hospital issues three service identities.
23. **M31 document signing.** The hospital appoints and configures an e-signature provider. Unsigned or amended documents kept only by outside reference cannot be signed until their content is saved in M31-S04.
24. **Doctor access, inbox and lab alerts.** The hospital grants `medication:facility` to pharmacy and release staff and their service identities, otherwise they can reach only patients on their own care list. It grants `m37:inbox` and the operations audience to clinicians, and issues the lab alert token. Clinical leads approve four M37 templates: `M11_REPORT_RELEASED`, `M11_REPORT_AMENDED`, `M11_CRITICAL_RESULT`, `M11_CRITICAL_ESCALATED`. Decide what happens to lab events already waiting, because all of them are sent when the relay first starts, and whether the demo Doctor may hold the operations audience. Without it, that account still gets 403 on the inbox. The demo nurses and prescribers keep their access, because their grants name the demo patient. The demo pharmacist has no clinical grant and is unchanged.
25. **M39 cell fleet only.** Each cell needs a certificate, a workload token and a restricted database login per database for the epoch worker. `CellEpochProof.Guard` needs mutual TLS inside the cell, proof keys and a route claim from the identity issuer. A hospital without a cell fleet needs none of this.

## Where to resume

- Merged with `main` locally, register checks passed, not pushed: #478 `4ce40004`, #501 `979665c9`, #506 `ff315cf3`, #510 `ca2d166f`, #504 `9f941ee2` (after #510), #522 `0ae6c852`, #523 `ffdc5a46`, #524 `51000c05`, #525 `ff49092e`, #526 `0f600007`, #509 `170b8b62`.
- #509 also updates its M11 browser test to the current screens. That test failed on every earlier run checked. The new version has not run in a browser.
- #505 is repaired, merged with `main` and reviewed locally at `881c3258`. It is still a draft PR. Helm rendering has not run.
- "In progress" branches have uncommitted work in their `Medicuria-*` folders. Do not delete those folders.
