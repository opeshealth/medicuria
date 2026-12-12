# Live and demo deploy 2026-12-12, main decadcc0f

Owner's instructions: switch the clinical service to Spring Boot, then remove the other web server ("once you switch delete the other backend and continue with the tests and verifications"); merge finished work into main and deploy it on the demo and on live, with no piling up.

## Merged into main before the deploy
- PR 622: the triage → consultation journey ran on both web servers; compose passes `MEDICURIA_CLINICAL_RUNTIME`.
- PR 627: queue, arrival, consultation audit and ward round tables now point at registered patients (V502); the merge-reversal record lists those tables.
- PR 628: a consultation fee the pricing worker has not tried yet reads "being prepared" (`PREPARING` / `NO_ACCOUNT`), not "not set up". It says not set up only after a pricing attempt has failed. The patient is not cleared in either case.
- PR 624: clinical-core runs on Spring Boot only. The JDK HTTP server start-up is removed: `MEDICURIA_CLINICAL_RUNTIME` unset or `spring` starts Spring Boot; any other value, `jdk` included, refuses to start. The runtime-parity test was removed with the server it compared against. The journey workflow runs on Spring Boot only.

Still open at deploy time, owned by another session: PR 625 (triage form layout) and PR 626 (patient page).

## Evidence for the switch
- Journey on Spring Boot, CI run 48951201015 (PR 624 head with the fee fix and the sign-out wait): 15 of 15 passed, including sign-in refusal, routine payment hold and emergency bypass, save and reload, lost-reply replay with one ticket, wrong role refused, sign-out, first use for all five roles, 168 contract exchanges validated.
- Earlier failures on the Spring leg were explained and fixed: step 01 was the fee race (PR 628); step 12 was the sign-out request queued behind open page loads (the step now waits, at most 30 s, for the page to settle).
- PR 624 checks that are red are also red on main or on other branches (engineering checks, P07, certification evidence, previously unwired tests, M10, SEDM, navigation M03). The operations integration lane fails the same 6 tests on main (BillingPgTest 2, FolioPgTest 3, BloodApiPgTest 1); this was checked locally on main 9d5502ef9 against PostgreSQL 18.6.

## Database (clinical database only)
V502 (`V502__patient_reference_binding_for_queue_and_round_tables.sql`) applied by psql as `postgres` after a check for rows pointing at unregistered patients.
- Demo: 0 such rows (queue 6, arrivals 1, audit 40, ward rounds 0). 4 of 4 links added.
- Live: 0 such rows (queue 0, arrivals 1, audit 19, ward rounds 0). 4 of 4 links added.

## Local demo (https://medicuria.hospital:13443)
- The machine restarted at 12:52 and Docker Desktop did not start with it; it was started again and the stack came back (33 containers up; clinical-core, web and identity ready).
- Backup: `D:/MedicuriaBackups/pre-decadcc0f-202612121404/all.sql.gz`, 7,031,525 bytes, 47 databases, dump complete.
- Folder `D:\Medicuria\.claude\worktrees\cmp` moved from ef105e60c to decadcc0f. Built clinical-core, operations-core and web one at a time; previous images tagged `pre-decadcc0f`.
- Swapped clinical-core, operations-core, then web. Readiness 4 of 4. Log: "synthetic test deployment listening on clinical-core:8480 (Spring Boot runtime)".
- Signed-in read-only check: clinician queue 200 (5 entries), mine-in-consultation 200 (0), consultation points 404 (as before); triage nurse facility queue 200 (4 items), queue 200 (5). 0 exception lines in clinical-core and operations-core.

## Live (app.medicuria.com)
- Backup: `/opt/medicuria/backups/pre-decadcc0f-202612121402/all.sql.gz`, 4,679,282 bytes, 47 databases, dump complete. No secret changed; `MEDICURIA_CLINICAL_RUNTIME='spring'` set this morning stays.
- Release folder `/opt/medicuria/releases/decadcc0f` = copy of 67936115b plus 45 changed files, 2 removed test files deleted; all 45 compared by SHA-256. `current` now points at it.
- Built on the server: clinical-core, operations-core, web. Previous images tagged `pre-decadcc0f`. The running containers use the new images (checked by image id).
- Readiness 4 of 4, 0 unhealthy containers, Spring Boot log line present, 0 exception lines.
- Checked from outside, without signing in: `/login` 200, OIDC discovery 200, consultation queue 401, facility queue 401. Nothing was written on live and nobody signed in.

## Rollback
Images `pre-decadcc0f` on both machines; on live, point `current` back at `releases/67936115b` and recreate clinical-core, operations-core and web. V502 only adds constraints and indexes; the old code works with them.

## Not done, still blocked
- Same-day consent for care: owner decision pending.
- Wrong role is answered 404 or 401, not 403.
- Wrong facility denial is proven in database tests only.
- The facility time zone is a service setting, not yet an admin-panel setting.
- Handlers still use the JDK `HttpHandler` interface behind Spring Boot (migration stage 4).
- No nightly backup on live.
- Lanes red on main, listed above.
- Issue #71 and the hospital release gates are unchanged. This is not a production-readiness claim.
